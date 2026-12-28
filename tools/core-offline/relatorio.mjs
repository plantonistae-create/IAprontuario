// Leitura estática do código atual. A existência de uma peça local não prova desempenho clínico.
export const funcoes = [
  ['Transcrição ao vivo', 'Não', 'Substituir a sessão e os blocos de áudio OpenAI por transcrição incremental local.', 'supabase/functions/realtime-call/index.ts:289,413; index.html:3920,3935'],
  ['Transcrição final', 'Peça local, a confirmar', 'Medir Whisper neste ensaio e integrar ao fluxo de áudio do site.', 'supabase/functions/process-consultation/index.ts:1104,1157,1789; tools/core-offline/ensaio.mjs:159'],
  ['Separação de quem falou', 'Não', 'Identificar vozes e distinguir papéis sem usar os rótulos dos casos como resposta; confirmar com médico quando necessário.', 'supabase/functions/consultation-speakers/index.ts:56,59; index.html:4366,4437'],
  ['Prontuário', 'Peça local, a confirmar', 'Medir fidelidade dos oito campos e integrar transcrição local; a saída do modelo é ainda não verificada.', 'supabase/functions/process-consultation/index.ts:1000,1157,1789; supabase/functions/_shared/nexa-core-text-adapter.mjs:90'],
  ['Radar guiado', 'Parcial', 'Roteiros e respostas locais; para escutar a consulta, falta a transcrição ao vivo local.', 'nexa-radar-guiado.js:1,4,39,42; nexa-radar-guiado-core.js:129,286'],
  ['Auditoria', 'Parcial', 'Fila e versões locais existem; envio e reconciliação seguem dependentes do serviço. Ligar a proveniência do ensaio à captura autorizada.', 'nexa-audit-outbox-v18.9.19.js:55,135,303; index.html:4470,4472,4473'],
];

const tabela = (cab, linhas) => [
  '| ' + cab.join(' | ') + ' |',
  '| ' + cab.map(() => '---').join(' | ') + ' |',
  ...linhas.map(l => '| ' + l.map(x => String(x).replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ')).join(' | ') + ' |'),
].join('\n');

export function markdown(r) {
  const casos = r.casos.map(c => [
    c.id, c.erro ? c.erro.etapa + ': ' + c.erro.mensagem : 'Concluído',
    c.transcricao_erros?.map(e => e.tipo + ': ' + (e.descricao || e.tem || e.nao)).join('; ') || (c.transcricao_erros ? '0' : '—'),
    c.texto_erros?.map(e => e.campo + ': ' + (e.tem ? 'faltou ' : 'indevido ') + (e.descricao || e.tem || e.nao)).join('; ') || (c.texto_erros ? '0' : '—'),
    [...(c.campos_nao_atendidos || []), ...(c.campos_fora_contrato || []).map(k => 'indevido: ' + k)].join(', ') || '—', c.revisao?.avisos?.join('; ') || (c.revisao ? '0' : '—'),
  ]);
  const tempos = r.casos.flatMap(c => Object.entries(c.etapas).map(([etapa, p]) =>
    [c.id, etapa, p.segundos ?? '—', p.rss_bytes == null ? '—' : (p.rss_bytes / 2**20).toFixed(1), p.mlx_pico_mb ?? '—', p.sucesso ? 'OK' : 'Falha']));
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
    '## Funções do NEXA sem OpenAI', '',
    tabela(['Função', 'Já funciona sem OpenAI?', 'O que falta', 'Código'], r.funcoes), '',
    'O ensaio produz o corpo de resposta do site; faltam integração do transporte, autenticação e cabeçalhos do serviço, confirmação dos falantes e validação médica. Antecedente familiar não tem campo próprio no contrato de oito campos.',
    'Data/Audit: relatório local de desenvolvimento, com saída bruta e ajustada, sem envio. Preservação/recuperação: pasta exclusiva por execução e relatórios parciais após cada caso; sem recuperação de atendimento real. Exportação: JSON e Markdown locais, sem exportação clínica ou grant. Core: substituição de componentes demonstrável somente após rodar os modelos.', '',
  ].join('\n');
}
