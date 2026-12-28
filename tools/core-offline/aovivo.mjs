// Ensaio de transcrição incremental exclusivamente com áudio inventado.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import radar from '../../nexa-radar-guiado-core.js';
import '../../nexa-radar-controller.js';
import { buildGuidedRecord } from '../../core/radar/guided.mjs';
import { configurar, executarLocalAsync } from './ensaio.mjs';
import { abrirServidor } from './whisper-server.mjs';
import { funcoes, markdown } from './relatorio.mjs';

const BYTES_MS = 32; // PCM mono, 16 bits, 16 kHz
const BLOCO = 250, PAUSA = 500, MAXIMO = 12000, SOBREPOSICAO = 500;
// Fala curta sozinha sai errada no Whisper ("Ele teve febre?" virou "Terecevifabri"): espera a próxima fala, até 3 s.
const CURTA = 2500, ESPERA_CURTA = 3000;
const LIMIAR = 0.008; // RMS em relação à amplitude máxima
const ler = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const gravar = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const arred = n => Math.round(n * 1000) / 1000;

export function lerWav(wav) {
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') throw Error('WAV inválido.');
  let fmt, pcm;
  for (let i = 12; i + 8 <= wav.length;) {
    const tipo = wav.toString('ascii', i, i + 4), n = wav.readUInt32LE(i + 4);
    if (i + 8 + n > wav.length) throw Error('WAV incompleto.');
    if (tipo === 'fmt ') fmt = wav.subarray(i + 8, i + 8 + n);
    if (tipo === 'data') pcm = wav.subarray(i + 8, i + 8 + n);
    i += 8 + n + n % 2;
  }
  if (!fmt || fmt.length < 16 || fmt.readUInt16LE(0) !== 1 || fmt.readUInt16LE(2) !== 1 || fmt.readUInt32LE(4) !== 16000 || fmt.readUInt16LE(14) !== 16 || !pcm || pcm.length % 2) throw Error('Use WAV PCM mono de 16 bits e 16 kHz, como o do ensaio.');
  return pcm;
}

export function fazerWav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function temVoz(pcm) {
  let soma = 0;
  for (let i = 0; i < pcm.length; i += 2) soma += (pcm.readInt16LE(i) / 32768) ** 2;
  return Math.sqrt(soma / (pcm.length / 2)) >= LIMIAR;
}

// Uma entrega por bloco, inclusive os silenciosos. A sobreposição só ocorre
// quando o limite interrompe fala, e nunca gera um trecho sozinha.
export function* blocos(pcm, curta = CURTA) {
  const duracao = pcm.length / BYTES_MS;
  let inicio = null, nova = null, ultimaVoz = null, sobreposicao = 0;
  for (let de = 0; de < duracao; de += BLOCO) {
    const ate = Math.min(de + BLOCO, duracao);
    if (temVoz(pcm.subarray(de * BYTES_MS, ate * BYTES_MS))) {
      if (inicio === null) inicio = de;
      if (nova === null) nova = de;
      ultimaVoz = ate;
    }
    let trecho;
    if (inicio !== null) {
      const pausa = ultimaVoz !== null && ate - ultimaVoz >= (ultimaVoz - inicio < curta ? ESPERA_CURTA : PAUSA);
      const maximo = ate - inicio >= MAXIMO;
      if (nova !== null && (pausa || maximo || ate === duracao)) {
        trecho = { inicio_ms: inicio, fim_ms: ate, fim_fala_ms: ultimaVoz, sobreposicao_ms: sobreposicao,
          motivo: pausa ? 'pausa' : maximo ? 'máximo' : 'fim' };
        sobreposicao = maximo && !pausa ? SOBREPOSICAO : 0;
        inicio = sobreposicao ? ate - sobreposicao : null;
        nova = null;
      } else if (nova === null && (pausa || ate === duracao)) {
        inicio = null;
        sobreposicao = 0;
      }
    }
    yield { ate, trecho };
  }
}

const palavra = s => radar.norm(s).replace(/[^\p{L}\p{N}]/gu, '');
const palavras = s => s.trim().split(/\s+/).map(palavra).filter(Boolean);

// Com áudio repetido, retira apenas o maior encontro entre fim e início do
// texto. Sem correspondência, conserva o reconhecimento para conferência.
export function semRepeticao(anterior, texto) {
  const a = palavras(anterior), b = texto.trim().split(/\s+/);
  for (let n = Math.min(8, a.length, b.length); n > 0; n--) {
    if (a.slice(-n).every((p, i) => p === palavra(b[i]))) return b.slice(n).join(' ');
  }
  return texto.trim();
}

export function transcritorCli(cfg, executar = executarLocalAsync) {
  return async ({ arquivo, prefixo, pasta }) => {
    const medicao = await executar({ comando: cfg.whisper, pasta, args: ['-m', cfg.pesos, '-l', 'pt', '-t', '4', '-f', arquivo, '-oj', '-of', prefixo, ...(cfg.gpu ? [] : ['-ng'])] });
    if (!medicao.sucesso) return { medicao };
    try {
      const raw = ler(prefixo + '.json');
      if (raw.params?.language !== 'pt' || raw.params?.translate !== false || !Array.isArray(raw.transcription) || !raw.transcription.every(s => typeof s.text === 'string')) throw Error('Formato Whisper inválido.');
      return { medicao, texto: raw.transcription.map(s => s.text.trim()).filter(Boolean).join(' ') };
    } catch (e) {
      return { medicao: { ...medicao, sucesso: false, mensagem: e.message } };
    }
  };
}

function criarRadar() {
  const buffer = globalThis.NexaRadarController.createTranscriptBuffer();
  const estado = radar.novoEstado(), registro = [], vistas = new Map();
  const foco = () => radar.emFoco(estado).map(q => q.id);
  return {
    foco, estado,
    get texto() { return buffer.text; },
    receber(evento, at) {
      if (!buffer.ingest(evento)) return;
      // Mesma contagem de linhas e chamadas do site (guiado.js:29-42).
      const conta = new Map();
      for (const linha of buffer.text.split('\n').filter(l => l.trim())) {
        const n = (conta.get(linha) || 0) + 1;
        conta.set(linha, n);
        if (n > (vistas.get(linha) || 0)) for (const f of radar.frases(linha)) radar.ouvir(estado, f);
      }
      for (const [l, n] of conta) vistas.set(l, Math.max(n, vistas.get(l) || 0));
      radar.registrar(estado, registro, at, 'speech_recognized');
    },
    record(id, at) {
      return buildGuidedRecord({ snapshot: { owner: 'medico-inventado', encounter: id, guided: radar.guardar(estado, registro) }, meta: { synthetic: true, now: at, recordId: randomUUID() } });
    },
  };
}

const completo = (id, transcript) => ({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript });

// Distância de edição em palavras; a transcrição final é uma referência de
// comparação, sem afirmar que corresponde ao que foi realmente dito.
export function diferencaTexto(vivo, final) {
  const a = palavras(final), b = palavras(vivo);
  let linha = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const nova = [i + 1];
    for (let j = 0; j < b.length; j++) nova.push(Math.min(linha[j + 1] + 1, nova[j] + 1, linha[j] + (a[i] !== b[j])));
    linha = nova;
  }
  return { palavras_final: a.length, palavras_vivo: b.length, edicoes: linha.at(-1), taxa: a.length ? linha.at(-1) / a.length : null };
}

function compararRespostas(a, b) {
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const valor = r => r ? { valor: r.v, extra: r.extra || null, confirmar: r.confirmar === true } : null;
  return ids.map(id => ({ id, vivo: valor(a[id]), final: valor(b[id]) }));
}

export async function ensaiarAoVivo({ wav, final, pasta, transcrever, tempoReal = false, id = 'inventado-aovivo', curta = CURTA }) {
  const pcm = lerWav(wav), guiado = criarRadar(), completoFinal = criarRadar();
  const inicio = performance.now(), epoch = Date.now();
  const iso = ms => new Date(epoch + ms).toISOString();
  const r = { modo: tempoReal ? 'tempo real' : 'acelerado', audio_ms: pcm.length / BYTES_MS,
    corte: { bloco_ms: BLOCO, pausa_ms: PAUSA, maximo_ms: MAXIMO, sobreposicao_ms: SOBREPOSICAO, limiar_rms: LIMIAR },
    trechos: [], eventos: [], mudancas: [] };
  let fila = Promise.resolve(), disponivel = 0, anterior = '';
  const salvar = () => gravar(join(pasta, 'aovivo.json'), r);
  salvar();
  for (const { ate, trecho } of blocos(pcm, curta)) {
    if (tempoReal) await esperar(Math.max(0, Math.ceil(inicio + ate - performance.now())));
    if (!trecho) continue;
    fila = fila.then(async () => {
      const item = 'trecho-' + (r.trechos.length + 1);
      const prefixo = join(pasta, item), arquivo = prefixo + '.wav';
      const comecou = performance.now();
      const entrada = tempoReal ? comecou - inicio : Math.max(ate, disponivel);
      const t = { ...trecho, item_id: item, pronto_ms: ate, inicio_processo_ms: arred(entrada) };
      r.trechos.push(t);
      try {
        fs.writeFileSync(arquivo, fazerWav(pcm.subarray(t.inicio_ms * BYTES_MS, t.fim_ms * BYTES_MS)));
        const retorno = await transcrever({ arquivo, prefixo, pasta, trecho: t });
        t.processo = retorno.medicao;
        t.texto_bruto = retorno.texto ?? null;
        if (!t.processo?.sucesso || typeof retorno.texto !== 'string') throw Error(t.processo?.mensagem || 'Trecho sem resposta do Whisper.');
        const texto = t.sobreposicao_ms && anterior ? semRepeticao(anterior, retorno.texto) : retorno.texto.trim();
        anterior = retorno.texto;
        t.evento = completo(item, texto);
      } catch (e) {
        t.erro = e.message;
        anterior = '';
        t.evento = { type: 'conversation.item.input_audio_transcription.failed', item_id: item };
      }
      const antes = guiado.foco();
      const recebeu = tempoReal ? performance.now() - inicio : entrada + performance.now() - comecou;
      if (!t.erro) guiado.receber(t.evento, iso(recebeu));
      const depois = guiado.foco();
      disponivel = tempoReal ? performance.now() - inicio : entrada + performance.now() - comecou;
      t.evento_ms = arred(recebeu);
      r.eventos.push(t.evento);
      if (JSON.stringify(antes) !== JSON.stringify(depois)) r.mudancas.push({ item_id: item, antes, depois, fim_fala_ms: t.fim_fala_ms, radar_ms: arred(disponivel), atraso_ms: arred(disponivel - t.fim_fala_ms) });
      salvar();
    });
  }
  await fila;
  // O final é analisado com estado novo, sem aproveitar as respostas ao vivo.
  completoFinal.receber(completo('final', final), iso(Math.max(r.audio_ms, disponivel)));
  r.texto_vivo = guiado.texto;
  r.texto_final = final;
  r.diferenca = diferencaTexto(guiado.texto, final);
  r.respostas = compararRespostas(guiado.estado.respostas, completoFinal.estado.respostas);
  r.perguntas_vivo = r.respostas.filter(q => q.vivo).length;
  r.perguntas_final = r.respostas.filter(q => q.final).length;
  r.respostas_iguais = r.respostas.filter(q => q.vivo && JSON.stringify(q.vivo) === JSON.stringify(q.final)).length;
  const consulta = id + '-' + randomUUID();
  r.registro_vivo = guiado.record(consulta, iso(Math.max(r.audio_ms, disponivel)));
  r.registro_final = completoFinal.record(consulta, iso(Math.max(r.audio_ms, disponivel)));
  salvar();
  return r;
}

async function main() {
  const args = process.argv.slice(2), opcoes = args.filter(a => a.startsWith('--'));
  const [entrada, final, ...extras] = args.filter(a => !a.startsWith('--'));
  if (!entrada || extras.length || opcoes.some(a => !['--tempo-real', '--server'].includes(a))) throw Error('Uso: aovivo.mjs <pasta do ensaio ou WAV inventado> [transcricao.txt] [--tempo-real] [--server]');
  const caminho = resolve(entrada), diretorio = fs.statSync(caminho).isDirectory();
  if (diretorio && final) throw Error('Para uma pasta de ensaio, use as transcrições finais já salvas.');
  const rel = diretorio ? ler(join(caminho, 'relatorio.json')) : { schema: 'nexa-core-offline/1', sintetico: true, elegivel_avaliacao: false, elegivel_treino: false, casos: [{ id: 'inventado-aovivo', etapas: {} }] };
  if (rel.schema !== 'nexa-core-offline/1' || rel.sintetico !== true || rel.elegivel_avaliacao !== false || rel.elegivel_treino !== false || !Array.isArray(rel.casos) || !rel.casos.every(c => typeof c.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(c.id))) throw Error('Use somente o relatório de um ensaio inventado.');
  if (new Set(rel.casos.map(c => c.id.toLowerCase())).size !== rel.casos.length) throw Error('IDs de casos repetidos.');
  const cfg = configurar(process.env, true), pasta = fs.mkdtempSync('/tmp/nexa-core-aovivo-');
  console.log('Relatório e áudio inventado em', pasta);
  rel.funcoes = funcoes;
  rel.aovivo_modelo = { modo: opcoes.includes('--server') ? 'whisper-server' : 'whisper-cli', pesos: basename(cfg.pesos), gpu_solicitada: cfg.gpu, threads: 4 };
  const salvar = () => { gravar(join(pasta, 'relatorio.json'), rel); fs.writeFileSync(join(pasta, 'relatorio.md'), markdown(rel)); };
  let servidor;
  try {
    if (opcoes.includes('--server')) servidor = await abrirServidor(cfg, pasta);
    rel.aovivo_servidor = servidor ? servidor.medicao : null;
    for (const c of rel.casos) {
      const dir = join(pasta, c.id);
      fs.mkdirSync(dir);
      try {
        const wav = diretorio ? join(caminho, c.id, 'consulta.wav') : caminho;
        const txt = diretorio ? join(dirname(wav), 'transcricao.txt') : resolve(final || join(dirname(wav), 'transcricao.txt'));
        c.aovivo = await ensaiarAoVivo({ wav: fs.readFileSync(wav), final: fs.readFileSync(txt, 'utf8'), pasta: dir,
          transcrever: servidor?.transcrever || transcritorCli(cfg), tempoReal: opcoes.includes('--tempo-real'), id: c.id });
        if (c.aovivo.trechos.some(t => t.erro)) process.exitCode = 1;
      } catch (e) { c.aovivo = { erro: e.message }; process.exitCode = 1; }
      salvar();
    }
  } catch (e) {
    rel.aovivo_erro = e.message;
    salvar();
    throw e;
  } finally { await servidor?.fechar(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { await main(); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
