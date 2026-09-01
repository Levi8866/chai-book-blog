#!/usr/bin/env node
// extract-knowledge.mjs — 方案B：从 books/<slug>/models.md 自动抽取知识点（思维模型）条目
//
// 支持格式（可混搭，自动识别）：
//   1. h2 块        ## 三态分类器 + 若干 - 子行（子行归父块正文）
//   2. 数字编号 h2  ## 1. RCT 决策法（...） + - **定义**：子行
//   3. dash 冒号式  - **标题**：描述（ke-yi-lian-xi / zen / huo-chu 式）
//   4. 单行字段式   - **标题｜核心｜何时用｜场景**（全角｜/半角 |，含 nudge 式 |** 结尾）
//   5. 单行长文式   - 五力模型（...）— 长描述 + 缩进子行（— / – 分隔）
//
// 锚点优先级：存在「非通用」h2 → h2 为条目边界，dash/数字行一律作正文；
//            否则（无 h2 或只有通用节标题）→ dash / 顶格数字编号为边界。
//            通用节标题（如「可复用思维模型」）不开新条目、不吞并 dash 条目。
//
// 用法：
//   node scripts/extract-knowledge.mjs [--slug <slug>] [--src <booksDir>] [--out <file>] [--check]
//   --check  只输出报告，不写文件

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : null; };
const ONLY = arg('--slug');
const SRC = arg('--src') || path.join(process.env.HOME || '/root', '.openclaw/workspace/books');
const OUT = arg('--out') || path.join(REPO, 'src/data/knowledge.json');
const CHECK = argv.includes('--check');

const clean = (s) => String(s).replace(/\*\*/g, '').replace(/`/g, '').trim();

// 通用节标题：不构成条目锚点（避免「## 可复用思维模型」吞掉下面的 dash 条目）
const GENERIC_H2 = /^(?:可复用|跨领域|本书|全书)?(?:思维模型|核心模型|模型(?:清单|列表|集)?|知识点|知识卡片|方法清单|原则清单|清单)$/;

// 正文标记分段：一句话核心 / 何时用 / 边界 / Levi 场景…拆成独立行，便于卡片展示
const MARKER_RE = /(一句话核心|何时用[它用]?|何时使用|边界|适用(?:场景|边界)?|Levi\s*(?:场景|示例|案例)|场景示例|生活示例|操作|触发|定义)(?=[：:])/g;
function splitMarkers(s) {
  const marks = [...s.matchAll(MARKER_RE)];
  if (marks.length < 2) return [s.trim()].filter(Boolean);
  const out = [];
  const first = s.slice(0, marks[0].index).trim();
  if (first) out.push(first);
  for (let i = 0; i < marks.length; i++) {
    const seg = s.slice(marks[i].index, i + 1 < marks.length ? marks[i + 1].index : s.length).trim();
    if (seg) out.push(seg);
  }
  return out;
}

// 单行条目 → {title, body[]}：字段分隔 ｜/| 优先，其次早期冒号，其次 —/–，否则整行为标题
function splitInline(raw) {
  let t = clean(raw.replace(/^[-*+]\s+/, ''));
  t = t.replace(/^\*/, '').replace(/[｜|]\s*$/, '').trim();
  const parts = t.split(/[｜|]/).map(s => s.trim()).filter(Boolean);
  let title, rest = [];
  if (parts.length >= 2) {
    title = parts[0]; rest = parts.slice(1);
  } else {
    const cm = t.match(/^([^：:]{1,30})[：:]\s*([\s\S]+)$/);
    if (cm) { title = cm[1].trim(); rest = [cm[2].trim()]; }
    else {
      const m = t.match(/^(.*?)\s*[—–]\s*(.+)$/);
      if (m && m[1].trim().length <= 40) { title = m[1].trim(); rest = [m[2].trim()]; }
      else title = t;
    }
  }
  // 标题字段内若仍带「标题：描述」结构，继续拆开
  const cm2 = title.match(/^([^：:]{1,30})[：:]\s*([\s\S]+)$/);
  if (cm2) { rest.unshift(cm2[2].trim()); title = cm2[1].trim(); }
  const body = [];
  for (const r of rest) body.push(...splitMarkers(r));
  return { title, body };
}

// 文档级备注行（不归入任何条目正文）
const DOC_NOTE_RE = /^\*{0,2}(?:边界盲点提醒|备注|说明|PS)[：:]/;

function parseModels(md) {
  const lines = md.split('\n');
  const isH2 = (l) => /^#{2,4}\s+/.test(l);
  const h2Title = (l) => clean(l.replace(/^#{2,4}\s+/, '')).replace(/\s*（[^）]*）\s*$/, '').replace(/^\d+\s*[\.、]\s*/, '');
  const isGenericH2 = (l) => isH2(l) && GENERIC_H2.test(h2Title(l));
  const isDash = (l) => /^-\s+/.test(l);
  const isNum = (l) => /^\d+\s*[\.、]\s*\S/.test(l);
  const hasH2 = lines.some(l => isH2(l) && !isGenericH2(l));
  const isAnchor = (l) => (hasH2 ? (isH2(l) && !isGenericH2(l)) : (isDash(l) || isNum(l)));

  const items = [];
  let cur = null;
  const push = () => { if (cur) items.push(cur); cur = null; };

  for (const line of lines) {
    if (isAnchor(line)) {
      push();
      if (hasH2) {
        const title = clean(line.replace(/^#{2,4}\s+/, '').replace(/^\d+\s*[\.、]\s*/, ''));
        cur = { title, body: [] };
      } else if (isNum(line)) {
        const rest = clean(line.replace(/^\d+\s*[\.、]\s*/, '').replace(/^[-*]\s+/, ''));
        const cm = rest.match(/^([^：:]{1,30})[：:]\s*([\s\S]+)$/);
        cur = cm ? { title: cm[1].trim(), body: splitMarkers(cm[2].trim()) } : splitInline(rest);
      } else {
        cur = splitInline(line);
      }
    } else if (cur) {
      const t = line.trim();
      if (!t) continue;
      if (/^#{1,4}\s/.test(t)) continue;   // 各级标题行不进正文
      if (/^>/.test(t)) continue;          // 引言/导语
      if (DOC_NOTE_RE.test(t)) continue;   // 文档级备注
      cur.body.push(clean(t.replace(/^[-*+]\s+/, '')));
    }
  }
  push();
  return items.filter(it => it.title && it.title.length <= 60);
}

// ---------- main ----------
let slugs = [];
const titles = {};
try {
  const mod = await import(pathToFileURL(path.join(REPO, 'src/data/books.js')).href);
  for (const b of mod.all) { titles[b.slug] = b.title; slugs.push(b.slug); }
} catch {
  slugs = fs.readdirSync(SRC).filter(d => fs.statSync(path.join(SRC, d)).isDirectory());
}
if (ONLY) slugs = slugs.filter(s => s === ONLY);

const books = {};
const problems = [];
let withModels = 0, totalItems = 0;

for (const slug of slugs) {
  const file = path.join(SRC, slug, 'models.md');
  if (!fs.existsSync(file)) {
    books[slug] = { title: titles[slug] || slug, count: 0, items: [] };
    problems.push(`[skip] ${slug} 无 models.md`);
    continue;
  }
  const items = parseModels(fs.readFileSync(file, 'utf8'));
  withModels++; totalItems += items.length;
  books[slug] = {
    title: titles[slug] || slug,
    count: items.length,
    items: items.map((it, i) => ({ n: i + 1, title: it.title, body: it.body.filter(Boolean) })),
  };
  if (!items.length) problems.push(`[warn] ${slug} 解析出 0 条`);
  for (const it of items) {
    if (!it.body.length) problems.push(`[warn] ${slug}「${it.title}」正文为空`);
    if (it.title.length > 40) problems.push(`[warn] ${slug} 标题偏长(${it.title.length})「${it.title.slice(0, 24)}…」`);
  }
}

console.log(`书籍 ${slugs.length} 本 · 有 models.md ${withModels} · 知识点共 ${totalItems} 条`);
for (const [s, b] of Object.entries(books)) {
  if (b.count) console.log(`  ${b.count.toString().padStart(2)} 条  ${s}  ← ${b.items[0]?.title || ''}`);
}
if (problems.length) { console.log('\n问题清单:'); for (const p of problems) console.log(' ' + p); }

if (!CHECK) {
  const payload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    totalBooks: slugs.length,
    totalItems,
    books,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(`\n✅ 已写出 ${OUT}`);
}
