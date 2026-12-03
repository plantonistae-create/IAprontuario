/* Interactive Radar 3.0 preview: serves the REAL app (this checkout) with fixtures standing in for Supabase/AI/microphone, plus a simulation panel.
 * Usage: node serve.cjs [port]   (binds 127.0.0.1 only) */
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..','..'),fixture=fs.readFileSync(path.join(root,'tests/browser-fixture.js'),'utf8');
const states=fs.readFileSync(path.join(__dirname,'states.browser.js'),'utf8'),panel=fs.readFileSync(path.join(__dirname,'panel.browser.js'),'utf8');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const srv=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]);if(f==='/')f='/index.html';const full=path.join(root,f);if(!full.startsWith(root+path.sep)){res.writeHead(403).end();return}
 try{let b=fs.readFileSync(full);
  if(f==='/index.html'){let h=b.toString().replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g,'');
   h=h.replace('<head>','<head><script>'+fixture.replace(/<\/script/gi,'<\\/script')+'</script>');
   h=h.replace('</body>','<script>'+states.replace(/<\/script/gi,'<\\/script')+'</script><script>window.addEventListener("load",()=>setTimeout(()=>{try{'+panel.replace(/<\/script/gi,'<\\/script').replace(/\n/g,' ')+'}catch(e){console.error(e)}},1500))</script></body>');b=Buffer.from(h)}
  res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(b)}catch{res.writeHead(404).end()}});
const port=Number(process.argv[2])||54740;srv.listen(port,'127.0.0.1',()=>console.log('NEXA Radar 3.0 preview: http://127.0.0.1:'+port+'/'));
