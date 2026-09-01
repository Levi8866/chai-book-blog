#!/usr/bin/env node
// tts-clone-ad.mjs — 用魔搭 API-Inference（CosyVoice2 声音克隆）为书籍合成「AD姐」音色 mp3
//
// 前置：
//   1. assets/voice-clone/ad-ref.wav  参考音频（16kHz mono）
//   2. assets/voice-clone/ad-ref.txt  参考音频逐字文本
//   3. token：环境变量 MS_TOKEN 或仓库根目录 .ms-token 文件（已 gitignore 语义上敏感，勿提交）
//
// 用法：
//   node scripts/tts-clone-ad.mjs --test                    # 用一小段文本试合成 /tmp/ad-test.mp3
//   node scripts/tts-clone-ad.mjs --book <slug>             # 合成单本书
//   node scripts/tts-clone-ad.mjs --all                     # 合成全部有 tts 的书（可断点续跑，跳过已存在）
// 可选： --force 覆盖已存在文件；--chunk <n> 分段字数（默认 380）
//
// 说明：托管 API 的克隆 schema 以首次实测为准；失败时脚本会打印完整响应体，便于快速校准 PAYLOAD 构造。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : null; };
const has = (n) => argv.includes(n);
const TEST = has('--test');
const FORCE = has('--force');
const CHUNK = parseInt(arg('--chunk') || '380', 10);

const REF_WAV = path.join(REPO, 'assets/voice-clone/ad-ref.wav');
const REF_TXT = path.join(REPO, 'assets/voice-clone/ad-ref.txt');
const OUT_DIR = path.join(REPO, 'public/tts');
const API = 'https://api-inference.modelscope.cn/v1/audio/generations';
const MODEL = process.env.MS_TTS_MODEL || 'iic/CosyVoice2-0.5B';

function getToken() {
  if (process.env.MS_TOKEN) return process.env.MS_TOKEN.trim();
  const f = path.join(REPO, '.ms-token');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  return null;
}
function b64(p) { return fs.readFileSync(p).toString('base64'); }

// 长文分段：按句末标点切，每段 ≤ CHUNK 字
function chunkText(t, max = CHUNK) {
  const sentences = t.replace(/\n+/g, '。').split(/(?<=[。！？；!?;])/).filter(s => s.trim());
  const out = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > max && cur) { out.push(cur.trim()); cur = s; }
    else cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

async function synth(text) {
  const token = getToken();
  if (!token) throw new Error('缺少 MS_TOKEN（环境变量或 .ms-token 文件）');
  const body = {
    model: MODEL,
    input: {
      text,
      reference_audio: 'data:audio/wav;base64,' + b64(REF_WAV),
      reference_text: fs.readFileSync(REF_TXT, 'utf8').trim(),
    },
  };
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error('HTTP ' + res.status + ' → ' + raw.slice(0, 600));
  // 兼容两种返回：直接音频（binary/base64）或异步任务（task_id）
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('audio')) return Buffer.from(await res.arrayBuffer());
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('非JSON响应 → ' + raw.slice(0, 300)); }
  if (data.audio_base64) return Buffer.from(data.audio_base64, 'base64');
  if (data.audio_url) {
    const r2 = await fetch(data.audio_url);
    if (!r2.ok) throw new Error('下载音频失败 HTTP ' + r2.status);
    return Buffer.from(await r2.arrayBuffer());
  }
  if (data.task_id) {
    // 异步任务轮询（最多 120s）
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 3000));
      const st = await fetch('https://api-inference.modelscope.cn/v1/tasks/' + data.task_id, {
        headers: { 'Authorization': 'Bearer ' + token },
      });
      const sj = await st.json();
      if (sj.status === 'SUCCEED' || sj.task_status === 'SUCCEED') {
        const url = sj.output?.audio_url || sj.output?.file_url || sj.output?.url;
        const r2 = await fetch(url);
        if (!r2.ok) throw new Error('下载音频失败 HTTP ' + r2.status);
        return Buffer.from(await r2.arrayBuffer());
      }
      if (sj.status === 'FAILED' || sj.task_status === 'FAILED') throw new Error('任务失败 ' + JSON.stringify(sj).slice(0, 300));
    }
    throw new Error('任务超时');
  }
  throw new Error('未识别的响应结构 → ' + raw.slice(0, 600));
}

function saveMp3(buf, file) {
  fs.writeFileSync(file, buf);
  // 非mp3头（wav/其他）→ ffmpeg 转码
  const head = buf.subarray(0, 3).toString('latin1');
  if (head !== 'ID3' && buf[1] !== 0xFB) {
    const tmp = file + '.raw';
    fs.renameSync(file, tmp);
    execFileSync('ffmpeg', ['-y', '-i', tmp, '-ar', '16000', '-ac', '1', '-b:a', '64k', file], { stdio: 'ignore' });
    fs.unlinkSync(tmp);
  }
}

function concatMp3(parts, out) {
  const list = path.join(path.dirname(out), '_concat_' + path.basename(out) + '.txt');
  fs.writeFileSync(list, parts.map(p => "file '" + p + "'").join('\n'));
  execFileSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-b:a', '64k', out], { stdio: 'ignore' });
  fs.unlinkSync(list);
  for (const p of parts) fs.unlinkSync(p);
}

// 书籍文本（与 tts-generate 相同的清理逻辑，摘自其导出简化版）
async function bookText(slug) {
  const mod = await import(pathToFileURL(path.join(REPO, 'src/data/books.js')).href);
  const b = mod.all.find(x => x.slug === slug);
  const booksDir = path.join(process.env.HOME, '.openclaw/workspace/books', slug);
  if (!fs.existsSync(booksDir)) return null;
  const files = fs.readdirSync(booksDir);
  const mdFile = files.find(f => f === 'LIGHT_notes.md') || files.find(f => f.endsWith('formatted.md')) || files.find(f => f.endsWith('.md') && f !== 'models.md');
  if (!mdFile) return null;
  let md = fs.readFileSync(path.join(booksDir, mdFile), 'utf8');
  md = md.split('\n').filter(l => {
    const t = l.trim();
    if (/^#{1,4}\s/.test(t)) return false;
    if (t.startsWith('|')) return false;
    if (/^[-*]\s+(?:\*{1,2})?(?:书名|作者|出版|主题|日期|方式|类型|体例|来源|拆解|整理|分类|标签|ISBN|定位)\s*[：:]/.test(t)) return false;
    return true;
  }).join('\n');
  return md.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- main ----------
const jobs = [];
if (TEST) {
  jobs.push({ name: '/tmp/ad-test.mp3', text: '你好，我是AD姐。这是一段声音克隆测试，读一本叫反脆弱的书，从波动和混乱中变得更强。' });
} else if (arg('--book')) {
  const slug = arg('--book');
  jobs.push({ name: path.join(OUT_DIR, slug, 'ad.mp3'), slug });
} else if (has('--all')) {
  const mod = await import(pathToFileURL(path.join(REPO, 'src/data/books.js')).href);
  for (const b of mod.all) jobs.push({ name: path.join(OUT_DIR, b.slug, 'ad.mp3'), slug: b.slug });
} else {
  console.log('用法: --test | --book <slug> | --all'); process.exit(1);
}

if (!fs.existsSync(REF_WAV) || !fs.existsSync(REF_TXT)) { console.error('缺少参考音频/文本'); process.exit(1); }

let ok = 0, skip = 0, fail = 0;
for (const job of jobs) {
  if (fs.existsSync(job.name) && !FORCE && !TEST) { skip++; console.log('跳过（已存在）' + job.name); continue; }
  try {
    let text = job.text;
    if (job.slug) {
      text = await bookText(job.slug);
      if (!text) { console.log('无正文，跳过 ' + job.slug); skip++; continue; }
    }
    fs.mkdirSync(path.dirname(job.name), { recursive: true });
    const chunks = chunkText(text);
    if (TEST) console.log(`分段数: ${chunks.length}`);
    if (chunks.length === 1) {
      saveMp3(await synth(chunks[0]), job.name);
    } else {
      const parts = [];
      for (let i = 0; i < chunks.length; i++) {
        const p = path.join(path.dirname(job.name), `_part_${i}.mp3`);
        process.stdout.write(`  合成 ${i + 1}/${chunks.length}\r`);
        saveMp3(await synth(chunks[i]), p);
        parts.push(p);
        await new Promise(r => setTimeout(r, 1500)); // 限速保护
      }
      concatMp3(parts, job.name);
    }
    ok++;
    console.log('✅ ' + job.name + ' (' + (fs.statSync(job.name).size / 1024).toFixed(0) + 'KB)');
  } catch (e) {
    fail++;
    console.error('❌ ' + (job.slug || job.name) + ': ' + e.message);
    if (fail === 1 && !TEST) console.error('（首次失败请把上面完整报错发给 Ten 校准 API 格式）');
  }
}
console.log(`\n完成: 成功${ok} 跳过${skip} 失败${fail}`);
