import fs from 'node:fs';
import { separar, numerar } from './pedacos.mjs';
const [,,R,T] = process.argv;
const prefixo = fs.readFileSync(new URL('./instrucao-linhas.txt',import.meta.url),'utf8');
const out = [JSON.stringify({prefixo})];
for (const d of fs.readdirSync(R).filter(x => x.startsWith('inventado'))) {
  const conversa = fs.readFileSync(R+'/'+d+'/transcricao.txt','utf8');
  separar(conversa).forEach((p,i) => out.push(JSON.stringify({id:d+'#'+i,resto:numerar(p)})));
}
fs.writeFileSync(T+'/ped.jsonl',out.join('\n')+'\n');
console.log(out.length-1);
