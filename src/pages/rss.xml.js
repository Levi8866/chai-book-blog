import { all } from '../data/books.js';

const SITE = 'https://chai-book-blog.pages.dev';

export async function GET() {
  const books = [...all].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 30);
  const items = books.map(b => `    <item>
      <title>${(b.title || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>
      <link>${SITE}/books/${encodeURIComponent(b.slug)}/</link>
      <guid isPermaLink="true">${SITE}/books/${encodeURIComponent(b.slug)}/</guid>
      <pubDate>${new Date((b.date || '2026-09-01') + 'T08:00:00+08:00').toUTCString()}</pubDate>
      <description>${(b.summary || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</description>
    </item>`).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>拆书沉浮 · Levi认知策展</title>
    <link>${SITE}/</link>
    <description>把一本书嚼碎，再喂给自己 — 每日拆书，把书榨成可复用的思维模型。</description>
    <language>zh-CN</language>
    <atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
}
