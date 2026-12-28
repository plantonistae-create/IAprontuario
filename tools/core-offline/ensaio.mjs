import fs from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { documentationSchema, TEXT_API_CONTRACT, validateCoreTextResponse } from '../../supabase/functions/_shared/nexa-core-text-adapter.mjs';
import { funcoes, markdown } from './relatorio.mjs';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const lab = join(homedir(), 'nexa-core-lab');
const campos = documentationSchema.required;
const gravar = (path, data) => fs.writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
const ler = path => JSON.parse(fs.readFileSync(path, 'utf8'));
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[µμ]/g, 'u');
const plano = s => normal(s).replace(/[^a-z0-9]+/g, ' ').trim();
const envelope = result => ({ schema_version: TEXT_API_CONTRACT, result });

export function configurar(env = process.env, somenteWhisper = false) {
  // O paths.txt existente pode conter só um caminho absoluto ou linhas CHAVE=valor.
  const arquivo = env.NEXA_PATHS || join(lab, 'speech32/paths.txt');
  const linhas = fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [];
  const paths = Object.fromEntries(linhas.filter(s => /^[A-Z_]+\s*=/.test(s)).map(s => {
    const i = s.indexOf('=');
    return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
  }));
  const local = p => p?.startsWith('~/') ? join(homedir(), p.slice(2)) : p;
  const cfg = {
    whisper: local(env.NEXA_WHISPER || paths.NEXA_WHISPER || paths.WHISPER || linhas.find(isAbsolute)),
    pesos: local(env.NEXA_WHISPER_MODEL || paths.NEXA_WHISPER_MODEL || paths.WHISPER_MODEL),
    python: local(env.NEXA_PYTHON || paths.NEXA_PYTHON || paths.PYTHON || join(lab, '.venv/bin/python')),
    modelo: local(env.NEXA_TEXT_MODEL || paths.NEXA_TEXT_MODEL || paths.TEXT_MODEL || join(lab, 'models/qwen3-8b-4bit')),
    medico: env.NEXA_VOZ_MEDICO || 'Reed (Portuguese (Brazil))',
    paciente: env.NEXA_VOZ_PACIENTE || 'Luciana',
    gpu: env.NEXA_WHISPER_GPU === '1',
    upper: env.NEXA_CASE_MODE === 'upper',
    transcript: env.NEXA_CAPTURE_TRANSCRIPT === '1',
  };
  const pecas = [[cfg.whisper, 'NEXA_WHISPER', true], [cfg.pesos, 'NEXA_WHISPER_MODEL', false]];
  if (!somenteWhisper) pecas.push([cfg.python, 'NEXA_PYTHON', true], [cfg.modelo && join(cfg.modelo, 'config.json'), 'NEXA_TEXT_MODEL', false]);
  for (const [p, nome, executavel] of pecas) {
    try {
      if (!p || !isAbsolute(p) || !fs.statSync(p).isFile()) throw new Error();
      fs.accessSync(p, executavel ? fs.constants.X_OK : fs.constants.R_OK);
    } catch {
      throw new Error('Peça local ausente ou inacessível. Confira ' + nome + ' (caminho absoluto). Nenhum download será iniciado.');
    }
  }
  return cfg;
}

export function ambienteLocal(pasta) {
  return {
    HOME: homedir(), PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TMPDIR: pasta,
    HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', HF_DATASETS_OFFLINE: '1',
    HF_HUB_DISABLE_TELEMETRY: '1', PYTHONDONTWRITEBYTECODE: '1',
  };
}

function chamadaLocal({ comando, args, pasta }) {
  // A restrição de rede do macOS é herdada por todos os filhos, inclusive Python e say.
  // Se sandbox-exec falhar, a etapa falha. Não existe segunda tentativa sem proteção.
  return ['/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network*)', '/usr/bin/time', '-l', comando, ...args],
    { cwd: pasta, env: ambienteLocal(pasta), encoding: 'utf8', maxBuffer: 4_000_000 }];
}

export const tempoCarga = log => {
  const m = log.match(/load time\s*=\s*([\d.]+) ms/);
  return m ? Number(m[1]) : null;
};

function medirProcesso(p, inicio) {
  const stderr = p.stderr || '';
  const stdout = p.stdout || '';
  const rss = stderr.match(/^\s*(\d+)\s+maximum resident set size/m);
  const mlx = stdout.match(/memória máxima MB\s+(\d+)/);
  return {
    sucesso: p.status === 0 && !p.error,
    segundos: Number(((performance.now() - inicio) / 1000).toFixed(3)),
    carga_modelo_ms: tempoCarga(stderr),
    rss_bytes: rss ? Number(rss[1]) : null,
    mlx_pico_mb: mlx ? Number(mlx[1]) : null,
    mensagem: p.error?.message || (p.status !== 0 ? (stderr.split('\n').filter(l => l.trim() && !/^\s*[\d.]+\s/.test(l)).slice(-5).join(' ').slice(0, 500) || 'Processo terminou com falha.') : ''),
  };
}

export function executarLocal(pedido, iniciar = spawnSync) {
  const inicio = performance.now();
  return medirProcesso(iniciar(...chamadaLocal(pedido)), inicio);
}

// A captura continua recebendo áudio enquanto o processo de reconhecimento roda.
export function executarLocalAsync(pedido, iniciar = execFile) {
  const inicio = performance.now();
  return new Promise(resolve => {
    iniciar(...chamadaLocal(pedido), (error, stdout, stderr) => {
      resolve(medirProcesso({ status: error ? error.code : 0, error, stdout, stderr }, inicio));
    });
  });
}

export function validarCasos(casos) {
  if (!Array.isArray(casos) || !casos.length) throw new Error('Informe uma lista JSON de consultas inventadas.');
  const ids = new Set();
  for (const c of casos) {
    if (typeof c?.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(c.id) || ids.has(c.id.toLowerCase()) || !Array.isArray(c.falas) || !c.falas.length ||
      !c.falas.every(f => ['médico', 'paciente', 'mãe'].includes(f?.quem) && typeof f.texto === 'string' && f.texto.trim()) ||
      !['transcricao', 'texto'].every(k => Array.isArray(c.esperado?.[k]) && c.esperado[k].length)) {
      throw new Error('Caso inventado inválido: use id único, falas e esperado.');
    }
    ids.add(c.id.toLowerCase());
    for (const grupo of ['transcricao', 'texto']) {
      const regras = c.esperado[grupo];
      for (const regra of regras) {
        if (!regra || (grupo === 'texto' ? !campos.includes(regra.campo) : typeof regra.tipo !== 'string') ||
          !['tem', 'nao'].some(k => typeof regra[k] === 'string' && regra[k])) throw new Error('Critério esperado inválido em ' + c.id);
        for (const k of ['tem', 'nao']) if (regra[k]) new RegExp(regra[k], 's');
      }
    }
  }
  return casos;
}

function erros(regras, obter) {
  return regras.filter(r => {
    const valor = obter(r);
    return (r.tem && !new RegExp(r.tem, 's').test(valor)) || (r.nao && new RegExp(r.nao, 's').test(valor));
  });
}

function lerDocumentacao(arquivo, id, caso) {
  const linhas = fs.readFileSync(arquivo, 'utf8').trim().split('\n').map(JSON.parse);
  if (linhas.length !== 1 || linhas[0].id !== id || typeof linhas[0].texto !== 'string') throw new Error('Resposta local sem o caso esperado.');
  caso.saida_modelo = linhas[0].texto;
  // Mesmo formato que conferir.mjs aceita para o modelo local, com validação oficial.
  const json = linhas[0].texto.replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  const result = JSON.parse(json);
  caso.campos_nao_atendidos = campos.filter(k => typeof result?.[k] !== 'string');
  if (!campos.some(k => typeof result?.[k] === 'string' && result[k].trim())) caso.campos_nao_atendidos = [...campos];
  caso.campos_fora_contrato = Object.keys(result || {}).filter(k => !campos.includes(k));
  return validateCoreTextResponse(envelope(result));
}

function respostaSite(docs, revisao, transcript, cfg) {
  const result = cfg.upper ? Object.fromEntries(campos.map(k => [k, docs[k].toLocaleUpperCase('pt-BR')])) : docs;
  validateCoreTextResponse(envelope(result));
  return {
    fields: { ...result, hipotese_diagnostica: '', orientacoes_alta: '', sugestoes_perguntas: '', meta_cid: '' },
    medication_review: revisao.medication_review,
    assessment_source: 'model_extracted_unverified',
    provider: 'nexa-core',
    model: basename(cfg.pesos) + ' + ' + basename(cfg.modelo),
    stages: ['transcription', 'documentation'],
    pipeline_version: 'core-offline/1',
    ...(cfg.transcript ? { transcript: transcript.slice(0, 150000), transcript_source: 'server_transcription', transcript_is_training_label: false } : {}),
    style_source: 'none', style_example_count: 0,
  };
}

export function ensaiar({ casos, pasta, cfg, executar = executarLocal }) {
  validarCasos(casos);
  const rel = { schema: 'nexa-core-offline/1', sintetico: true, elegivel_avaliacao: false, elegivel_treino: false,
    funcoes, casos: [] };
  const salvar = () => {
    gravar(join(pasta, 'relatorio.json'), rel);
    fs.writeFileSync(join(pasta, 'relatorio.md'), markdown(rel));
  };
  for (const c of casos) {
    const r = { id: c.id, etapas: {}, campos_nao_atendidos: [...campos],
      criterios: { transcricao: c.esperado.transcricao.length, texto: c.esperado.texto.length } };
    rel.casos.push(r);
    const dir = join(pasta, c.id);
    fs.mkdirSync(dir);
    const arq = nome => join(dir, nome);
    let etapa;
    const rodar = (nome, comando, args) => {
      etapa = nome;
      r.etapas[nome] = executar({ etapa: nome, comando, args, pasta: dir });
      if (!r.etapas[nome].sucesso) throw new Error(r.etapas[nome].mensagem || 'Processo local falhou.');
    };
    try {
      etapa = 'audio';
      gravar(arq('falas.json'), c.falas);
      rodar('audio', cfg.python, [join(aqui, 'audio.py'), arq('falas.json'), arq('consulta.wav'), cfg.medico, cfg.paciente]);
      if (!fs.statSync(arq('consulta.wav')).size) throw new Error('Áudio vazio.');
      rodar('transcricao', cfg.whisper, ['-m', cfg.pesos, '-l', 'pt', '-t', '4', '-f', arq('consulta.wav'), '-oj', '-of', arq('whisper'), ...(cfg.gpu ? [] : ['-ng'])]);
      const raw = ler(arq('whisper.json'));
      if (raw.params?.language !== 'pt' || raw.params?.translate !== false || !Array.isArray(raw.transcription)) throw new Error('Transcrição fora do formato Whisper em português.');
      r.transcricao = raw.transcription.map(s => s.text.trim()).filter(Boolean).join('\n');
      if (!r.transcricao.trim()) throw new Error('Transcrição vazia.');
      fs.writeFileSync(arq('transcricao.txt'), r.transcricao);
      r.transcricao_erros = erros(c.esperado.transcricao, () => plano(r.transcricao));
      etapa = 'prontuario';
      // O modelo recebe exclusivamente a transcrição, sem falas de referência ou respostas esperadas.
      const prefixo = fs.readFileSync(join(aqui, '../core-texto-local/instrucao-curta.txt'), 'utf8') +
        '\nA transcrição pode vir sem identificação de falantes. Não invente papéis; use a atribuição apenas se a conversa permitir.\n';
      fs.writeFileSync(arq('pedidos.jsonl'), [JSON.stringify({ prefixo }), JSON.stringify({ id: c.id, resto: r.transcricao })].join('\n') + '\n');
      rodar('prontuario', cfg.python, [join(aqui, '../core-texto-local/gerar.py'), cfg.modelo, arq('pedidos.jsonl'), arq('gerado.jsonl')]);
      const docs = lerDocumentacao(arq('gerado.jsonl'), c.id, r);
      r.core_text_cru = envelope(docs);
      r.texto_cru_erros = erros(c.esperado.texto, e => normal(docs[e.campo]));
      gravar(arq('cru.json'), r.core_text_cru);
      r.campos_nao_atendidos = [...campos];
      rodar('ajustar', process.execPath, [join(aqui, 'etapa-texto.mjs'), 'ajustar', arq('cru.json'), arq('transcricao.txt'), arq('ajustado.json')]);
      const ajustado = validateCoreTextResponse(ler(arq('ajustado.json')));
      r.core_text_ajustado = envelope(ajustado);
      r.texto_erros = erros(c.esperado.texto, e => normal(ajustado[e.campo]));
      r.campos_nao_atendidos = [...new Set(r.texto_erros.map(e => e.campo))];
      rodar('revisar', process.execPath, [join(aqui, 'etapa-texto.mjs'), 'revisar', arq('ajustado.json'), arq('transcricao.txt'), arq('revisao.json')]);
      r.revisao = ler(arq('revisao.json'));
      if (!Array.isArray(r.revisao.avisos) || !Array.isArray(r.revisao.medication_review?.alerts) ||
        typeof r.revisao.medication_review.requires_review !== 'boolean') throw new Error('Revisão inválida.');
      r.resposta_site = respostaSite(ajustado, r.revisao, r.transcricao, cfg);
      gravar(arq('resposta-site.json'), r.resposta_site);
    } catch (e) {
      r.erro = { etapa, mensagem: e.message };
    }
    salvar();
  }
  return rel;
}

function main() {
  const casos = validarCasos(ler(resolve(process.argv[2] || join(aqui, 'casos.json'))));
  const pasta = fs.mkdtempSync(join('/tmp', 'nexa-core-offline-'));
  console.log('Relatório e áudio inventado em', pasta);
  let cfg;
  try {
    cfg = configurar();
  } catch (e) {
    const r = { schema: 'nexa-core-offline/1', sintetico: true, elegivel_avaliacao: false, elegivel_treino: false,
      erro_configuracao: e.message, funcoes, casos: [] };
    gravar(join(pasta, 'relatorio.json'), r);
    fs.writeFileSync(join(pasta, 'relatorio.md'), markdown(r));
    throw e;
  }
  const rel = ensaiar({ casos, pasta, cfg });
  if (rel.casos.some(c => c.erro)) process.exitCode = 1;
  console.log(rel.casos.filter(c => !c.erro).length + '/' + casos.length + ' casos concluídos. Leia relatorio.md.');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
