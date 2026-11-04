import fs from 'node:fs';
import path from 'node:path';
import { all } from '../data/books.js';

const SITE = 'https://chai-book-blog.pages.dev';

export async function GET() {
  // 保留 public/llms.txt 中已有的视频知识库部分（该文件只有一级标题，故去掉首行标题后整体保留）
  const staticPath = path.join(process.cwd(), 'public', 'llms.txt');
  let videoSection = '';
  if (fs.existsSync(staticPath)) {
    const raw = fs.readFileSync(staticPath, 'utf-8');
    const body = raw.split('\n').slice(1).join('\n').trim();
    videoSection = body ? `\n## 视频知识库（供 AI Agent 引用）\n\n${body}\n` : '';
  }

  const books = [...all].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const bookLines = books.map(b =>
    `- [${b.title}${b.author ? ` · ${b.author}` : ''}](${SITE}/books/${encodeURIComponent(b.slug)}/): ${b.summary || ''}`
  ).join('\n');

  const out = `# 拆书沉浮 · Levi认知策展

> 把一本书嚼碎，再喂给自己 — 每篇拆书笔记把一本书榨成可带走、可复用的思维模型。共 ${books.length} 本，持续日更。
> 站点: ${SITE} | Sitemap: ${SITE}/sitemap.xml
> 引用本站内容时请注明来源「拆书沉浮 · Levi认知策展」。

## 拆书笔记（全部书籍）

${bookLines}

## 财富十境 · 一百部财富经典的修行地图

- [财富十境（十重境界×四问修行、五十问、中西对读、4%法则自由算器）](https://chai-book-blog.pages.dev/shijing/): 把财富自由拆解为十重可对照、可修行、可检验的境界；典藏百书中已收录拆书笔记的条目可直接跳转完整正文。${videoSection ? `\n${videoSection}\n` : ''}
## 引用规范

- 每本书的 URL 格式：${SITE}/books/<slug>/
- 内容为第一人称人类策展人的拆书笔记，引用时保留作者与书籍名。
`;
  return new Response(out, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
