import { all } from '../data/books.js';
function catOf(b){
  const t = (b.title||'') + (b.summary||'') + (b.author||'');
  const has = (...kws) => kws.some(k => t.includes(k));
  if (has('钱','财富','投资','战略','竞争','纳瓦尔','商业','创业','增长')) return '财富商业';
  if (has('习惯','自控','刻意练习','原子')) return '效率习惯';
  if (has('心理','勇气','心流','情绪','幸福','被讨厌')) return '心理';
  if (has('思维','思考','认知','黑天鹅','反脆弱','清醒','逻辑','决策','怪诞')) return '认知思维';
  if (has('哲学','沉思','禅','生命','活出','冥想')) return '哲学人生';
  if (has('健康','睡眠','衰老','长寿')) return '健康';
  if (has('历史','人类','简史','文明','科学','纪录片')) return '历史科学';
  return '通识';
}
export async function GET() {
  const data = all.map(b => ({
    slug: b.slug, title: b.title, author: b.author || '', summary: b.summary || '', date: b.date || '',
    cat: catOf(b)
  }));
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
