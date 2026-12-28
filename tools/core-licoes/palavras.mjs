export const normalizarTexto = texto => String(texto ?? '').normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').toLowerCase();
export const palavrasDoTexto = texto => normalizarTexto(texto).match(/\p{L}+/gu) || [];
