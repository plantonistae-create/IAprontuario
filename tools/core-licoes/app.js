const $ = id => document.getElementById(id);
const rotulos = {
  queixa_principal: 'Queixa principal', hda: 'História da doença atual',
  comorbidades: 'Doenças crônicas', antecedentes: 'Antecedentes',
  medicacoes: 'Medicações', alergias: 'Alergias',
  meta_sexo: 'Sexo', meta_idade_anos: 'Idade em anos',
};
const campos = {};
for (const [chave, rotulo] of Object.entries(rotulos)) {
  const grupo = document.createElement('div');
  grupo.className = 'campo';
  const label = document.createElement('label');
  label.htmlFor = chave;
  label.textContent = rotulo;
  const campo = document.createElement(chave === 'meta_sexo' ? 'select' : chave === 'meta_idade_anos' ? 'input' : 'textarea');
  campo.id = chave;
  if (chave === 'meta_sexo') {
    for (const sexo of ['MASCULINO', 'FEMININO', 'INDETERMINADO']) {
      const opcao = document.createElement('option');
      opcao.value = sexo;
      opcao.textContent = sexo;
      campo.append(opcao);
    }
  } else if (chave === 'meta_idade_anos') {
    campo.inputMode = 'numeric';
    campo.maxLength = 3;
    campo.placeholder = 'Não informada';
  } else {
    campo.rows = chave === 'hda' ? 4 : 2;
    campo.maxLength = 3000;
  }
  grupo.append(label, campo);
  $('campos').append(grupo);
  campos[chave] = campo;
}

let atual;
let estado;
let ocupado = false;
let conferindo = false;
let poll;
let timerConferencia;
let edicao = 0;
let pedidoEmCurso = 0;

async function api(rota, dados) {
  const resposta = await fetch('api/' + rota, dados === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dados),
  });
  const retorno = await resposta.json();
  if (!resposta.ok) throw new Error(retorno.erro || 'Não foi possível concluir.');
  return retorno;
}

function mostrarMensagem(texto = '') {
  $('mensagem').textContent = texto;
  $('mensagem').hidden = !texto;
}

function lista(destino, titulo, itens, vazio) {
  destino.replaceChildren();
  const texto = document.createElement('strong');
  texto.textContent = titulo;
  destino.append(texto);
  if (!itens.length) {
    const p = document.createElement('p');
    p.textContent = vazio;
    destino.append(p);
    return;
  }
  const ul = document.createElement('ul');
  for (const item of itens) {
    const li = document.createElement('li');
    li.textContent = item;
    ul.append(li);
  }
  destino.append(ul);
}

function lerCaso() {
  return {
    conversa: $('conversa').value,
    prontuario: Object.fromEntries(Object.entries(campos).map(([chave, campo]) => [chave, campo.value])),
  };
}

function alterado() {
  return atual && JSON.stringify(lerCaso()) !== JSON.stringify(atual.sugerido);
}

function atualizarBotoes() {
  $('aprovar').disabled = ocupado || conferindo || !!alterado();
  $('corrigir').disabled = ocupado || conferindo || !alterado();
  $('descartar').disabled = ocupado;
  $('gerar').disabled = ocupado;
  $('historico-real').disabled = ocupado;
  $('historico-inventado').disabled = ocupado;
  $('cancelar').disabled = ocupado || estado === 'cancelando';
}

function preencher(caso) {
  atual = caso;
  edicao++;
  clearTimeout(timerConferencia);
  conferindo = false;
  $('conversa').value = caso.sugerido.conversa;
  for (const chave of Object.keys(campos)) campos[chave].value = caso.sugerido.prontuario[chave];
  lista($('ajustes'), 'Ajustes das regras fixas', caso.campos_ajustados.map(chave => rotulos[chave]), 'Nenhum campo ajustado.');
  lista($('alertas-originais'), 'Na proposta original', caso.alertas_original, 'Nenhum alerta automático.');
  lista($('alertas-atuais'), 'No prontuário em edição', caso.alertas_sugerido, 'Nenhum alerta automático.');
  $('original').replaceChildren();
  for (const [chave, valor] of Object.entries(caso.original.prontuario)) {
    const p = document.createElement('p');
    const forte = document.createElement('strong');
    forte.textContent = rotulos[chave] + ' · ';
    p.append(forte, document.createTextNode(valor));
    $('original').append(p);
  }
  $('detalhes').open = false;
  $('titulo-original').textContent = caso.contagem_por_tipo ? 'Ver prontuário transformado' : 'Ver prontuário original do modelo';
}

function aplicar(visao) {
  estado = visao.estado;
  $('inicio').hidden = !['ocioso', 'erro', 'cancelado'].includes(estado);
  $('espera').hidden = !['gerando', 'cancelando'].includes(estado);
  $('revisao').hidden = estado !== 'pronto';
  $('concluido').hidden = estado !== 'fim';
  $('pasta').textContent = 'Pasta de guarda · ' + visao.pasta;
  $('estado-historico').textContent = visao.historico_real_ligado ? 'Leitura do histórico disponível.' : 'Leitura do histórico real desligada.';
  $('titulo-espera').textContent = estado === 'cancelando' ? 'Encerrando o processo local…' : 'Criando consultas fictícias…';
  if (estado === 'pronto') {
    $('contador').textContent = 'Caso ' + (visao.revisados + 1) + ' de ' + visao.total + ' · ' + visao.revisados + ' conferidos';
    if (atual?.id !== visao.atual.id) {
      preencher(visao.atual);
      window.scrollTo(0, 0);
    }
  } else {
    atual = undefined;
  }
  mostrarMensagem(['erro', 'cancelado', 'pronto'].includes(estado) ? visao.mensagem : '');
  atualizarBotoes();
  clearTimeout(poll);
  if (['gerando', 'cancelando'].includes(estado)) poll = setTimeout(consultar, 750);
}

async function consultar() {
  if (ocupado) {
    poll = setTimeout(consultar, 750);
    return;
  }
  const numero = pedidoEmCurso;
  try {
    const visao = await api('estado');
    if (!ocupado && numero === pedidoEmCurso) aplicar(visao);
  } catch (erro) {
    mostrarMensagem(erro.message);
    if (['gerando', 'cancelando'].includes(estado)) poll = setTimeout(consultar, 1500);
  }
}

async function acao(rota, dados) {
  if (ocupado) return;
  pedidoEmCurso++;
  ocupado = true;
  atualizarBotoes();
  mostrarMensagem();
  try {
    aplicar(await api(rota, dados));
  } catch (erro) {
    mostrarMensagem(erro.message);
  } finally {
    ocupado = false;
    atualizarBotoes();
  }
}

$('formulario').addEventListener('submit', evento => {
  evento.preventDefault();
  acao('gerar', { licao: $('licao').value, quantidade: Number($('quantidade').value) });
});
$('historico-real').addEventListener('click', () => acao('historico-real', {}));
$('historico-inventado').addEventListener('click', () => acao('historico-inventado', { quantidade: Number($('quantidade').value) }));
$('cancelar').addEventListener('click', () => acao('cancelar', {}));
$('nova').addEventListener('click', () => {
  $('concluido').hidden = true;
  $('inicio').hidden = false;
  $('licao').value = '';
  $('licao').focus();
});

function decidir(decisao) {
  if (!atual || ocupado || (conferindo && decisao !== 'descartar')) return;
  if (decisao === 'aprovar' && alterado()) {
    mostrarMensagem('Você editou o caso. Use Corrigir e aprovar para guardar as alterações.');
    return;
  }
  acao('revisar', { id: atual.id, acao: decisao, ...(decisao !== 'descartar' ? { caso: lerCaso() } : {}) });
}

$('aprovar').addEventListener('click', () => decidir('aprovar'));
$('corrigir').addEventListener('click', () => decidir('corrigir'));
$('descartar').addEventListener('click', () => decidir('descartar'));

function conferirEdicao() {
  if (!atual) return;
  const numero = ++edicao;
  const id = atual.id;
  clearTimeout(timerConferencia);
  conferindo = true;
  atualizarBotoes();
  $('alertas-atuais').textContent = 'Conferindo as alterações…';
  timerConferencia = setTimeout(async () => {
    try {
      const resultado = await api('conferir', { id, caso: lerCaso() });
      if (numero !== edicao || atual?.id !== id) return;
      lista($('alertas-atuais'), 'No prontuário em edição', resultado.alertas, 'Nenhum alerta automático.');
      conferindo = false;
    } catch (erro) {
      if (numero !== edicao || atual?.id !== id) return;
      $('alertas-atuais').textContent = erro.message;
      conferindo = true;
    }
    atualizarBotoes();
  }, 300);
}

for (const campo of [$('conversa'), ...Object.values(campos)]) campo.addEventListener('input', conferirEdicao);
document.addEventListener('keydown', evento => {
  if (!atual || evento.repeat || evento.ctrlKey || evento.metaKey || evento.altKey
    || evento.target.closest('input, textarea, select, [contenteditable]')) return;
  if (evento.key.toLowerCase() === 'a') decidir('aprovar');
  if (evento.key.toLowerCase() === 'd') decidir('descartar');
});

consultar();
