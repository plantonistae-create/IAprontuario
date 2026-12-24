/* Junta roteiros.js + core.js + tela.src.html num único arquivo que abre direto no navegador. */
const fs=require('node:fs'),path=require('node:path'),d=__dirname,le=f=>fs.readFileSync(path.join(d,f),'utf8')
fs.writeFileSync(path.join(d,'radar-piloto.html'),le('tela.src.html').replace('/*CORE*/',()=>le('roteiros.js')+'\n;'+le('core.js')))
