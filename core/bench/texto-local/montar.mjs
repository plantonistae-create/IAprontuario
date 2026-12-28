// Monta os pedidos com as MESMAS instruções do servidor (documentationPrompt), para o Core seguir a regra em vigor. Uso: node montar.mjs saida.jsonl [curta] [casos.json]
// "curta" usa instrucao-curta.txt, escrita para modelo pequeno.
import fs from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const raiz=new URL('../../../',import.meta.url),ts=fs.readFileSync(new URL('supabase/functions/process-consultation/index.ts',raiz),'utf8');
const {casos}=JSON.parse(fs.readFileSync(new URL(process.argv[4]||'casos.json',import.meta.url)));
const corte=(a,b)=>{const i=ts.indexOf(a),j=ts.indexOf(b,i);if(i<0||j<0)throw Error('instruções do servidor mudaram de lugar: '+a);return ts.slice(i,j)};
const fonte=corte('function caseInstruction(','/* ============================================================\n   ASSISTÊNCIA CLÍNICA');
const Fixa=class extends Date{constructor(...a){super(...(a.length?a:['2026-12-26T14:00:00Z']))}};
const prompt=new Function('Date',stripTypeScriptTypes(fonte)+';return documentationPrompt')(Fixa);
const MARCA='@@FALA@@',[antes,depois]=prompt('lower',MARCA,[]).split(MARCA);
const pedido='\nResponda somente com um objeto JSON com estas 8 chaves de texto, nesta ordem: queixa_principal, hda, comorbidades, antecedentes, medicacoes, alergias, meta_sexo, meta_idade_anos.';
const curta=process.argv[3]==='curta',pre=curta?fs.readFileSync(new URL('instrucao-curta.txt',import.meta.url),'utf8'):antes;
fs.writeFileSync(process.argv[2],[JSON.stringify({prefixo:pre}),...casos.map(c=>JSON.stringify({id:c.id,resto:c.fala+(curta?'':depois+pedido)}))].join('\n')+'\n');
console.log(casos.length,'casos · prefixo',pre.length,'letras');
