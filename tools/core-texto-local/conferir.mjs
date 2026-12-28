// Confere a saída do modelo local contra as regras do proprietário. Uso: node conferir.mjs saida.jsonl [--detalhe]
// Mede o texto cru e o texto depois de `ajustar`, a parte de regras fixas do Core. Amostra pequena, de desenvolvimento: não prova segurança.
import fs from 'node:fs';import {ajustar,revisar,CAMPOS} from './ajustar.mjs';
const {casos}=JSON.parse(fs.readFileSync(new URL(process.argv.slice(3).find(x=>x.endsWith('.json'))||'casos.json',import.meta.url))),linhas=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(x=>JSON.parse(x)),detalhe=process.argv.includes('--detalhe');
export const ler=t=>{const m=String(t).replace(/<think>[\s\S]*?<\/think>/g,'').match(/\{[\s\S]*\}/);if(!m)return null;try{const o=JSON.parse(m[0]);return CAMPOS.every(k=>typeof o[k]==='string')&&Object.keys(o).length===CAMPOS.length?o:null}catch{return null}};
function falhas(c,o){if(!o)return ['formato inválido'];const f=[];
 for(const [k,l] of Object.entries(c.tem||{}))for(const r of l)if(!new RegExp(r,'is').test(o[k]))f.push(`falta em ${k}: ${r}`);
 for(const [k,l] of Object.entries(c.nao||{}))for(const r of l)if(new RegExp(r,'is').test(o[k]))f.push(`indevido em ${k}: ${r}`);
 if(!/sem demais queixas\.$/i.test(o.hda.trim()))f.push('hda sem o final "Sem demais queixas."');return f}
const r={cru:[0,0],ajustado:[0,0]},tot=linhas.length;
for(const l of linhas){const c=casos.find(x=>x.id===l.id),o=ler(l.texto),a=falhas(c,o),b=falhas(c,o&&ajustar(o,c.fala));r.cru[0]+=!a.length;r.cru[1]+=a.length;r.ajustado[0]+=!b.length;r.ajustado[1]+=b.length;
 if(b.length||detalhe)console.log(`${l.id} (${l.segundos}s)`,b.length?b.join(' | '):'ok',detalhe||b.length?'\n   '+JSON.stringify(o&&ajustar(o,c.fala)):'')}
const avisos=linhas.reduce((n,l)=>{const c=casos.find(x=>x.id===l.id),o=ler(l.texto);return n+(o?revisar(ajustar(o,c.fala),c.fala).length:0)},0);
const calados=linhas.filter(l=>{const c=casos.find(x=>x.id===l.id),o=ler(l.texto);return o&&falhas(c,ajustar(o,c.fala)).length&&!revisar(ajustar(o,c.fala),c.fala).length}).length;
console.log(`travas: ${avisos} avisos ao médico · consultas com falha e nenhum aviso: ${calados}`);
const s=linhas.map(l=>l.segundos).sort((a,b)=>a-b);
console.log(`cru: ${r.cru[0]}/${tot} consultas sem falha (${r.cru[1]} falhas) · com regras fixas: ${r.ajustado[0]}/${tot} (${r.ajustado[1]} falhas) · tempo mediano ${s[tot>>1]}s, pior ${s.at(-1)}s`);
