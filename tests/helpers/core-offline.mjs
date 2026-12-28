// Executáveis falsos em pasta temporária. Nunca chamam say, MLX, Whisper ou rede.
import fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawnSync } from 'node:child_process';

const fake = fileURLToPath(new URL('core-offline-processo.mjs', import.meta.url));
const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";
export function prepararFalsos(pasta) {
  const executavel = nome => {
    const path = join(pasta, nome);
    fs.writeFileSync(path, '#!/bin/sh\nexec ' + quote(process.execPath) + ' ' + quote(fake) + ' "$@"\n', { mode: 0o700 });
    return path;
  };
  const modelo = join(pasta, 'modelo');
  fs.mkdirSync(modelo);
  fs.writeFileSync(join(modelo, 'config.json'), '{}');
  const pesos = join(pasta, 'pesos.bin');
  fs.writeFileSync(pesos, 'pesos falsos');
  const env = { NEXA_WHISPER: executavel('whisper'), NEXA_PYTHON: executavel('python'), NEXA_WHISPER_MODEL: pesos, NEXA_TEXT_MODEL: modelo };
  return env;
}

function conferirComando(comando, args, opcoes) {
  // Exercita o mesmo caminho, argumentos e medição do runner. Apenas nesta
  // simulação, ignora a inicialização do sandbox (já estamos em ambiente restrito).
  if (comando !== '/usr/bin/sandbox-exec' || !args[1].includes('(deny network*)')) throw Error('Sem bloqueio de rede');
  if (opcoes.env.HF_HUB_OFFLINE !== '1' || opcoes.env.TRANSFORMERS_OFFLINE !== '1' || opcoes.env.OPENAI_API_KEY) throw Error('Ambiente inadequado');
  if (args[2] !== '/usr/bin/time' || args[3] !== '-l') throw Error('Medição ausente');
}

export function iniciarFalso(comando, args, opcoes) {
  conferirComando(comando, args, opcoes);
  // O sandbox de desenvolvimento bloqueia kern.clockrate, usado por time -l.
  // Executa o processo falso de verdade e simula somente a linha de RSS do time.
  const resultado = spawnSync(args[4], args.slice(5), opcoes);
  resultado.stderr = (resultado.stderr || '') + '\n 4096 maximum resident set size\n';
  return resultado;
}

export function iniciarFalsoAsync(comando, args, opcoes, callback) {
  conferirComando(comando, args, opcoes);
  return execFile(args[4], args.slice(5), opcoes, (erro, stdout, stderr) => callback(erro, stdout, stderr + '\n 4096 maximum resident set size\n'));
}

// PCM inventado. Amplitude alternada para representar energia de fala.
export function pcmFalso(...blocos) {
  return Buffer.concat(blocos.map(([ms, amplitude]) => {
    const pcm = Buffer.alloc(ms * 32);
    for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(i % 4 ? -amplitude : amplitude, i);
    return pcm;
  }));
}

export function prepararFalsosAoVivo(pasta, textos) {
  const env = prepararFalsos(pasta);
  fs.writeFileSync(env.NEXA_WHISPER_MODEL, JSON.stringify(textos));
  return { ...env, NEXA_PATHS: join(pasta, 'ausente.txt') };
}

export const casoFalso = {
  id: 'inventado-teste',
  falas: [{ quem: 'paciente', texto: 'Uso levotiroxina, vinte e cinco microgramas. Não tive febre.' }],
  esperado: {
    transcricao: [{ tipo: 'remédio', tem: 'levotiroxina' }, { tipo: 'negativa', tem: 'nao tive febre' }],
    texto: [{ campo: 'medicacoes', tem: 'levotiroxina.*25 mcg' }, { campo: 'hda', tem: 'nega febre' }],
  },
};

export const conversaFatosFalsa = [
  'O que está sentindo?', 'Estou com dor no peito desde ontem.',
  'Teve febre?', 'Não.', 'Teve tosse?', 'Não.',
  'Tem alguma comorbidade?', 'Não.', 'Usa algum medicamento?',
  'Uso levotiroxina, vinte e cinco microgramas pela manhã.',
  'Já passou por cirurgia?', 'Nunca.', 'Qual a sua idade?', '45 anos.',
].join('\n');
export const casoFatosFalso = {
  id: 'inventado-fatos-teste',
  falas: [{ quem: 'paciente', texto: 'Referência inventada que não entra no modelo.' }],
  esperado: { transcricao: [{ tipo: 'sintoma', tem: 'dor no peito' }], texto: [
    { campo: 'hda', tem: 'dor no peito' }, { campo: 'hda', tem: 'nega febre e tosse' },
    { campo: 'medicacoes', tem: 'levotiroxina.*25 mcg' }, { campo: 'meta_idade_anos', tem: '^45$' },
  ] },
};
export function prepararFalsosFatos(pasta, conversa = conversaFatosFalsa, linhas = null) {
  const env = prepararFalsos(pasta);
  fs.writeFileSync(env.NEXA_WHISPER_MODEL, JSON.stringify({ conversaFatosFalsa: conversa }));
  fs.writeFileSync(join(env.NEXA_TEXT_MODEL, 'fatos-falsos.json'), JSON.stringify({ conversaFatosFalsa: conversa, linhas }));
  return { ...env, NEXA_PATHS: join(pasta, 'ausente.txt') };
}

export function prepararFalsosVozes(pasta, conversaVozes) {
  const env = prepararFalsos(pasta);
  fs.writeFileSync(env.NEXA_WHISPER_MODEL, JSON.stringify({ conversaVozes }));
  fs.writeFileSync(join(env.NEXA_TEXT_MODEL, 'vozes-falsas.json'), JSON.stringify(conversaVozes));
  return { ...env, NEXA_PATHS: join(pasta, 'ausente.txt') };
}
