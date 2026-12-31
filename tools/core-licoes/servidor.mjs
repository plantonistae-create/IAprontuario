import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMPOS, EntradaInvalida, conferirCaso, prepararCasos, validarCaso, validarPedido, validarQuantidade } from './casos.mjs';
import { criarGuarda, ESQUEMA, PASTA_PADRAO } from './guarda.mjs';
import { criarGeradorLocal, INSTRUCAO, TEMPO_LIMITE_MS } from './modelo.mjs';
import { fonteDaConta, fonteInventada, gerarDoHistorico, RESUMO_REAL_LIGADO, CASOS_REAIS_LIGADOS, PROCEDENCIA, resumirHistorico } from './historico.mjs';
import { motivoTexto } from './filtro-historico.mjs';
import { palavrasDoTexto } from './palavras.mjs';
import { criarRevisao } from './revisao.mjs';

const arquivos = new Map([
  ['', ['pagina.html', 'text/html; charset=utf-8']],
  ['app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['estilo.css', ['estilo.css', 'text/css; charset=utf-8']],
  ['revisar', ['revisar.html', 'text/html; charset=utf-8']],
  ['revisar.js', ['revisar.js', 'text/javascript; charset=utf-8']],
  ['revisar.css', ['revisar.css', 'text/css; charset=utf-8']],
]);

const cabecalhos = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

const ROTULOS_RECUSA = {
  nome_proprio: 'com possível nome próprio', titulo_parentesco: 'com possível nome após título ou parentesco',
  local: 'com possível local identificável', palavra_incomum: 'com palavra incomum', idade: 'com idade acima de 89 anos',
  data_completa: 'com data completa', documento: 'com possível documento', telefone: 'com possível telefone',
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
  const revisao = criarRevisao({ conta: fonteDaConta({ fetch: buscar }), guarda: criarGuarda(pasta, { nome: 'revisoes.jsonl', nomeResumo: 'resumo-revisoes.json' }) });
  let resumo = null;
  let rodadaReal = false;
  let somenteResumo = false;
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
      resumo_real_ligado: RESUMO_REAL_LIGADO, casos_reais_ligados: CASOS_REAIS_LIGADOS, somente_resumo: somenteResumo,
      conta_conectada: conta.conectada(), conta_em_uso: rodadaReal && !!tarefa, resumo,
      total: casos.length,
      revisados: indice,
      atual,
    };
  }

  function iniciarGeracao(novoPedido, historico = false, real = false, apenasResumo = false) {
    if (tarefa || estado === 'pronto') throw new EntradaInvalida('Conclua ou descarte os casos atuais antes de gerar outros.');
    pedido = apenasResumo ? {} : historico ? { quantidade: validarQuantidade(novoPedido.quantidade) } : validarPedido(novoPedido);
    casos = [];
    rodadaReal = real;
    somenteResumo = apenasResumo;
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
          if (apenasResumo) {
            const valor = await lerResumoHistorico(conta.ler, controlador.signal);
            if (controlador.signal.aborted) return;
            guarda.guardarResumo(valor);
            resumo = valor;
            estado = 'ocioso';
            mensagem = 'Leitura concluída. Resumo dos erros guardado.';
            return;
          }
          const { prontos, recusados, motivos } = await gerarDoHistorico({
            fonte: real ? conta.ler : fonte, gerar, quantidade: pedido.quantidade, signal: controlador.signal,
            aoLer: valor => { if (real && RESUMO_REAL_LIGADO) { guarda.guardarResumo(valor); resumo = valor; } },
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
    if (procedencia?.tipo === PROCEDENCIA) casos[indice] = null;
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
        if (rota === 'api/revisao/estado') return responder(res, 200, revisao.visao());
        if (!arquivos.has(rota)) return responder(res, 404, { erro: 'Página inexistente.' });
        const [nome, tipo] = arquivos.get(rota);
        const corpo = await readFile(new URL(nome, import.meta.url));
        res.writeHead(200, { ...cabecalhos, 'Content-Type': tipo });
        return res.end(corpo);
      }
      if (req.method !== 'POST') return responder(res, 405, { erro: 'Método recusado.' });
      if (req.headers.origin !== origem) return responder(res, 403, { erro: 'Origem obrigatória.' });
      const dados = await lerJson(req);
      const passo = /^api\/revisao\/(entrar|experimentar|decidir|pular|voltar|sair)$/.exec(rota)?.[1];
      if (passo) {
        await revisao[passo](dados);
        return responder(res, 200, revisao.visao());
      }
      if (rota === 'api/gerar') iniciarGeracao(dados);
      else if (rota === 'api/historico-inventado') iniciarGeracao(dados, true);
      else if (rota === 'api/resumo-real') {
        exigirHistoricoReal(true);
        iniciarGeracao(dados, true, true, true);
      } else if (rota === 'api/historico-real') {
        exigirHistoricoReal(false);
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
        const atual = casoAtual(dados.id);
        return responder(res, 200, { alertas: conferirCaso(validarRevisao(atual, procedencia, dados.caso)) });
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
      revisao.sair();
      cancelar();
      const pendente = tarefa;
      await new Promise(resolve => servidor.close(resolve));
      await pendente;
    },
  };
}

export function exigirHistoricoReal(apenasResumo) {
  if (apenasResumo ? !RESUMO_REAL_LIGADO : !CASOS_REAIS_LIGADOS) {
    throw new EntradaInvalida(apenasResumo ? 'Leitura do histórico real desligada.' : 'Geração de casos do histórico real desligada.');
  }
}

export async function lerResumoHistorico(fonte, signal) {
  const registros = await fonte(signal);
  if (signal.aborted) throw new EntradaInvalida('Leitura cancelada.');
  return resumirHistorico(registros);
}

function validarRevisao(atual, procedencia, caso) {
  const historico = procedencia?.tipo === PROCEDENCIA;
  const versao = validarCaso(caso, { historico });
  if (historico) {
    // As palavras que já passaram pela leitura são permitidas apenas neste caso.
    const palavrasSeguras = new Set([atual.sugerido.conversa, ...Object.values(atual.sugerido.prontuario)].flatMap(palavrasDoTexto));
    const textos = [...versao.conversa.split('\n').map(t => ['conversa', t]), ...Object.entries(versao.prontuario)];
    if (textos.some(([campo, texto]) => motivoTexto(texto, palavrasSeguras, campo))) {
      throw new EntradaInvalida('Há texto que não passou pelas regras de proteção. Confira a edição ou descarte o caso.');
    }
  }
  return versao;
}

export function registroDaDecisao(atual, procedencia, { acao, caso }) {
  if (!['aprovar', 'corrigir', 'descartar'].includes(acao)) throw new EntradaInvalida('Escolha uma decisão válida.');
  const historico = procedencia?.tipo === PROCEDENCIA;
  const situacao = { aprovar: 'aprovado', corrigir: 'corrigido_e_aprovado', descartar: 'descartado' }[acao];
  if (historico && acao === 'descartar') {
    return { id: atual.id, situacao, dia: new Date().toLocaleDateString('sv-SE'), blocos: atual.roteiro.total };
  }
  let versaoMedico;
  let alertasMedico;
  if (acao !== 'descartar') {
    versaoMedico = validarRevisao(atual, procedencia, caso);
    const igual = JSON.stringify(versaoMedico) === JSON.stringify(atual.sugerido);
    if (acao === 'aprovar' && !igual) throw new EntradaInvalida('Há alterações. Use Corrigir e aprovar.');
    if (!historico) alertasMedico = conferirCaso(versaoMedico);
  }

  const camposAlterados = historico && acao === 'corrigir' ? [
    ...(versaoMedico.conversa !== atual.sugerido.conversa ? ['conversa'] : []),
    ...CAMPOS.filter(campo => versaoMedico.prontuario[campo] !== atual.sugerido.prontuario[campo]),
  ] : undefined;
  return {
    esquema: ESQUEMA,
    id: atual.id,
    origem: historico ? { tipo: PROCEDENCIA, contagem_por_tipo: atual.contagem_por_tipo, roteiro: atual.roteiro } : procedencia,
    classe: 'desenvolvimento',
    elegivel_treino: false,
    elegivel_prova: false,
    elegivel_avaliacao: false,
    revisado_por: 'medico',
    data: new Date().toISOString(),
    situacao,
    versoes: historico ? [{ versao: 3, origem: 'medico', caso: versaoMedico,
      ...(camposAlterados ? { campos_alterados: camposAlterados } : {}) }] : [
      { versao: 1, origem: 'modelo', caso: atual.original, alertas: atual.alertas_original },
      { versao: 2, origem: 'regras_fixas', caso: atual.sugerido, campos_ajustados: atual.campos_ajustados, alertas: atual.alertas_sugerido },
      ...(versaoMedico ? [{ versao: 3, origem: 'medico', caso: versaoMedico, alertas: alertasMedico }] : []),
    ],
  };
}

async function principal() {
  let pasta = PASTA_PADRAO;
  let abrir = false;
  let tela = '';
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pasta' && args[i + 1] && !args[i + 1].startsWith('--')) pasta = args[++i];
    else if (args[i] === '--abrir') abrir = true;
    else if (args[i] === '--revisar') tela = 'revisar';
    else throw new Error('Uso: node servidor.mjs [--pasta caminho] [--abrir] [--revisar]');
  }
  const app = await iniciarServidor({ pasta });
  console.log((tela ? 'Revisão das consultas' : 'Gerador local de casos sintéticos') + '\nAbra este endereço no navegador:\n' + app.url + tela);
  console.log('Mantenha esta janela aberta enquanto estiver usando o gerador. Ctrl+C para encerrar.');
  if (abrir) {
    const navegador = spawn('open', [app.url + tela], { stdio: 'ignore' });
    navegador.on('error', () => console.log('Abra o endereço acima manualmente.'));
  }
  for (const sinal of ['SIGINT', 'SIGTERM']) {
    process.once(sinal, async () => { await app.fechar(); process.exit(0); });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch(erro => { console.error(erro.message); process.exitCode = 1; });
}
