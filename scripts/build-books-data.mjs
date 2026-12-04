// 书籍数据生成器：扫描 books/ 目录，健壮提取元信息
// 执行: node scripts/build-books-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { classify } from './book-categories.mjs';

const BOOKS_DIR = path.join(process.env.HOME, '.openclaw/workspace/books');
const OUT = path.join(process.cwd(), 'src/data/books.js');

function extractMeta(md) {
  // 标题：首个 # 行
  const titleMatch = md.split('\n').find(l => l.startsWith('# ')) || '';
  let title = titleMatch.replace(/^#\s+/, '').trim();
  // 作者：多格式（**作者**xxx / - 作者 / > 作者 / 作者：）
  const authorMatch =
    md.match(/\*\*作者\*\*[：:]\s*([^\s|）)\]]+)/) ||
    md.match(/(?:^|\n)\s*[->]\s*作者[：:]\s*([^\n]*)/) ||
    md.match(/作者[：:]\s*([^\n]*)/);
  let author = '';
  if (authorMatch) {
    author = (authorMatch[1] || '').split('（')[0].split('(')[0].trim();
  }
  // 一句话核心：优先抓「一句话核心」标题下的首段，且过滤元数据行
  // 1) 找『一句话核心』标题后的第一段
  const coreBlock = md.match(/一句话核心\s*\n\n?([^\n\-](?:[^\n]*\n?)*?)(?=\n\s*(?:#|##|核心|$))/);
  let summary = '';
  if (coreBlock) {
    summary = coreBlock[1]
      .split(/\n{2,}/)[0]
      .replace(/[#*>`\-]/g, '')
      .trim();
  }
  // 过滤元信息行(作者/出版年/体例/来源/整理/拆解类型等)作为摘要
  summary = summary
    .split(/\n/)
    .filter(l => l.trim() && !/^(作者|出版|体例|来源|整理|拆解类型|日期)[：:]/i.test(l.trim()))
    .join(' ')
    .trim();
  // 若还不行，退回老逻辑
  if (!summary || summary.length < 5 || /^(作者|出版|体例|核心)[：:]/.test(summary) || /(?:教授|退休|开山者|大学)[^。]*$/.test(summary.slice(0,40)) ) {
    const coreMatch2 =
      md.match(/一句话核心[：:]\s*([^\n]+)/) ||
      md.match(/(?:^|\n)\s*[->]\s*(?:一句话核心|核心)[：:]\s*([^\n]+)/) ||
      md.match(/\*{0,2}一句话(?:核心|主旨)\*{0,2}[：:]?\s*\*{0,2}([^\n*]+)/) ||
      md.match(/核心[：:]\s*([^\n]+)/);
    summary = (coreMatch2 ? coreMatch2[1] : '')
      .replace(/^(作者|出版|体例|来源|整理|拆解类型|日期)[：:].*$/gm, '')
      .trim();
  }
  // 保底：取正文第一段非标题/非元信息文字
  if (!summary || summary.length < 4) {
    const firstPara = md.split(/\n{2,}/).find(p => p.trim() && !p.trim().startsWith('#') && !p.trim().startsWith('-') && !p.trim().startsWith('>') && !/^(作者|出版|体例|来源|整理|拆解类型|日期)[：:]/.test(p.trim()));
    if (firstPara) summary = firstPara.replace(/[#>*`]/g, '').trim().slice(0, 60);
  }
  // 兜底：若摘要仍是裸小节标签/过短，取「一句话核心」后首条引用或正文行
  if (!summary || summary.length < 8 || /^(一句话核心|元信息|核心框架|简介|概要|总结)[：:]?$/.test(summary)) {
    const qm = md.match(/一句话核心[\s\S]{0,20}?\n\s*(?:>\s*)?["“]?([^\n">]+)/);
    if (qm && qm[1].trim().length > 8) summary = qm[1].trim().slice(0, 90);
  }
  // P0-2 TL;DR 清洗：去元数据开头、截断过长、保证句末标点
  summary = (summary || '')
    .replace(/^(?:一句话核心\s*[：:]?|作者\s*[：:][^，。；\n]*[，。；]?|书名\s*[：:][^，。；\n]*[，。；]?)/, '')
    .trim();
  if (summary.length > 110) {
    const cut = summary.slice(0, 105);
    const lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
    summary = lastStop > 30 ? cut.slice(0, lastStop + 1) : cut + '。';
  }
  if (summary && !/[。！？…」]$/.test(summary)) summary += '。';
  // P2-4 DESC 兜底：摘要过短（<40字）时从正文首段补足到 40–160 区间
  if (summary.length < 40) {
    const para = md.split(/\n{2,}/).find(p => p.trim() && !p.trim().startsWith('#') && !p.trim().startsWith('>') && !p.trim().startsWith('-') && !/^[^：:]{1,12}[：:]/.test(p.trim().slice(0,14)));
    if (para) {
      const plain = para.replace(/[#*>`\-]/g, '').replace(/\s+/g, ' ').trim();
      const merged = (summary + plain).slice(0, 120);
      const stop = Math.max(merged.lastIndexOf('。'), merged.lastIndexOf('！'), merged.lastIndexOf('？'));
      summary = stop > 45 ? merged.slice(0, stop + 1) : merged + '。';
    }
  }
  return { title, author, summary };
}

const results = [];
if (fs.existsSync(BOOKS_DIR)) {
  for (const slug of fs.readdirSync(BOOKS_DIR)) {
    const dir = path.join(BOOKS_DIR, slug);
    if (!fs.statSync(dir).isDirectory()) continue;
    // 优先读取来源文件列表
    const files = fs.readdirSync(dir);
    // 找不到就跳过
    let mdPath = null;
    // 优先 formatted（通常含最完整 meta）
    mdPath = files.find(f => f.endsWith('formatted.md'));
    // 其次深拆全文 book.md（2026-12-01：LIGHT 兜底版不得顶替深拆正文）
    if (!mdPath) mdPath = files.find(f => f === 'book.md');
    // 再其次 LIGHT_notes
    if (!mdPath) mdPath = files.find(f => f === 'LIGHT_notes.md');
    // 再其次任意主 md
    if (!mdPath) mdPath = files.find(f => f.endsWith('.md') && f !== 'models.md' && f !== 'LIGHT_notes.md');
    if (!mdPath) continue;

    const raw = fs.readFileSync(path.join(dir, mdPath), 'utf-8');
    const fm = raw.match(/^---\n([\s\S]*?)\n---/);
    const fmBody = fm ? fm[1] : '';
    const fmTitle = (fmBody.match(/\btitle:\s*["']?([^"'\n]+)["']?/) || [])[1];
    const fmAuthor = (fmBody.match(/\bauthor:\s*["']?([^"'\n]+)["']?/) || [])[1];
    const md = raw.replace(/^---\n[\s\S]*?\n---\n/, '');
    let { title, author, summary } = extractMeta(md);
    if ((!title || title === 'null') && fmTitle) title = fmTitle.trim();
    if ((!author || author === 'null' || author === '?') && fmAuthor) author = fmAuthor.trim();
    if (!title || title === 'null') continue;
    // P2-4 标题归一化：去 LIGHT_notes 前缀、英文名括注、体例词、日期尾巴（只影响展示与 meta，源文件不动）
    title = title
      .replace(/^LIGHT\\_?notes\s*[—-]\s*/i, '')
      .replace(/\s*[（(][A-Za-z][^）)]*[）)]\s*/g, ' ')
      .replace(/\s*[—-]\s*\d{4}-\d{2}-\d{2}.*$/,'')
      .replace(/\s*(?:拆解笔记|拆书笔记|深拆笔记|轻拆笔记|结构化拆解笔记|轻拆|深拆|全文深拆)\s*$/,'')
      .replace(/\\_/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    // 标题归一化：缺《》书名号的自动补上（如「竞争战略：拆出…」→《竞争战略》：…）
    if (!title.includes('《')) {
      const m = title.match(/^([^：:·—-]{1,30})/);
      if (m) title = title.replace(m[1], `《${m[1]}》`);
    }
    if (!title.includes('《')) continue;
    results.push({
      slug,
      title,
      author,
      summary,
      date: fs.statSync(dir).mtime.toISOString().slice(0, 10),
      category: classify(slug, title, summary).category
    });
  }
}

// 去重（按 slug）
const seen = new Set();
const uniq = results.filter(r => (seen.has(r.slug) ? false : (seen.add(r.slug), true)));

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `export const all = ${JSON.stringify(uniq, null, 2)};\n`);
console.log(`已生成 ${uniq.length} 本书数据 -> ${OUT}`);

// 分类覆盖检查：走兜底（未登记进 CATEGORY_MAP）的书列出来，提醒补表
const fallback = uniq.filter(b => classify(b.slug, b.title, b.summary).source === 'default');
if (fallback.length) {
  console.log(`\n⚠️ ${fallback.length} 本书未登记分类，暂落「通识」，建议补进 scripts/book-categories.mjs：`);
  fallback.forEach(b => console.log(`   - ${b.slug} | ${b.title}`));
} else {
  console.log(`\n✅ 分类全命中（${uniq.length} 本，无兜底）`);
}
const dist = {};
uniq.forEach(b => { dist[b.category] = (dist[b.category] || 0) + 1; });
console.log('分类分布: ' + Object.entries(dist).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
uniq.forEach(b => console.log(` - ${b.title} | 作者:${b.author||'?'} | 核心:${(b.summary||'').slice(0,30)}`));
