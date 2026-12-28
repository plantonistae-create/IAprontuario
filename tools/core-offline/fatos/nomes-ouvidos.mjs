import { normal } from '../../core-texto-local/numeros.mjs';
import { MEDICAMENTOS, TERMOS_CLINICOS, VERSAO_LEXICO } from './lexico-v1.mjs';
export { VERSAO_LEXICO };

// Aproximação fonética conservadora. Mantém os índices na fala original.
const chave = t => normal(t);
function som(t) {
  return normal(t.toLowerCase().replace(/ão\b/g, 'an').replace(/ç/g, 's'))
    .replace(/m\b/g, 'n').replace(/l\b/g, 'u').replace(/ch/g, 'x')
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
const preparar = lista => lista.map(nome => ({nome, chave:chave(nome), som:som(nome)}));
const remedios = preparar(MEDICAMENTOS), clinicos = preparar(TERMOS_CLINICOS);
const comuns = new Set('e o a os as de do da dos das no na nos nas me se que so pao levou sim nao toma tomo tomei tomava usa uso usei dei deu um uma dois duas tres quatro cinco seis sete oito nove dez vinte trinta para por dia dias noite manha tarde meio agua casa coisa nada algum alguma remedio medicamento alergia dor bem mal mais menos acho tenho tem tive teve estava estou fez faz comeu comida cortou carne'.split(' '));
export const palavraComum = t => comuns.has(chave(t));
const conectores = new Set('e o a os as de do da dos das no na nos nas me se que so'.split(' '));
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
      const exato = lexico.find(d => d.chave === k);
      if (exato) { opcoes.push({inicio,fim,ouvido,nome:k,sugestoes:[],n,exato:true,dist:0}); continue; }
      if (s.length < 4 || partes.every(w => comuns.has(w))) continue;
      if (lexico.some(d => (' '+k+' ').includes(' '+d.chave+' '))) continue;
      const sufixo = d => aceitarSufixo && d.som.endsWith(s) && s.length > 4;
      const candidatos = lexico.filter(d => d.som.length >= 4 && (Math.abs(d.som.length-s.length) <= maximo(d.som.length) || sufixo(d) && d.som.length-s.length < 5))
        .map(d => ({nome:d.nome, dist:sufixo(d) ? Math.min(1,distancia(s,d.som)) : distancia(s,d.som)})).sort((a,b) => a.dist-b.dist);
      const melhor = candidatos[0];
      if (!melhor || melhor.dist > maximo(s.length) || melhor.dist > maximo(som(melhor.nome).length)) continue;
      if (melhor.dist > 0 && (conectores.has(partes[0]) || conectores.has(partes.at(-1)))) continue;
      // Se a distância não separa os dois nomes, guarda só o ouvido.
      const ambiguo = candidatos[1] && (candidatos[1].dist-melhor.dist < 1.5 || melhor.dist >= 1.5 && candidatos[1].dist <= 3);
      if (ambiguo && s.length < 7) continue;
      const proximos = ambiguo ? candidatos.filter(c => c.dist-melhor.dist < 1.5 || c.dist <= 3).map(c => chave(c.nome)) : [];
      opcoes.push({inicio,fim,ouvido,nome:k,sugestoes:ambiguo ? [] : [melhor.nome],proximos,n,exato:false,dist:melhor.dist});
    }
    const melhor = opcoes.sort((a,b) => Number(b.exato)-Number(a.exato) || a.dist-b.dist || a.n-b.n)[0];
    if (!melhor) continue;
    achados.push(melhor);
    i += melhor.n-1;
  }
  return achados;
}
export const nomesOuvidos = t => buscar(t, remedios);
export const termosOuvidos = t => buscar(t, clinicos, n => n >= 7 ? 2.2 : limite(n), false).filter(a => a.sugestoes.length);
export const sugestaoVisivel = a => a.ouvido + (a.sugestoes.length ? ' ['+a.sugestoes.join(' ou ')+'?]' : '');
export function marcarNomes(t, fonte) {
  const achados = nomesOuvidos(t);
  const ditos = fonte.flatMap(nomesOuvidos);
  for (const a of achados.reverse()) if (a.sugestoes.length && ditos.some(d => d.nome === a.nome && d.sugestoes.length)) t = t.slice(0,a.inicio)+sugestaoVisivel(a)+t.slice(a.fim);
  return t;
}
