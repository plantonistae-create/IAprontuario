import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoFinanceData, demoPhysicians } from './demo-data.mjs';

const require = createRequire(import.meta.url);
const { chromium, webkit, devices } = require(process.env.NEXA_PLAYWRIGHT || 'playwright');
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = resolve(process.argv[2] || '../evidence/browser');
const only = process.argv[3];
mkdirSync(output, { recursive:true });
const origin = 'http://127.0.0.1:41853';
const assetTypes = {js:'text/javascript',mjs:'text/javascript',css:'text/css',html:'text/html',png:'image/png',
  webmanifest:'application/manifest+json',svg:'image/svg+xml',ico:'image/x-icon',woff2:'font/woff2'};
const baseFixture = readFileSync(resolve(root,'tests/browser-fixture.js'),'utf8');
const matcher = "if(url.includes('.supabase.co')){";
assert.ok(baseFixture.includes(matcher));
const fixture = baseFixture.replace(matcher,
  "if(url.includes('synthetic-efficiency.supabase.co/functions/v1/efficiency-costs'))return nativeFetch(location.origin+new URL(url).pathname+new URL(url).search,init);"+matcher);
const html = readFileSync(resolve(root,'index.html'),'utf8')
  .replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'')
  .replace(/const SUPABASE_URL\s*=\s*(['"])[^\n]*?\1/u, 'const SUPABASE_URL="https://synthetic-efficiency.supabase.co"')
  .replace(/const SUPABASE_ANON_KEY\s*=\s*(['"])[^\n]*?\1/u, 'const SUPABASE_ANON_KEY="synthetic-publishable-key"')
  .replace('<head>', '<head><script>' + fixture + '</script>');
assert.ok(html.includes('const SUPABASE_ANON_KEY="synthetic-publishable-key"'));

const profiles = [
  ['chromium-desktop',chromium,{viewport:{width:1440,height:1000}}],
  ['chromium-mobile',chromium,devices['Pixel 7']],
  ['webkit-desktop',webkit,{viewport:{width:1440,height:1000}}],
  ['webkit-mobile',webkit,devices['iPhone 13']],
];
const openAs = async (page, isAdmin) => {
  await page.evaluate(async admin => {
    window.__qa.capabilities = {
      access_status:'active',clinical_access:true,is_admin:admin,is_reviewer:true,
      display_name:admin?'Administrador sintético':'Revisor sintético',
    };
    await window.nexaAuditFunctionalGuard18916.refreshCapabilities();
    window.nexaOpenProfessionalAuditExact();
  }, isAdmin);
  await page.waitForFunction(() => document.getElementById('nexaAuditExact')?.classList.contains('open'));
};
let failure = false;
for (const [name, engine, {defaultBrowserType:_ignored,...options}] of profiles) {
  if (only && name !== only) continue;
  const browser = await engine.launch({headless:true,...(name.startsWith('chromium')?
    {chromiumSandbox:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']}: {})});
  const context = await browser.newContext({ ...options,acceptDownloads:true,serviceWorkers:'block' });
  const evidence = { scenario:name,engine:browser.version(),synthetic:true,requests:[],externalBlocked:[],status:'FAIL' };
  let screenshotStage;
  try {
    let data = demoFinanceData();
    let view = 'regular';
    const screenshot = async (page, part) => {
      const heading = page.locator('#nexaEfficiencyPanel').getByRole('heading',{name:part,exact:true}).first();
      if (part !== 'Custos e Consumo') await heading.scrollIntoViewIfNeeded();
      await page.screenshot({ path:resolve(output,name+'-'+(screenshotStage++)+'.png'),animations:'disabled' });
    };
    const allowed = request => request.headers()['authorization'] === 'Bearer synthetic-token' &&
      request.headers().apikey === 'synthetic-publishable-key';
    await context.routeWebSocket('**/*',socket=>{evidence.externalBlocked.push('websocket');socket.close();});
    await context.route('**/*',async route=>{
      const request=route.request(), url=new URL(request.url());
      if (url.origin!==origin) {
        evidence.externalBlocked.push(url.hostname);
        return route.abort('blockedbyclient');
      }
      if (url.pathname==='/functions/v1/efficiency-costs') {
        evidence.requests.push(request.method());
        if (!allowed(request)) return route.fulfill({status:403,json:{code:'ADMIN_REQUIRED'}});
        if (request.method()==='PUT') {
          const input=request.postDataJSON();
          if(input.expected_revision!==data.budget.revision)return route.fulfill({status:409,json:{code:'BUDGET_REVISION_CONFLICT'}});
          data={...data,budget:{...data.budget,revision:data.budget.revision+1,weekly_nusd:input.weekly_nusd,monthly_nusd:input.monthly_nusd}};
          return route.fulfill({json:{budget:data.budget}});
        }
        assert.equal(request.method(),'GET');
        if(view==='error') return route.fulfill({status:503,json:{code:'FINANCE_UNAVAILABLE'}});
        if(view==='empty') return route.fulfill({json:{...data,events:[],reconciliations:[]}});
        return route.fulfill({json:data});
      }
      const file = url.pathname==='/' ? 'index.html' : url.pathname.slice(1);
      const contentType = assetTypes[file.split('.').at(-1)];
      if (!/^[a-z0-9._-]+$/iu.test(file) || !contentType || !existsSync(resolve(root,file))) {
        return route.fulfill({status:404,body:''});
      }
      return route.fulfill({body:file==='index.html'?html:readFileSync(resolve(root,file)),contentType});
    });
    const page = await context.newPage();
    const pageErrors=[];
    page.on('pageerror',error=>pageErrors.push(error.message));
    page.setDefaultTimeout(14000);
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.nexaAuditFunctionalGuard18916&&window.currentProf&&window.nexaOpenProfessionalAuditExact);
    await openAs(page,false);
    const nav = page.locator('#nexaAuditExact [data-ax-view="efficiency"]:visible').first();
    assert.equal(await nav.count(),0,'REVIEWER_SEES_COST_NAV');
    assert.deepEqual(evidence.requests,[],'REVIEWER_STARTED_COST_FETCH');
    await openAs(page,true);
    await nav.waitFor({state:'visible'});
    await nav.click();
    const panel = page.locator('#nexaEfficiencyPanel');
    await panel.getByRole('heading',{name:'Custos e Consumo',exact:true}).waitFor();
    await panel.getByRole('button',{name:'JSON',exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('#nexaEfficiencyPanel [data-ef-export="json"]')?.disabled===false);
    evidence.layout = await panel.evaluate(element=>({
      viewport:window.innerWidth,contentWidth:element.clientWidth,contentOverflow:element.scrollWidth-element.clientWidth,
      documentOverflow:document.documentElement.scrollWidth-window.innerWidth,
      reportSections:element.querySelectorAll('h2').length,
    }));
    assert.ok(evidence.layout.contentOverflow<=1&&evidence.layout.documentOverflow<=1,'PANEL_GLOBAL_OVERFLOW');
    assert.ok(evidence.layout.reportSections>=6,'INCOMPLETE_DASHBOARD');
    assert.match(await panel.innerText(), /Peri · simulação/u);
    assert.match(await panel.innerText(), /Éder · simulação/u);
    assert.match(await panel.innerText(), /Cotação fictícia de demonstração/u);
    await panel.locator('select[name="preset"]').selectOption('seven');
    await page.waitForFunction(()=>document.querySelector('#nexaEfficiencyPanel [data-ef-export="json"]')?.disabled===false);
    screenshotStage=0;
    await screenshot(page,'Custos e Consumo');
    for (const heading of ['Consumo por médico', 'Conciliação financeira']) await screenshot(page,heading);
    const item = panel.locator('section.ef-card').filter({
      has:page.getByRole('heading',{name:'Extrato por consulta',exact:true}),
    }).locator('details.ef-data-row').first();
    assert.ok(await item.count(),'STATEMENT_DETAIL_MISSING');
    await item.locator('summary').click();
    assert.equal(await item.evaluate(elem=>elem.open),true);
    await item.scrollIntoViewIfNeeded();
    await page.screenshot({path:resolve(output,name+'-extract.png'),animations:'disabled'});
    await panel.locator('select[name="doctor"]').selectOption(demoPhysicians[0].id);
    assert.doesNotMatch(await panel.locator('[data-ef-report]').innerText(),/Éder · simulação/u);
    const jsonDownload=page.waitForEvent('download');
    await panel.getByRole('button',{name:'JSON',exact:true}).click();
    const downloaded=await jsonDownload;
    const report=JSON.parse(readFileSync(await downloaded.path(),'utf8'));
    assert.equal(report.schema,'nexa.efficiency.report.v1');
    assert.equal(report.filters.doctor,demoPhysicians[0].id);
    assert.ok(report.consultations.length>0&&report.consultations.every(row=>row.doctor_id===demoPhysicians[0].id));
    const csvDownload=page.waitForEvent('download');
    await panel.getByRole('button',{name:'CSV',exact:true}).click();
    const csv=readFileSync(await (await csvDownload).path(),'utf8');
    assert.match(csv,/Estimado USD/u);
    assert.doesNotMatch(csv,/Éder · simulação/u);

    const edit = panel.locator('form[data-ef-budget]');
    await edit.evaluate(element=>{const parent=element.closest('details');if(parent)parent.open=true;});
    await edit.locator('input[name="weekly"]').fill('12');
    await edit.getByRole('button',{name:/salvar/i}).click();
    await panel.getByText('Orçamento atualizado.',{exact:true}).waitFor();
    assert.equal(data.budget.weekly_nusd,12e9);
    assert.ok(evidence.requests.includes('PUT'));

    await page.evaluate(()=>{
      document.documentElement.setAttribute('data-theme','dark');
      document.documentElement.setAttribute('data-nexa-theme','dark');
    });
    await panel.locator('h1').scrollIntoViewIfNeeded();
    await page.screenshot({path:resolve(output,name+'-dark.png'),animations:'disabled'});
    const refresh=panel.getByRole('button',{name:'Atualizar',exact:true});
    view='empty';
    await refresh.click();
    await panel.getByText('Nenhum consumo registrado para os filtros selecionados.').waitFor();
    await page.screenshot({path:resolve(output,name+'-empty.png'),animations:'disabled'});
    view='error';
    await refresh.click();
    await panel.getByText('Não foi possível carregar os dados financeiros.',{exact:true}).waitFor();
    await page.screenshot({path:resolve(output,name+'-error.png'),animations:'disabled'});
    evidence.states = ['partial-telemetry','empty','error'];
    await openAs(page,false);
    assert.equal(await nav.count(),0,'REVOKED_ADMIN_SEES_COST_NAV');
    await page.waitForFunction(()=>!document.querySelector('#nexaEfficiencyPanel')?.textContent?.includes('Custos e Consumo'));
    assert.deepEqual(pageErrors.filter(s=>!/^ResizeObserver loop/u.test(s)),[]);
    evidence.filters = ['date','doctor'];
    evidence.exports = ['CSV','JSON'];
    evidence.budget = 'PUT verified, optimistic revision';
    evidence.access = 'reviewer denied before request and after revocation';
    evidence.status = 'PASS';
  } catch (error) {
    evidence.error = String(error.stack).slice(0,2400);
    failure = true;
  } finally {
    await context.close();
    await browser.close();
    writeFileSync(resolve(output,name+'.json'),JSON.stringify(evidence,null,2)+'\n');
    console.log(name,evidence.status,evidence.error?.split('\n')[0]??'');
  }
}
process.exitCode = Number(failure);
