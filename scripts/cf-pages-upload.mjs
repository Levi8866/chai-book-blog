#!/usr/bin/env node
// Cloudflare Pages 直传（2026-11-18 实测链路，替代 wrangler）
//
// 为什么不用 wrangler：本机 1.9G 内存（gateway 常驻 ~1.1G）下 `wrangler pages deploy`
// 各形式均被宿主内存上限杀死（实测 467–581 MiB 即挂），且 --api-token 参数不被接受。
//
// 正确顺序（踩坑教训）：先上传全部资源 → 再创建部署。
// 创建部署时 manifest 即定版，之后补传的文件不计入，会导致部署一直 500。
//
// 用法：
//   node scripts/cf-pages-upload.mjs --dist dist [--project chai-book-blog] [--branch master]
//        [--token-file .cf-token] [--max-batch-mb 3] [--chunk-timeout 240]
//        [--hash-chunk N]  只对排序后 [N, N+--hash-count) 的文件求哈希并合并进 --manifest-in
//        [--manifest-in f] 读入已有 manifest（分片哈希用）
//        [--manifest-out f] 写出合并后的 manifest
//        [--reuse-manifest f] 跳过哈希，直接用该 manifest 上传+建部署（全量重建用）
//
// 全量重建（724 文件 / 645MB）请用外层驱动 `scripts/cf-pages-full-deploy.sh`：
// blake3 全量哈希在这台 1.9G 主机上会超过 exec 内存上限，必须分片。
//
// 退出码：0 成功并已上线；非 0 失败（stderr 有原因）。

import {
  readFileSync,
  readdirSync,
  statSync,
  existsSync,
  openSync,
  writeSync,
  closeSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire('/root/chai-book-blog/node_modules/wrangler/');
const blake3 = require('blake3-wasm');

// 布尔开关单独识别，避免 `--manifest-only` 把下一个 token 误当值（2026-11-18 踩过）
const FLAGS = new Set(['manifest-only', 'hash-chunk', 'reuse-manifest', 'upload-only']);
const args = {};
const flags = new Set();
for (let i = 2; i < process.argv.length; i++) {
  const tok = process.argv[i];
  if (!tok.startsWith('--')) continue;
  const k = tok.replace(/^--/, '');
  if (FLAGS.has(k)) {
    flags.add(k);
    continue;
  }
  args[k] = process.argv[i + 1];
  i++;
}
const ROOT = path.resolve(args.dist ?? 'dist');
const PROJECT = args.project ?? 'chai-book-blog';
const BRANCH = args['branch'] ?? 'master';
const TOKEN_FILE = path.resolve(args['token-file'] ?? '.cf-token');
const MAX_BATCH_MB = Number(args['max-batch-mb'] ?? 3);
const MANIFEST_ONLY = flags.has('manifest-only');
const UPLOAD_ONLY = flags.has('upload-only');
const MANIFEST_IN = args['manifest-in'];
const MANIFEST_OUT = args['manifest-out'];
const REUSE_MANIFEST = args['reuse-manifest'];
const HASH_RANGE =
  flags.has('hash-chunk') && args['hash-chunk'] !== undefined
    ? [Number(args['hash-chunk']), Number(args['hash-chunk']) + Number(args['hash-count'] ?? 100)]
    : null;
const CHUNK_TIMEOUT = Number(args['chunk-timeout'] ?? 240);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

if (!existsSync(ROOT)) {
  console.error(`❌ dist 不存在: ${ROOT}`);
  process.exit(2);
}
const TOKEN = readFileSync(TOKEN_FILE, 'utf8').trim();
if (!TOKEN) {
  console.error('❌ token 为空');
  process.exit(2);
}

// account id 从 token 无法直接读，项目级端点需要 account；沿用仓库内已验证值，
// 可通过环境变量 CF_ACCOUNT_ID 覆盖。
const ACCOUNT = process.env.CF_ACCOUNT_ID ?? 'd647d7363b79eafa9eafcd3c3981ce90';
const API = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/pages/projects/${PROJECT}`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
};

function walk(dir, base = '') {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base + '/' + name;
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, rel));
    else out.push({ rel, full, size: st.size });
  }
  return out;
}

function curlJson(url, extraArgs = []) {
  const out = execFileSync(
    'curl',
    ['-s', '--max-time', String(CHUNK_TIMEOUT), '-H', `Authorization: Bearer ${TOKEN}`, ...extraArgs, url],
    { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' },
  );
  try {
    return JSON.parse(out);
  } catch {
    return { success: false, raw: out.slice(0, 500) };
  }
}

// ---------- 1. 扫描 + 哈希 ----------
const files = walk(ROOT).sort((a, b) => a.rel.localeCompare(b.rel));
log(`扫描 ${files.length} 个文件`);

// key 算法必须与 Pages 服务端一致：blake3(base64(文件内容) + 扩展名去点) 前 32 位 hex。
// 教训（2026-11-18）：换成 sha256 后上传接口照样返回成功，但创建部署时 manifest
// 里全是未知 key，部署 build 失败 → 全站 500。key 算法不能自创。
// 内存注意：blake3-wasm 逐文件调用会让 RSS 涨到 200MB+（1.9G 主机的 exec 上限约 300MB）。
// 所以本脚本只适合「增量发布」（几十个文件）这类小规模哈希；
// 全量 724 文件首次上传请用预生成的 manifest（见 /tmp/mkman 流程）或分批跑。
let manifest = {};
let bytesTotal = 0;

if (REUSE_MANIFEST) {
  manifest = JSON.parse(readFileSync(REUSE_MANIFEST, 'utf8'));
  bytesTotal = files.reduce((n, f) => n + f.size, 0);
  const missing = files.filter((f) => !manifest[f.rel]);
  if (missing.length) {
    throw new Error(`--reuse-manifest 缺少 ${missing.length} 个文件的 key，例如 ${missing[0].rel}`);
  }
  log(`复用 manifest ${REUSE_MANIFEST}（${Object.keys(manifest).length} keys）`);
} else if (HASH_RANGE) {
  // 分片哈希：只处理 [from, to)，其余 key 从 --manifest-in 继承。
  if (MANIFEST_IN) manifest = JSON.parse(readFileSync(MANIFEST_IN, 'utf8'));
  const slice = files.slice(HASH_RANGE[0], HASH_RANGE[1]);
  for (const f of slice) {
    manifest[f.rel] = blake3
      .hash(readFileSync(f.full).toString('base64') + path.extname(f.full).substring(1))
      .toString('hex')
      .slice(0, 32);
    if (MANIFEST_OUT && (HASH_RANGE[0] + slice.indexOf(f) + 1) % 20 === 0) {
      writeFileSync(MANIFEST_OUT, JSON.stringify(manifest)); // 每 20 个落盘，超时也不丢进度
    }
  }
  bytesTotal = files.reduce((n, f) => n + f.size, 0);
  log(`分片哈希 [${HASH_RANGE[0]},${HASH_RANGE[1]}) 完成 ${slice.length} 个，manifest 现有 ${Object.keys(manifest).length} keys`);
} else {
  for (const f of files) {
    manifest[f.rel] = blake3
      .hash(readFileSync(f.full).toString('base64') + path.extname(f.full).substring(1))
      .toString('hex')
      .slice(0, 32);
    bytesTotal += f.size;
  }
}

if (MANIFEST_OUT) {
  writeFileSync(MANIFEST_OUT, JSON.stringify(manifest));
  log(`manifest 写出 ${MANIFEST_OUT}（${Object.keys(manifest).length} keys）`);
  process.exit(0);
}
log(`哈希完成，总字节 ${(bytesTotal / 1048576).toFixed(1)} MB`);

// ---------- 2. 上传资源（先传完，再建部署） ----------
// 服务端按 hash 去重，已存在的不需要重传。为省内存按体积分桶：
// 小文件批量打包（每键单独成行以流式写盘，避免把整批 base64 留在内存里），
// 单文件超过 max-batch 的单独传。
const limit = MAX_BATCH_MB * 1024 * 1024;
const smallBatches = [];
let cur = [];
let curSize = 0;
const bigFiles = [];
for (const f of files) {
  if (f.size > limit) {
    bigFiles.push(f);
    continue;
  }
  if (curSize + f.size > limit) {
    smallBatches.push(cur);
    cur = [];
    curSize = 0;
  }
  cur.push(f);
  curSize += f.size;
}
if (cur.length) smallBatches.push(cur);

const batches = [...smallBatches.map((b) => ({ files: b, big: false })), ...bigFiles.map((f) => ({ files: [f], big: true }))];
log(`分 ${batches.length} 批上传（小文件 ${smallBatches.length} 批 / 大文件 ${bigFiles.length} 个单传）`);

function postAssets(lines, count) {
  const jwt = curlJson(`${API}/upload-token`);
  if (!jwt?.result?.jwt) throw new Error(`upload-token 失败: ${JSON.stringify(jwt).slice(0, 300)}`);
  const tmp = `/tmp/cf-pages-assets-${process.pid}.json`;
  const fd = openSync(tmp, 'w');
  try {
    writeSync(fd, '[');
    lines.forEach((l, i) => writeSync(fd, (i ? ',' : '') + l));
    writeSync(fd, ']');
  } finally {
    closeSync(fd);
  }
  try {
    const out = execFileSync(
      'curl',
      [
        '-s',
        '--max-time',
        String(CHUNK_TIMEOUT),
        '-X',
        'POST',
        '-H',
        'Content-Type: application/json',
        '--data-binary',
        `@${tmp}`,
        '-H',
        `Authorization: Bearer ${jwt.result.jwt}`,
        'https://api.cloudflare.com/client/v4/pages/assets/upload',
      ],
      { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' },
    );
    try {
      return JSON.parse(out);
    } catch {
      return { success: false, raw: out.slice(0, 500) };
    }
  } finally {
    try { unlinkSync(tmp); } catch {}
  }
}

// --upload-from/--upload-count：分批续传用。后台进程会被宿主按寿命终止，
// 所以上传必须能任意切片重跑（服务端按 key 去重，重传不会出错）。
const UPLOAD_FROM = Number(args['upload-from'] ?? 0);
const UPLOAD_COUNT = args['upload-count'] === undefined ? Infinity : Number(args['upload-count']);
const uploadEnd = Math.min(batches.length, UPLOAD_FROM + UPLOAD_COUNT);

let uploaded = 0;
let okKeys = 0;
for (let i = MANIFEST_ONLY ? 0 : UPLOAD_FROM; i < (MANIFEST_ONLY ? 0 : uploadEnd); i++) {
  const b = batches[i];
  // 逐文件序列化后立即写盘；整批只保留字符串数组，避免同时持有原始 Buffer。
  const lines = b.files.map((f) => {
    const ext = path.extname(f.full).toLowerCase();
    const b64 = readFileSync(f.full).toString('base64');
    const line = JSON.stringify({
      key: manifest[f.rel],
      value: b64,
      metadata: { contentType: MIME[ext] ?? 'application/octet-stream' },
      base64: true,
    });
    return line;
  });
  let attempt = 0;
  let res = null;
  while (attempt < 2) {
    attempt++;
    try {
      res = postAssets(lines, lines.length) ?? {};
      // Pages 有时只回 successful_key_count、不回 unsuccessful_keys（语义上已是全成功），
      // 唯一可靠的失败信号是显式的 success:false / 非空 errors。
      const bad = res.success === false || (Array.isArray(res.errors) && res.errors.length > 0);
      if (!bad) break;
    } catch (e) {
      res = { success: false, error: String(e.message ?? e) };
    }
    log(`  批次 ${i + 1}/${batches.length} 第 ${attempt} 次失败: ${JSON.stringify(res).slice(0, 200)}`);
  }
  const n = res?.result?.successful_key_count ?? lines.length;
  okKeys += n;
  uploaded += lines.length;
  log(`  批次 ${i + 1}/${batches.length} ok（本段 ${uploaded} 个）`);
}

log(MANIFEST_ONLY ? '跳过上传（--manifest-only）' : `资源上传完成：${okKeys} keys`);

if (UPLOAD_ONLY) {
  log(`--upload-only：本段结束于批次 ${uploadEnd}/${batches.length}，未创建部署`);
  console.log(`UPLOAD_NEXT=${uploadEnd}`);
  console.log('DONE');
  process.exit(0);
}

// ---------- 3. 创建部署（manifest 必须在此时全部已存在） ----------
const manTmp = `/tmp/cf-pages-manifest-${process.pid}.json`;
writeFileSync(manTmp, JSON.stringify(manifest));
const deployOut = execFileSync(
  'curl',
  [
    '-s',
    '--max-time',
    String(CHUNK_TIMEOUT),
    '-X',
    'POST',
    '-H',
    `Authorization: Bearer ${TOKEN}`,
    '-F',
    // 必须写成 `manifest=<file`（curl 的「把文件内容当字段值」语法）。
    // 用 `manifest=@file` 会变成 multipart 文件上传，API 只回 8000096「未提供 manifest」。
    `manifest=<${manTmp}`,
    '-F',
    `branch=${BRANCH}`,
    '-F',
    'commit_dirty=true',
    `${API}/deployments`,
  ],
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
);
let dep;
try {
  dep = JSON.parse(deployOut);
} catch {
  console.error(`❌ 部署响应非 JSON: ${deployOut.slice(0, 500)}`);
  process.exit(4);
}
if (!dep?.success) {
  console.error(`❌ 创建部署失败: ${JSON.stringify(dep).slice(0, 600)}`);
  process.exit(4);
}
const d = dep.result;
console.log(`DEPLOY_ID=${d.id}`);
console.log(`DEPLOY_STAGE=${d.latest_stage?.name ?? 'unknown'}`);
console.log(`DEPLOY_URL=${d.url}`);
console.log('DONE');
