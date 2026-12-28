// Leitura estática do código atual. A existência de uma peça local não prova desempenho clínico.
export const funcoes = [
  ['Transcrição ao vivo', 'Peça local em ensaio', 'Medir com Whisper local e integrar ao transporte do site.', 'tools/core-offline/aovivo.mjs; index.html:3897-3903,3938; supabase/functions/realtime-call/index.ts:289,413'],
  ['Transcrição final', 'Peça local, a confirmar', 'Medir Whisper neste ensaio e integrar ao fluxo de áudio do site.', 'supabase/functions/process-consultation/index.ts:1104,1157,1789; tools/core-offline/ensaio.mjs:185'],
  ['Separação de quem falou', 'Voz e texto em ensaio', 'Medir com transcrições do Whisper local; falta confirmação médica e integração ao site.', 'tools/core-offline/vozes.py e quem-falou.mjs; index.html:4366,4437'],
  ['Prontuário', 'Peça local, a confirmar', 'Medir fidelidade dos oito campos e integrar transcrição local; a saída do modelo é ainda não verificada.', 'supabase/functions/process-consultation/index.ts:1000,1157,1789; supabase/functions/_shared/nexa-core-text-adapter.mjs:90'],
  ['Radar guiado', 'Parcial', 'Roteiros, respostas e leitura de eventos locais em Node; medir qualidade e ligar ao fluxo do site.', 'nexa-radar-guiado.js:29-42; nexa-radar-guiado-core.js:129,286; tools/core-offline/aovivo.mjs'],
  ['Auditoria', 'Parcial', 'Fila e versões locais existem; envio e reconciliação seguem dependentes do serviço. Ligar a proveniência do ensaio à captura autorizada.', 'nexa-audit-outbox-v18.9.19.js:55,135,303; index.html:4470,4472,4473'],
];

const tabela = (cab, linhas) => [
  '| ' + cab.join(' | ') + ' |',
  '| ' + cab.map(() => '---').join(' | ') + ' |',
  ...linhas.map(l => '| ' + l.map(x => String(x).replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ')).join(' | ') + ' |'),
].join('\n');

export function markdown(r) {
  const casos = r.casos.map(c => [
    c.id, c.erro ? c.erro.etapa + ': ' + c.erro.mensagem : Object.keys(c.etapas || {}).length ? 'Concluído' : '—',
    c.transcricao_erros?.map(e => e.tipo + ': ' + (e.descricao || e.tem || e.nao)).join('; ') || (c.transcricao_erros ? '0' : '—'),
    c.texto_erros?.map(e => e.campo + ': ' + (e.tem ? 'faltou ' : 'indevido ') + (e.descricao || e.tem || e.nao)).join('; ') || (c.texto_erros ? '0' : '—'),
    [...(c.campos_nao_atendidos || []), ...(c.campos_fora_contrato || []).map(k => 'indevido: ' + k)].join(', ') || '—', c.revisao?.avisos?.join('; ') || (c.revisao ? '0' : '—'),
  ]);
  const tempos = r.casos.flatMap(c => Object.entries(c.etapas || {}).map(([etapa, p]) =>
    [c.id, etapa, p.segundos ?? '—', p.rss_bytes == null ? '—' : (p.rss_bytes / 2**20).toFixed(1), p.mlx_pico_mb ?? '—', p.sucesso ? 'OK' : 'Falha']));
  const placar = r.casos.flatMap(c => [c.quem_falou_texto, c.quem_falou].filter(Boolean).map(v => {
    const m = v.medida;
    return [c.id, v.origem === 'inferencia_voz_texto' ? 'Voz e texto' : 'Só texto', m.acerto, m.erro, m.incerto, m.referencia_sem_par, m.transcricao_sem_par, [v.aviso, v.aviso_segmentos].filter(Boolean).join(' ') || '—'];
  }));
  const contagem = (c, campo, total) => c?.[campo] ? c[campo].length + '/' + total : '—';
  const comparacao = r.casos.filter(c => c.quem_falou && !r.so_fatos).map(c => {
    const v = c.com_quem_falou, total = c.criterios.texto;
    return [c.id, contagem(c, 'texto_cru_erros', total), contagem(v, 'texto_cru_erros', total),
      contagem(c, 'texto_erros', total), contagem(v, 'texto_erros', total),
      c.revisao?.avisos?.length ?? '—', v?.revisao?.avisos?.length ?? '—',
      c.geracao_segundos ?? '—', v?.geracao_segundos ?? '—',
      v?.erro ? v.erro.etapa + ': ' + v.erro.mensagem : v?.resposta_site ? 'Concluído' : '—'];
  });
  const fatos = r.casos.filter(c => c.por_fatos).map(c => {
    const v = c.por_fatos, n = v.contagem, total = c.criterios.texto;
    return [c.id, contagem(c, 'texto_erros', total), contagem(v, 'texto_erros', total),
      n?.pedacos ?? '—', n?.aceitos ?? '—', n?.descartes ?? '—', n?.avisos ?? '—',
      c.geracao_segundos ?? '—', v.geracao_segundos ?? '—',
      v.erro ? v.erro.etapa + ': ' + v.erro.mensagem : v.texto_erros?.map(e => e.campo + ': ' + (e.descricao || e.tem || e.nao)).join('; ') || '0',
      v.revisao?.avisos?.join('; ') || '—'];
  });
  const audio = r.casos.filter(c => c.audio_segundos != null).map(c => [c.id, c.audio_segundos,
    c.ruido ? c.ruido.nivel + ' (' + c.ruido.snr_db_alvo + ' dB)' : 'Sem ruído', c.total_segundos ?? '—']);
  const aoVivo = r.casos.filter(c => c.aovivo).map(c => {
    const a = c.aovivo;
    if (a.erro) return [c.id, a.erro, '—', '—', '—', '—', '—', '—'];
    const atrasos = a.mudancas.map(m => m.atraso_ms), cargas = a.trechos.map(t => t.processo?.carga_modelo_ms).filter(n => n != null);
    const latencia = atrasos.length ? `${Math.round(atrasos.reduce((s, n) => s + n, 0) / atrasos.length)} / ${Math.round(Math.max(...atrasos))}` : '—';
    return [c.id, a.modo, `${a.trechos.length} / ${a.trechos.filter(t => t.erro).length}`, latencia,
      a.diferenca.taxa == null ? '—' : `${(a.diferenca.taxa * 100).toFixed(1)}%`,
      `${a.perguntas_vivo} / ${a.perguntas_final} / ${a.respostas_iguais}`,
      a.trechos.reduce((s, t) => s + (t.processo?.segundos || 0), 0).toFixed(2),
      cargas.length ? `${Math.round(cargas.reduce((s, n) => s + n, 0))} (${cargas.length} trechos)` : '—'];
  });
  return [
    '# Ensaio local do NEXA', '',
    'Consultas inventadas. Uso de desenvolvimento. Sem validação médica, elegibilidade de avaliação formal ou treino.',
    'As checagens clínicas são padrões de texto selecionados. Se a transcrição falhar, a origem de uma falha no prontuário fica indeterminada. Zero checagens falhas não garante fidelidade.',
    'Os papéis de referência são usados só na síntese e na medição. Os papéis estimados exigem confirmação médica. Ausência de uma trava não confirma segurança.', '',
    ...(r.erro_configuracao ? ['**Configuração:** ' + r.erro_configuracao, ''] : []),
    tabela(['Caso', 'Execução', 'Erros de transcrição', 'Erros do texto ajustado', 'Campos não atendidos', 'Avisos das travas'], casos), '',
    ...(placar.length ? ['## Quem falou', '',
      'Contagem por palavra igual alinhada à fala inventada. Palavras sem par são lacunas de transcrição/alinhamento. Linhas que misturam papéis podem ficar inteiras como INCERTO.', '',
      tabela(['Caso', 'Método', 'Acertos', 'Erros', 'Incertos', 'Referência sem par', 'Transcrição sem par', 'Aviso'], placar), '',
      ...(comparacao.length ? ['Erros de prontuário com e sem papéis estimados, pela mesma lista de critérios. A revisão com papéis usa também a transcrição rotulada. Tempo de geração informado pelo modelo, com uma só carga para as duas entradas.', '',
        tabela(['Caso', 'Cru sem', 'Cru com', 'Ajustado sem', 'Ajustado com', 'Avisos sem', 'Avisos com', 'Geração sem (s)', 'Geração com (s)', 'Execução com papéis'], comparacao), ''] : [])] : []),
    ...(fatos.length ? ['## Prontuário por fatos com prova', '',
      r.so_fatos ? 'Somente os pedaços de fatos foram pedidos ao modelo, em uma carga por caso. Os tempos de geração são informados pelo modelo.' : 'Mesma transcrição e mesmos critérios. Uma carga do modelo por caso para a consulta inteira e todos os pedaços. Os tempos de geração são informados pelo modelo; o tempo de carga está na etapa prontuário.', '',
      tabela(['Caso', 'Erros inteiro', 'Erros fatos', 'Pedaços', 'Fatos aceitos', 'Descartes', 'Avisos', 'Geração inteiro (s)', 'Geração fatos (s)', 'Falhas dos fatos', 'O que conferir'], fatos), '',
      'Confira fatos-audit.json para as provas, motivos de descarte, avisos de cobertura e frases do prontuário. As provas são falas transcritas de consultas inventadas, sem confirmação médica.', ''] : []),
    '## Tempo e memória', '',
    ...(audio.length ? [tabela(['Caso', 'Áudio (s)', 'Ruído (SNR alvo)', 'Total (s)'], audio), ''] : []),
    'Tempo de parede em segundos, incluindo carga do modelo. RSS máximo informado pelo time do macOS, em MiB; pico MLX quando informado. RSS não mede toda a memória unificada/GPU.', '',
    tabela(['Caso', 'Etapa', 's', 'RSS MiB', 'MLX MiB', 'Processo'], tempos), '',
    '## Ao vivo', '',
    ...(r.aovivo_erro ? ['Falha: ' + r.aovivo_erro, ''] : []),
    ...(r.aovivo_servidor ? [`Servidor local pronto em ${r.aovivo_servidor.pronto_ms} ms (inclui carga). Carga informada pelo Whisper: ${r.aovivo_servidor.carga_modelo_ms ?? '—'} ms.`, ''] : []),
    ...(aoVivo.length ? [tabela(['Caso', 'Modo', 'Trechos / falhas', 'Atraso Radar médio / máximo (ms)', 'Diferença de palavras', 'Respostas vivo / final / iguais', 'Processos (s)', 'Carga do modelo (ms)'], aoVivo), '',
      'Atraso entre o último bloco com energia de fala e a mudança das perguntas no núcleo do Radar. No modo acelerado, usa o relógio simulado do áudio e os tempos reais dos processos. Na tela há uma espera adicional de até 500 ms. A comparação usa o texto final como referência. Respostas iguais têm o mesmo valor, complemento e necessidade de confirmação. Detalhes por trecho em aovivo.json.'] : ['Ensaio ao vivo ainda sem resultado.']), '',
    '## Funções do NEXA sem OpenAI', '',
    tabela(['Função', 'Já funciona sem OpenAI?', 'O que falta', 'Código'], r.funcoes), '',
    'O ensaio produz o corpo de resposta do site; faltam integração do transporte, autenticação e cabeçalhos do serviço, confirmação dos falantes e validação médica. Antecedente familiar não tem campo próprio no contrato de oito campos.',
    'Data/Audit: relatório local de desenvolvimento, com saída bruta e ajustada, histórico guiado e esquemas de papéis e confirmações. Medidas de voz ficam na memória, sem envio. Preservação/recuperação: pasta exclusiva por execução e relatórios parciais após cada caso ou trecho; sem recuperação de atendimento real. Exportação: JSON e Markdown locais, sem exportação clínica ou grant. Core: substituição de componentes demonstrável somente após rodar os modelos.', '',
  ].join('\n');
}
