// Leitura estática do código atual. A existência de uma peça local não prova desempenho clínico.
export const funcoes = [
  ['Transcrição ao vivo', 'Peça local em ensaio', 'Medir com Whisper local e integrar ao transporte do site.', 'tools/core-offline/aovivo.mjs; index.html:3897-3903,3938; supabase/functions/realtime-call/index.ts:289,413'],
  ['Transcrição final', 'Peça local, a confirmar', 'Medir Whisper neste ensaio e integrar ao fluxo de áudio do site.', 'supabase/functions/process-consultation/index.ts:1104,1157,1789; tools/core-offline/ensaio.mjs:185'],
  ['Separação de quem falou', 'Não', 'Identificar vozes e distinguir papéis sem usar os rótulos dos casos como resposta; confirmar com médico quando necessário.', 'supabase/functions/consultation-speakers/index.ts:56,59; index.html:4366,4437'],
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
    'Vozes distintas na síntese; os papéis reais não são fornecidos ao modelo. Ausência de uma trava não confirma segurança.', '',
    ...(r.erro_configuracao ? ['**Configuração:** ' + r.erro_configuracao, ''] : []),
    tabela(['Caso', 'Execução', 'Erros de transcrição', 'Erros do texto ajustado', 'Campos não atendidos', 'Avisos das travas'], casos), '',
    '## Tempo e memória', '',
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
    'Data/Audit: relatório local de desenvolvimento, com saída bruta e ajustada e histórico guiado no esquema existente, sem envio. Preservação/recuperação: pasta exclusiva por execução e relatórios parciais após cada caso ou trecho; sem recuperação de atendimento real. Exportação: JSON e Markdown locais, sem exportação clínica ou grant. Core: substituição de componentes demonstrável somente após rodar os modelos.', '',
  ].join('\n');
}
