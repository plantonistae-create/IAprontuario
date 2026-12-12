/* Radar 3.2: the six essential captures. Usage: node shots32.cjs <outDir> */
const path=require('path'),fs=require('fs');const root=path.resolve(__dirname,'..','..');process.env.R3_ROOT=root;
const h=require(path.join(root,'tests/helpers/radar3-harness.cjs'));const states=fs.readFileSync(path.join(__dirname,'states.browser.js'),'utf8');
const out=path.resolve(process.argv[2]||path.join(root,'radar32-shots'));fs.mkdirSync(out,{recursive:true});
const SHOTS=[['01-tela-inicial','new_on','desktop','light'],['02-consulta-desktop','questions','desktop','light'],['03-consulta-mobile','questions','mobile','light'],['04-exame-respostas-rapidas','exam','desktop','light'],['05-informacao-atualizada','progressive','desktop','light'],['06-tema-escuro','progressive','desktop','dark']];
(async()=>{const {server,port}=await h.serve();const b=await h.chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
for(const [name,id,view,theme] of SHOTS){const vp=view==='mobile'?{width:390,height:844}:{width:1440,height:1000};
 const p=await h.open(b,port,vp,view==='mobile'?{hasTouch:true,isMobile:true}:{});
 await p.evaluate(t=>{localStorage.setItem('nexa-theme',t);document.documentElement.dataset.nexaTheme=t;document.documentElement.dataset.theme=t},theme);
 await p.evaluate(s=>{const e=document.createElement('script');e.textContent=s;document.head.appendChild(e)},states);await p.waitForTimeout(1900);
 await p.evaluate(i=>window.__r3states.run(i),id);await p.waitForTimeout(700);
 await p.evaluate(()=>{const t=document.getElementById('nexaR3');const vis=t&&t.offsetParent!==null;if(window.innerWidth<1100)(vis?t:document.getElementById('r3PreToggle'))?.scrollIntoView({block:'start'});else{const w=document.getElementById('nexaFlowLive');w?.scrollIntoView({block:'start'})}});
 await p.waitForTimeout(400);await p.screenshot({path:path.join(out,name+'.png')});console.log(name);await p.context().close()}
await b.close();server.close()})().catch(e=>{console.error(e);process.exit(1)});
