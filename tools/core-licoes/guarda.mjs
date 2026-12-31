import { createHash, randomUUID } from 'node:crypto';
import {
  constants, closeSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync,
  realpathSync, writeSync, writeFileSync, renameSync, unlinkSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const repositorio = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
export const PASTA_PADRAO = join(homedir(), 'Documents/NEXA/licoes');
export const ESQUEMA = 'nexa-core-licoes/1';

function caminhoRealPossivel(caminho) {
  try {
    return realpathSync(caminho);
  } catch (erro) {
    if (erro.code !== 'ENOENT') throw erro;
    const pai = dirname(caminho);
    if (pai === caminho) throw erro;
    return resolve(caminhoRealPossivel(pai), relative(pai, caminho));
  }
}

function exigirFora(caminho) {
  const r = relative(repositorio, caminho);
  if (!r || (!r.startsWith('../') && r !== '..' && !isAbsolute(r))) {
    throw new Error('Escolha uma pasta de casos fora do repositório.');
  }
}

export function criarGuarda(pasta = PASTA_PADRAO, { nome = 'casos.jsonl', nomeResumo = 'resumo-erros.json' } = {}) {
  const absoluta = resolve(pasta);
  exigirFora(caminhoRealPossivel(absoluta));
  mkdirSync(absoluta, { recursive: true, mode: 0o700 });
  const real = realpathSync(absoluta);
  exigirFora(real);
  const arquivo = join(real, nome);

  function acrescentar(registro) {
    // O descarte histórico guarda somente os quatro metadados de descarte.
    // As demais decisões mantêm a impressão de integridade do registro.
    const assinado = registro.situacao === 'descartado' && Object.hasOwn(registro, 'blocos')
      ? registro : { ...registro, impressao_sha256: impressao(registro) };
    const bytes = Buffer.from(JSON.stringify(assinado) + '\n', 'utf8');
    exigirFora(realpathSync(real));
    const fd = openSync(arquivo, constants.O_RDWR | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW, 0o600);
    try {
      const info = fstatSync(fd);
      if (!info.isFile() || info.nlink !== 1) throw new Error('O arquivo de casos precisa ser um arquivo local comum.');
      if (info.size > 0) {
        const ultimo = Buffer.alloc(1);
        readSync(fd, ultimo, 0, 1, info.size - 1);
        if (ultimo[0] !== 10) throw new Error('O arquivo de casos tem uma última linha incompleta. Preserve-o e escolha outra pasta de guarda.');
      }
      // Um único write com O_APPEND evita sobrescrever versões anteriores.
      if (writeSync(fd, bytes) !== bytes.length) throw new Error('Gravação incompleta. Preserve o arquivo para recuperação.');
      fsyncSync(fd);
      return assinado;
    } finally {
      closeSync(fd);
    }
  }
  function guardarResumo(resumo) {
    exigirFora(realpathSync(real));
    const destino = join(real, nomeResumo);
    const temporario = join(real, '.resumo-' + randomUUID());
    try {
      writeFileSync(temporario, JSON.stringify(resumo, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
      renameSync(temporario, destino);
    } finally {
      try { unlinkSync(temporario); } catch (erro) { if (erro.code !== 'ENOENT') throw erro; }
    }
  }
  function ler() {
    let texto;
    try { texto = readFileSync(arquivo, 'utf8'); } catch (erro) { if (erro.code === 'ENOENT') return []; throw erro; }
    return texto.split('\n').filter(Boolean).map(linha => JSON.parse(linha));
  }
  return { pasta: real, arquivo, acrescentar, guardarResumo, ler };
}

// SHA-256 do JSON UTF-8 do registro, antes de acrescentar a própria impressão.
export function impressao(registro) {
  return createHash('sha256').update(JSON.stringify(registro), 'utf8').digest('hex');
}
