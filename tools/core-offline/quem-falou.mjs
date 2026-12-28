// Inferência de papel por texto e, opcionalmente, voz. Sem falas de referência.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lerWav, fazerWav } from './wav.mjs';
import { validateSpeakerSegments } from '../../supabase/functions/_shared/nexa-speaker-contract.mjs';
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palavras = s => normal(s).match(/[a-z0-9]+/g) || [];
const INCERTO = 'INCERTO';
const responsavel = /\bsou (?:a |o )?(?:mae|pai|responsavel|acompanhante)\b/;
const relatoCrianca = /\b(?:meu filho|minha filha|meu menino|minha menina)\b.*\b(?:esta|teve|ficou|comeu|vomitou|sentiu|reclamou|nao quer)\b/;
const relato = /^(?:eu )?(?:uso|tomo|tomei|tenho|tive|senti|sinto|vomitei|acordei|estou com|to com|nao (?:uso|tomo|tenho|tive|sinto|senti))\b|\b(?:eu (?:tenho|tive|sinto|senti|uso|tomo|tomei|estou|to|fiquei|acordei|comecei|nao tenho)|minha dor|me doi)\b/;
const pergunta = /\b(?:me conta|me diga|me mostre|onde doi|desde quando|quantas vezes|quantos anos|sentiu|teve|vomitou|tomou|tem (?:alguma? (?:doenca|alergia|comorbidade|problema de saude)|febre|dor|tosse|diabetes)|usa (?:algum|alguma|remedio)|consegue (?:andar|respirar|dormir)|percebeu|doeu)\b/;
const orientacao = /^(?:por favor,? )?(?:respire|deite|sente-se|levante|abra a boca|mostre|pode se sentar|vou (?:examinar|auscultar|medir|apalpar|anotar|conferir))\b/;
const resposta = /^(?:nao|sim|nenhum[a]?|nunca|tambem nao|isso|acho que (?:sim|nao)|faz |desde |foi |de manha|a noite|\d+)\b/;

export function quemFalou(transcricao) {
  let interlocutor = null, anterior = null, acompanhantePresente = false;
  return (Array.isArray(transcricao) ? transcricao : transcricao.split(/\r?\n/)).filter(l => l.trim()).map(texto => {
    const pistas = [];
    // Uma linha do Whisper pode conter pergunta e resposta. Nessa situação,
    // conservar a linha inteira como incerta, sem inventar uma troca de voz.
    const frases = texto.match(/[^.!?]+[.!?]?/g) || [texto];
    for (const frase of frases) {
      const t = normal(frase).trim();
      if (!t) continue;
      let papel = INCERTO, motivo = 'texto sem pista suficiente';
      const alvo = /\b(?:seu filho|sua filha|a crianca)\b|^mae,/.test(t) ? 'ACOMPANHANTE' : null;
      if (/\?$/.test(t)) {
        if (pergunta.test(t) && !/^(?:eu |posso |sera que |mas eu )/.test(t) && !relato.test(t) && !/\b(?:quanto tempo vai|o resultado|me atender|para mim)\b/.test(t)) {
          papel = 'MÉDICO'; motivo = 'pergunta sobre o atendimento';
        }
      } else if (orientacao.test(t)) {
        papel = 'MÉDICO'; motivo = 'pedido de exame ou organização do atendimento';
      } else if (responsavel.test(t) || ((acompanhantePresente || anterior?.alvo === 'ACOMPANHANTE') && relatoCrianca.test(t))) {
        papel = 'ACOMPANHANTE'; motivo = 'relato sobre a criança ou identificação como responsável';
      } else if (/^mae,?\s+(?:eu |meu ouvido |minha barriga )/.test(t) && /\b(?:dor|doi|doendo|sinto|senti)\b/.test(t)) {
        papel = 'PACIENTE'; motivo = 'fala de sintoma próprio dirigida à mãe';
      } else if (relato.test(t) && !acompanhantePresente) {
        papel = 'PACIENTE'; motivo = 'relato de saúde em primeira pessoa';
      } else if (anterior?.pergunta && resposta.test(t) && (anterior.alvo || (!acompanhantePresente && interlocutor))) {
        papel = anterior.alvo || interlocutor; motivo = 'resposta curta após pergunta, com interlocutor indicado pelo texto';
      }
      pistas.push({ papel, motivo });
      if (papel === 'ACOMPANHANTE') acompanhantePresente = true;
      if (papel === 'PACIENTE' || papel === 'ACOMPANHANTE') interlocutor = papel;
      anterior = { pergunta: papel === 'MÉDICO' && /\?$/.test(t), alvo };
    }
    const papeis = new Set(pistas.map(p => p.papel));
    const unica = papeis.size === 1;
    return { texto, papel: unica ? pistas[0].papel : INCERTO,
      motivo: unica ? pistas[0].motivo : 'pistas diferentes ou insuficientes na mesma linha' };
  });
}

const papeis = ['MÉDICO', 'PACIENTE', 'ACOMPANHANTE'];
const FOLGA_MINIMA = .15;
const trechos = raw => raw.transcription.filter(t => t.text.trim());
export const semVoz = raw => trechos(raw).map(t => ({ texto: t.text.trim(), grupo: null, folga: 0, papel: INCERTO }));

// Só vota uma pista direta, com voz suficientemente próxima do próprio grupo.
// Dois votos líquidos e pelo menos 2/3 dos votos são necessários em cada grupo.
export function votarPapeis(vozes) {
  const texto = quemFalou(vozes.map(v => v.texto));
  const grupos = new Map();
  const diretos = new Set(texto.filter(l => l.papel !== INCERTO && !l.motivo.startsWith('resposta curta')).map(l => l.papel));
  for (const [i, v] of vozes.entries()) {
    if (v.grupo === null || v.folga < FOLGA_MINIMA) continue;
    if (!grupos.has(v.grupo)) grupos.set(v.grupo, [0, 0, 0]);
    const papel = papeis.indexOf(texto[i].papel);
    if (papel >= 0 && !texto[i].motivo.startsWith('resposta curta')) grupos.get(v.grupo)[papel]++;
  }
  const resultado = new Map();
  for (const [grupo, votos] of grupos) {
    const [primeiro, segundo] = [...votos].sort((a, b) => b - a);
    const total = votos.reduce((a, b) => a + b, 0);
    if (primeiro - segundo >= 2 && primeiro >= 2 * total / 3) resultado.set(grupo, papeis[votos.indexOf(primeiro)]);
  }
  const distintos = new Set(resultado.values());
  const seguro = diretos.size <= 2 && grupos.size === 2 && resultado.size === 2 && distintos.size === 2 && distintos.has('MÉDICO');
  return vozes.map((v, i) => {
    const estimado = resultado.get(v.grupo);
    const conflito = texto[i].papel !== INCERTO && texto[i].papel !== estimado && !texto[i].motivo.startsWith('resposta curta');
    const misto = texto[i].motivo === 'pistas diferentes ou insuficientes na mesma linha';
    const grupoIncerto = misto || diretos.size > 2;
    return { texto: v.texto, grupo: grupoIncerto ? null : v.grupo, folga: grupoIncerto ? 0 : v.folga,
      papel: seguro && v.folga >= FOLGA_MINIMA && estimado && !conflito && !misto ? estimado : INCERTO };
  });
}

// Um processo local recebe WAV e tempos pelo stdin. Nenhuma medida de voz
// sai do Python; nem áudio nem vetores são escritos em arquivos adicionais.
export function quemFalouPorVoz(wav, raw, { python = join(homedir(), 'nexa-core-lab/.venv/bin/python'), iniciar = spawnSync } = {}) {
  lerWav(wav);
  const linhas = trechos(raw).map(t => ({ text: t.text, offsets: t.offsets }));
  if (!linhas.length) return [];
  const processo = iniciar('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network*)', python, '-I', '-B',
    fileURLToPath(new URL('./vozes.py', import.meta.url)), '--stdin'], {
    input: JSON.stringify({ wav: wav.toString('base64'), transcription: linhas }), encoding: 'utf8', maxBuffer: 4_000_000, timeout: 30_000,
    env: { HOME: homedir(), PATH: '/usr/bin:/bin:/usr/sbin:/sbin', OPENBLAS_NUM_THREADS: '1', VECLIB_MAXIMUM_THREADS: '1', OMP_NUM_THREADS: '1' },
  });
  if (processo.status !== 0 || processo.error) throw Error('Não foi possível comparar as vozes localmente. Confira o Python e o numpy.');
  const vozes = JSON.parse(processo.stdout);
  if (!Array.isArray(vozes) || vozes.length !== linhas.length || vozes.some((v, i) =>
    v?.texto !== linhas[i].text.trim() || ![null, 0, 1].includes(v.grupo) || !Number.isFinite(v.folga) || v.folga < 0 || v.folga > 1)) {
    throw Error('Resultado de voz inválido.');
  }
  return votarPapeis(vozes);
}

// Contrato do site: locutor acústico, tempos em segundos e texto. Um trecho
// sem grupo seguro recebe um identificador próprio, para não juntar vozes.
export function segmentosSite(raw, linhas) {
  const segmentos = trechos(raw);
  if (segmentos.length !== linhas.length || segmentos.some((t, i) => t.text.trim() !== linhas[i].texto)) throw Error('Trechos e papéis não correspondem.');
  return { segments: validateSpeakerSegments(segmentos.map((t, i) => ({
    speaker: linhas[i].grupo === null || linhas[i].folga < FOLGA_MINIMA ? 'INCERTO_' + (i + 1) : 'AB'[linhas[i].grupo],
    start: Number.isFinite(t.offsets?.from) ? t.offsets.from / 1000 : NaN,
    end: Number.isFinite(t.offsets?.to) ? t.offsets.to / 1000 : NaN,
    text: linhas[i].texto,
  }))) };
}

// Cada atualização reagrupa a consulta em memória. A confirmação é ligada
// ao índice imutável do trecho, pois os números dos grupos podem mudar.
export function criarQuemFalouAoVivo({ identificar = quemFalouPorVoz, ...opcoes } = {}) {
  let pcm = Buffer.alloc(0), raw = { transcription: [] }, estimativas = [], linhas = [], aviso = null;
  const confirmacoes = [];
  const aplicar = estimativas => {
    const confirmados = new Map(confirmacoes.map(c => [c.indice, c.papel]));
    const contraditos = new Set(estimativas.filter((l, i) => confirmados.has(i) && l.papel !== confirmados.get(i)).map(l => l.grupo));
    return estimativas.map((l, i) => ({ texto: l.texto, grupo: l.grupo, folga: l.folga,
      papel: confirmados.get(i) ?? (contraditos.has(l.grupo) ? INCERTO : l.papel) }));
  };
  const atuais = () => structuredClone(linhas);
  return {
    receber(wav, trecho) {
      const novo = lerWav(wav), inicio = Math.floor(pcm.length / 32);
      const novos = trechos(trecho).map(t => ({ text: t.text, offsets: {
        from: Number.isInteger(t.offsets?.from) && t.offsets.from >= 0 ? inicio + t.offsets.from : null,
        to: Number.isInteger(t.offsets?.to) && t.offsets.to <= novo.length / 32 ? inicio + t.offsets.to : null,
      } }));
      const proximo = { transcription: [...raw.transcription, ...novos] };
      const audio = Buffer.concat([pcm, novo]);
      try {
        estimativas = identificar(fazerWav(audio), proximo, opcoes);
        aviso = null;
      } catch {
        estimativas = semVoz(proximo);
        aviso = 'Comparação de voz indisponível. Papéis sem confirmação ficaram incertos.';
      }
      pcm = audio; raw = proximo; linhas = aplicar(estimativas);
      return atuais();
    },
    confirmar(indice, papel) {
      if (!Number.isInteger(indice) || !linhas[indice] || !papeis.includes(papel)) throw Error('Escolha um trecho e um papel válido.');
      confirmacoes.push({ indice, papel, at: new Date().toISOString() });
      linhas = aplicar(estimativas);
      return atuais();
    },
    atuais,
    get aviso() { return aviso; },
    historicoConfirmacoes: () => structuredClone(confirmacoes),
    encerrar() { pcm.fill(0); pcm = Buffer.alloc(0); raw = { transcription: [] }; estimativas = []; linhas = []; aviso = null; confirmacoes.length = 0; },
  };
}

export const comPapeis = linhas => linhas.map(l => l.papel + ': ' + l.texto).join('\n');

// Alinhamento por distância de edição de palavras, em ordem. Só palavras
// iguais alinhadas entram no placar de papel. Trocas e lacunas ficam separadas.
export function medirQuemFalou(linhas, falas) {
  const rotulos = { médico: 'MÉDICO', paciente: 'PACIENTE', mãe: 'ACOMPANHANTE', acompanhante: 'ACOMPANHANTE' };
  const a = falas.flatMap(f => palavras(f.texto).map(p => ({ p, papel: rotulos[f.quem] })));
  const b = linhas.flatMap(l => palavras(l.texto).map(p => ({ p, papel: l.papel })));
  const d = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + Number(a[i-1].p !== b[j-1].p));
  }
  const r = { acerto: 0, erro: 0, incerto: 0, palavras_referencia: a.length, palavras_transcritas: b.length,
    referencia_sem_par: 0, transcricao_sem_par: 0 };
  let i = a.length, j = b.length;
  while (i || j) {
    if (i && j && a[i-1].p === b[j-1].p && d[i][j] === d[i-1][j-1]) {
      const papel = b[--j].papel;
      r[papel === INCERTO ? 'incerto' : papel === a[i-1].papel ? 'acerto' : 'erro']++;
      i--;
    } else if (i && d[i][j] === d[i-1][j] + 1) {
      r.referencia_sem_par++; i--;
    } else if (j && d[i][j] === d[i][j-1] + 1) {
      r.transcricao_sem_par++; j--;
    } else {
      r.referencia_sem_par++; r.transcricao_sem_par++; i--; j--;
    }
  }
  return r;
}
