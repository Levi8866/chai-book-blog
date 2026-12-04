import { all } from '../data/books.js';
import { classify } from '../../scripts/book-categories.mjs';

// 分类以 scripts/book-categories.mjs 为唯一真相；books.js 已带 category 字段时直接用
function catOf(b) {
  if (b.category) return b.category;
  return classify(b.slug, b.title, b.summary).category;
}

export async function GET() {
  const data = all.map(b => ({
    slug: b.slug,
    title: b.title,
    author: b.author || '',
    summary: b.summary || '',
    date: b.date || '',
    cat: catOf(b)
  }));
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}
