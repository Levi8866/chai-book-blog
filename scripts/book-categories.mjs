// 书籍分类映射（2026-11-17 新增，替代首页前端的关键词瞎猜）
//
// 背景：原先 index.astro 用 catOf() 在浏览器里按几个关键词猜分类，
// 122 本里 34 本落进「通识」兜底，明显错归（《证券分析》《股市长线法宝》
// 被归通识、《系统之美》《学会提问》也没进认知思维）。
//
// 本文件是唯一分类真相：slug → 分类。由 build-books-data.mjs 写进 books.js 的
// category 字段，页面只读不算。
//
// 改分类：直接改这张表，重跑 node scripts/build-books-data.mjs 即可。
// 新增书若不在表里，会按 FALLBACK_RULES 关键词兜底，并在构建日志里列出来，
// 提醒补进表里。

export const CATEGORY_ORDER = [
  '财富商业',
  '认知思维',
  '心理',
  '效率习惯',
  '哲学人生',
  '历史科学',
  '健康',
  '通识',
];

// slug → 分类
export const CATEGORY_MAP = {
  'cong-ming-de-tou-zi-zhe': '财富商业',
  'zheng-quan-fen-xi': '财富商业',
  'gu-shi-chang-xian-fa-bao': '财富商业',
  'zen-yang-xuan-ze-cheng-chang-gu': '财富商业',
  'bi-de-lin-qi-de-cheng-gong-tou-zi': '财富商业',
  'gu-piao-zuo-shou-hui-yi-lu': '财富商业',
  'man-bu-hua-er-jie': '财富商业',
  'tou-zi-zhong-zui-jian-dan-de-shi': '财富商业',
  'tou-zi-zui-zhong-yao-de-shi': '财富商业',
  'zhi-shu-ji-jin-tou-zi-zhi-nan': '财富商业',
  'yi-ben-shu-du-dong-cai-bao': '财富商业',
  'tu-jie-k-xian-tu': '财富商业',
  'zi-chan-pei-zhi-de-yi-shu': '财富商业',
  'gu-quan-feng-tou-zhui-zhang': '财富商业',
  'zhou-qi': '财富商业',
  'na-wa-er-bao-dian': '财富商业',
  'jin-qian-xin-li-xue': '财富商业',
  'fu-ba-ba-qiong-ba-ba': '财富商业',
  'babilon-zui-fu-you-de-ren': '财富商业',
  'xiao-gou-qian-qian': '财富商业',
  'weishmecunbuqiaqian': '财富商业',
  'pin-qiong-de-ben-zhi': '财富商业',
  'poor-charlies-almanack': '财富商业',
  'jing-yi-chuang-ye': '财富商业',
  'zero-to-one': '财富商业',
  'zhong-lai-rework': '财富商业',
  'good-strategy-bad-strategy': '财富商业',
  'jing-zheng-zhan-lve': '财富商业',
  'ding-wei': '财富商业',
  'good-to-great': '财富商业',
  'ge-lu-fu-gei-jing-li-ren-de-di-yi-ke': '财富商业',
  'ziben-lun': '财富商业',
  'guo-fu-lun': '财富商业',
  'zhengzhi-jingjixue-fushui': '财富商业',
  'jin-zi-ta-yuan-li': '财富商业',
  'yi-sheng-de-lu-cheng': '财富商业',
  'zhi-shen-shi-nei': '财富商业',
  'li-xing-le-guan-pai': '财富商业',
  'hei-ke-yu-hua-jia': '财富商业',
  'yi-ji-wang': '财富商业',
  '原则': '财富商业',
  'antifragile': '认知思维',
  'black-swan': '认知思维',
  'fei-dui-cheng-feng-xian': '认知思维',
  'sui-ji-man-bu-de-sha-gua': '认知思维',
  'xi-tong-zhi-mei': '认知思维',
  'xue-hui-ti-wen': '认知思维',
  'chao-yue-zhi-shang': '认知思维',
  'checklist-manifesto': '认知思维',
  'cheng-zhang-de-bian-jie': '认知思维',
  'why-greatness-cannot-be-planned': '认知思维',
  'the-beginning-of-infinity': '认知思维',
  'out-of-control': '认知思维',
  'qing-xing-si-kao-de-yi-shu': '认知思维',
  'ru-he-yue-du-yi-ben-shu': '认知思维',
  'ren-you-ren-de-yong-chu': '认知思维',
  'li-jie-mei-jie': '认知思维',
  'xuan-chuan': '认知思维',
  'yu-le-zhi-si': '认知思维',
  'jiang-hu-cong-tan': '认知思维',
  'gui-gu-zi': '认知思维',
  'jun-zhu-lun': '认知思维',
  'bai-jing': '认知思维',
  'dui-du': '认知思维',
  'superforecasting': '认知思维',
  'zao-sheng-noise': '认知思维',
  'wei-shen-me': '认知思维',
  'shi-shi-factfulness': '认知思维',
  'zhi-jue-beng': '认知思维',
  'the-society-of-mind': '认知思维',
  'qian-nao-zhi-neng': '认知思维',
  'ge-de-er-ai-she-er-ba-he': '认知思维',
  'finite-and-infinite-games': '认知思维',
  'dong-jian': '认知思维',
  'di-ka-er-de-cuo-wu': '认知思维',
  'di-yi-zhe-xue-chen-si-ji': '认知思维',
  'gui-mo': '认知思维',
  'zhong-sheng-cheng-zhang': '认知思维',
  'design-of-everyday-things': '认知思维',
  'nudge': '认知思维',
  'thinking-fast-and-slow': '认知思维',
  'baokuan-7dian': '认知思维',
  'quan-li-ze': '认知思维',
  'xiao-ren-yan-jiu': '认知思维',
  'zhangli-meixue': '认知思维',
  'mao-ze-dong-xuan-ji': '认知思维',
  'guo jia': '认知思维',
  'bei-tao-yan-de-yong-qi': '心理',
  'fei-bao-li-gou-tong': '心理',
  'shao-you-ren-zou-de-lu': '心理',
  'zi-du': '心理',
  'tan-lan-de-duo-ba-an': '心理',
  'wu-he-zhi-zhong': '心理',
  'xiang-yu-qi-xiang-ren': '心理',
  'xinliu-optimum-experience': '心理',
  'yingxiangli': '心理',
  'huo-chu-sheng-ming-de-yi-yi': '心理',
  'guaidan-xingweixue': '心理',
  'zhui-feng-zhe': '心理',
  '自控力': '心理',
  'zi-si-de-ji-yin': '心理',
  'waking-up': '心理',
  'qian-mian-ying-xiong': '心理',
  'atomic-habits': '效率习惯',
  'ke-yi-lian-xi': '效率习惯',
  'zhuo-you-cheng-xiao-de-guan-li-zhe': '效率习惯',
  'qu-dong-li': '效率习惯',
  'shen-du-gong-zuo': '效率习惯',
  'chen-si-lu': '哲学人生',
  'zen-and-the-art-of-motorcycle-maintenance': '哲学人生',
  'lun-mei-guo-de-min-zhu': '哲学人生',
  'ren-sheng-de-zhi-hui': '哲学人生',
  'mei-de-li-cheng': '哲学人生',
  '48-bu-ji-lu-pian': '历史科学',
  'shi-jian-de-zhi-xu': '历史科学',
  'ren-lei-jian-shi': '历史科学',
  'homo-deus': '历史科学',
  'qiang-pao-bing-jun-yu-gang-tie': '历史科学',
  'ke-xue-ge-ming-de-jie-gou': '历史科学',
  'dang-xia-de-qi-meng': '历史科学',
  'xin-xi-jian-shi': '历史科学',
  'wei-na-xi': '历史科学',
  'weinaxi-de-jin-rong-pi-ping': '财富商业',
  'wei-shen-me-wo-men-hui-shuai-lao': '健康',
};

// 未知 slug 的兜底规则（只在没登记进 CATEGORY_MAP 时用）
const FALLBACK_RULES = [
  [/证券|股票|股|投资|基金|估值|财报|债券|复利|财富|富爸爸|纳瓦尔|商业|创业|公司|经营|管理|战略|竞争|垄断|经济|税|货币|资本|广告主|定价/i, '财富商业'],
  [/认知|思维|思考|逻辑|决策|判断|批判|提问|系统|反脆弱|黑天鹅|不确定|概率|风险|模型|框架|信息|媒介|传播|宣传|心智/i, '认知思维'],
  [/心理|情绪|焦虑|幸福|勇气|自我|人格|创伤|依恋|爱|孤独|关系|沟通|冲突|创伤|多巴胺/i, '心理'],
  [/习惯|效率|时间|专注|精要|刻意|练习|清单|拖延|生产力|管理自己/i, '效率习惯'],
  [/哲学|禅|生命|意义|沉思|道德|伦理|自由|存在|智慧|自渡|人生/i, '哲学人生'],
  [/历史|人类|文明|科学|纪录片|演化|进化|起源|秩序|宇宙|物理|生物/i, '历史科学'],
  [/健康|睡眠|衰老|长寿|饮食|运动|身体|疾病|医疗/i, '健康'],
];

/**
 * 给一本书定分类。
 * @param {string} slug
 * @param {string} title
 * @param {string} summary
 * @returns {{category: string, source: 'map'|'rule'|'default'}}
 */
export function classify(slug, title = '', summary = '') {
  const key = String(slug || '').trim();
  if (CATEGORY_MAP[key]) return { category: CATEGORY_MAP[key], source: 'map' };

  const text = `${title} ${summary}`;
  for (const [re, cat] of FALLBACK_RULES) {
    if (re.test(text)) return { category: cat, source: 'rule' };
  }
  return { category: '通识', source: 'default' };
}
