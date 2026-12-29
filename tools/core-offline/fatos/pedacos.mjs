import { normal } from '../../core-texto-local/numeros.mjs';

const rotulo = /^(m[eé]dic[oa]|paciente|m[aã]e|pai|acompanhante|incerto):\s*/i;
const pergunta = t => t.includes('?');
const explicita = Symbol('fala médica explícita');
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
      if (medico) Object.defineProperty(atual,explicita,{value:true});
      if (m) atual.r = m[2];
    } else {
      if (!atual || atual.r && papel && atual.papel && papel !== atual.papel) iniciar('');
      atual.r = [atual.r, texto].filter(Boolean).join(' ');
      atual.papel ||= incerto ? '' : papel;
    }
  }
  return repararPares(pares).filter(({p,r}) => p || r);
}

// Repara pontuação da transcrição sem alterar a fala original nem os índices
// dos blocos de leitura já guardados.
export function repararPares(pares) {
  const marcar = (par,alteracoes) => Object.defineProperty({...par,...alteracoes},'reparo',{
    value:'Confira a separação automática de pergunta e resposta na transcrição.',
  });
  return pares.map((par,i) => {
    const anterior = pares[i-1], seguinte = pares[i+1];
    const abertura = !par.papel && !par[explicita] && (!par.p ? par.r : !par.r ? par.p : '').match(/^((?:(?:bom dia|boa tarde|boa noite|oi|ol[aá])[,!. ]+)?(?:m[aã]e[, ]+)?(?:me (?:fala|conta|diga)[^.!?]*|conta pra mim|pode falar)[.!?])\s+(.+)$/i);
    if (abertura) return marcar(par,{p:abertura[1],r:abertura[2]});
    const resposta = (a,b,c) => a && !a.r && a.p.includes('?') && !a.papel &&
      b && !b.papel && !b[explicita] && (
        /\bou\b/.test(normal(a.p)) && /\b(?:ou )?n[aã]o\?$/i.test(b.p) && /\bsim[.! ]*$/i.test(b.r) && normal(a.p).includes(normal(b.p).replace(/\s+(?:ou )?nao\?$/,'')) && normal(a.p).includes(normal(b.r).replace(/\s+sim[.! ]*$/,'')) ||
        !b.r && c?.p && /^(?:comeu|bebeu|usou|tomou) alguma coisa/i.test(a.p) &&
        /^(?:comeu|bebeu|usou|tomou) (?!algum|alguma|o qu[eê])[^?]+\?$/i.test(b.p) && /\b(?:pela primeira vez|ontem|no domingo|na segunda|na ter[cç]a|na quarta|na quinta|na sexta|no s[aá]bado)\b/i.test(b.p));
    // Uma resposta de tipo sanguíneo pode ter sido pontuada como pergunta.
    const sangue = (a,b) => a && !a.r && /tipo (?:de sangue|sangu[ií]neo)/i.test(a.p) &&
      b && !b.r && !b.papel && !b[explicita] && /^(?:ou?|a|b|ab) (?:positivo|negativo)\?$/i.test(b.p);
    if (sangue(par,seguinte)) return {...par,p:''};
    if (sangue(anterior,par)) return marcar(par,{p:anterior.p,r:par.p});
    if (resposta(par,seguinte,pares[i+2])) return {...par,p:''};
    if (resposta(anterior,par,seguinte)) return marcar(par,{p:anterior.p,r:[par.p,par.r].filter(Boolean).join(' ')});
    return par;
  });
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

// Uma resposta por vez: o modelo não junta nem repete dados de outras respostas.
// A queixa vai só como contexto; o que vier copiado dela sai em semQueixa.
export function pedidoUmPar(instrucao, par, queixa = '') {
  return instrucao + (queixa && par.r !== queixa ? 'QUEIXA: ' + queixa + '\n' : '') + 'P: ' + par.p + ' R: ' + par.r;
}
export const queixaInicial = pares => pares.find(({r}) => r)?.r || '';

const vazias = /^(?:com|sem|para|pela|pelo|que|uma|uns|umas|dos|das|nos|nas|esta|estou|mais|muito|pouco|tem|teve|por|meu|minha|dele|dela|ele|ela|voce|dor|uso)$/;
const conteudo = t => normal(t).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !vazias.test(w));
const parecida = (a,b) => a === b || Math.min(a.length,b.length) >= 4 && a.slice(0,Math.max(4,Math.min(a.length,b.length)-2)) === b.slice(0,Math.max(4,Math.min(a.length,b.length)-2));

// Tira do item só o pedaço que repete a queixa e não aparece neste par.
export function semQueixa(item, par, queixa) {
  if (!queixa || par.r === queixa) return item;
  const doPar = conteudo(par.p+' '+par.r), daQueixa = conteudo(queixa);
  return item.split(/,\s+/).filter(t => {
    const ws = conteudo(t);
    return !ws.length || ws.some(w => doPar.some(x => parecida(w,x))) || !ws.some(w => daQueixa.some(x => parecida(w,x)));
  }).join(', ');
}

// A linha de um par só vem sem número: coloca no formato das demais.
export function saidaUmPar(saida, par, queixa, rejeitar = () => {}) {
  const linha = saida.replace(/<think>[\s\S]*?<\/think>/g,'').split(/\r?\n/).map(l => l.trim()).filter(Boolean)[0] || '';
  const campos = linha.replace(/^1\s*\|\s*/,'').split('|').map(s => s.trim());
  if (!linha) return '';
  if (campos.length === 1) return '1 | nada';
  if (normal(campos[0]) === 'nada' && campos.slice(1).some(c => /:\s*[^\s-]/.test(c))) campos[0] = 'paciente';
  return ['1',campos[0],...campos.slice(1).map(c => {
    const m = c.match(/^([^:]+):\s*(.*)$/);
    if (!m) return c;
    const itens = m[2].split(';').map(t => {
      const limpo = semQueixa(t.trim(),par,queixa);
      if (limpo !== t.trim()) rejeitar(t.trim(),'Assunto fora do par: repetição da queixa.');
      return limpo;
    }).filter(Boolean);
    return m[1]+': '+(itens.join('; ') || '-');
  })].join(' | ');
}
