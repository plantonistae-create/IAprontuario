import { normal } from '../../core-texto-local/numeros.mjs';

// Separa orações sem cortar valores decimais. As provas continuam no par original.
export const partes = t => t.split(/\s(?=nem (?:tive|teve|tenho|tem|senti|sentiu|sinto|sente) )|(?<!\d),|,(?!\d)|;|[.?](?!\d)|\bmas\b|\bpor[eé]m\b|\b[eé] (?:mais|s[oó])\b|\be (?=(?:n[aã]o|nunca|nem)\b|[\p{L} ]{1,30} (?:sim|n[aã]o)\b)/iu).map(t => t.trim().replace(/[.;]+$/, '')).filter(Boolean);
const fragmentos = r => partes(r).flatMap(t => t.split(/\s+e\s+/i)).map(t => t.trim()).filter(Boolean);
const qualificadores = /\b(?:pouco|menos|mais|muito|demais|ate|so|nao|nunca|sem)\b/g;
const duvida = /\b(?:acho|talvez|parece|quase|nao sei|nao lembro|nao tenho certeza)\b/;

export function detalhesOmitidos(r, fatos, apoiado, nega, radicais) {
  const trechos = fragmentos(r);
  if (trechos.length < 2 && radicais(r).size < 2 && !/\b(?:pouco|menos|mais|muito|demais|ate|so|sem)\b/.test(normal(r))) return [];
  return trechos.filter(t => {
    if (/^(?:certo|obrigad[oa]|pode|claro|beleza|ok|bom dia|boa tarde|boa noite)\b/i.test(t)) return false;
    const fontes = fatos.filter(f => (f.valor === 'nao' || nega(f.fato)) === nega(t));
    const texto = fontes.map(f => f.fato).join(' ');
    const conteudo = t.replace(/^(?:eu )?(?:est[aá]u?|estou|ficou|fiquei|tenho|tem|tive|teve|relata)\s+/i,'');
    return !apoiado(conteudo,'',texto) || (normal(t).match(qualificadores) || []).some(w =>
      !normal(texto).includes(w) && !(/^(?:muito|demais|mais)$/.test(w) && /\b(?:intens|fort|aument)/.test(normal(texto))) &&
      !(/^(?:pouco|menos)$/.test(w) && /\b(?:reduzid|diminuid|leve|pouc)/.test(normal(texto))) && !(/^(?:nao|nunca|sem)$/.test(w) && fontes.some(f => f.valor === 'nao')));
  });
}

// Recuperação literal só em orações independentes, sem condição nem mudança de sujeito.
export function detalheExplicito(trecho, q, r, nega) {
  const t = normal(trecho), resposta = normal(r);
  if (fragmentos(r).length < 2 || /\b(?:se|quando|durante|ou)\b/.test(resposta) || duvida.test(t) ||
      /\b(?:vou|queria)\b/.test(t)) return;
  // "Nem vomitei nem tive enjoo": as duas negativas são do paciente.
  const nem = trecho.match(/\bnem (?:tive|teve|tenho|tem|senti|sentiu|sinto|sente) ([\p{L}]+(?: d[aeo] [\p{L}]+)?)$/iu);
  if (nem && !/^(?:isso|nada|vontade|tempo)\b/i.test(nem[1])) return {valor:'nao',fato:nem[1]};
  const negado = trecho.match(/^(?:n[aã]o (?:o )?(.+)|(.+?) n[aã]o)$/i);
  if (negado && nega(trecho)) {
    const fato = negado[1] || negado[2];
    if (/^trav\w*$/.test(normal(fato)) && /\btrav\w*\b/.test(normal(q))) return {valor:'nao',fato:'travamento'};
    if (normal(fato).split(' ').length <= 3 && normal(q).includes(normal(fato)) && !nega(fato)) return {valor:'nao',fato};
  }
  if (nega(trecho) || duvida.test(resposta) || t.split(' ').length > 12 ||
      /\b(?:medic\w*|remedio|receit\w*|exame|doutor|obrigad\w*|meu|minha|gravid\w*|gesta\w*|amament\w*)\b/.test(t)) return;
  if (/^(?:hoje |ontem )?(?:fui|foi) .*\bao banheiro$/.test(t)) return {valor:'sim',fato:trecho};
  // Verbos de alimentação, funções, sintomas ou eventos observáveis.
  if (/^(?:(?:esta|estou) )?(?:com|beb|mam|dorm|respir|urin|evacu|and|manc|trem|su|sangr|vomit|engasg|toss|vir|inch|endur|perd|ca|do|ard|coc|latej)(?:a|e|i|o|ou|eu|iu|ei|ando|endo|indo|ava|ia|am|em)\b/.test(t))
    return /^doi$/.test(t) ? undefined : {valor:'sim',fato:trecho.replace(/^d[oó]i\b/i,'dor')};
}
