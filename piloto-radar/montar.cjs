/* Junta core.js + tela.src.html num único arquivo que abre direto no navegador. */
const fs=require('node:fs'),path=require('node:path'),d=__dirname
fs.writeFileSync(path.join(d,'radar-piloto.html'),fs.readFileSync(path.join(d,'tela.src.html'),'utf8').replace('/*CORE*/',()=>fs.readFileSync(path.join(d,'core.js'),'utf8')))
