// Executáveis falsos em pasta temporária. Nunca chamam say, MLX, Whisper ou rede.
import fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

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

export function iniciarFalso(comando, args, opcoes) {
  // Exercita o mesmo caminho, argumentos e medição do runner. Apenas nesta
  // simulação, ignora a inicialização do sandbox (já estamos em ambiente restrito).
  if (comando !== '/usr/bin/sandbox-exec' || !args[1].includes('(deny network*)')) throw Error('Sem bloqueio de rede');
  if (opcoes.env.HF_HUB_OFFLINE !== '1' || opcoes.env.TRANSFORMERS_OFFLINE !== '1' || opcoes.env.OPENAI_API_KEY) throw Error('Ambiente inadequado');
  if (args[2] !== '/usr/bin/time' || args[3] !== '-l') throw Error('Medição ausente');
  // O sandbox de desenvolvimento bloqueia kern.clockrate, usado por time -l.
  // Executa o processo falso de verdade e simula somente a linha de RSS do time.
  const resultado = spawnSync(args[4], args.slice(5), opcoes);
  resultado.stderr = (resultado.stderr || '') + '\n 4096 maximum resident set size\n';
  return resultado;
}

export const casoFalso = {
  id: 'inventado-teste',
  falas: [{ quem: 'paciente', texto: 'Uso levotiroxina, vinte e cinco microgramas. Não tive febre.' }],
  esperado: {
    transcricao: [{ tipo: 'remédio', tem: 'levotiroxina' }, { tipo: 'negativa', tem: 'nao tive febre' }],
    texto: [{ campo: 'medicacoes', tem: 'levotiroxina.*25 mcg' }, { campo: 'hda', tem: 'nega febre' }],
  },
};
