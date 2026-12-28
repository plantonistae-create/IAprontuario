import { normal } from '../../core-texto-local/numeros.mjs';

const rotulo = /^(m[eé]dic[oa]|paciente|m[aã]e|pai|acompanhante|incerto):\s*/i;
const pergunta = t => t.includes('?');
const falaMedica = t => /^(?:certo[,.! ]+|ent[aã]o[,.! ]+)?(?:vou (?:escutar|examinar|auscultar|pedir|olhar|medir|verificar|dar uma olhada|ver)\b|vamos (?:fazer|examinar|medir|verificar)\b|pode (?:sentar|abrir)|abra |abre |me (?:conte|conta|fala|diga|explique))/i.test(t);
const fala = texto => {
  const m = texto.match(rotulo);
  return { texto: texto.slice(m?.[0].length || 0).trim(), papel: m ? normal(m[1]) : '' };
};

// Um par pode ter só uma fala. A pergunta pendente nunca atravessa outra
// fala médica. Sem rótulos, a pontuação e instruções médicas marcam a troca.
export function montarPares(transcricao) {
  const pares = [];
  let atual;
  const iniciar = p => { atual = { p, r: '', papel: '' }; pares.push(atual); };
  for (const linha of transcricao.split(/\r?\n/).map(t => t.trim()).filter(Boolean)) {
    const { texto, papel } = fala(linha);
    if (!texto) continue;
    const medico = papel === 'medico' || papel === 'medica';
    const incerto = !papel || papel === 'incerto';
    if (medico || incerto && (pergunta(texto) || falaMedica(texto))) {
      // ASR por vezes devolve pergunta e resposta no mesmo trecho.
      const m = incerto && texto.match(/^(.*\?)\s+((?:sim|n[aã]o|nunca|nem|nenhum[a]?|tamb[eé]m|de jeito)\b.*)$/i);
      iniciar(m ? m[1] : texto);
      if (m) atual.r = m[2];
    } else {
      if (!atual || atual.r && papel && atual.papel && papel !== atual.papel) iniciar('');
      atual.r = [atual.r, texto].filter(Boolean).join(' ');
      atual.papel ||= incerto ? '' : papel;
    }
  }
  return pares;
}

export function separar(transcricao, alvo = 6) {
  if (!Number.isInteger(alvo) || alvo < 1) throw Error('Informe pelo menos um par por bloco.');
  const pares = montarPares(transcricao), blocos = [];
  for (let i = 0; i < pares.length; i += alvo) blocos.push(pares.slice(i, i + alvo));
  return blocos;
}

export const numerar = pares => pares.map(({p,r,papel},i) =>
  (i+1) + ' P: ' + p + ' R: ' + (papel ? papel + ': ' : '') + r).join('\n');

// Leitura das entradas já numeradas, por exemplo as saídas reais preservadas.
export function lerPares(pares) {
  if (Array.isArray(pares)) return pares;
  return pares.split(/\r?\n/).filter(Boolean).map((linha,i) => {
    const m = linha.match(/^(\d+) P: (.*?) R: ?(.*)$/);
    if (!m || +m[1] !== i+1) throw Error('Par fora de ordem.');
    const { texto:r, papel } = fala(m[3]);
    return {p:m[2], r, papel};
  });
}
