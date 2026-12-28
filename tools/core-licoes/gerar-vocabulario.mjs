// Fontes locais explícitas. Não lê consultas, resultados de avaliação ou pastas de guarda.
import { readFileSync, writeFileSync } from 'node:fs';
import roteiros from '../../nexa-radar-roteiros.js';
import biblioteca from '../../nexa-radar-pathways.js';
import alarmes from '../../nexa-alarmes-alta.js';
import { EXTENSO } from './conferencia.mjs';
import { palavrasDoTexto } from './palavras.mjs';

const ler = caminho => readFileSync(new URL(caminho, import.meta.url), 'utf8');
// Palavras literais dos padrões de reconhecimento, sem referências ou URLs.
const textoPadrao = padrao => String(padrao).replace(/\\[bBdDsSwW]/g, ' ').replace(/\[[^\]]*\]/g, ' ');
const textos = [
  ...Object.values(roteiros.BANCO).flatMap(b => [...b.slice(0, 2),
    ...Object.values(b[3] || {}).filter(v => v instanceof RegExp).map(v => textoPadrao(v.source))]),
  ...roteiros.ROTEIROS.flatMap(r => [r.titulo, r.nome, r.exame, textoPadrao(r.gatilho?.source || '')]),
  ...biblioteca.pathways.flatMap(p => [p.title, textoPadrao(p.activation.text), ...p.questions.map(q => q.reason), ...Object.values(p.ask || {})]),
  ...biblioteca.concepts.flatMap(c => [c.label, textoPadrao(c.pattern)]),
  ...Object.values(alarmes.S),
  ...Object.keys(EXTENSO),
  ler('./instrucao.txt'), ler('../core-texto-local/instrucao-curta.txt'),
  ler('./vocabulario-base.txt').replace(/^#.*$/gm, ''),
];
const palavras = [...new Set(textos.flatMap(palavrasDoTexto))].sort();
const texto = JSON.stringify({ versao: 1, palavras }, null, 2) + '\n';
const destino = new URL('./vocabulario.json', import.meta.url);
if (process.argv.includes('--conferir')) {
  if (readFileSync(destino, 'utf8') !== texto) throw new Error('Vocabulário desatualizado. Rode gerar-vocabulario.mjs.');
} else writeFileSync(destino, texto);
console.log(`${palavras.length} palavras no vocabulário clínico local.`);
