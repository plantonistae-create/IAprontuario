// Números em português usados na conferência e na revisão do texto local.
export const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const palavras = s => normal(s).match(/\d+(?:[,.]\d+)?|[a-z]+/g) || [];
const NUM = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
export function numeros(t) {
  return tokensNumericos(t).filter(p => /^\d/.test(p));
}
export function tokensNumericos(t) {
  const p = palavras(t), result = [];
  for (let i = 0; i < p.length; i++) {
    if (/^\d/.test(p[i])) {
      let n = p[i].replace(',', '.');
      if (p[i+1] === 'e' && /^(?:meio|meia)$/.test(p[i+2] || '')) { n = String(+n + 0.5); i += 2; }
      result.push(n);
    }
    else if (Object.hasOwn(NUM, p[i]) || p[i] === 'mil') {
      let n = p[i] === 'mil' ? 1000 : NUM[p[i]];
      if (p[i+1] === 'mil') { n *= 1000; i++; }
      let ultimo = n;
      while (p[i+1] === 'e' && Object.hasOwn(NUM, p[i+2]) && NUM[p[i+2]] < ultimo && ultimo >= 20) {
        ultimo = NUM[p[i+2]]; n += ultimo; i += 2;
      }
      if (n >= 1000 && Object.hasOwn(NUM,p[i+1]) && NUM[p[i+1]] >= 100) {
        n += NUM[++i];
        while (p[i+1] === 'e' && Object.hasOwn(NUM,p[i+2]) && NUM[p[i+2]] < 100) { n += NUM[p[i+2]]; i += 2; }
      }
      if (p[i+1] === 'e' && /^(?:meio|meia)$/.test(p[i+2] || '')) { n += 0.5; i += 2; }
      result.push(String(n));
    } else result.push(p[i]);
  }
  return result;
}
