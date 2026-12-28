import { access, readFile, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

export const INSTRUCAO = Object.freeze({
  versao: 'licoes-qwen/1',
  texto: await readFile(new URL('./instrucao.txt', import.meta.url), 'utf8'),
});
const INSTRUCAO_HISTORICO = `Escreva uma pergunta do médico e uma resposta do paciente para cada bloco numerado de fatos de uma consulta fictícia. Use português brasileiro, fala leiga e natural do dia a dia, com resposta curta quando couber. O paciente nunca fala como prontuário: em vez de "nega febre", "refere tosse" ou repetir o bloco, diz "não", "não tive febre", "estou com tosse", "faz uns 3 dias" só se o bloco disser 3 dias. Varie o jeito de perguntar e de responder. Preserve todos os elementos daquele bloco; uma pergunta e sua resposta juntas podem expressar o fato. Não misture blocos. Não acrescente fato, intensidade, evolução, reação, familiar, diagnóstico ou conduta que não esteja no bloco. Mantenha medicamentos, doses e substâncias de alergia exatos. Não invente nomes ou identificadores. Para Sem demais queixas, pergunte se há mais alguma coisa e responda negativamente. Devolva somente JSON no formato {"blocos":[{"n":1,"medico":"...","paciente":"..."}]}, com um item por bloco, na mesma ordem, sem outras chaves, sem rótulos de fala e sem quebras de linha nas falas.`;
export const MODELO_ABERTO = 'Qwen3-8B-4bit (Qwen)';
export const TEMPO_LIMITE_MS = 300_000;
const lab = join(homedir(), 'nexa-core-lab');

export function criarGeradorLocal({
  python = join(lab, '.venv/bin/python'),
  modelo = join(lab, 'models/qwen3-8b-4bit'),
} = {}) {
  return async ({ licao, roteiros, quantidade, signal }) => {
    try {
      await access(python, constants.X_OK);
      if (!(await stat(modelo)).isDirectory()) throw new Error();
      await access(join(modelo, 'config.json'), constants.R_OK);
    } catch {
      throw new Error('Modelo local ou Python ausente. Confira ~/nexa-core-lab/.venv/bin/python e ~/nexa-core-lab/models/qwen3-8b-4bit. Nenhum download será iniciado.');
    }
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const filho = spawn(python, ['-u', fileURLToPath(new URL('./gerar.py', import.meta.url)), modelo], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          HF_HUB_OFFLINE: '1',
          TRANSFORMERS_OFFLINE: '1',
          HF_DATASETS_OFFLINE: '1',
          HF_HUB_DISABLE_TELEMETRY: '1',
          PYTHONDONTWRITEBYTECODE: '1',
        },
      });
      const partes = [];
      let tamanho = 0;
      let excesso = false;
      let forcar;
      const interromper = () => {
        filho.kill('SIGTERM');
        forcar ??= setTimeout(() => filho.kill('SIGKILL'), 2000);
        forcar.unref();
      };
      signal.addEventListener('abort', interromper, { once: true });
      if (signal.aborted) interromper();
      filho.stdout.on('data', parte => {
        tamanho += parte.length;
        if (tamanho > 2_000_000) {
          excesso = true;
          interromper();
        } else partes.push(parte);
      });
      // Não registrar saída da biblioteca, pois pode conter texto do pedido.
      filho.stderr.resume();
      filho.stdin.on('error', () => {});
      filho.once('error', erro => {
        clearTimeout(forcar);
        signal.removeEventListener('abort', interromper);
        reject(new Error(erro.code === 'ENOENT' ? 'Python local ausente.' : 'Não foi possível iniciar o modelo local.'));
      });
      filho.once('close', codigo => {
        clearTimeout(forcar);
        signal.removeEventListener('abort', interromper);
        if (signal.aborted) return reject(signal.reason);
        if (excesso) return reject(new Error('Resposta do modelo local grande demais.'));
        if (codigo === 2) return reject(new Error('O modelo não devolveu JSON válido. Tente novamente.'));
        if (codigo !== 0) return reject(new Error('Não foi possível usar o modelo local. Confira a instalação de mlx_lm e do modelo.'));
        try {
          const resposta = JSON.parse(Buffer.concat(partes).toString('utf8'));
          if (typeof resposta.versao !== 'string' || typeof resposta.mlx_lm !== 'string' || !/^[a-f0-9]{64}$/.test(resposta.config_sha256)) throw new Error();
          resolve({
            casos: resposta.casos,
            modelo_aberto: MODELO_ABERTO,
            versao: resposta.versao,
            ambiente: {
              mlx_lm: resposta.mlx_lm, config_sha256: resposta.config_sha256,
              temperatura: 0.7, top_p: 0.9, max_tokens: 1800,
            },
          });
        } catch {
          reject(new Error('Resposta inválida do processo local. Tente novamente.'));
        }
      });
      filho.stdin.end(JSON.stringify(roteiros
        ? { roteiros, quantidade, instrucao: INSTRUCAO_HISTORICO }
        : { licao, quantidade, instrucao: INSTRUCAO.texto }));
    });
  };
}
