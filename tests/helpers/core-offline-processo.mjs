import fs from 'node:fs';
import { basename, dirname, join } from 'node:path';
const args = process.argv.slice(2);
const arquivo = args[0];
const etapa = arquivo === '-m' ? 'transcricao' : basename(arquivo) === 'audio.py' ? 'audio' : 'prontuario';
const pasta = etapa === 'transcricao' ? dirname(args[args.indexOf('-of') + 1]) : dirname(args[2]);
const log = join(pasta, 'processos.jsonl');
if (fs.existsSync(log)) {
  for (const linha of fs.readFileSync(log, 'utf8').trim().split('\n')) {
    const anterior = JSON.parse(linha);
    try { process.kill(anterior.pid, 0); throw Error('Processo anterior ainda ativo'); }
    catch (e) { if (e.code !== 'ESRCH') throw e; }
  }
}
fs.appendFileSync(log, JSON.stringify({ etapa, pid: process.pid }) + '\n');
if (etapa === 'audio') {
  fs.writeFileSync(args[2], 'WAV falso');
} else if (etapa === 'transcricao') {
  fs.writeFileSync(args[args.indexOf('-of') + 1] + '.json', JSON.stringify({
    params: { language: 'pt', translate: false },
    transcription: [{ text: 'Uso levotiroxina, vinte e cinco microgramas. Não tive febre.' }],
  }));
} else {
  const [prefixo, pedido] = fs.readFileSync(args[2], 'utf8').trim().split('\n').map(JSON.parse);
  if (!prefixo.prefixo || pedido.resto !== 'Uso levotiroxina, vinte e cinco microgramas. Não tive febre.' ||
      Object.keys(pedido).join(',') !== 'id,resto') throw Error('Referência vazou para o modelo');
  const docs = { queixa_principal: 'Coceira', hda: 'Nega febre', comorbidades: 'NÃO RELATADO NA CONSULTA',
    antecedentes: 'NÃO RELATADO NA CONSULTA', medicacoes: 'Levotiroxina 25 mcg', alergias: 'NÃO RELATADO NA CONSULTA',
    meta_sexo: 'INDETERMINADO', meta_idade_anos: '' };
  fs.writeFileSync(args[3], JSON.stringify({ id: pedido.id, texto: JSON.stringify(docs), segundos: 0.1 }) + '\n');
  console.log('memória máxima MB 12');
}
