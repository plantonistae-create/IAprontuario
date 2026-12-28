import fs from 'node:fs';const [,,R,T]=process.argv;const out=[JSON.stringify({prefixo:fs.readFileSync(T+'/ins.txt','utf8')})];
for(const d of fs.readdirSync(R).filter(x=>x.startsWith('inventado'))){const L=fs.readFileSync(`${R}/${d}/transcricao.txt`,'utf8').split('\n').filter(Boolean);
 // pedaços de ~8 linhas, terminando antes de uma pergunta
 let a=[];const P=[];for(const l of L){if(a.length>=7&&/\?/.test(l)){P.push(a);a=[]}a.push(l)}if(a.length)P.push(a);P.forEach((p,i)=>out.push(JSON.stringify({id:d+'#'+i,resto:p.join('\n')})))}
fs.writeFileSync(T+'/ped.jsonl',out.join('\n')+'\n');console.log(out.length-1)
