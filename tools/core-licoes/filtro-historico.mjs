import { readFileSync } from 'node:fs';
import { identificar } from './casos.mjs';
import { EXTENSO } from './conferencia.mjs';
import { normalizarTexto, palavrasDoTexto } from './palavras.mjs';

const ler = nome => readFileSync(new URL(nome, import.meta.url), 'utf8');
const vocabulario = new Set(JSON.parse(ler('./vocabulario.json')).palavras);
// Homônimos clínicos exigem contexto clínico explícito.
const nomes = new Set(palavrasDoTexto(ler('./nomes-brasileiros.txt')));
const homonimos = {
  rosa: /\b(?:cor|coloracao|pele|mucosa) (?:de cor )?rosa\b/,
  clara: /\b(?:urina|secrecao|pele|mucosa|cor) clara\b/,
  iris: /\b(?:iris (?:normal|direita|esquerda|ocular)|(?:lesao|inflamacao) (?:na|da) iris)\b/,
  sara: /\b(?:ferida|lesao) sara\b/,
};
// Contexto restrito: frequência e vocabulário geral não autorizam nomes após títulos ou parentesco.
const contextoClinico = new Set(palavrasDoTexto(`médico médica refere relata apresenta afirma informa tem teve tenho tive sente sentiu possui usa uso toma tomou tomando usando nega negou diz disse conta contou fala falou sofre sofreu morreu faleceu vive viveu era é está estava foi tem tinha fez fazia ficou está grávida gestante hipertenso hipertensa diabético diabética asmático asmática alérgico alérgica portador portadora paciente doente saudável falecido falecida vivo viva câncer diabetes hipertensão asma infarto avc alergia histórico saúde sexo idade tratamento medicamento sintomas dor braço mão perna pé olho garganta nariz ouvido rosto corpo punho joelho pele sangue exame pressão peso altura coração pulso peito abdome estômago cabeça costas filho filha mãe pai esposa marido irmão irmã avô avó`));
const conectivos = new Set(['de', 'do', 'da', 'dos', 'das', 'com', 'sem', 'e', 'nao']);
const parentes = new Set(['filho', 'filha', 'mae', 'pai', 'esposa', 'marido']);
const titulos = new Set(['sr', 'sra', 'dr', 'dra', 'dona', 'seu', ...parentes]);
const idadeExtenso = Object.keys(EXTENSO).map(normalizarTexto).filter(p => EXTENSO[p] >= 90).join('|');
const numeroIdadeAlta = new RegExp(`\\b(?:9\\d|\\d{3,}|${idadeExtenso}|cento)\\b`, 'u');
const idadeAlta = new RegExp(`\\b(?:9\\d|\\d{3,}|${idadeExtenso}|cento(?: e \\w+)*)\\s*(?:e \\w+\\s+)?anos?\\b|\\b(?:idade(?: de|:)?|paciente de)\\s*(?:9\\d|\\d{3,}|${idadeExtenso}|cento)\\b`, 'u');

export function textosDoRegistro(registro) {
  return [registro?.fields, registro?.processing_meta?.originalNexaFields]
    .flatMap(campos => Object.values(campos || {}).filter(v => typeof v === 'string'));
}

// Cada id de consulta contribui uma vez, inclusive quando o texto se repete em vários campos.
export function palavrasFrequentes(registros) {
  const porPalavra = new Map();
  const frequentes = new Set();
  for (const [i, registro] of registros.entries()) {
    const id = registro?.id ?? i;
    for (const palavra of new Set(textosDoRegistro(registro).flatMap(palavrasDoTexto))) {
      if (vocabulario.has(palavra) || frequentes.has(palavra)) continue;
      const ids = porPalavra.get(palavra) || new Set();
      ids.add(id);
      if (ids.size >= 5) {
        frequentes.add(palavra);
        porPalavra.delete(palavra);
      } else porPalavra.set(palavra, ids);
    }
  }
  return frequentes;
}

export function motivoTexto(texto, frequentes, campo) {
  const t = normalizarTexto(texto).replace(/^(?:medico|paciente|acompanhante|mae|pai):\s*/gm, '');
  const palavras = palavrasDoTexto(t);
  // Retira só a ocorrência clínica, para que outro uso do homônimo seja recusado.
  const semHomonimos = Object.values(homonimos).reduce((texto, padrao) => texto.replace(new RegExp(padrao.source, 'g'), ' '), t);
  if (palavrasDoTexto(semHomonimos).some(p => nomes.has(p))) return 'nome_proprio';
  if (palavras.some((p, i) => titulos.has(p) && palavras[i + 1] && !contextoClinico.has(palavras[i + 1])
      && !(parentes.has(p) && conectivos.has(palavras[i + 1])))) return 'titulo_parentesco';
  if (/\b(?:mora em|trabalha (?:em|na empresa)|na empresa|no bairro|mora (?:no|na)|trabalha (?:no|na))\s+[\p{L}\d]/u.test(t)) return 'local';
  if ((campo === 'meta_idade_anos' && numeroIdadeAlta.test(t)) || idadeAlta.test(t)) return 'idade';
  if (/\b(?:rg|registro geral|passaporte|cns|cartao (?:do )?sus|documento|cpf)\s*[:=]?\s*[\da-z]*\d/u.test(t)) return 'documento';
  if (/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\S+@\S+\.\S+/u.test(t)) return 'formato_ou_identificacao';
  const avisos = identificar(texto, { historico: true });
  if (avisos.some(a => a.includes('data completa'))) return 'data_completa';
  if (avisos.some(a => a.includes('CPF'))) return 'documento';
  if (avisos.some(a => a.includes('telefone'))) return 'telefone';
  if (avisos.some(a => a.includes('endereço') || a.includes('hospital'))) return 'local';
  if (avisos.length) return 'formato_ou_identificacao';
  if (palavras.some(p => !vocabulario.has(p) && !frequentes.has(p))) return 'palavra_incomum';
  return null;
}
