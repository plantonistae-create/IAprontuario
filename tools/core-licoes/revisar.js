const $ = id => document.getElementById(id);
let atual, ocupado = false, aberto = false;
const caixas = {};

async function api(rota, dados) {
  const r = await fetch('api/revisao/' + rota, dados === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados),
  });
  const corpo = await r.json();
  if (!r.ok) throw new Error(corpo.erro || 'Não foi possível concluir.');
  return corpo;
}
const mensagem = (texto = '') => { $('mensagem').textContent = texto; $('mensagem').hidden = !texto; };
const ajustar = c => { c.style.height = 'auto'; c.style.height = c.scrollHeight + 2 + 'px'; };
const mudou = n => caixas[n].value.trim() !== atual.campos[n].atual.trim();
function rotuloPrincipal() {
  const algum = Object.keys(caixas).filter(n => { const m = mudou(n); caixas[n].parentElement.classList.toggle('mudou', m); return m; }).length;
  $('guardar').textContent = algum ? 'Guardar correção' : 'Está certo';
}
function pintarFala(texto) {
  const destino = $('transcricao');
  destino.replaceChildren();
  if (!texto) {
    const p = document.createElement('p');
    p.className = 'vazia';
    p.textContent = 'A conversa desta consulta não foi guardada. Corrija pelo que você ler ao lado.';
    return destino.append(p);
  }
  for (const linha of texto.split('\n').filter(l => l.trim())) {
    const p = document.createElement('p');
    if (/^\s*m[ée]dic[oa]\s*:/i.test(linha)) p.className = 'medico';
    p.textContent = linha;
    destino.append(p);
  }
  destino.scrollTop = 0;
}
function aplicar(v) {
  for (const etapa of ['entrar', 'revisar', 'fim']) $(etapa).hidden = v.etapa !== etapa;
  aberto = v.etapa !== 'entrar';
  const feitas = v.certas + v.corrigidas + v.reprovadas;
  if (v.etapa === 'fim') {
    $('titulo-fim').textContent = v.total ? 'Pronto, acabou' : 'Nada para revisar';
    $('texto-fim').textContent = v.total
      ? `Certas: ${v.certas}. Corrigidas: ${v.corrigidas}. Reprovadas: ${v.reprovadas}.` + (feitas < v.total ? ` Puladas: ${v.total - feitas}, voltam na próxima vez.` : '') + (v.inventado ? ' Como eram inventadas, nada foi guardado.' : '')
      : 'Você já revisou todas as consultas recentes.';
    $('voltar-fim').hidden = !v.total;
  }
  atual = v.atual;
  if (!atual) return;
  $('contador').textContent = `Consulta ${v.posicao} de ${v.total}`;
  $('quando').textContent = (v.inventado ? 'Inventada · ' : '') + new Date(atual.quando).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('placar').textContent = `${v.certas} certas · ${v.corrigidas} corrigidas · ${v.reprovadas} reprovadas`;
  $('barra').max = v.total;
  $('barra').value = v.posicao - 1;
  $('voltar').disabled = !v.pode_voltar;
  pintarFala(atual.transcricao);
  $('campos').replaceChildren();
  for (const [nome, rotulo] of Object.entries(atual.rotulos)) {
    const grupo = document.createElement('div'), label = document.createElement('label'), caixa = document.createElement('textarea');
    grupo.className = 'campo';
    label.htmlFor = caixa.id = 'campo-' + nome;
    label.textContent = rotulo;
    caixa.rows = 1;
    caixa.maxLength = 20000;
    caixa.spellcheck = true;
    caixa.value = atual.campos[nome].atual;
    caixa.placeholder = 'Vazio';
    caixa.addEventListener('input', () => { ajustar(caixa); rotuloPrincipal(); });
    grupo.append(label, caixa);
    $('campos').append(grupo);
    caixas[nome] = caixa;
    ajustar(caixa);
  }
  rotuloPrincipal();
  scrollTo(0, 0);
}
async function fazer(rota, dados = {}) {
  if (ocupado) return;
  ocupado = true;
  document.querySelectorAll('button').forEach(b => { b.disabled = true; });
  mensagem(rota === 'entrar' ? 'Abrindo suas consultas…' : '');
  let v;
  try { v = await api(rota, dados); mensagem(); } catch (erro) { mensagem(erro.message); }
  ocupado = false;
  document.querySelectorAll('button').forEach(b => { b.disabled = false; });
  if (v) aplicar(v);
}
const decidir = acao => atual && fazer('decidir', { chave: atual.chave, acao, ...(acao === 'guardar' ? { campos: Object.fromEntries(Object.entries(caixas).map(([n, c]) => [n, c.value])) } : {}) });

$('form-entrar').addEventListener('submit', e => {
  e.preventDefault();
  const dados = { email: $('email').value, senha: $('senha').value };
  $('senha').value = '';
  fazer('entrar', dados);
});
$('experimentar').addEventListener('click', () => fazer('experimentar'));
$('guardar').addEventListener('click', () => decidir('guardar'));
$('reprovar').addEventListener('click', () => decidir('reprovar'));
$('pular').addEventListener('click', () => atual && fazer('pular', { chave: atual.chave }));
for (const id of ['voltar', 'voltar-fim']) $(id).addEventListener('click', () => fazer('voltar'));
$('sair').addEventListener('click', () => fazer('sair'));
document.addEventListener('keydown', e => { if (atual && !e.repeat && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); decidir('guardar'); } });
addEventListener('beforeunload', e => { if (atual && Object.keys(caixas).some(mudou)) e.preventDefault(); });
addEventListener('pagehide', () => { if (aberto) fetch('api/revisao/sair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', keepalive: true }).catch(() => {}); });
api('estado').then(aplicar, erro => mensagem(erro.message));
