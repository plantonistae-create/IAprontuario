'use strict';
/* Contraste WCAG AA (4.5:1) da interface de homologação (roteiro e Radar Studio) nos temas claro e escuro. Sintético, local. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { server } = require('../homologacao/servidor.cjs');
const audit=()=>{
const parse=s=>{const m=s.match(/rgba?\(([^)]+)\)/);if(!m)return null;const a=m[1].split(/[ ,\/]+/).map(Number);return {r:a[0],g:a[1],b:a[2],a:a.length>3?a[3]:1}};
const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b)};
const bgOf=el=>{let layers=[];for(let e=el;e;e=e.parentElement){const c=parse(getComputedStyle(e).backgroundColor);if(c&&c.a>0){layers.push(c);if(c.a>=1)break}}
 let base={r:255,g:255,b:255,a:1};if(!layers.length||layers[layers.length-1].a<1)layers.push(base);
 let out=layers.pop();while(layers.length){const t=layers.pop();out={r:t.r*t.a+out.r*(1-t.a),g:t.g*t.a+out.g*(1-t.a),b:t.b*t.a+out.b*(1-t.a),a:1}}return out};
const res=[];const seen=new Set();
for(const el of document.querySelectorAll(location.pathname==='/studio'?'#hmlStudio *':'body *')){
 if(!el.childNodes||![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
 const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||el.offsetParent===null&&cs.position!=='fixed')continue;
 const fg=parse(cs.color),bg=bgOf(el);if(!fg)continue;
 const L1=lum(fg),L2=lum(bg),r=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
 const big=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&+cs.fontWeight>=700);
 if(r<(big?3:4.5)){const k=el.tagName+'.'+el.className+'|'+cs.color+'|'+cs.backgroundColor;if(!seen.has(k)){seen.add(k);res.push({t:el.tagName,c:String(el.className).slice(0,30),txt:el.textContent.trim().slice(0,30),r:+r.toFixed(2),fg:cs.color,bg:`rgb(${bg.r|0},${bg.g|0},${bg.b|0})`})}}
}
return res};

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const falhas = [];
  try {
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 1100, height: 900 } });
      const page = await ctx.newPage();
      for (const u of ['/', '/studio']) {
        await page.goto(base + u); await page.waitForTimeout(1200);
        const tabs = u === '/studio' ? ['Catálogo', 'Editor da trilha', 'Simulador', 'Versões e publicação', 'Fila de decisões médicas', 'Referências e conflitos'] : [''];
        for (const tab of tabs) {
          if (tab) { const b = page.locator('.rs-tab', { hasText: tab }); if (await b.count()) { await b.first().click(); await page.waitForTimeout(250); } }
          const r = await page.evaluate(audit);
          if (r.length) falhas.push({ scheme, u, tab, r });
        }
      }
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  assert.deepEqual(falhas, [], 'contraste insuficiente: ' + JSON.stringify(falhas).slice(0, 800));
  console.log('homologacao contrast e2e: OK (claro e escuro, roteiro e Studio)');
})().catch(e => { console.error(e); process.exit(1); });
