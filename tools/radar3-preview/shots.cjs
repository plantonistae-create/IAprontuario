/* Generates the 13 states × desktop/mobile × light/dark screenshots (real page, synthetic data). Usage: node shots.cjs <outDir> [chromium] */
const path=require('path'),fs=require('fs');const root=path.resolve(__dirname,'..','..');process.env.R3_ROOT=root;
const h=require(path.join(root,'tests/helpers/radar3-harness.cjs'));const states=fs.readFileSync(path.join(__dirname,'states.browser.js'),'utf8');
const out=path.resolve(process.argv[2]||path.join(root,'radar3-shots'));fs.mkdirSync(out,{recursive:true});
const only=process.argv[3]?process.argv[3].split(','):null;
(async()=>{const {server,port}=await h.serve();const b=await h.chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const ids=['new_on','new_off','started','questions','essentials','fever_measured','fever_referred','alert','ambiguous','contradiction','coverage','off_mid','finished'];let n=0;
for(const [vn,vp] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]])for(const theme of ['light','dark'])for(const id of ids){
 if(only&&!only.includes(id))continue;
 if(process.env.R3_VIEW&&vn!==process.env.R3_VIEW||process.env.R3_THEME&&theme!==process.env.R3_THEME)continue;
 const p=await h.open(b,port,vp,vp.width<500?{hasTouch:true,isMobile:true}:{});
 await p.evaluate(t=>{localStorage.setItem('nexa-theme',t)},theme).catch(()=>{});
 await p.evaluate(t=>{document.documentElement.dataset.nexaTheme=t;document.documentElement.dataset.theme=t},theme);
 await p.evaluate(s=>{const e=document.createElement('script');e.textContent=s;document.head.appendChild(e)},states);
 await p.waitForTimeout(1900); // let the app's startup recovery scan finish before introducing a synthetic draft
 await p.evaluate(i=>window.__r3states.run(i),id);
 await p.evaluate(current=>{
   const lookup=key=>document.getElementById(key);
   if(current==='fever_referred'){const details=lookup('r3Clar')?.querySelector('details');if(details)details.open=true}
   if(window.innerWidth<1100){
    const target=current.startsWith('new_')?'r3PreToggle':current==='finished'?'r3Close':'nexaR3';
    lookup(target)?.scrollIntoView({block:current==='finished'?'center':'start'});
   }else window.scrollTo(0,0);
 },id);
 await new Promise(r=>setTimeout(r,400));
 await p.screenshot({path:path.join(out,`${String(ids.indexOf(id)+1).padStart(2,'0')}-${id}-${vn}-${theme}.png`)});n++;console.log(id,vn,theme);await p.context().close()}
console.log('shots',n,out);await b.close();server.close()})().catch(e=>{console.error(e);process.exit(1)});
