// Inferência de papel por texto, sem acesso às vozes ou às falas de referência.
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
  return transcricao.split(/\r?\n/).filter(l => l.trim()).map(texto => {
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
