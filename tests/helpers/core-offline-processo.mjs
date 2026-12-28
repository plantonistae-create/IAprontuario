import fs from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fazerWav } from '../../tools/core-offline/wav.mjs';
import { spawnSync } from 'node:child_process';
import { audioVozes, pythonVozes } from './core-offline-vozes.mjs';
const args = process.argv.slice(2);
const arquivo = args[0];
// O único processo Python real permitido neste E2E é o agrupador numpy.
if (arquivo === '-I' && args[1] === '-B' && basename(args[2]) === 'vozes.py' && args[3] === '--stdin') {
  const p = spawnSync(pythonVozes, args, { input: fs.readFileSync(0), encoding: 'utf8', maxBuffer: 4_000_000, timeout: 30_000 });
  fs.writeFileSync(1, p.stdout || '');
  process.exit(p.status ?? 1);
}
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
  const falas = JSON.parse(fs.readFileSync(args[1], 'utf8'));
  if (falas.every(f => typeof f.hz === 'number')) {
    fs.writeFileSync(args[2], audioVozes(falas).wav);
    process.exit(0);
  }
  const pcm = Buffer.alloc(32000);
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(i % 4 ? 2000 : -2000, i);
  fs.writeFileSync(args[2], fazerWav(pcm));
} else if (etapa === 'transcricao') {
  const prefixo = args[args.indexOf('-of') + 1];
  let texto = 'Uso levotiroxina, vinte e cinco microgramas. Não tive febre.';
  if (!basename(prefixo).startsWith('trecho-') && fs.readFileSync(args[1], 'utf8').startsWith('{')) {
    const fixture = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    if (fixture.conversaVozes) {
      fs.writeFileSync(prefixo + '.json', JSON.stringify({ params: { language: 'pt', translate: false }, ...audioVozes(fixture.conversaVozes).raw }));
      process.exit(0);
    }
    texto = fixture.conversaFatosFalsa;
  }
  if (basename(prefixo).startsWith('trecho-')) {
    const n = Number(basename(prefixo).split('-').at(-1));
    const wav = fs.readFileSync(args[args.indexOf('-f') + 1]);
    if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.length > 44 + 12000 * 32 || !wav.subarray(44).some(b => b !== 0)) throw Error('Trecho inválido');
    texto = JSON.parse(fs.readFileSync(args[1], 'utf8'))[n - 1];
    if (texto === null) process.exit(4);
    if (typeof texto !== 'string') throw Error('Trecho inesperado');
    console.error('whisper_print_timings: load time = 23.50 ms');
  }
  fs.writeFileSync(prefixo + '.json', JSON.stringify({
    params: { language: 'pt', translate: false },
    transcription: texto.split('\n').map(text => ({ text, offsets: { from: 0, to: 1000 } })),
  }));
} else {
  const [prefixo, ...pedidos] = fs.readFileSync(args[2], 'utf8').trim().split('\n').map(JSON.parse);
  if (prefixo.prefixo === '') {
    const { conversaFatosFalsa, linhas } = JSON.parse(fs.readFileSync(join(args[1], 'fatos-falsos.json'), 'utf8'));
    const instrucao = fs.readFileSync(new URL('../../tools/core-offline/fatos/instrucao-pares.txt', import.meta.url), 'utf8');
    const inteiro = pedidos[0]?.resto.startsWith(instrucao) ? null : pedidos[0];
    const pedacos = inteiro ? pedidos.slice(1) : pedidos;
    const id = inteiro?.id || pedacos[0]?.id.split('#')[0];
    const pares = p => p.resto.slice(instrucao.length).split('\n').map((l,i) => {
      const m = l.match(/^(\d+) P: (.*?) R: (.*)$/);
      if (!m || +m[1] !== i+1) throw Error('Pares sem numeração local');
      return [m[2],m[3]];
    });
    if (inteiro && !inteiro.resto.endsWith(conversaFatosFalsa) || pedacos.length < 2 ||
      pedacos.flatMap(pares).flat().filter(Boolean).join('\n') !== conversaFatosFalsa ||
      pedacos.some((p, i) => p.id !== id + '#' + i || !p.resto.startsWith(instrucao) || pares(p).length > 6) ||
      pedidos.some(p => Object.keys(p).join(',') !== 'id,resto' || p.resto.includes('Referência inventada'))) throw Error('Pedidos dos fatos incorretos.');
    const docs = { queixa_principal: 'Dor no peito', hda: 'Dor no peito.', comorbidades: 'NÃO RELATADO NA CONSULTA', antecedentes: 'NÃO RELATADO NA CONSULTA', medicacoes: 'NÃO RELATADO NA CONSULTA', alergias: 'NÃO RELATADO NA CONSULTA', meta_sexo: 'INDETERMINADO', meta_idade_anos: '' };
    const respostas = linhas || [
      'paciente | tem: dor no peito desde ontem | não tem: -',
      null, // O programa deve avisar e recuperar a negativa inequívoca.
      'paciente | tem: tosse | não tem: -',
      'paciente | tem: - | não tem: comorbidades',
      'paciente | tem: levotiroxina 25 mcg pela manhã | não tem: -',
      'paciente | tem: - | não tem: cirurgia',
      'nada',
    ];
    let posicao = 0;
    const saidas = pedacos.map(p => ({ id: p.id, segundos: 0.1, texto: pares(p).map((_,i) => {
      const linha = respostas[posicao++];
      return linha ? (i+1)+' | '+linha : '';
    }).filter(Boolean).join('\n') }));
    fs.writeFileSync(args[3], [...(inteiro ? [{ id: inteiro.id, texto: JSON.stringify(docs), segundos: 0.1 }] : []), ...saidas].map(x => JSON.stringify(x)).join('\n') + '\n');
    console.log('memória máxima MB 12');
    process.exit(0);
  }
  const vozFixture = join(args[1], 'vozes-falsas.json');
  const conversa = fs.existsSync(vozFixture) ? JSON.parse(fs.readFileSync(vozFixture, 'utf8')) : null;
  const texto = conversa ? conversa.map(f => f.texto).join('\n') : 'Uso levotiroxina, vinte e cinco microgramas. Não tive febre.';
  const rotulado = conversa ? conversa.map(f => f.papel + ': ' + f.texto).join('\n') : 'INCERTO: ' + texto;
  if (!prefixo.prefixo || pedidos.length < 1 || pedidos.length > 2 || pedidos[0].resto !== texto ||
      pedidos.some(p => Object.keys(p).join(',') !== 'id,resto') ||
      (pedidos[1] && pedidos[1].resto !== rotulado)) throw Error('Referência vazou para o modelo');
  const docs = { queixa_principal: 'Coceira', hda: 'Nega febre', comorbidades: 'NÃO RELATADO NA CONSULTA',
    antecedentes: 'NÃO RELATADO NA CONSULTA', medicacoes: 'Levotiroxina 25 mcg', alergias: 'NÃO RELATADO NA CONSULTA',
    meta_sexo: 'INDETERMINADO', meta_idade_anos: '' };
  fs.writeFileSync(args[3], pedidos.map(pedido => JSON.stringify({ id: pedido.id, texto: JSON.stringify(docs), segundos: 0.1 })).join('\n') + '\n');
  console.log('memória máxima MB 12');
}
