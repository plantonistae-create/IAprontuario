// NEXA S7.3 — loopback-only server for windows-selftest.html (same behaviour as Run-NEXA-S73.ps1's listener). 127.0.0.1 only, GET allowlist, one POST /__report (<=512 KB, JSON) saved to OUT. No proxy, no other route.
'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=fs.existsSync(path.join(__dirname,'nexa-audio-checkpoint-p0.js'))?__dirname:path.resolve(__dirname,'..','..');
const FILES={'/':[path.join(__dirname,'windows-selftest.html'),'text/html; charset=utf-8'],'/nexa-audio-checkpoint-p0.js':[path.join(ROOT,'nexa-audio-checkpoint-p0.js'),'text/javascript; charset=utf-8']};
const CSP="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; connect-src 'self' http://127.0.0.1:9; base-uri 'none'; form-action 'none'";
let expected=null;
function start({port=0,out=process.env.NEXA_S73_OUT||path.join(__dirname,'out'),onReport}={}){fs.mkdirSync(out,{recursive:true});
  const srv=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const h={'Content-Security-Policy':CSP,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(self)'};
    if(req.method==='GET'&&u.pathname==='/__expected'){res.writeHead(expected?200:404,{...h,'Content-Type':'application/json'});return res.end(JSON.stringify(expected||{}))}
    if(req.method==='GET'&&FILES[u.pathname]){const [f,t]=FILES[u.pathname];res.writeHead(200,{...h,'Content-Type':t});return res.end(fs.readFileSync(f))}
    if(req.method==='POST'&&u.pathname==='/__report'){let n=0;const parts=[];req.on('data',c=>{n+=c.length;if(n>524288){res.writeHead(413,h);res.end();req.destroy()}else parts.push(c)});
      req.on('end',()=>{try{const j=JSON.parse(Buffer.concat(parts).toString());if(j.results?.synthetic!==true)throw 0;fs.writeFileSync(path.join(out,'report-latest.json'),JSON.stringify(j,null,1));if(j.progress&&j.progress.e)expected=j.progress;if(onReport)onReport(j);res.writeHead(204,h);res.end()}catch{res.writeHead(400,h);res.end()}});return}
    res.writeHead(404,h);res.end()});
  return new Promise(r=>srv.listen(port,'127.0.0.1',()=>r(srv)))}
module.exports={start,FILES};
if(require.main===module)start({port:Number(process.env.NEXA_S73_PORT||18473)}).then(s=>console.log('http://127.0.0.1:'+s.address().port+'/?auto=1'));
