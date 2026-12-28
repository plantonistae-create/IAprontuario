import fs from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { executarLocal } from '../../tools/core-offline/ensaio.mjs';
import { iniciarProcesso, receberTrabalho } from '../../tools/core-offline/tela/processo.mjs';
import { semVoz } from '../../tools/core-offline/quem-falou.mjs';
import { lerWav } from '../../tools/core-offline/wav.mjs';
import { iniciarFalso } from './core-offline.mjs';

const arquivo = fileURLToPath(import.meta.url);
export const processoFalso = (pedido, progresso, opcoes) => iniciarProcesso(pedido, progresso, { ...opcoes, arquivo });

if (process.argv[1] === arquivo) {
  receberTrabalho(pedido => {
    // Um executável-falso bloqueado permite testar o encerramento do grupo
    // inteiro, inclusive o filho em que o worker está esperando.
    if (fs.existsSync(join(pedido.pasta, 'bloquear'))) {
      return spawnSync(process.execPath, ['-e',
        'require("node:fs").writeFileSync(process.argv[1],String(process.pid)); setInterval(()=>{},1000)',
        join(pedido.pasta, 'pid')], { cwd: pedido.pasta });
    }
    return executarLocal(pedido, iniciarFalso);
  }, (wav, raw) => {
    if (!lerWav(wav).length) throw Error('WAV vazio');
    return semVoz(raw);
  });
}
