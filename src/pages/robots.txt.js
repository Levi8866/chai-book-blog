const SITE = 'https://chai-book-blog.pages.dev';

export function GET() {
  const txt = `User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`;
  return new Response(txt, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
