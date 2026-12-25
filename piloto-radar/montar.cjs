/* Junta nexa-radar-roteiros.js + nexa-radar-guiado-core.js + tela.src.html num único arquivo que abre direto no navegador. */
const fs=require('node:fs'),path=require('node:path'),d=__dirname,le=f=>fs.readFileSync(path.join(d,f),'utf8')
fs.writeFileSync(path.join(d,'radar-piloto.html'),le('tela.src.html').replace('/*CORE*/',()=>le('../nexa-radar-roteiros.js')+'\n;'+le('../nexa-radar-guiado-core.js')))
/* Tela de revisão das fichas: mesma ordem e numeração do relatório. A versão muda com o conteúdo, para não misturar revisões. */
const P=require('../nexa-radar-guiado-core.js')
const fichas=Object.values(P.PROTOCOLOS).map((r,i)=>({n:i+1,id:r.id,titulo:r.titulo,nome:r.nome,cid:r.cid,grave:!!r.grave,pensar:r.pensar,exame:r.exame,conduta:r.conduta,aprovado:r.aprovado||'',
 perguntas:r.perguntas.map(q=>({id:q.id,curta:q.curta,texto:q.texto,alarme:!!q.alarme,risco:!!q.risco,semFonte:!!q.semFonte,depende:q.depende?P.BANCO[q.depende].curta:'',voltou:!!r.devolvidas?.includes(q.id)}))}))
const hash=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,8)
for(const f of fichas)f.h=hash([f.id,f.aprovado,f.perguntas])
const versao=hash(fichas)
fs.writeFileSync(path.join(d,'radar-revisao.html'),le('revisao.src.html').replace('/*DADOS*/null',()=>JSON.stringify({versao,fichas}).replace(/</g,'\\u003c')))
