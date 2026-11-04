import { all } from '../data/books.js';

const SITE = 'https://chai-book-blog.pages.dev';

export async function GET() {
  const pages = [
    { loc: `${SITE}/`, lastmod: new Date().toISOString().slice(0, 10), priority: '1.0' },
    { loc: `${SITE}/shijing/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.9' },
    { loc: `${SITE}/bowuguan/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.9' },
    { loc: `${SITE}/about/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.6' },
    { loc: `${SITE}/c/money/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.7' },
    { loc: `${SITE}/c/decisions/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.7' },
    { loc: `${SITE}/c/business/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.7' },
    { loc: `${SITE}/c/self/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.7' },
    { loc: `${SITE}/c/humanities/`, lastmod: new Date().toISOString().slice(0, 10), priority: '0.7' },
    ...[...all]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .map(b => ({
        loc: `${SITE}/books/${encodeURIComponent(b.slug)}/`,
        lastmod: b.date || '2026-09-01',
        priority: '0.8',
      })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(p => `  <url>
    <loc>${p.loc}</loc>
    <lastmod>${p.lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${p.priority}</priority>
  </url>`).join('\n')}
</urlset>`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
