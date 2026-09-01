// 拆书正文语音合成：用 edge-tts 为每本书生成 3 个音色的 mp3
// 用法: node scripts/tts-generate.mjs [--voice 全部|--book <slug>]
// 依赖: python3 -m pip install --user --break-system-packages edge-tts
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const BOOKS_DIR = path.join(process.env.HOME, '.openclaw/workspace/books');
const OUT_DIR = path.join(process.cwd(), 'public/tts');

// 与 [slug].astro 的 cleanMeta 保持一致的正文清理逻辑
function cleanMeta(md) {
  const metaKw = /^(书名|作者|出版|主题|日期|方式|类型|体例|来源|拆解|整理|分类|标签|ISBN|定位)/;
  let lines = md.split('\n');
  let started = false;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!started && i === 0 && l.trim() === '---') {
      let end = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim() === '---') { end = j; break; }
      }
      if (end > -1) { i = end; started = true; continue; }
    }
    started = true;
    out.push(l);
  }
  const filtered = out.filter(l => {
    const t = l.trim();
    if (!t) return true;
    if (/^[-*]\s+(?:\*{1,2})?(?:书名|作者|出版|主题|日期|方式|类型|体例|来源|拆解|整理|分类|标签|ISBN|定位)\s*[：:]/.test(t)) return false;
    if (/^>\s+/.test(t)) {
      return !metaKw.test(t.replace(/^>\s+/, '').replace(/^\*{1,2}/, ''));
    }
    if (/^(?:书名|作者|出版|主题|日期|体例|来源|拆解类型|整理方式)\s*[：:]/.test(t)) return false;
    return true;
  });
  return filtered.join('\n').replace(/^\s*---\s*\n+/, '').trim();
}

// markdown → 纯文本（供朗读；去掉元信息/图片/表格/外链）
function mdToPlain(md) {
  const metaKw = /^(书名|作者|出版|主题|日期|方式|类型|体例|来源|拆解|整理|分类|标签|ISBN|定位)/;
  return md.split('\n')
    .map(l => l.replace(/^#+\s*/, '').trim())
    .filter(l => {
      const t = l;
      if (!t) return true;
      if (metaKw.test(t)) return false;
      if (t.startsWith('|')) return false;
      if (/^!\[.*\]\(.*\)$/.test(t)) return false;
      return true;
    })
    .map(l => l.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'))
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const VOICES = [
  { id: 'xiaoxiao', name: '晓晓', tag: 'zh-CN-XiaoxiaoNeural', desc: '温暖女声 · 自然' },
  { id: 'yunxi', name: '云希', tag: 'zh-CN-YunxiNeural', desc: '清爽男声 · 清晰' },
  { id: 'xiaoyi', name: '晓伊', tag: 'zh-CN-XiaoyiNeural', desc: '明亮女声 · 亲和' },
  { id: 'wennuan', name: '温柔', tag: 'zh-CN-XiaoxiaoNeural', desc: '温柔女声 · 治愈', rate: '-12%', pitch: '-6Hz' },
];

function pickMdFile(slug) {
  const dir = path.join(BOOKS_DIR, slug);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const chosen = files.find(f => f === 'LIGHT_notes.md')
    || files.find(f => f.endsWith('formatted.md'))
    || files.find(f => f.endsWith('.md') && f !== 'models.md');
  return chosen ? path.join(dir, chosen) : null;
}

async function synthEdge(text, voice, outFile) {
  // voice 支持可选 rate/pitch（如温柔音色的慢速低沉处理）
  const kwParts = [];
  if (voice.rate) kwParts.push(`rate='${voice.rate}'`);
  if (voice.pitch) kwParts.push(`pitch='${voice.pitch}'`);
  const kw = kwParts.length ? ', ' + kwParts.join(', ') : '';
  const py = `import edge_tts,asyncio,sys
async def t():
    c=edge_tts.Communicate(sys.stdin.read(),'${voice.tag}'${kw})
    await c.save('${outFile.replace(/'/g, '')}')
asyncio.run(t())`;
  return new Promise((resolve) => {
    const p = spawn('python3', ['-c', py], { stdio: ['pipe', 'ignore', 'pipe'] });
    p.stdin.write(text);
    p.stdin.end();
    p.on('close', code => resolve(code === 0));
  });
}

// 带重试的合成（edge-tts 偶发限流/无音频，自动重试最多3次）
async function synthEdgeWithRetry(text, voice, outFile, maxRetry = 3) {
  for (let attempt = 1; attempt <= maxRetry; attempt++) {
    const ok = await synthEdge(text, voice, outFile);
    if (ok && fs.existsSync(outFile) && fs.statSync(outFile).size > 4000) {
      // 压缩到 16kHz mono，控制仓库/部署体积（与既有音色文件规格一致）
      try {
        const tmp = outFile + '.tmp.mp3';
        execFileSync('ffmpeg', ['-y', '-i', outFile, '-ar', '16000', '-ac', '1', '-b:a', '24k', tmp], { stdio: 'ignore' });
        fs.renameSync(tmp, outFile);
      } catch {}
      return true;
    }
    if (attempt < maxRetry) {
      const wait = attempt * 3000; // 3s, 6s, 9s
      process.stdout.write(`重试(${attempt}/${maxRetry}) ${(wait/1000).toFixed(0)}s后... `);
      await new Promise(r => setTimeout(r, wait));
    }
  }
  return false;
}

async function main() {
  const only = process.argv.find(a => a.startsWith('--book='))?.split('=')[1];
  const onlyVoice = process.argv.find(a => a.startsWith('--voice='))?.split('=')[1];
  const slugs = only ? [only] : (fs.existsSync(BOOKS_DIR) ? fs.readdirSync(BOOKS_DIR) : []);
  let generated = 0, skipped = 0;

  for (const slug of slugs) {
    const dir = path.join(BOOKS_DIR, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    const mdPath = pickMdFile(slug);
    if (!mdPath) continue;
    const text = mdToPlain(cleanMeta(fs.readFileSync(mdPath, 'utf-8')));
    if (!text) continue;

    const outDir = path.join(OUT_DIR, slug);
    fs.mkdirSync(outDir, { recursive: true });

    for (const v of VOICES) {
      if (onlyVoice && v.id !== onlyVoice) continue;
      const file = path.join(outDir, v.id + '.mp3');
      if (fs.existsSync(file) && fs.statSync(file).size > 4000) { skipped++; continue; }
      const chars = text.length;
      const minutes = Math.max(1, Math.round(chars / 80));
      process.stdout.write(`  [${slug}] ${v.name} (${v.tag}) ~${chars}字/${minutes}分钟... `);
      const ok = await synthEdgeWithRetry(text, v, file);
      if (ok) { generated++; console.log(`OK ${(fs.statSync(file).size/1024).toFixed(0)}KB`); }
      else { console.log('FAIL'); }
      await new Promise(r => setTimeout(r, 1200)); // 串行 + 间隔，规避限流
    }
  }
  console.log(`\n完成: 生成 ${generated}, 跳过 ${skipped}`);
}

main().catch(e => { console.error(e); process.exit(1); });
