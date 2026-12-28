import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EntradaInvalida, conferirCaso, prepararCasos, validarCaso, validarPedido, validarQuantidade } from './casos.mjs';
import { criarGuarda, ESQUEMA, PASTA_PADRAO } from './guarda.mjs';
import { criarGeradorLocal, INSTRUCAO, TEMPO_LIMITE_MS } from './modelo.mjs';
import { fonteDaConta, fonteInventada, gerarDoHistorico, HISTORICO_REAL_LIGADO, PROCEDENCIA } from './historico.mjs';

const arquivos = new Map([
  ['', ['pagina.html', 'text/html; charset=utf-8']],
  ['app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['estilo.css', ['estilo.css', 'text/css; charset=utf-8']],
]);

const cabecalhos = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

const ROTULOS_RECUSA = {
  preparacao: 'na preparação', formato_ou_identificacao: 'com formato inválido ou possível identificação',
  repetida: 'repetidas', dose_ausente: 'sem dose', dose_trocada: 'com dose trocada',
  lado_trocado: 'com lado trocado', lado_ausente: 'sem lado', numero_trocado: 'com número trocado',
  numero_ausente: 'sem número', numero_a_mais: 'com número a mais', polaridade_trocada: 'com afirmação ou negativa trocada',
  sujeito_trocado: 'com sujeito trocado', fato_ausente: 'com fato faltando',
  fato_a_mais: 'com fato a mais', alergia_a_mais: 'com alergia a mais', medicamento_a_mais: 'com medicamento a mais',
};
function descreverRecusas(total, motivos) {
  const detalhes = Object.entries(motivos).map(([tipo, n]) => n + ' ' + ROTULOS_RECUSA[tipo]);
  return total + (total === 1 ? ' recusada' : ' recusadas') + (detalhes.length ? ': ' + detalhes.join(', ') : '');
}

function responder(res, status, corpo) {
  res.writeHead(status, { ...cabecalhos, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(corpo));
}

async function lerJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new EntradaInvalida('Envie os dados em JSON.');
  }
  const partes = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > 120_000) throw new EntradaInvalida('Pedido grande demais.');
    partes.push(parte);
  }
  try {
    const objeto = JSON.parse(Buffer.concat(partes).toString('utf8'));
    if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) throw new Error();
    return objeto;
  } catch {
    throw new EntradaInvalida('Dados inválidos.');
  }
}

export async function iniciarServidor({
  pasta = PASTA_PADRAO,
  porta = 0,
  gerar = criarGeradorLocal(),
  fonte = fonteInventada,
  fetch: buscar = globalThis.fetch,
  tempoLimiteMs = TEMPO_LIMITE_MS,
} = {}) {
  const guarda = criarGuarda(pasta);
  const conta = fonteDaConta({ fetch: buscar });
  let resumo = null;
  let rodadaReal = false;
  const token = randomBytes(32).toString('hex');
  const prefixo = '/' + token + '/';
  let origem;
  let estado = 'ocioso';
  let mensagem = '';
  let pedido;
  let procedencia;
  let casos = [];
  let indice = 0;
  let tarefa;
  let controlador;
  let motivoCancelamento;

  function visao() {
    const atual = estado === 'pronto' ? casos[indice] : null;
    return {
      estado, mensagem, pasta: guarda.pasta,
      historico_real_ligado: HISTORICO_REAL_LIGADO,
      conta_conectada: conta.conectada(), conta_em_uso: rodadaReal && !!tarefa, resumo,
      total: casos.length,
      revisados: indice,
      atual,
    };
  }

  function iniciarGeracao(novoPedido, historico = false, real = false) {
    if (tarefa || estado === 'pronto') throw new EntradaInvalida('Conclua ou descarte os casos atuais antes de gerar outros.');
    pedido = historico ? { quantidade: validarQuantidade(novoPedido.quantidade) } : validarPedido(novoPedido);
    casos = [];
    rodadaReal = real;
    if (real) resumo = null;
    indice = 0;
    procedencia = undefined;
    mensagem = '';
    estado = 'gerando';
    controlador = new AbortController();
    motivoCancelamento = '';
    const timer = setTimeout(() => cancelar('Tempo limite atingido. Tente novamente com menos variações.'), tempoLimiteMs);
    tarefa = Promise.resolve().then(async () => {
      try {
        if (historico) {
          if (real) {
            try {
              if (!conta.conectada()) await conta.entrar(novoPedido, controlador.signal);
            } finally {
              delete novoPedido.senha;
              delete novoPedido.email;
            }
          }
          const { prontos, recusados, motivos } = await gerarDoHistorico({
            fonte: real ? conta.ler : fonte, gerar, quantidade: pedido.quantidade, signal: controlador.signal,
            aoLer: valor => { if (real) { guarda.guardarResumo(valor); resumo = valor; } },
          });
          if (controlador.signal.aborted) return;
          casos = prontos.map(caso => ({ id: randomUUID(), ...caso }));
          procedencia = { tipo: PROCEDENCIA };
          estado = casos.length ? 'pronto' : 'erro';
          const recusas = descreverRecusas(recusados, motivos);
          mensagem = casos.length
            ? `${casos.length} ${casos.length === 1 ? 'caso criado' : 'casos criados'}. ${recusas}. Confira os casos.`
            : `Nenhum caso passou pelas regras de segurança e conferência. ${recusas}.`;
          return;
        }
        const resultado = await gerar({ ...pedido, signal: controlador.signal });
        if (controlador.signal.aborted) return;
        const { prontos, recusados } = prepararCasos(resultado.casos, pedido.quantidade);
        casos = prontos.map(caso => ({ id: randomUUID(), ...caso }));
        if (recusados) mensagem = `${recusados} de ${pedido.quantidade} casos vieram errados do modelo e foram recusados. Confira os que restaram.`;
        procedencia = {
          licao: pedido.licao,
          modelo_aberto: resultado.modelo_aberto,
          versao: resultado.versao,
          instrucao: INSTRUCAO,
          ...(resultado.ambiente ? { ambiente: resultado.ambiente } : {}),
        };
        if (!procedencia.modelo_aberto || !procedencia.versao) throw new Error('O modelo não informou sua origem.');
        estado = 'pronto';
      } catch (erro) {
        if (!controlador.signal.aborted) {
          casos = [];
          estado = 'erro';
          mensagem = historico ? (erro instanceof EntradaInvalida ? erro.message : 'Não foi possível preparar os casos locais.') : erro instanceof EntradaInvalida
            ? 'Resposta do modelo recusada. ' + erro.message
            : erro.message || 'Falha ao gerar casos.';
        }
      } finally {
        clearTimeout(timer);
        if (controlador.signal.aborted) {
          casos = [];
          estado = 'cancelado';
          mensagem = motivoCancelamento;
        }
        controlador = undefined;
        tarefa = undefined;
      }
    });
  }

  function cancelar(motivo = 'Geração cancelada.') {
    if (controlador && !controlador.signal.aborted) {
      estado = 'cancelando';
      motivoCancelamento = motivo;
      controlador.abort(new Error(motivo));
    }
  }

  function casoAtual(id) {
    if (estado !== 'pronto' || casos[indice]?.id !== id) throw new EntradaInvalida('Este caso já foi concluído ou não está disponível.');
    return casos[indice];
  }

  function decidir({ id, acao, caso }) {
    const atual = casoAtual(id);
    const registro = registroDaDecisao(atual, procedencia, { acao, caso });
    try {
      guarda.acrescentar(registro);
    } catch {
      throw new Error('Não foi possível guardar a decisão. Preserve o arquivo de casos, confira o espaço e as permissões da pasta. A decisão não avançou.');
    }
    indice++;
    if (indice === casos.length) {
      estado = 'fim';
      mensagem = 'Todos os casos desta rodada foram conferidos e as decisões foram guardadas.';
      procedencia = undefined;
      pedido = undefined;
    }
  }

  const servidor = createServer(async (req, res) => {
    try {
      if (req.headers.host !== origem?.slice('http://'.length)) return responder(res, 403, { erro: 'Endereço local incorreto.' });
      if (req.headers.origin !== undefined && req.headers.origin !== origem) return responder(res, 403, { erro: 'Origem recusada.' });
      if (req.headers['sec-fetch-site'] === 'cross-site') return responder(res, 403, { erro: 'Origem recusada.' });
      if (!req.url?.startsWith(prefixo)) return responder(res, 403, { erro: 'Acesso recusado.' });
      const rota = req.url.slice(prefixo.length);
      if (req.method === 'GET') {
        if (rota === 'api/estado') return responder(res, 200, visao());
        if (!arquivos.has(rota)) return responder(res, 404, { erro: 'Página inexistente.' });
        const [nome, tipo] = arquivos.get(rota);
        const corpo = await readFile(new URL(nome, import.meta.url));
        res.writeHead(200, { ...cabecalhos, 'Content-Type': tipo });
        return res.end(corpo);
      }
      if (req.method !== 'POST') return responder(res, 405, { erro: 'Método recusado.' });
      if (req.headers.origin !== origem) return responder(res, 403, { erro: 'Origem obrigatória.' });
      const dados = await lerJson(req);
      if (rota === 'api/gerar') iniciarGeracao(dados);
      else if (rota === 'api/historico-inventado') iniciarGeracao(dados, true);
      else if (rota === 'api/historico-real') {
        if (!HISTORICO_REAL_LIGADO) throw new EntradaInvalida('Leitura do histórico real desligada');
        iniciarGeracao(dados, true, true);
      } else if (rota === 'api/sair') {
        conta.sair();
        if (rodadaReal && tarefa) cancelar('Sessão encerrada.');
        if (rodadaReal && ['pronto', 'fim'].includes(estado)) {
          casos = [];
          indice = 0;
          pedido = undefined;
          procedencia = undefined;
          estado = 'cancelado';
          mensagem = 'Sessão encerrada.';
        }
      } else if (rota === 'api/cancelar') cancelar();
      else if (rota === 'api/revisar') decidir(dados);
      else if (rota === 'api/conferir') {
        casoAtual(dados.id);
        return responder(res, 200, { alertas: conferirCaso(validarCaso(dados.caso)) });
      } else return responder(res, 404, { erro: 'Página inexistente.' });
      return responder(res, 200, visao());
    } catch (erro) {
      if (!res.destroyed) responder(res, erro instanceof EntradaInvalida ? 400 : 500, { erro: erro.message || 'Falha local.' });
    }
  });

  await new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(porta, '127.0.0.1', resolve);
  });
  origem = 'http://127.0.0.1:' + servidor.address().port;
  const url = origem + prefixo;
  return {
    url, origem, servidor,
    async fechar() {
      conta.sair();
      cancelar();
      const pendente = tarefa;
      await new Promise(resolve => servidor.close(resolve));
      await pendente;
    },
  };
}

export function registroDaDecisao(atual, procedencia, { acao, caso }) {
  if (!['aprovar', 'corrigir', 'descartar'].includes(acao)) throw new EntradaInvalida('Escolha uma decisão válida.');
  let versaoMedico;
  let alertasMedico;
  if (acao !== 'descartar') {
    versaoMedico = validarCaso(caso);
    const igual = JSON.stringify(versaoMedico) === JSON.stringify(atual.sugerido);
    if (acao === 'aprovar' && !igual) throw new EntradaInvalida('Há alterações. Use Corrigir e aprovar.');
    alertasMedico = conferirCaso(versaoMedico);
  }

  const situacao = { aprovar: 'aprovado', corrigir: 'corrigido_e_aprovado', descartar: 'descartado' }[acao];
  return {
    esquema: ESQUEMA,
    id: atual.id,
    origem: atual.contagem_por_tipo ? { tipo: PROCEDENCIA, contagem_por_tipo: atual.contagem_por_tipo, roteiro: atual.roteiro } : procedencia,
    classe: 'desenvolvimento',
    elegivel_treino: false,
    elegivel_prova: false,
    elegivel_avaliacao: false,
    revisado_por: 'medico',
    data: new Date().toISOString(),
    situacao,
    versoes: [
      { versao: 1, origem: atual.contagem_por_tipo ? 'historico_transformado' : 'modelo', caso: atual.original, alertas: atual.alertas_original },
      { versao: 2, origem: 'regras_fixas', caso: atual.sugerido, campos_ajustados: atual.campos_ajustados, alertas: atual.alertas_sugerido },
      ...(versaoMedico ? [{ versao: 3, origem: 'medico', caso: versaoMedico, alertas: alertasMedico }] : []),
    ],
  };
}

async function principal() {
  let pasta = PASTA_PADRAO;
  let abrir = false;
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pasta' && args[i + 1] && !args[i + 1].startsWith('--')) pasta = args[++i];
    else if (args[i] === '--abrir') abrir = true;
    else throw new Error('Uso: node servidor.mjs [--pasta caminho] [--abrir]');
  }
  const app = await iniciarServidor({ pasta });
  console.log('Gerador local de casos sintéticos\nAbra este endereço no navegador:\n' + app.url);
  console.log('Mantenha esta janela aberta enquanto estiver usando o gerador. Ctrl+C para encerrar.');
  if (abrir) {
    const navegador = spawn('open', [app.url], { stdio: 'ignore' });
    navegador.on('error', () => console.log('Abra o endereço acima manualmente.'));
  }
  for (const sinal of ['SIGINT', 'SIGTERM']) {
    process.once(sinal, async () => { await app.fechar(); process.exit(0); });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch(erro => { console.error(erro.message); process.exitCode = 1; });
}
