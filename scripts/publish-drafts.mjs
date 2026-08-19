#!/usr/bin/env node
// 拆书发布工作流：从拆书产物生成多平台草稿
// 用法: node scripts/publish-drafts.mjs <book-slug>
// 输出: dist/publish/<slug>/<平台>.md 草稿文件
import fs from 'node:fs';
import path from 'node:path';

const BOOKS_DIR = path.join(process.env.HOME, '.openclaw/workspace/books');
const OUT_BASE = path.join(process.cwd(), 'dist/publish');
const platforms = ['wechat', 'zhihu', 'toutiao', 'xhs'];

// ---- 元信息清理：去掉「- 作者/主题/出版」等元数据行和顶部 frontmatter ----
function cleanMeta(input) {
  const metaKw = /^(书名|作者|出版|主题|日期|方式|类型|体例|来源|拆解|整理|分类|标签|ISBN|定位)/;
  let lines = input.split('\n');
  let started = false; const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!started && i === 0 && l.trim() === '---') {
      let end = -1;
      for (let j = i + 1; j < lines.length; j++) { if (lines[j].trim() === '---') { end = j; break; } }
      if (end > -1) { i = end; started = true; continue; }
    }
    started = true; out.push(l);
  }
  const filtered = out.filter(l => {
    const t = l.trim(); if (!t) return true;
    if (/^[-*]\s+(?:\*{1,2})?(?:书名|作者|出版|主题|日期|方式|类型|体例|来源|拆解|整理|分类|标签|ISBN|定位)\s*[：:]/.test(t)) return false;
    if (/^>\s+/.test(t)) return !metaKw.test(t.replace(/^>\s+/, '').replace(/^\*{1,2}/, ''));
    if (/^(?:书名|作者|出版|主题|日期|体例|来源|拆解类型|整理方式)\s*[：:]/.test(t)) return false;
    return true;
  });
  return filtered.join('\n').replace(/^\s*---\s*\n+/, '').trim();
}

// ---- 提取书名标题：去双层书名号、尾部括号和「拆书笔记」后缀 ----
function extractTitle(md) {
  const titleLine = (md.split('\n').find(l => /^#\s/.test(l)) || '').replace(/^#\s+/, '').trim();
  const inside = (titleLine.match(/《([^》]+)》/) || [])[1] || titleLine;
  return inside
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s*（[^）]*）\s*$/, '')
    .replace(/(拆书笔记|轻拆笔记|拆书|轻拆)\s*$/, '')
    .trim() || '这本书';
}

// ---- 生成 ----------
function buildDraft(title, bodyMd, ptype) {
  const header = {
    'wechat': `> 本文为《${title}》拆书笔记（公众号版）\n> 原创 · Levi\n\n`,
    'zhihu': `# 关于《${title}》，这几点值得细读\n\n（本文由拆书笔记改编）\n\n`,
    'toutiao': `# 《${title}》拆书：把书装进脑子\n\n`,
  }[ptype];
  if (ptype === 'xhs') {
    // 小红书：短平快风格，提取「**调用**」/「**边界**」后的关键句 + 首段核心句，剔除标题/分隔线/列表符号
    const rawBullets = bodyMd.match(/\*{2}(?:调用|边界|核心|原则|要点)\*{2}[：:]?\s*([^\n]+)/g) || [];
    const bullets = rawBullets
      .map(s => s.replace(/^\*+\s*/, '').replace(/\*{2}/g, '').replace(/^[：:]\s*/, '').trim())
      .filter(Boolean).slice(0, 4)
      .map(s => s.length > 46 ? s.slice(0, 46) + '…' : s);
    const coreLine = (bodyMd.match(/一句话核心[：:]\s*([^\n]+)/) || [])[1]
      || (bodyMd.match(/^>\s*一句话核心[：:]\s*([^\n]+)/m) || [])[1]
      || '';
    const parts = [`📚《${title}》| 3分钟读懂精髓\n`];
    if (coreLine) parts.push(`💡 ${coreLine.trim()}\n`);
    if (bullets.length) parts.push('✅ 最该带走的说：\n' + bullets.map(b => `• ${b}`).join('\n') + '\n');
    parts.push('—\n\n（完整版见公众号/知乎同名账号）\n\n#拆书 #读书笔记 #认知升级 #思维模型 #好书推荐 #利维认知策展');
    return parts.join('\n');
  }
  return header + bodyMd;
}

function generateOne(slug) {
  const dir = path.join(BOOKS_DIR, slug);
  if (!fs.existsSync(dir)) { console.error(`✗ 目录不存在: ${dir}`); return false; }
  const files = fs.readdirSync(dir);
  const srcFile = files.find(f => f.endsWith('formatted.md'))
    || files.find(f => f === 'LIGHT_notes.md')
    || files.find(f => f.endsWith('.md') && f !== 'models.md');
  if (!srcFile) { console.error(`✗ 未找到可发布文件: ${slug}`); return false; }
  const md = fs.readFileSync(path.join(dir, srcFile), 'utf-8');
  const title = extractTitle(md);
  const body = cleanMeta(md).split('\n').filter(l => !/^#\s/.test(l)).join('\n').trim();
  const outDir = path.join(OUT_BASE, slug);
  fs.mkdirSync(outDir, { recursive: true });
  for (const p of platforms) {
    const content = buildDraft(title, body, p);
    fs.writeFileSync(path.join(outDir, `${p}.md`), content);
    console.log(`✓ ${slug}/${p}.md (${(content.length/1024).toFixed(1)}KB)`);
  }
  console.log(`《${title}》 -> dist/publish/${slug}/`);
  return true;
}

const arg = process.argv[2];
if (arg === '--all' || arg === '--recent') {
  let slugs = fs.readdirSync(BOOKS_DIR).filter(d => fs.statSync(path.join(BOOKS_DIR,d)).isDirectory());
  if (arg === '--recent') {
    slugs = slugs
      .map(d => ({ d, t: fs.statSync(path.join(BOOKS_DIR,d)).mtimeMs }))
      .sort((a,b) => b.t - a.t).slice(0, 3).map(x => x.d);
  }
  console.log(`生成 ${arg} 草稿，共 ${slugs.length} 本...`);
  slugs.forEach(generateOne);
} else if (!arg) {
  console.error('用法: node scripts/publish-drafts.mjs <book-slug> | --all | --recent');
  process.exit(1);
} else {
  generateOne(arg);
}
