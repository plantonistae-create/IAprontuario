import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fazerWav, somarRuido } from '../../tools/core-offline/wav.mjs';

export const pythonVozes = join(homedir(), 'nexa-core-lab/.venv/bin/python');
export const temNumpy = () => spawnSync(pythonVozes, ['-I', '-B', '-c', 'import numpy'], { encoding: 'utf8', timeout: 5000 }).status === 0;

// O sandbox de desenvolvimento já bloqueia rede e não permite sandbox-exec aninhado.
export function iniciarVozes(comando, args, opcoes) {
  if (comando !== '/usr/bin/sandbox-exec' || !args[1].includes('(deny network*)')) throw Error('Sem bloqueio de rede');
  return spawnSync(args[2], args.slice(3), opcoes);
}

export const conversaVozes = [
  { texto: 'Você teve febre?', hz: 130, papel: 'MÉDICO' },
  { texto: 'Eu senti dor.', hz: 220, papel: 'PACIENTE' },
  { texto: 'Vou examinar.', hz: 130, papel: 'MÉDICO' },
  { texto: 'Estou com dor.', hz: 220, papel: 'PACIENTE' },
  { texto: 'Certo, entendi.', hz: 130, papel: 'MÉDICO' },
  { texto: 'Ontem à tarde.', hz: 220, papel: 'PACIENTE' },
];

export function audioVozes(falas, ruido) {
  const partes = [], transcription = [];
  let inicio = 0, semente = 12345;
  for (const f of falas) {
    const ms = f.ms ?? 600, pcm = Buffer.alloc(ms * 32);
    const frequencias = Array.isArray(f.hz) ? f.hz : [f.hz];
    for (let i = 0; i < pcm.length / 2; i++) {
      semente = (Math.imul(1664525, semente) + 1013904223) >>> 0;
      const valor = f.hz === null ? 2 * semente / 2**32 - 1 : frequencias.reduce((s, hz) => s + Math.sin(2 * Math.PI * hz * i / 16000), 0);
      pcm.writeInt16LE(Math.round((f.amplitude ?? 8000) * valor / frequencias.length), i * 2);
    }
    partes.push(pcm);
    transcription.push({ text: f.texto, offsets: { from: inicio, to: inicio + ms } });
    inicio += ms;
  }
  const wav = fazerWav(Buffer.concat(partes));
  return { wav: ruido ? somarRuido(wav, ruido).wav : wav, raw: { transcription } };
}
