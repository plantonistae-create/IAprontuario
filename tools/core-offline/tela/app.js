const $ = id => document.getElementById(id);
const campos = { queixa_principal: 'Queixa', hda: 'HDA', comorbidades: 'Comorbidades', antecedentes: 'Antecedentes', medicacoes: 'Medicações', alergias: 'Alergias' };
const etapas = { transcricao: 'Transcrição', quem_falou: 'Quem falou', leitura: 'Leitura por pares', conferencia: 'Conferência', montagem: 'Montagem do prontuário' };
const escolhas = { certo: 'Certo', faltou: 'Faltou', errado: 'Errado' };
let revisao = 0;
let estado = 'inicio', stream, contexto, node, timer, blocos = [], total = 0, pico = 0, urlAudio, audio, notas = {}, salvo = false, guardado = false, ocupado = false, encerrado = false;
const texto = (id, t) => { $(id).textContent = t; };
function elemento(tag, t, classe) {
  const el = document.createElement(tag);
  if (t) el.textContent = t;
  if (classe) el.className = classe;
  return el;
}
function botoes() {
  const inicio = estado === 'inicio';
  $('confirmar').disabled = $('somente-texto').disabled = !inicio || ocupado;
  $('gravar').disabled = !inicio || !$('confirmar').checked || ocupado;
  $('parar').disabled = estado !== 'gravando' || ocupado;
  $('ouvir').disabled = !urlAudio || ocupado;
  $('apagar').disabled = inicio || ocupado;
  const completo = Object.keys(notas).length === Object.keys(campos).length;
  $('salvar').disabled = estado !== 'pronto' || !completo || salvo || ocupado;
  $('guardar').disabled = estado !== 'pronto' || !completo || !$('confirmar-guarda').checked || guardado || ocupado;
}
async function api(rota, opcoes) {
  const resposta = await fetch('/api/' + rota, opcoes);
  if (!resposta.ok) {
    const dados = await resposta.json();
    throw Error(dados.erro);
  }
  return resposta.json();
}
const post = (rota, dados = {}) => api(rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
function tempo(s) {
  const n = Math.floor(s);
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
function desligarMic() {
  clearTimeout(timer);
  stream?.getTracks().forEach(t => t.stop());
  contexto?.close().catch(() => {});
  stream = contexto = node = undefined;
  $('nivel').value = 0;
}
function apagarAudio() {
  desligarMic();
  blocos.forEach(b => b.fill(0)); blocos = []; total = pico = 0;
  if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  if (urlAudio) URL.revokeObjectURL(urlAudio);
  urlAudio = audio = undefined;
  texto('tempo', '00:00');
}
function limpar() {
  revisao++;
  apagarAudio();
  notas = {}; salvo = guardado = false;
  $('resultado').hidden = $('progresso').hidden = true;
  $('campos').replaceChildren(); $('falas').replaceChildren(); $('lista-avisos').replaceChildren();
  $('confirmar').checked = $('confirmar-guarda').checked = false;
  $('conversa').open = false;
  texto('retorno', ''); texto('mensagem', '');
}
function fim() {
  encerrado = true; limpar();
  $('gravador').hidden = $('sair').hidden = true;
  $('fim').hidden = false;
}
function falha(mensagem) {
  apagarAudio(); estado = 'inicio'; ocupado = false;
  $('progresso').hidden = true;
  texto('mensagem', mensagem); botoes();
}
function wav() {
  const bytes = new ArrayBuffer(44 + total * 2), d = new DataView(bytes);
  const escrever = (i, s) => { for (const c of s) d.setUint8(i++, c.charCodeAt(0)); };
  escrever(0, 'RIFF'); d.setUint32(4, bytes.byteLength - 8, true); escrever(8, 'WAVEfmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  escrever(36, 'data'); d.setUint32(40, total * 2, true);
  let i = 44;
  for (const bloco of blocos) for (const v of bloco) { d.setInt16(i, v, true); i += 2; }
  blocos.forEach(b => b.fill(0)); blocos = [];
  return new Blob([bytes], { type: 'audio/wav' });
}
async function enviar() {
  desligarMic();
  if (encerrado) return;
  if (!total || !pico) return falha('Gravação vazia. Confira o microfone e grave novamente.');
  estado = 'enviando'; ocupado = true; botoes();
  texto('mensagem', 'Enviando a gravação para os modelos do Mac…');
  const blob = wav();
  urlAudio = URL.createObjectURL(blob); audio = new Audio(urlAudio);
  try {
    const resposta = await api('gravar', { method: 'POST', headers: { 'Content-Type': 'audio/wav',
      'X-Consulta-Ficticia': '1', 'X-Somente-Texto': $('somente-texto').checked ? '1' : '0' }, body: blob });
    if (!encerrado) { ocupado = false; mostrar(resposta); }
  } catch (e) { if (!encerrado) falha(e.message); }
}
function parar() {
  if (estado !== 'gravando') return;
  estado = 'parando'; botoes();
  node.port.postMessage('parar');
  clearTimeout(timer);
  timer = setTimeout(() => falha('Não foi possível terminar a gravação. Grave novamente.'), 3000);
}
async function gravar() {
  if (!$('confirmar').checked || estado !== 'inicio') return;
  revisao++;
  ocupado = true; botoes(); texto('mensagem', 'Liberando o microfone…');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Microfone indisponível.');
    contexto = new AudioContext();
    // Aproveita o toque em Gravar para liberar o áudio no navegador.
    const retomado = contexto.resume().then(() => true, () => false);
    const novoStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
    if (encerrado) { novoStream.getTracks().forEach(t => t.stop()); return; }
    stream = novoStream;
    for (const faixa of stream.getTracks()) faixa.addEventListener('ended', () => {
      if (estado === 'gravando') falha('Microfone desconectado. Confira a conexão e grave novamente.');
    });
    await contexto.audioWorklet.addModule('/pcm.js');
    if (encerrado) return;
    node = new AudioWorkletNode(contexto, 'captura-pcm', { channelCount: 1, channelCountMode: 'explicit' });
    node.port.onmessage = ({ data }) => {
      if (encerrado || !['gravando', 'parando'].includes(estado)) return;
      if (data.fim) { void enviar(); return; }
      blocos.push(data.pcm); total = data.total; pico = Math.max(pico, data.nivel);
      $('nivel').value = data.nivel; texto('tempo', tempo(total / 16000));
    };
    contexto.createMediaStreamSource(stream).connect(node).connect(contexto.destination);
    if (!await retomado) throw Error('Áudio indisponível.');
    if (encerrado) return;
    estado = 'gravando'; ocupado = false;
    timer = setTimeout(parar, 480000);
    texto('mensagem', 'Gravando. Fale normalmente.'); botoes();
  } catch (e) {
    if (encerrado) return;
    falha(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'Microfone negado. Libere o acesso nas permissões do navegador e do Mac e tente novamente.'
      : e.name === 'NotFoundError' ? 'Nenhum microfone encontrado. Conecte um microfone ou habilite o do Mac.'
      : 'Não foi possível usar o microfone. Confira se está conectado e livre, e tente novamente.');
  }
}
function mostrarResultado(r) {
  $('resultado').hidden = false;
  for (const [campo, rotulo] of Object.entries(campos)) {
    const secao = elemento('section', '', 'campo'); secao.id = 'campo-' + campo;
    secao.append(elemento('h3', rotulo));
    const frases = elemento('div', '', 'frases'), prova = elemento('div', '', 'prova');
    prova.hidden = true;
    const unidades = r.frases.filter(f => f.campo === campo);
    unidades.forEach((f, i) => {
      if (i) frases.append(campo === 'hda' ? ' ' : '; ');
      const botao = elemento('button', f.texto, 'frase');
      botao.type = 'button';
      botao.onclick = () => {
        prova.replaceChildren(elemento('strong', f.provas.length ? 'Fala que sustenta a frase' : 'Sem fala de prova para esta frase.'));
        for (const p of f.provas) prova.append(elemento('p', p));
        prova.hidden = false;
      };
      frases.append(botao);
    });
    if (!unidades.length) frases.textContent = r.prontuario[campo];
    secao.append(frases, prova);
    const acoes = elemento('div', '', 'acoes'); acoes.setAttribute('role', 'group'); acoes.setAttribute('aria-label', 'Avaliar ' + rotulo);
    for (const [nota, nome] of Object.entries(escolhas)) {
      const b = elemento('button', nome, 'nota'); b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        if (salvo || guardado || ocupado) return;
        notas[campo] = nota;
        for (const outro of acoes.children) outro.setAttribute('aria-pressed', String(outro === b));
        botoes();
      };
      acoes.append(b);
    }
    secao.append(acoes); $('campos').append(secao);
  }
  for (const f of r.conversa) {
    const li = elemento('li'); li.append(elemento('strong', (f.papel === 'INCERTO' ? 'Sem identificar' : f.papel[0] + f.papel.slice(1).toLowerCase()) + ': '), f.texto); $('falas').append(li);
  }
  const grupos = new Map(), detalhes = [];
  for (const bruto of r.avisos) {
    const aviso = bruto.replace(/\s*\([\w-]+\/\d+\)$/, '');
    // O que a conferência já resolveu fica recolhido, sem competir com o que precisa de atenção.
    if (/^(?:Dado retirado|Fato (?:descartado|sem apoio)|Polaridade corrigida|Linha do modelo|Escrito como|Negativa sem apoio|Resposta sem leitura|Confira o fato sem alvo|\d+ trecho)/.test(aviso)) { detalhes.push(aviso); continue; }
    const grupo = /medic|rem[eé]dio|alerg|dose|nome ouvido/i.test(aviso) ? 'Medicações e alergias' : 'Conversa e prontuário';
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo).push(aviso);
  }
  $('avisos').hidden = !grupos.size && !detalhes.length;
  const mostrarLista = (pai, avisos) => {
    const ul = elemento('ul');
    for (const a of avisos.slice(0, 3)) ul.append(elemento('li', a));
    pai.append(ul);
    if (avisos.length > 3) {
      const d = elemento('details'), restantes = elemento('ul');
      d.append(elemento('summary', 'Ver mais'), restantes);
      for (const a of avisos.slice(3)) restantes.append(elemento('li', a));
      pai.append(d);
    }
  };
  for (const [grupo, avisos] of grupos) {
    $('lista-avisos').append(elemento('h3', grupo));
    mostrarLista($('lista-avisos'), avisos);
  }
  if (detalhes.length) {
    const d = elemento('details');
    d.append(elemento('summary', 'Detalhes da conferência (' + detalhes.length + ')'));
    mostrarLista(d, detalhes);
    $('lista-avisos').append(d);
  }
}
function mostrar(r) {
  estado = r.estado;
  if (r.estado === 'erro') return falha(r.mensagem);
  if (r.estado === 'processando' || r.estado === 'pronto') {
    $('progresso').hidden = false;
    $('etapas').replaceChildren(...Object.entries(etapas).map(([k, nome]) => {
      const s = r.tempos[k];
      const li = elemento('li', nome + (s != null ? ' — ' + s.toFixed(1) + ' s' : k === r.etapa ? ' — ' + r.segundos_etapa.toFixed(1) + ' s (em andamento)' : ' — aguardando'));
      return li;
    }));
  }
  if (r.estado === 'pronto' && $('resultado').hidden) {
    mostrarResultado(r.resultado);
    texto('mensagem', 'Pronto. Confira o prontuário abaixo.');
  } else if (r.estado === 'processando') texto('mensagem', 'Processando a consulta no Mac…');
  botoes();
}
async function avaliar(guardar) {
  ocupado = true; botoes();
  try {
    const r = await post(guardar ? 'guardar' : 'avaliar', { notas, ...(guardar ? { ficticia: $('confirmar-guarda').checked } : {}) });
    salvo = r.salvo; guardado = r.guardado;
    for (const b of document.querySelectorAll('.nota')) b.disabled = true;
    texto('retorno', guardar ? 'Consulta inventada guardada.' : 'Avaliação salva.');
  } catch (e) { texto('retorno', e.message); }
  finally { ocupado = false; botoes(); }
}
let ultimaAtividade = 0;
document.addEventListener('click', () => {
  if (!encerrado && Date.now() - ultimaAtividade > 10000) {
    ultimaAtividade = Date.now();
    void post('atividade').catch(() => {});
  }
});
$('confirmar').onchange = $('confirmar-guarda').onchange = botoes;
$('gravar').onclick = gravar;
$('parar').onclick = parar;
$('ouvir').onclick = () => { if (audio) { audio.currentTime = 0; audio.play().catch(() => texto('mensagem', 'Não foi possível tocar a gravação.')); } };
$('apagar').onclick = async () => {
  estado = 'apagando'; ocupado = true; botoes(); limpar();
  try { await post('apagar'); estado = 'inicio'; }
  catch (e) { texto('mensagem', e.message); }
  finally { ocupado = false; botoes(); }
};
$('salvar').onclick = () => avaliar(false);
$('guardar').onclick = () => avaliar(true);
$('sair').onclick = () => { fim(); void fetch('/api/sair', { method: 'POST', keepalive: true }).catch(() => {}); };
window.addEventListener('pagehide', () => { if (!encerrado) { fim(); void fetch('/api/sair', { method: 'POST', keepalive: true }).catch(() => {}); } });
async function acompanhar() {
  if (encerrado) return;
  if (!ocupado && !['gravando', 'parando', 'enviando'].includes(estado)) {
    const atual = revisao;
    try {
      const r = await api('estado');
      if (atual === revisao && !encerrado && !ocupado && !['gravando', 'parando', 'enviando'].includes(estado)) {
        if (r.estado !== 'erro' || estado !== 'inicio') mostrar(r);
      }
    } catch { fim(); return; }
  }
  setTimeout(acompanhar, 700);
}
botoes(); void acompanhar();
