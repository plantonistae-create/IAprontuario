/* Validate the interactive preview itself, and create review sheets for the 52 captures. */
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const ids=['new_on','new_off','started','questions','essentials','fever_measured','fever_referred',
 'alert','ambiguous','contradiction','coverage','off_mid','finished'];
const output=path.resolve(process.argv[2]);
const shots=path.resolve(process.argv[3]);
const head=path.resolve(__dirname,'serve.cjs');

(async()=>{
 const server=spawn(process.execPath,[head,'0'],{stdio:['ignore','pipe','inherit']});
 let browser;
 try{
  const url=await new Promise((resolve,reject)=>{
   server.once('error',reject); server.once('exit',code=>reject(Error('Preview exit '+code)));
   server.stdout.once('data',data=>{
    const m=String(data).match(/http:\/\/127\.0\.0\.1:\d+\//);
    if(m)resolve(m[0]);else reject(Error('Preview listen not confirmed'));
   });
  });
  browser=await chromium.launch({headless:true});
  const probe=await browser.newPage();
  const originResponse=await probe.goto(url+'.git/config');
  assert.equal(originResponse.status(),404);
  const home=await probe.goto(url);
  const headers=home.headers();
  assert.match(headers['content-security-policy'],/connect-src 'self'/u);
  assert.equal(headers['permissions-policy'],'microphone=(), camera=()');
  await probe.close();
  const evidence=[];
  const origin=new URL(url).origin;
  // Separate contexts keep every simulated consultation independent.
  for(let n=0;n<ids.length;n+=3)await Promise.all(ids.slice(n,n+3).map(async id=>{
   const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
   const external=[];
   await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
    external.push(u.hostname);return r.abort();});
   const page=await context.newPage();
   try{
    await page.goto(url+'#state='+id);
    await page.waitForFunction(()=>/^(Estado:|Falha:)/.test(document.querySelector('#r3simMsg')?.textContent??''),null,{timeout:29000});
    const status=await page.locator('#r3simMsg').innerText();
    evidence.push({id,status,external});
   }catch(error){evidence.push({id,status:'FAIL '+String(error).split('\n')[0],external});}
   finally{await context.close();}
  }));
  fs.writeFileSync(path.join(output,'simulator.json'),JSON.stringify(evidence,null,2)+'\n');
  const page=await browser.newPage({viewport:{width:1520,height:900}});
  for(const view of ['desktop','mobile'])for(const theme of ['light','dark']){
   const files=fs.readdirSync(shots).filter(f=>f.endsWith('-'+view+'-'+theme+'.png')).sort();
   assert.equal(files.length,13);
   const items=files.map(f=>'<figure><img src="data:image/png;base64,'+fs.readFileSync(path.join(shots,f)).toString('base64')+
    '"><figcaption>'+f+'</figcaption></figure>');
   await page.setContent('<style>body{background:#eaf2f5;font:16px system-ui}main{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}figure{margin:0;background:white}img{width:100%;height:300px;object-fit:contain}figcaption{padding:5px}</style><main>'+items.join('')+'</main>');
   await page.screenshot({path:path.join(output,'sheet-'+view+'-'+theme+'.png'),fullPage:true});
  }
  assert.equal(evidence.filter(row=>row.status==='Estado: '+row.id&&row.external.length===0).length,13);
 }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exit(1)});
