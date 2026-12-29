import { normal, numeros, tokensNumericos } from '../../core-texto-local/numeros.mjs';
import { MEDICAMENTOS, TERMOS_CLINICOS, VERSAO_LEXICO } from './lexico-v1.mjs';
export { VERSAO_LEXICO };

// Aproximação fonética conservadora. Mantém os índices na fala original.
const chave = t => normal(t);
function som(t) {
  return normal(t.toLowerCase().replace(/ão\b/g, 'an').replace(/ç/g, 's'))
    .replace(/^amlo/g, 'anlo').replace(/m\b/g, 'n').replace(/l\b/g, 'u').replace(/ch/g, 'x')
    .replace(/(?:qu|k)/g, 'k').replace(/c(?=[ei])/g, 's').replace(/c/g, 'k')
    .replace(/ss|z/g, 's').replace(/(?<![ln])h/g, '').replace(/\s+/g, '')
    .replace(/e$/g, 'i').replace(/o$/g, 'u');
}
function distancia(a, b) {
  let anterior = Array.from({length:b.length+1}, (_,i) => i);
  for (let i=1; i<=a.length; i++) {
    const atual = [i];
    for (let j=1; j<=b.length; j++) {
      const par = a[i-1]+b[j-1];
      const custo = a[i-1] === b[j-1] ? 0 : /^(?:ei|ie|ou|uo|gk|kg)$/.test(par) ? 0.4 : 1;
      atual[j] = Math.min(anterior[j]+1, atual[j-1]+1, anterior[j-1]+custo);
    }
    anterior = atual;
  }
  return anterior[b.length];
}
function preparar(lista) {
  const entradas = lista.map(nome => ({nome,chave:chave(nome),som:som(nome)}));
  const porTamanho = new Map();
  for (const d of entradas) {
    if (!porTamanho.has(d.som.length)) porTamanho.set(d.som.length,[]);
    porTamanho.get(d.som.length).push(d);
  }
  return {entradas,porTamanho,exatos:new Map(entradas.map(d => [d.chave,d]))};
}
const remedios = preparar(MEDICAMENTOS), clinicos = preparar(TERMOS_CLINICOS);
const comuns = new Set('e o a os as de do da dos das no na nos nas me se que so pao levou sim nao toma tomo tomei tomava usa uso usei dei deu um uma dois duas tres quatro cinco seis sete oito nove dez vinte trinta para por dia dias noite manha tarde meio agua casa coisa nada algum alguma remedio medicamento alergia dor bem mal mais menos acho tenho tem tive teve estava estou fez faz comeu comida cortou carne vitamina vitaminas ou pra mim comigo consigo liquido liquidos liquida liquidas'.split(' '));
export const palavraComum = t => comuns.has(chave(t));
const conectores = new Set('e o a os as de do da dos das no na nos nas me se que so dei ou pra mim com'.split(' '));
const limite = n => n <= 4 ? 1 : n <= 7 ? 1.1 : n <= 10 ? 2 : 2.2;

function buscar(texto, lexico, maximo = limite, aceitarSufixo = true) {
  const palavras = [...texto.matchAll(/[\p{L}\p{M}]+/gu)];
  const achados = [];
  for (let i=0; i<palavras.length; i++) {
    const inicio = palavras[i].index;
    const opcoes = [];
    for (let n=1; n<=3 && i+n<=palavras.length; n++) {
      const ultima = palavras[i+n-1], fim = ultima.index+ultima[0].length;
      const ouvido = texto.slice(inicio,fim);
      if (!/^[\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)*$/u.test(ouvido)) break;
      const k = chave(ouvido), s = som(ouvido), partes = k.split(/\s+/);
      const exato = lexico.exatos.get(k);
      if (exato) { opcoes.push({inicio,fim,ouvido,nome:k,sugestoes:[],n,exato:true,dist:0}); continue; }
      if (s.length < 4 || partes.every(w => comuns.has(w))) continue;
      if (partes.length > 1 && partes.some((_,i) => partes.slice(i).some((_,j) => lexico.exatos.has(partes.slice(i,i+j+1).join(' '))))) continue;
      const sufixo = d => aceitarSufixo && d.som.endsWith(s) && s.length > 4;
      const finalLongo = d => aceitarSufixo && partes.length === 1 && s.length >= 10 && d.som.endsWith(s.slice(-8)) && Math.abs(s.length-d.som.length) <= 3;
      const candidatos = [];
      for (const [tamanho,nomes] of lexico.porTamanho) {
        if (Math.abs(tamanho-s.length) >= 5) continue;
        for (const d of nomes) {
          if (tamanho < 4 || Math.abs(tamanho-s.length) > maximo(tamanho) && !sufixo(d) && !finalLongo(d)) continue;
          const dist = sufixo(d) ? Math.min(1,distancia(s,d.som)) : distancia(s,d.som);
          candidatos.push({nome:d.nome,dist,finalLongo:finalLongo(d)});
        }
      }
      candidatos.sort((a,b) => a.dist-b.dist);
      const melhor = candidatos[0];
      if (!melhor) continue;
      const limiteNormal = Math.min(maximo(s.length),maximo(som(melhor.nome).length));
      const finalIncerto = melhor.dist > limiteNormal && melhor.finalLongo && melhor.dist <= 3.5;
      if (melhor.dist > limiteNormal && !finalIncerto) continue;
      if (melhor.dist > 0 && (conectores.has(partes[0]) || conectores.has(partes.at(-1))) &&
          !(partes[0] === 'de' && partes.length === 2 && melhor.dist <= 0.4) &&
          !(partes[0] === 'a' && partes.length === 2 && s.length >= 8 && melhor.dist <= 1 && melhor.nome.startsWith('a'))) continue;
      // Se a distância não separa os dois nomes, guarda só o ouvido.
      // Um prefixo longo pode separar nomes quando o concorrente só
      // compartilha o começo curto. A distância continua limitando a busca.
      const prefixo = d => { const nome = som(d.nome); let i = 0; while (i < s.length && s[i] === nome[i]) i++; return i; };
      const prefixoUnico = melhor.dist <= limiteNormal && prefixo(melhor) >= 6 &&
        candidatos.slice(1).filter(c => c.dist <= melhor.dist+1).every(c => prefixo(c) <= prefixo(melhor)-2 && c.dist > melhor.dist && distancia(s.slice(-4),som(c.nome).slice(-4)) >= 2);
      const ambiguo = finalIncerto || !prefixoUnico && candidatos[1] && (melhor.dist > 0 || candidatos[1].dist === 0) && (candidatos[1].dist-melhor.dist < 1.5 || melhor.dist >= 1.5 && candidatos[1].dist <= 3);
      if (ambiguo && s.length < 7) continue;
      const proximos = ambiguo ? candidatos.filter(c => c.dist-melhor.dist < 1.5 || c.dist <= 3).map(c => chave(c.nome)) : [];
      // Candidatos distantes ou com o mesmo final podem orientar a revisão,
      // sem escolher um nome. Para pares muito próximos, só o ouvido aparece.
      const alternativas = aceitarSufixo && ambiguo && melhor.dist >= 1.5 ?
        candidatos.filter(c => c.dist <= melhor.dist+1 && (finalIncerto ? c.finalLongo : c.dist <= 3)).map(c => c.nome) : [];
      opcoes.push({inicio,fim,ouvido,nome:k,sugestoes:ambiguo ? [] : [melhor.nome],proximos,alternativas:alternativas.length > 1 ? alternativas : [],finalIncerto,n,exato:false,dist:melhor.dist});
    }
    const melhor = opcoes.sort((a,b) => Number(b.exato)-Number(a.exato) || a.dist-b.dist || (a.exato && b.exato ? b.n-a.n : a.n-b.n))[0];
    if (!melhor) continue;
    achados.push(melhor);
    i += melhor.n-1;
  }
  return achados;
}
export const nomesOuvidos = t => buscar(t, remedios);
export const termosOuvidos = t => buscar(t, clinicos, n => n >= 7 ? 2.2 : limite(n), false).filter(a => a.sugestoes.length);
export const sugestaoVisivel = a => {
  const opcoes = a.sugestoes.length ? a.sugestoes : a.alternativas || [];
  return a.ouvido + (opcoes.length ? ' ['+opcoes.join(' ou ')+'?]' : '');
};
export function marcarNomes(t, fonte, mostrarAlternativas = false) {
  const achados = nomesOuvidos(t);
  const ditos = fonte.flatMap(nomesOuvidos);
  for (const a of achados.reverse()) if ((a.sugestoes.length || (mostrarAlternativas || a.finalIncerto) && a.alternativas?.length) && ditos.some(d => d.nome === a.nome && (d.sugestoes.length || d.alternativas?.length))) t = t.slice(0,a.inicio)+sugestaoVisivel(a)+t.slice(a.fim);
  return t;
}

export const mesmoNome = (a,b) => a.nome === b.nome || a.sugestoes.includes(b.nome) || a.proximos?.includes(b.nome) || b.sugestoes.includes(a.nome) || (a.nome.endsWith(' '+b.nome) || b.nome.endsWith(' '+a.nome)) || a.sugestoes.length === 1 && b.sugestoes.length === 1 && a.sugestoes[0] === b.sugestoes[0];
export function medicamentosDitos(r) {
  const encontrados = nomesOuvidos(r);
  const inicios = encontrados.map((m,i) => {
    const anterior = i ? encontrados[i-1].fim : 0;
    const antes = r.slice(anterior,m.inicio);
    const separador = [...antes.matchAll(/(?<!\d),|,(?!\d)|;|\. |\s+e\s+/gi)].at(-1);
    return separador ? anterior+separador.index+separador[0].length : i ? m.inicio : 0;
  });
  // "Formoterol com budesonida" é um produto só: os dois nomes têm a mesma prova.
  const junto = i => i > 0 && i < encontrados.length && /^\s*(?:com|\+)\s+$/i.test(r.slice(encontrados[i-1].fim,encontrados[i].inicio));
  const de = i => { while (junto(i)) i--; return inicios[i]; }, ate = i => { while (junto(i+1)) i++; return inicios[i+1]; };
  return encontrados.map((m,i) => ({...m, texto:r.slice(de(i),ate(i)).replace(/[,; ]*\be\s*$/i,'').trim()}));
}
export function nomeProposto(fato, ditos) {
  const proposto = nomesOuvidos(fato)[0];
  if (proposto) return proposto;
  // Um modelo pode repetir somente a última palavra do nome ouvido.
  const parcial = ditos.filter(d => d.nome.split(' ').length > 1 && new RegExp('\\b'+d.nome.split(' ').at(-1)+'\\b').test(normal(fato)));
  if (parcial.length === 1) return {...parcial[0], nome:parcial[0].nome.split(' ').at(-1), ouvido:parcial[0].ouvido.split(/\s+/).at(-1)};
}
export function nomeCorrespondente(nome, ditos) {
  const iguais = ditos.filter(d => d.nome === nome.nome);
  const candidatos = iguais.length ? iguais : ditos.filter(d => mesmoNome(d,nome));
  return candidatos.length === 1 ? candidatos[0] : undefined;
}
export function provaMedicamento(fato,r) {
  const ditos = medicamentosDitos(r);
  const nome = nomeProposto(fato,ditos);
  const escolhido = nome && nomeCorrespondente(nome,ditos);
  return escolhido?.texto || (nome ? '' : r);
}

// Uma quantidade sem nome fica como foi ouvida, sem completar unidade ou substância.
export function doseSemNome(r,q) {
  const texto = normal(r).replace(/^(?:(?:tomo|uso|tomei|usei|tomou|usou) |de )+/,'');
  if (!numeros(texto.split(/[ ,]/)[0]).length) return false;
  return /\b(?:mg|mcg|ml|g|ui|gotas?|comprimidos?|vez|vezes|manha|noite)\b/.test(texto) ||
    /\b(?:qual|quais|o que)\b/.test(normal(q)) && /^\d+(?:\.\d+)?[.! ]*$/.test(tokensNumericos(texto).join(' '));
}
