import fs from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { documentationSchema, TEXT_API_CONTRACT, validateCoreTextResponse } from '../../supabase/functions/_shared/nexa-core-text-adapter.mjs';
import { funcoes, markdown } from './relatorio.mjs';
import { SPEAKERS_OFFLINE_VERSION, SpeakersOfflineAuditSchema, OFFLINE_PIPELINE_VERSION } from '../../core/schemas/radar-record.mjs';
import { assertValid } from '../../core/schemas/engine.mjs';
import { quemFalou, quemFalouPorVoz, segmentosSite, semVoz, comPapeis, medirQuemFalou } from './quem-falou.mjs';
import { lerWav, somarRuido, niveisRuido } from './wav.mjs';
import { separar, pedidoUmPar, queixaInicial } from './fatos/pedacos.mjs';
import { prontuarioPorFatos } from './fatos/montar.mjs';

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
    acompanhante: env.NEXA_VOZ_ACOMPANHANTE || 'Felipe',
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
      (c.classe != null && c.classe !== 'desenvolvimento') || c.elegivel_avaliacao === true || c.elegivel_treino === true ||
      !c.falas.every(f => ['médico', 'paciente', 'mãe', 'acompanhante'].includes(f?.quem) && typeof f.texto === 'string' && f.texto.trim()) ||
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

export const medirTexto = (caso, docs) => erros(caso.esperado.texto, e => normal(docs[e.campo]));

function lerDocumentacao(linha, id, caso) {
  if (linha?.id !== id || typeof linha.texto !== 'string') throw new Error('Resposta local sem o caso esperado.');
  caso.saida_modelo = linha.texto;
  caso.geracao_segundos = linha.segundos ?? null;
  // Mesmo formato que conferir.mjs aceita para o modelo local, com validação oficial.
  const json = linha.texto.replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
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
    pipeline_version: OFFLINE_PIPELINE_VERSION,
    ...(cfg.transcript ? { transcript: transcript.slice(0, 150000), transcript_source: 'server_transcription', transcript_is_training_label: false } : {}),
    style_source: 'none', style_example_count: 0,
  };
}

// A tela e o ensaio usam exatamente os mesmos pedidos e a mesma conferência.
function transcreverConsulta(arq, cfg, rodar) {
  rodar('transcricao', cfg.whisper, ['-m', cfg.pesos, '-l', 'pt', '-t', '4', '-f', arq('consulta.wav'), '-oj', '-of', arq('whisper'), ...(cfg.gpu ? [] : ['-ng'])]);
  const raw = ler(arq('whisper.json'));
  if (raw.params?.language !== 'pt' || raw.params?.translate !== false || !Array.isArray(raw.transcription)) throw new Error('Transcrição fora do formato Whisper em português.');
  const transcricao = raw.transcription.map(s => s.text.trim()).filter(Boolean).join('\n');
  if (!transcricao.trim()) throw new Error('Transcrição vazia.');
  fs.writeFileSync(arq('transcricao.txt'), transcricao);
  return { raw, transcricao };
}

function identificarConsulta(wav, raw, cfg, identificarVoz = quemFalouPorVoz) {
  try {
    return { linhas: identificarVoz(wav, raw, { python: cfg.python }) };
  } catch {
    return { linhas: semVoz(raw), aviso: 'Comparação de voz indisponível. Todos os papéis ficaram incertos.' };
  }
}

const prepararPares = (texto, id) => separar(texto, 1).map((pares, i) => ({ id: id + '#' + i, pares }));

function gerarLeitura(arq, cfg, rodar, pedidos, pedacos, fatos, soFatos) {
  const prefixo = soFatos ? '' : fs.readFileSync(join(aqui, '../core-texto-local/instrucao-curta.txt'), 'utf8') +
    '\nA transcrição pode vir sem identificação de falantes. Os papéis indicados são estimativas sem confirmação médica. INCERTO significa que não se sabe quem falou. Use apenas o que a conversa sustenta.\n';
  const prefixoFatos = fatos ? fs.readFileSync(join(aqui, 'fatos/instrucao-um-par.txt'), 'utf8') : '';
  const queixa = queixaInicial(pedacos.flatMap(p => p.pares));
  const entradas = fatos ? [...pedidos.map(p => ({ ...p, resto: prefixo + p.resto })), ...pedacos.map(p => ({ id: p.id, resto: pedidoUmPar(prefixoFatos, p.pares[0], queixa) }))] : pedidos;
  fs.writeFileSync(arq('pedidos.jsonl'), [JSON.stringify({ prefixo: fatos ? '' : prefixo }), ...entradas.map(p => JSON.stringify(p))].join('\n') + '\n');
  rodar('prontuario', cfg.python, [join(aqui, '../core-texto-local/gerar.py'), cfg.modelo, arq('pedidos.jsonl'), arq('gerado.jsonl')]);
  const gerados = fs.readFileSync(arq('gerado.jsonl'), 'utf8').trim().split('\n');
  if (gerados.length !== entradas.length) throw Error('Quantidade de respostas fora do esperado.');
  return gerados;
}

function conferirLeitura(pedacos, gerados, transcricao, aoMontar, aoConferir = () => {}) {
  const saidas = gerados.map(JSON.parse);
  if (saidas.length !== pedacos.length || saidas.some((s, i) => s.id !== pedacos[i].id || typeof s.texto !== 'string')) throw Error('Respostas dos pedaços fora do esperado.');
  aoConferir();
  const audit = prontuarioPorFatos(pedacos.map((p, i) => ({ ...p, saida: saidas[i].texto })), transcricao, aoMontar);
  return { audit, saidas };
}

export function processarConsulta({ pasta, cfg, somenteTexto, executar = executarLocal, identificarVoz = quemFalouPorVoz, progresso = () => {} }) {
  const arq = nome => join(pasta, nome);
  const tempos = {};
  let etapa, inicio;
  function passar(nome) {
    if (etapa) tempos[etapa] = Number(((performance.now() - inicio) / 1000).toFixed(3));
    etapa = nome;
    inicio = performance.now();
    progresso(etapa, { ...tempos });
  }
  const rodar = (nome, comando, args) => {
    const r = executar({ etapa: nome, comando, args, pasta });
    if (!r.sucesso) throw Error('Falha no modelo local. Confira os caminhos e tente novamente.');
  };
  passar('transcricao');
  const { raw, transcricao } = transcreverConsulta(arq, cfg, rodar);
  passar('quem_falou');
  let { linhas, aviso } = somenteTexto ? { linhas: quemFalou(transcricao) } : identificarConsulta(fs.readFileSync(arq('consulta.wav')), raw, cfg, identificarVoz);
  // Sem nenhuma voz separada, os papéis incertos não ajudam: segue só pelo texto.
  const semPapeis = !somenteTexto && linhas.every(l => l.papel === 'INCERTO');
  if (semPapeis) {
    linhas = quemFalou(transcricao);
    aviso ||= 'Não deu para separar as vozes. Usei só o texto da conversa.';
  }
  passar('leitura');
  const pedacos = prepararPares(somenteTexto || semPapeis ? transcricao : comPapeis(linhas), 'inventado-voz');
  const gerados = gerarLeitura(arq, cfg, rodar, [], pedacos, true, true);
  passar('conferencia');
  const { audit } = conferirLeitura(pedacos, gerados, transcricao, () => passar('montagem'));
  passar(null);
  const tipos = { medication_missing: 'remédio ausente', volume_missing: 'volume ausente',
    quantity_missing: 'quantidade ausente', frequency_missing: 'frequência ausente', reported_name_changed: 'nome alterado' };
  const avisos = [...(aviso ? [aviso] : []), ...audit.revisao.avisos,
    ...audit.revisao.medication_review.alerts.map(a => 'Confira ' + a.reported_name + ': ' + (tipos[a.code] || 'medicação') + '.')];
  if (audit.auditoria.descartes.length) avisos.push(audit.auditoria.descartes.length + ' trecho(s) da leitura recusado(s). Confira possíveis faltas.');
  return { transcricao, conversa: linhas.map(({ texto, papel }) => ({ texto, papel })),
    prontuario: audit.resposta.result, frases: audit.auditoria.frases, avisos: [...new Set(avisos)], tempos };
}

export function ensaiar({ casos, pasta, cfg, executar = executarLocal, identificar = false, ruido = null, fatos = false, soFatos = false, identificarVoz = quemFalouPorVoz }) {
  if (ruido !== null && !Object.hasOwn(niveisRuido, ruido)) throw Error('Escolha ruído leve ou forte.');
  fatos ||= soFatos;
  validarCasos(casos);
  const rel = { schema: 'nexa-core-offline/1', sintetico: true, elegivel_avaliacao: false, elegivel_treino: false,
    classe: 'desenvolvimento', identificar, ruido, ...(fatos ? { fatos: true } : {}), ...(soFatos ? { so_fatos: true } : {}), funcoes, casos: [] };
  const salvar = () => {
    gravar(join(pasta, 'relatorio.json'), rel);
    fs.writeFileSync(join(pasta, 'relatorio.md'), markdown(rel));
  };
  for (const c of casos) {
    const r = { id: c.id, etapas: {}, ...(soFatos ? {} : { campos_nao_atendidos: [...campos] }),
      criterios: { transcricao: c.esperado.transcricao.length, texto: c.esperado.texto.length } };
    rel.casos.push(r);
    const dir = join(pasta, c.id);
    fs.mkdirSync(dir);
    const arq = nome => join(dir, nome);
    const inicio = performance.now();
    let etapa;
    const rodar = (nome, comando, args) => {
      etapa = nome;
      r.etapas[nome] = executar({ etapa: nome, comando, args, pasta: dir });
      if (!r.etapas[nome].sucesso) throw new Error(r.etapas[nome].mensagem || 'Processo local falhou.');
    };
    try {
      etapa = 'audio';
      gravar(arq('falas.json'), c.falas);
      rodar('audio', cfg.python, [join(aqui, 'audio.py'), arq('falas.json'), arq('consulta.wav'), cfg.medico, cfg.paciente, cfg.acompanhante || 'Felipe']);
      let wav = fs.readFileSync(arq('consulta.wav'));
      if (!wav.length) throw new Error('Áudio vazio.');
      r.audio_segundos = lerWav(wav).length / 32000;
      if (ruido) {
        etapa = 'ruido';
        const resultado = somarRuido(wav, ruido);
        fs.writeFileSync(arq('consulta-limpa.wav'), wav);
        wav = resultado.wav;
        fs.writeFileSync(arq('consulta.wav'), wav);
        r.ruido = resultado.medicao;
      }
      const { raw, transcricao } = transcreverConsulta(arq, cfg, rodar);
      r.transcricao = transcricao;
      r.transcricao_erros = erros(c.esperado.transcricao, () => plano(r.transcricao));
      const pedidos = soFatos ? [] : [{ id: c.id, resto: r.transcricao }];
      if (identificar) {
        etapa = 'quem_falou';
        const somenteTexto = quemFalou(r.transcricao);
        r.quem_falou_texto = { origem: 'inferencia_textual', confirmado_pelo_medico: false, linhas: somenteTexto, medida: medirQuemFalou(somenteTexto, c.falas) };
        const inicioVoz = performance.now();
        const { linhas, aviso } = identificarConsulta(wav, raw, cfg, identificarVoz);
        r.etapas.quem_falou = { sucesso: !aviso, segundos: Number(((performance.now() - inicioVoz) / 1000).toFixed(3)), ...(aviso ? { mensagem: aviso } : {}) };
        const texto = comPapeis(linhas);
        r.quem_falou = { schema_version: SPEAKERS_OFFLINE_VERSION, sintetico: true, classe: 'desenvolvimento', elegivel_avaliacao: false, elegivel_treino: false, origem: 'inferencia_voz_texto', confirmado_pelo_medico: false, linhas, medida: medirQuemFalou(linhas, c.falas), ...(aviso ? { aviso } : {}) };
        gravar(arq('quem-falou-texto.json'), r.quem_falou_texto);
        try {
          gravar(arq('consultation-speakers.json'), segmentosSite(raw, linhas));
        } catch {
          r.quem_falou.aviso_segmentos = 'Tempos ausentes ou inválidos. Não foi possível montar os segmentos do site.';
        }
        gravar(arq('quem-falou.json'), assertValid(SpeakersOfflineAuditSchema, r.quem_falou));
        fs.writeFileSync(arq('transcricao-com-papeis.txt'), texto);
        if (!soFatos) pedidos.push({ id: c.id + '-com-papeis', resto: texto });
      }
      const pedacos = fatos ? prepararPares(r.quem_falou ? comPapeis(r.quem_falou.linhas) : r.transcricao, c.id) : [];
      let gerados = [];
      try {
        etapa = 'prontuario';
        gerados = gerarLeitura(arq, cfg, rodar, pedidos, pedacos, fatos, soFatos);
        for (const [i, pedido] of pedidos.entries()) {
          const variante = i > 0;
          const resultado = variante ? (r.com_quem_falou = { campos_nao_atendidos: [...campos] }) : r;
          const nome = base => arq(variante ? 'com-papeis-' + base : base);
          const passo = base => variante ? base + '_com_papeis' : base;
          try {
            etapa = passo('prontuario');
            const docs = lerDocumentacao(JSON.parse(gerados[i]), pedido.id, resultado);
            resultado.core_text_cru = envelope(docs);
            resultado.texto_cru_erros = medirTexto(c, docs);
            gravar(nome('cru.json'), resultado.core_text_cru);
            resultado.campos_nao_atendidos = [...campos];
            // A normalização de origem recebe a fala original. Os papéis
            // estimados servem ao modelo e à revisão consultiva.
            rodar(passo('ajustar'), process.execPath, [join(aqui, 'etapa-texto.mjs'), 'ajustar', nome('cru.json'), arq('transcricao.txt'), nome('ajustado.json')]);
            const ajustado = validateCoreTextResponse(ler(nome('ajustado.json')));
            resultado.core_text_ajustado = envelope(ajustado);
            resultado.texto_erros = medirTexto(c, ajustado);
            resultado.campos_nao_atendidos = [...new Set(resultado.texto_erros.map(e => e.campo))];
            rodar(passo('revisar'), process.execPath, [join(aqui, 'etapa-texto.mjs'), 'revisar', nome('ajustado.json'), arq(variante ? 'transcricao-com-papeis.txt' : 'transcricao.txt'), nome('revisao.json')]);
            const revisao = ler(nome('revisao.json'));
            if (!Array.isArray(revisao?.avisos) || !Array.isArray(revisao.medication_review?.alerts) ||
              typeof revisao.medication_review.requires_review !== 'boolean') throw new Error('Revisão inválida.');
            resultado.revisao = revisao;
            resultado.resposta_site = respostaSite(ajustado, revisao, r.transcricao, cfg);
            gravar(nome('resposta-site.json'), resultado.resposta_site);
          } catch (e) {
            resultado.erro = { etapa, mensagem: e.message };
          }
        }
      } catch (e) {
        r.erro = { etapa, mensagem: e.message };
      }
      if (fatos) {
        const v = r.por_fatos = {};
        try {
          etapa = 'prontuario_fatos';
          let t0;
          const { audit, saidas } = conferirLeitura(pedacos, gerados.slice(pedidos.length), r.transcricao, undefined, () => {
            etapa = 'conferir_montar_fatos';
            t0 = performance.now();
          });
          r.etapas[etapa] = { sucesso: true, segundos: Number(((performance.now() - t0) / 1000).toFixed(3)) };
          gravar(arq('fatos-audit.json'), audit.auditoria);
          gravar(arq('fatos-cru.json'), audit.cru);
          gravar(arq('fatos-ajustado.json'), audit.resposta);
          gravar(arq('fatos-revisao.json'), audit.revisao);
          v.core_text_cru = audit.cru;
          v.core_text_ajustado = audit.resposta;
          v.texto_cru_erros = medirTexto(c, audit.cru.result);
          v.texto_erros = medirTexto(c, audit.resposta.result);
          v.campos_nao_atendidos = [...new Set(v.texto_erros.map(e => e.campo))];
          v.revisao = audit.revisao;
          v.contagem = { pedacos: pedacos.length, aceitos: audit.auditoria.fatos.length, descartes: audit.auditoria.descartes.length, avisos: audit.auditoria.avisos.length };
          v.geracao_segundos = saidas.every(s => typeof s.segundos === 'number') ? saidas.reduce((n, s) => n + s.segundos, 0) : null;
          v.resposta_site = respostaSite(audit.resposta.result, audit.revisao, r.transcricao, cfg);
          gravar(arq('fatos-resposta-site.json'), v.resposta_site);
        } catch (e) {
          v.erro = { etapa, mensagem: e.message };
        }
      }
    } catch (e) {
      r.erro = { etapa, mensagem: e.message };
    }
    r.total_segundos = Number(((performance.now() - inicio) / 1000).toFixed(3));
    salvar();
  }
  return rel;
}

function main() {
  const args = process.argv.slice(2);
  let entrada, identificar = false, ruido = null, fatos = false, soFatos = false;
  while (args.length) {
    const arg = args.shift();
    if (arg === '--quem-falou') identificar = true;
    else if (arg === '--fatos') fatos = true;
    else if (arg === '--so-fatos') soFatos = fatos = true;
    else if (arg === '--ruido') ruido = Object.hasOwn(niveisRuido, args[0]) ? args.shift() : 'leve';
    else if (arg.startsWith('--ruido=')) ruido = arg.slice('--ruido='.length);
    else if (!arg.startsWith('--') && !entrada) entrada = arg;
    else throw Error('Uso: ensaio.mjs [casos.json] [--quem-falou] [--fatos|--so-fatos] [--ruido=leve|forte]');
  }
  if (ruido !== null && !Object.hasOwn(niveisRuido, ruido)) throw Error('Escolha ruído leve ou forte.');
  const casos = validarCasos(ler(resolve(entrada || join(aqui, 'casos.json'))));
  const pasta = fs.mkdtempSync(join('/tmp', 'nexa-core-offline-'));
  console.log('Relatório e áudio inventado em', pasta);
  let cfg;
  try {
    cfg = configurar();
  } catch (e) {
    const r = { schema: 'nexa-core-offline/1', sintetico: true, elegivel_avaliacao: false, elegivel_treino: false,
      classe: 'desenvolvimento', erro_configuracao: e.message, funcoes, casos: [] };
    gravar(join(pasta, 'relatorio.json'), r);
    fs.writeFileSync(join(pasta, 'relatorio.md'), markdown(r));
    throw e;
  }
  const rel = ensaiar({ casos, pasta, cfg, identificar, ruido, fatos, soFatos });
  const concluidos = rel.casos.filter(c => !c.erro && !c.com_quem_falou?.erro && (!fatos || c.por_fatos?.resposta_site)).length;
  if (concluidos !== casos.length) process.exitCode = 1;
  console.log(concluidos + '/' + casos.length + ' casos concluídos. Leia relatorio.md.');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { main(); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
