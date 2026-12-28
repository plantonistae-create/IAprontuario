export function lerWav(wav) {
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') throw Error('WAV inválido.');
  let fmt, pcm;
  for (let i = 12; i + 8 <= wav.length;) {
    const tipo = wav.toString('ascii', i, i + 4), n = wav.readUInt32LE(i + 4);
    if (i + 8 + n > wav.length) throw Error('WAV incompleto.');
    if (tipo === 'fmt ') fmt = wav.subarray(i + 8, i + 8 + n);
    if (tipo === 'data') pcm = wav.subarray(i + 8, i + 8 + n);
    i += 8 + n + n % 2;
  }
  if (!fmt || fmt.length < 16 || fmt.readUInt16LE(0) !== 1 || fmt.readUInt16LE(2) !== 1 || fmt.readUInt32LE(4) !== 16000 || fmt.readUInt16LE(14) !== 16 || !pcm || pcm.length % 2) throw Error('Use WAV PCM mono de 16 bits e 16 kHz, como o do ensaio.');
  return pcm;
}

export function fazerWav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// Ruído branco uniforme, RMS relativo ao WAV limpo, com semente fixa.
export const niveisRuido = { leve: 20, forte: 10 };
export function somarRuido(wav, nivel) {
  const db = niveisRuido[nivel];
  if (!Object.hasOwn(niveisRuido, nivel)) throw Error('Escolha ruído leve ou forte.');
  const pcm = Buffer.from(lerWav(wav));
  let energia = 0;
  for (let i = 0; i < pcm.length; i += 2) energia += pcm.readInt16LE(i) ** 2;
  if (!energia) throw Error('Áudio sem energia de fala.');
  const amplitude = Math.sqrt(3 * energia / (pcm.length / 2)) * 10 ** (-db / 20);
  let semente = 12345, saturadas = 0;
  for (let i = 0; i < pcm.length; i += 2) {
    semente = (Math.imul(1664525, semente) + 1013904223) >>> 0;
    const valor = Math.round(pcm.readInt16LE(i) + (2 * semente / 2**32 - 1) * amplitude);
    if (valor < -32768 || valor > 32767) saturadas++;
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, valor)), i);
  }
  return { wav: fazerWav(pcm), medicao: { nivel, snr_db_alvo: db, semente: 12345, amostras_saturadas: saturadas } };
}
