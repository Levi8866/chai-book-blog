// 构建时把 ```chart 代码块渲染为品牌风格内联 SVG（零依赖、零运行时JS）
// 语法（YAML-ish，手写解析，避免引依赖）：
// ```chart
// type: bar | timeline | flow
// title: 标题
// bar: 标签=数值, 标签=数值, ...        (bar 用)
// steps: 步骤1 > 步骤2 > 步骤3          (flow/timeline 用)
// ```
const C = { bg:'#1c1915', ink:'#e8e2d5', ink2:'#c5bba7', muted:'#8f8574', line:'#383126', accent:'#d9a441', accentDim:'#8a6a2e' };
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function barChart(cfg){
  const items = (cfg.bar||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean).map(s=>{
    const i = s.lastIndexOf('=');
    return [s.slice(0,i).trim(), parseFloat(s.slice(i+1))];
  }).filter(x=>!isNaN(x[1]));
  if (!items.length) return null;
  const W=640, padL=110, padR=20, padT=40, rowH=44, H=padT+items.length*rowH+16;
  const max = Math.max(...items.map(x=>x[1]));
  let rows='';
  items.forEach(([label,val],i)=>{
    const y = padT+i*rowH;
    const w = Math.max(4,(W-padL-padR)*val/max);
    rows += `<text x="${padL-10}" y="${y+18}" text-anchor="end" font-size="13" fill="${C.ink2}">${esc(label)}</text>`
      + `<rect x="${padL}" y="${y+4}" width="${w}" height="22" rx="5" fill="${C.accent}" opacity="${0.55+0.45*(val/max)}"/>`
      + `<text x="${padL+w+8}" y="${y+20}" font-size="13" fill="${C.ink}">${esc(val)}</text>`;
  });
  return svgWrap(W,H,`
    ${cfg.title?`<text x="${padL-90}" y="22" font-size="14" fill="${C.accent}" font-weight="600">${esc(cfg.title)}</text>`:''}
    <line x1="${padL}" y1="${padT-8}" x2="${padL}" y2="${H-12}" stroke="${C.line}"/>${rows}`);
}

function flowChart(cfg){
  const steps = (cfg.steps||'').split('>').map(s=>s.trim()).filter(Boolean);
  if (steps.length<2) return null;
  const W=640, n=steps.length, boxW=Math.min(150,(W-40-(n-1)*34)/n), boxH=46, H=110;
  const gap=(W-40-n*boxW)/(n-1);
  let g='';
  steps.forEach((s,i)=>{
    const x=20+i*(boxW+gap), y=34;
    g += `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="10" fill="${C.bg}" stroke="${i===n-1?C.accent:C.line}" stroke-width="${i===n-1?1.5:1}"/>`
      + `<text x="${x+boxW/2}" y="${y+boxH/2+4.5}" text-anchor="middle" font-size="${boxW/n>110?12.5:11.5}" fill="${C.ink}">${esc(s.length>9?s.slice(0,8)+'…':s)}</text>`;
    if (i<n-1) g += `<path d="M ${x+boxW+6} ${y+boxH/2} L ${x+boxW+gap-6} ${y+boxH/2}" stroke="${C.accentDim}" marker-end="url(#arr)"/>`;
  });
  return svgWrap(W,H,`${cfg.title?`<text x="20" y="20" font-size="14" fill="${C.accent}" font-weight="600">${esc(cfg.title)}</text>`:''}${g}`,
    `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${C.accentDim}"/></marker></defs>`);
}

function svgWrap(W,H,inner,defs=''){
  return `<figure class="chart-fig"><svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" style="width:100%;height:auto" preserveAspectRatio="xMidYMid meet">${defs}<rect width="${W}" height="${H}" rx="10" fill="${C.bg}" stroke="${C.line}"/>${inner}</svg></figure>`;
}

export function renderChartBlocks(html){
  // shiki 把未知语言渲染为 data-language="plaintext"，按内容特征识别 chart 块
  return html.replace(/<pre[^>]*data-language="plaintext"[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/g, (full,body)=>{
    const text = body.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"');
    if (!/^\s*(type\s*:\s*(bar|flow|timeline))/m.test(text)) return full;
    const cfg = {};
    text.split(/\n+/).forEach(line=>{
      const m = line.match(/^\s*(\w+)\s*:\s*(.+)$/);
      if (m) cfg[m[1]] = m[2].trim();
    });
    let svg = null;
    try { svg = cfg.type==='flow'||cfg.type==='timeline' ? flowChart(cfg) : barChart(cfg); } catch(e){ svg=null; }
    return svg || full;
  });
}
