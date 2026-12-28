import { pergunta, linhasDaConsulta, linhasNumeradas } from './conferir.mjs';

// Corte antes da próxima pergunta, ou entre falas completas quando não há
// perguntas próximas. A pergunta pendente fica sempre junto da resposta.
export function separar(transcricao, alvo = 8) {
  if (!Number.isInteger(alvo) || alvo < 2) throw Error('Informe pelo menos duas linhas por pedaço.');
  const partes = [], linhas = linhasDaConsulta(transcricao);
  let bloco = [];
  for (const linha of linhas) {
    if (bloco.length >= alvo - 1 && !pergunta(bloco.at(-1)) &&
        (pergunta(linha) || bloco.length >= alvo + 2)) {
      partes.push(bloco.join('\n'));
      bloco = [];
    }
    bloco.push(linha);
  }
  if (bloco.length) partes.push(bloco.join('\n'));
  return partes;
}

export const numerar = conversa => linhasNumeradas(conversa).map((l,i) => (i+1)+' '+l).join('\n');
