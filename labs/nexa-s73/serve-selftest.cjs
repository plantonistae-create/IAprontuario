// NEXA S7.9 — loopback-only server for windows-selftest.html (same behaviour as Run-NEXA-S73.ps1's listener). 127.0.0.1 only, GET allowlist, small POST endpoints (JSON, size-capped). No proxy, no other route.
// Routes: GET / /nexa-audio-checkpoint-p0.js /report-tools.js /__expected /__attest /__queue?id= /__final-input ; POST /__report /__queue /__final-output.
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const ROOT=fs.existsSync(path.join(__dirname,'nexa-audio-checkpoint-p0.js'))?__dirname:path.resolve(__dirname,'..','..');
const FILES={'/':[path.join(__dirname,'windows-selftest.html'),'text/html; charset=utf-8'],'/nexa-audio-checkpoint-p0.js':[path.join(ROOT,'nexa-audio-checkpoint-p0.js'),'text/javascript; charset=utf-8'],'/report-tools.js':[path.join(__dirname,'report-tools.js'),'text/javascript; charset=utf-8']};
const CSP="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; connect-src 'self' http://127.0.0.1:9; base-uri 'none'; form-action 'none'";
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// verifies EVERY file listed in the manifest that exists next to this script (package layout); throws on mismatch/missing
function verifyManifest(dir=__dirname){const m=JSON.parse(fs.readFileSync(path.join(dir,'S73-MANIFEST.json'),'utf8'));const bad=[];for(const [f,h] of Object.entries(m.files)){const p=[path.join(dir,f),path.join(ROOT,f)].find(x=>fs.existsSync(x));if(!p||sha(p)!==h)bad.push(f)}if(bad.length)throw Error('Arquivo alterado ou ausente: '+bad.join(', '));return m}
function start({port=0,out=process.env.NEXA_S73_OUT||path.join(__dirname,'out'),onReport,attest={}}={}){fs.mkdirSync(out,{recursive:true});
  const st={expected:null,attest,queue:new Map(),finalInput:null,finalOut:null};
  const body=(req,res,h,max,cb)=>{let n=0;const parts=[];req.on('data',c=>{n+=c.length;if(n>max){res.writeHead(413,h);res.end();req.destroy()}else parts.push(c)});req.on('end',()=>{try{cb(JSON.parse(Buffer.concat(parts).toString()))}catch{res.writeHead(400,h);res.end()}})};
  const srv=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const h={'Content-Security-Policy':CSP,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(self)'};const J={...h,'Content-Type':'application/json'};
    const p=u.pathname,g=req.method==='GET',po=req.method==='POST';
    if(g&&p==='/__expected'){res.writeHead(st.expected?200:404,J);return res.end(JSON.stringify(st.expected||{}))}
    if(g&&p==='/__attest'){res.writeHead(200,J);return res.end(JSON.stringify(st.attest||{}))}
    if(g&&p==='/__queue'){const q=st.queue.get(u.searchParams.get('id'));res.writeHead(200,J);return res.end(JSON.stringify({n:q?q.size:0}))}
    if(g&&p==='/__final-input'){res.writeHead(st.finalInput?200:404,J);return res.end(st.finalInput||'{}')}
    if(g&&FILES[p]){const [f,t]=FILES[p];res.writeHead(200,{...h,'Content-Type':t});return res.end(fs.readFileSync(f))}
    if(po&&p==='/__queue'){return body(req,res,h,65536,j=>{const id=String(j.id||'').slice(0,64),k=String(j.item&&j.item.k||'').slice(0,128);if(!id||!k)throw 0;if(!st.queue.has(id))st.queue.set(id,new Set());const q=st.queue.get(id);const dup=q.has(k);q.add(k);res.writeHead(200,J);res.end(JSON.stringify({n:q.size,dup}))})}
    if(po&&p==='/__final-output'){return body(req,res,h,4194304,j=>{if(typeof j.json!=='string')throw 0;st.finalOut=j;res.writeHead(204,h);res.end()})}
    if(po&&p==='/__report'){return body(req,res,h,524288,j=>{if(j.results?.synthetic!==true)throw 0;fs.writeFileSync(path.join(out,'report-latest.json'),JSON.stringify(j,null,1));if(j.progress&&j.progress.e)st.expected=j.progress;if(onReport)onReport(j);res.writeHead(204,h);res.end()})}
    res.writeHead(404,h);res.end()});
  srv.state=st;return new Promise(r=>srv.listen(port,'127.0.0.1',()=>r(srv)))}
module.exports={start,FILES,verifyManifest};
if(require.main===module){try{if(fs.existsSync(path.join(__dirname,'S73-MANIFEST.json')))verifyManifest()}catch(e){console.error(e.message);process.exit(1)}start({port:Number(process.env.NEXA_S73_PORT||18473)}).then(s=>console.log('http://127.0.0.1:'+s.address().port+'/?auto=1'))}
