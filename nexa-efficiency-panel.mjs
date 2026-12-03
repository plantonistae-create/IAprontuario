import { buildReport, campoGrandeDay, convertBrl, exportCSV, exportJSON } from './nexa-efficiency-report.mjs';

const useCases = {
  'realtime.transcription': 'Transcrição ao vivo',
  'final.transcription': 'Transcrição final',
  'realtime.radar': 'Radar clínico',
  'clinical.documentation': 'Estruturação',
  'clinical.assistance': 'Assistência clínica',
  'complementary': 'Complementar',
  'other': 'Outros consumos',
};
const visitStates = {
  success: 'Processamento concluído',
  error: 'Falha com consumo registrado',
  failed: 'Falha com consumo registrado',
  interrupted: 'Interrompida',
  unknown: 'Estado não informado',
};
const reconciliationStates = {
  reconciled: 'Conciliado',
  partial: 'Conciliação parcial',
  unreconciled: 'Não conciliado',
  unpriced: 'Sem preço',
};
const attemptStates = {
  initial: 'Inicial', retry: 'Nova tentativa', reprocess: 'Reprocessamento', unknown: 'Não informado',
};
const presets = {
  today: 'Hoje',
  seven: 'Últimos sete dias',
  week: 'Semana atual',
  month: 'Mês atual',
  previousMonth: 'Mês anterior',
  custom: 'Período personalizado',
};
const zone = 'America/Campo_Grande';
const pageSize = 40;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const asList = (value) => Array.isArray(value) ? value : [];
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdMicro = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 9 });
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: zone });
const day = (date) => date ? esc(String(date).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')) : '—';
const count = (value) => Number.isFinite(value) ? number.format(value) : '—';
const eventCount = (value) => count(value) + (value === 1 ? ' evento' : ' eventos');
const amount = (value) => {
  if (!Number.isFinite(value)) return '—';
  const dollars = value / 1e9;
  return 'US$ ' + (dollars && Math.abs(dollars) < .01 ? usdMicro.format(dollars) : usd.format(dollars));
};
const duration = (ms) => Number.isFinite(ms) ? count(ms / 60000) + ' min' : '—';
const monetaryConversion = (value, fx) => {
  const converted = Number.isFinite(value) && fx ? convertBrl(value, fx) : null;
  return Number.isFinite(converted) ? brl.format(converted) + ' estimados' : '';
};
const dateLabel = (value) => value && Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : '—';
const percent = (value) => Number.isFinite(value) ? count(value * 100) + '%' : '—';
const label = (key, map) => map[key] ?? key ?? '—';
const clamp = (value) => Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
const addDays = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10);

function period(preset, today) {
  const date = new Date(today + 'T00:00:00Z');
  const first = today.slice(0, 7) + '-01';
  if (preset === 'today') return [today, today];
  if (preset === 'seven') return [addDays(today, -6), today];
  if (preset === 'week') return [addDays(today, -((date.getUTCDay() + 6) % 7)), today];
  if (preset === 'month') return [first, today];
  const last = addDays(first, -1);
  return [last.slice(0, 7) + '-01', last];
}

function options(entries, first) {
  return '<option value="">' + esc(first) + '</option>' + entries.map(([key, name]) =>
    '<option value="' + esc(key) + '">' + esc(name) + '</option>').join('');
}

const empty = (message) => '<p class="ef-empty">' + esc(message) + '</p>';
const sectionHead = (title, note = '', extra = '') =>
  '<div class="ef-section-head"><div><h2>' + esc(title) + '</h2>' +
  (note ? '<p>' + esc(note) + '</p>' : '') + '</div>' + extra + '</div>';
const card = (title, note, body) =>
  '<section class="ef-card">' + sectionHead(title, note) + body + '</section>';

function metrics(report) {
  const { periods, totals, budget, fx } = report;
  const rows = [
    ['Hoje', periods.today.estimated_nusd, true, periods.today.complete],
    ['Semana atual', periods.week.estimated_nusd, true, periods.week.complete],
    ['Mês atual', periods.month.estimated_nusd, true, periods.month.complete],
    ['Acumulado no recorte', periods.accumulated.estimated_nusd, true, periods.accumulated.complete],
    ['Consultas no período', count(totals.consultations), false],
    ['Transcrições observadas', count(totals.transcriptions), false],
    ['Média por consulta', totals.avg_consultation_nusd, true],
    ['Média por transcrição observada', totals.avg_transcription_nusd, true],
    ['Média por minuto', totals.avg_audio_minute_nusd, true],
    ['Duração média', duration(totals.avg_duration_ms), false],
    ['Projeção semanal', budget.week.projected_nusd, true],
    ['Projeção mensal', budget.month.projected_nusd, true],
  ];
  return '<div class="ef-metrics">' + rows.map(([key, value, money, complete]) =>
    '<div class="ef-card ef-metric"><small>' + esc(key) + '</small><b>' + esc(money ? amount(value) : value) + '</b>' +
    (money ? '<span>' + (complete === false ? (Number.isFinite(value) ? 'Parcial · ' : 'Fora da cobertura · ') : '') + esc(monetaryConversion(value, fx) || (Number.isFinite(value) ? 'Estimativa em USD' : 'Indisponível')) + '</span>' : '') +
    '</div>').join('') + '</div>';
}

function columns(rows, field, shorter = false) {
  const values = rows.map((row) => [row.key, row[field]]);
  if (!values.some(([, value]) => Number.isFinite(value))) return empty('Sem valores neste recorte.');
  const max = Math.max(1, ...values.map(([, value]) => value ?? 0));
  const cells = values.map(([key, value]) => {
    const spoken = key + ' · ' + amount(value);
    const caption = shorter && String(key).length >= 10 ? String(key).slice(8, 10) : String(key).slice(5);
    return '<span class="ef-column" title="' + esc(spoken) + '"' + (value == null ? ' data-empty' : '') +
      '><i style="--height:' + clamp((value ?? 0) / max * 100) + '%"></i>' + esc(caption) + '</span>';
  });
  return '<div class="ef-columns" aria-hidden="true">' + cells.join('') + '</div>' +
    '<details class="ef-chart-table"><summary>Valores do gráfico</summary><div class="ef-table-scroll"><table>' +
    '<thead><tr><th scope="col">Data</th><th scope="col">Estimado</th></tr></thead><tbody>' +
    values.map(([key, value]) => '<tr><td>' + esc(key) + '</td><td>' + esc(amount(value)) + '</td></tr>').join('') +
    '</tbody></table></div></details>';
}

function bars(rows, names = {}) {
  const items = asList(rows).map((row) => [names[row.key] ?? row.label ?? row.key ?? 'Não atribuído',
    row.estimated_nusd]);
  if (!items.length) return empty('Sem registros neste recorte.');
  const max = Math.max(1, ...items.map(([, value]) => value ?? 0));
  return '<div class="ef-bars">' + items.map(([name, value]) =>
    '<div class="ef-bar-row"><div class="ef-bar-label"><span>' + esc(name) + '</span><b>' +
    esc(amount(value)) + '</b></div><span class="ef-bar" aria-hidden="true"><i style="--width:' +
    clamp((value ?? 0) / max * 100) + '%"></i></span></div>').join('') + '</div>';
}

function totalsRibbon(report) {
  const coverage = report.coverage ?? {};
  const totals = report.totals;
  const synthetic = /^synthetic[-_]/.test(coverage.source ?? '');
  return '<div class="ef-source">' + (synthetic ? '<span class="ef-chip">Dados fictícios</span>' : '') +
    '<span>Estimado no período <strong>' + esc(amount(totals.estimated_nusd)) + '</strong></span>' +
    '<span>Conciliado e atribuído <strong>' + esc(amount(totals.billed_nusd)) + '</strong></span>' +
    '<span>Sem preço <strong>' + esc(eventCount(totals.unpriced)) + '</strong></span>' +
    '<span>Sem atribuição <strong>' + esc(eventCount(totals.unattributed)) + '</strong>' +
    (Number.isFinite(totals.unattributed_nusd) ? ' · ' + esc(amount(totals.unattributed_nusd)) : '') + '</span>' +
    '<span>Eventos com medição do provedor <strong>' + esc(count(totals.provider_events)) + '/' +
    esc(count(totals.events)) + '</strong></span>' +
    (report.fx ? '<span>Câmbio de ' + day(report.fx.as_of) + ' · ' + esc(report.fx.source) + '</span>' :
      '<span>Sem cotação verificada para BRL</span>') +
    '<span>Cobertura disponível ' + day(coverage.start) + '–' + day(coverage.end) + '</span>' + '</div>' +
    (coverage.all_provider_paths === false ? '<p class="ef-status">Cobertura parcial. O consumo da mídia WebRTC direta não é verificado pelo servidor. Gastos sem medição ficam fora das estimativas e dos alertas.</p>' : '');
}

function budgetProgress(title, item) {
  const values = [
    ['Consumo registrado', amount(item.used_nusd)],
    ['Saldo estimado', amount(item.remaining_nusd)],
    ['Esgotamento previsto', day(item.exhaustion_date)],
  ];
  const alert = Number.isFinite(item.alert) && item.alert >= 50 ? item.alert : null;
  const progress = Number.isFinite(item.progress) ? item.progress : null;
  return '<div class="ef-budget-block"><div class="ef-section-head"><h3>' + esc(title) + '</h3><strong>' +
    esc(amount(item.limit_nusd)) + '</strong></div>' +
    (item.limit_nusd == null ? '<p class="ef-muted">Orçamento não configurado.</p>' :
      (progress == null ? '<p class="ef-muted">Percentual indisponível.</p>' :
        '<span class="ef-progress" role="progressbar" aria-label="' + esc(title) + '" aria-valuenow="' +
        clamp(progress * 100) + '" aria-valuetext="' + esc(percent(progress)) + '" data-alert="' +
        esc(alert ?? '') + '"><i style="--width:' + clamp(progress * 100) + '%"></i></span>') +
      '<dl class="ef-budget-values">' + values.map(([key, value]) =>
        '<div><dt>' + esc(key) + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>' +
      (alert ? '<span class="ef-chip" data-status="warn">Marco de ' + esc(alert) + '% atingido</span>' : '')) + '</div>';
}

function budgetCard(report) {
  const { budget } = report;
  const values = (value) => Number.isFinite(value) ? String(value / 1e9) : '';
  const rows = asList(budget.history);
  const history = rows.length ? '<div class="ef-table-scroll"><table><thead><tr><th scope="col">Data</th>' +
    '<th scope="col">Semanal</th><th scope="col">Mensal</th></tr></thead><tbody>' +
    rows.map((row) => '<tr><td>' + esc(dateLabel(row.changed_at ?? row.occurred_at)) + '</td><td>' +
      esc(amount(row.weekly_nusd)) + '</td><td>' + esc(amount(row.monthly_nusd)) + '</td></tr>').join('') +
    '</tbody></table></div>' : empty('Sem alterações registradas.');
  return card('Orçamento', 'Alertas informativos em 50%, 80% e 100%.', budgetProgress('Semanal', budget.week) +
    budgetProgress('Mensal', budget.month) +
    '<p class="ef-muted">Os alertas refletem o consumo registrado e não interrompem consultas.</p>' +
    (!budget.week.complete || !budget.month.complete ? '<p class="ef-muted">O filtro ou a cobertura corta parte do período. As projeções desse período estão indisponíveis.</p>' : '') +
    '<details class="ef-chart-table"><summary>Editar orçamento e ver histórico</summary>' +
    '<form class="ef-budget-form" data-ef-budget><label>Semanal (USD)<input name="weekly" inputmode="decimal" type="number" min=".01" max="1000000" step=".01" required value="' +
    esc(values(budget.weekly_nusd)) + '"></label>' +
    '<label>Mensal (USD)<input name="monthly" inputmode="decimal" type="number" min=".01" max="1000000" step=".01" value="' +
    esc(values(budget.monthly_nusd)) + '"></label><button class="ef-primary" type="submit">Salvar limites</button></form>' +
    '<p class="ef-status" data-ef-save-status role="status"></p>' + history + '</details>');
}

function doctorsCard(report) {
  const rows = asList(report.doctors);
  return card('Consumo por médico', 'Participação no custo estimado registrado.', rows.length ?
    bars(rows.map(({ id, name, estimated_nusd }) => ({ key: id, label: name, estimated_nusd }))) +
    rows.map((row) => {
      const stats = [
        ['Consultas', count(row.consultations)], ['Transcrições', count(row.transcriptions)],
        ['Tempo de áudio observado', duration(row.audio_ms)], ['Média por consulta', amount(row.avg_consultation_nusd)],
        ['Média por transcrição observada', amount(row.avg_transcription_nusd)],
      ];
      return '<details class="ef-data-row"><summary><span class="ef-row-summary"><span>' + esc(row.name) +
        '</span><small>' + esc(percent(row.share)) + ' do total estimado</small><span>' +
        esc(amount(row.estimated_nusd)) + '</span></span></summary><div class="ef-data-inner">' +
        '<dl class="ef-budget-values">' + stats.map(([key, value]) =>
          '<div><dt>' + esc(key) + '</dt><dd>' + esc(value) + '</dd></div>').join('') + '</dl>' +
        bars(row.byFeature, useCases) + '<h3>Histórico de consumo</h3>' + columns(asList(row.history), 'estimated_nusd', true) +
        '</div></details>';
    }).join('') : empty('Nenhum médico com atividade compatível.'));
}

function detailsTable(details, unassigned = false) {
  const cells = asList(details).map((event) => {
    const values = [
      ...(unassigned ? [dateLabel(event.occurred_at), event.doctor ?? 'Não atribuído', event.encounter_id ?? '—'] : []),
      label(event.feature, useCases), event.model ?? '—', label(event.attempt_kind, attemptStates),
      count(event.billable_requests), count(event.input_tokens), count(event.output_tokens),
      count(event.cached_tokens), duration(event.audio_ms),
      amount(event.estimated_nusd), amount(event.billed_nusd), event.price_version ?? '—',
      event.usage_source === 'provider' ? 'Provedor' : 'Sem medição',
      label(event.status, visitStates),
    ];
    return '<tr>' + values.map((value) => '<td>' + esc(value) + '</td>').join('') + '</tr>';
  });
  return cells.length ? '<div class="ef-table-scroll"><table><thead><tr>' +
    [...(unassigned ? ['Data', 'Médico', 'Consulta'] : []),
      'Função', 'Modelo', 'Tentativa', 'Requisições', 'Entrada', 'Saída', 'Cache', 'Áudio', 'Estimado', 'Conciliado', 'Tabela', 'Medição', 'Estado']
      .map((item) => '<th scope="col">' + item + '</th>').join('') +
    '</tr></thead><tbody>' + cells.join('') + '</tbody></table></div>' : '';
}

function pageControls(kind, page, total, unit) {
  const start = page * pageSize;
  const end = Math.min(start + pageSize, total);
  if (total <= pageSize) return '';
  return '<div class="ef-actions ef-page-controls"><span class="ef-muted">' + esc(unit) + ' ' + (start + 1) +
    '–' + end + ' de ' + total + '</span><button type="button" data-ef-page="' + kind +
    ':back"' + (start ? '' : ' disabled') + '>Anterior</button><button type="button" data-ef-page="' +
    kind + ':next"' + (end < total ? '' : ' disabled') + '>Próxima</button></div>';
}

function consultationsCard(report, sort, page) {
  const rows = asList(report.consultations);
  const controller = '<label class="ef-sort">Ordenar por <select data-ef-sort>' +
    [['date', 'Data'], ['duration', 'Duração'], ['cost', 'Custo estimado']].map(([v, name]) =>
      '<option value="' + v + '"' + (v === sort ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select></label>';
  if (!rows.length) return card('Extrato por consulta', '', controller + empty('Nenhuma consulta atribuída no período.'));
  const slice = rows.slice(page * pageSize, (page + 1) * pageSize);
  return card('Extrato por consulta', 'Abra uma consulta para ver os componentes do custo.', controller +
    slice.map((row) => {
      const breakdown = asList(row.byFeature);
      const state = label(row.reconciliation, reconciliationStates);
      return '<details class="ef-data-row" data-ef-visit><summary><span class="ef-row-summary"><span>' + esc(row.doctor) +
        '</span><small>' + esc(dateLabel(row.occurred_at)) + ' · ' + esc(duration(row.audio_ms)) +
        '</small><span>' + esc(amount(row.estimated_nusd)) + '</span></span></summary><div class="ef-data-inner">' +
        '<div class="ef-source"><span>Consulta <strong>' + esc(row.id) + '</strong></span>' +
        '<span>' + esc(state) + '</span><span>' + esc(label(row.status, visitStates)) + '</span></div>' +
        bars(breakdown, useCases) + detailsTable(row.details) + '</div></details>';
    }).join('') + pageControls('visits', page, rows.length, 'Consultas'));
}

function scatter(rows) {
  const observations = asList(rows).filter((row) =>
    Number.isFinite(row.audio_ms) && Number.isFinite(row.estimated_nusd));
  if (!observations.length) return empty('Sem consultas com duração e custo conhecidos.');
  const x = Math.max(1, ...observations.map((row) => row.audio_ms));
  const y = Math.max(1, ...observations.map((row) => row.estimated_nusd));
  return '<div class="ef-muted">Custo estimado por tempo de áudio observado</div>' +
    '<div class="ef-scatter" aria-hidden="true">' + observations.map((row) =>
      '<span style="--x:' + (3 + clamp(row.audio_ms / x * 94)) + '%;--y:' + (3 + clamp(row.estimated_nusd / y * 94)) +
      '%" title="' + esc(duration(row.audio_ms) + ' · ' + amount(row.estimated_nusd)) + '"></span>').join('') +
    '</div><div class="ef-endpoints ef-muted"><span>0 min</span><span>' + esc(duration(x)) + '</span></div>' +
    '<p class="ef-muted">' + observations.length + ' consultas · máximo ' + esc(amount(y)) + '. Detalhes no extrato.</p>';
}

function comparisonCard(report, values) {
  const comparison = report.comparison;
  const hasComparison = values.compareStart && values.compareEnd && comparison;
  const markers = asList(report.optimization);
  const status = hasComparison ?
    '<dl class="ef-budget-values"><div><dt>Período anterior</dt><dd>' +
      esc(amount(comparison.before?.estimated_nusd)) + '</dd></div>' +
      '<div><dt>Período filtrado</dt><dd>' + esc(amount(comparison.after?.estimated_nusd)) + '</dd></div>' +
      '<div><dt>Diferença estimada</dt><dd>' + esc(amount(comparison.savings_nusd)) +
      (Number.isFinite(comparison.savings_fraction) ? ' · ' + esc(percent(comparison.savings_fraction)) : '') +
      '</dd></div><div><dt>Diferença estimada por dia</dt><dd>' + esc(amount(comparison.daily_savings_nusd)) +
      '</dd></div></dl>' : empty('Selecione o período anterior para comparar.');
  return card('Comparar períodos', 'O comparativo mede a diferença observada entre os períodos selecionados.',
    '<form class="ef-comparison" data-ef-compare><label>Início anterior<input type="date" name="compareStart" required value="' +
      esc(values.compareStart) + '"></label><label>Fim anterior<input type="date" name="compareEnd" required value="' +
      esc(values.compareEnd) + '"></label><button type="submit">Comparar</button><button type="button" data-ef-clear-compare>Limpar</button></form>' +
    status + (markers.length ? '<div class="ef-bars">' + markers.map((marker) =>
      '<div class="ef-bar-label"><span>' + esc(marker.label ?? marker.key ?? marker.name) + '</span><b>' +
        esc(amount(marker.savings_nusd)) + '</b></div>').join('') + '</div>' :
      '<p class="ef-muted">Sem marcos de otimização registrados no recorte.</p>'));
}

function reconciliationCard(report) {
  const rows = asList(report.reconciliations);
  return card('Conciliação financeira', 'Cobranças registradas pelo provedor sem atribuição individual ficam agrupadas aqui.',
    rows.length ? '<div class="ef-table-scroll"><table><thead><tr><th scope="col">Provedor</th><th scope="col">Período</th>' +
      '<th scope="col">Valor conciliado</th></tr></thead><tbody>' +
      rows.map((row) => '<tr><td>' + esc(row.provider) + '</td><td>' + day(row.start ?? row.period_start) + '–' +
        day(row.end ?? row.period_end) + '</td><td>' + esc(amount(row.billed_nusd ?? row.amount_nusd)) + '</td></tr>').join('') +
      '</tbody></table></div>' : empty('Sem conciliações do provedor no recorte.'));
}

function renderReport(report, filters, grain, pages) {
  const time = report.timeline[grain];
  const controls = '<div class="ef-switch" aria-label="Agrupar por">' +
    [['daily', 'Dia'], ['weekly', 'Semana'], ['monthly', 'Mês']].map(([key, text]) =>
      '<button type="button" data-ef-grain="' + key + '" aria-pressed="' + (key === grain) + '">' + text + '</button>').join('') +
    '</div>';
  const timeline = '<section class="ef-card">' + sectionHead('Evolução dos custos', 'Estimativa em USD', controls) +
    columns(time, 'estimated_nusd', grain === 'daily') +
    '<h3 class="ef-section">Custo médio por atendimento</h3>' + columns(time, 'avg_consultation_nusd', grain === 'daily') + '</section>';
  const unassigned = asList(report.unassigned_events);
  return totalsRibbon(report) + metrics(report) +
    '<div class="ef-overview ef-section">' + timeline + budgetCard(report) + '</div>' +
    '<div class="ef-split ef-section">' +
      card('Por funcionalidade', 'Custo estimado por etapa.', bars(report.features, useCases) +
        '<p class="ef-muted">Tentativas adicionais e reprocessamentos no período <strong>' + esc(count(report.totals.additional)) + '</strong></p>') +
      card('Por modelo', '', bars(report.models)) + '</div>' +
    '<div class="ef-split ef-section">' + doctorsCard(report) +
      card('Duração e custo', '', scatter(report.consultations)) + '</div>' +
    '<div class="ef-split ef-section">' + comparisonCard(report, filters) + reconciliationCard(report) + '</div>' +
    '<div class="ef-section">' + consultationsCard(report, filters.sort, pages.visits) +
      (unassigned.length ? '<details class="ef-card ef-section" data-ef-unassigned><summary>Consumo sem médico ou consulta atribuídos (' +
        unassigned.length + ' eventos)</summary>' +
        detailsTable(unassigned.slice(pages.unassigned * pageSize, (pages.unassigned + 1) * pageSize), true) +
        pageControls('unassigned', pages.unassigned, unassigned.length, 'Eventos') + '</details>' : '') + '</div>';
}

function panelMessage(status) {
  if (status === 401 || status === 403) return 'A sessão não tem acesso à Central de Custos.';
  if (status === 413) return 'O recorte é grande demais. Escolha um intervalo menor.';
  if (status === 404) return 'A Central de Custos ainda está indisponível neste ambiente.';
  if (status === 409) return 'O orçamento mudou em outra sessão. Atualize os dados antes de editar.';
  return 'Não foi possível carregar os dados financeiros.';
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T00:00:00Z')) &&
    new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
}

function refreshOptions(form, dataset, filters) {
  const keys = (prop) => [...new Set(asList(dataset.events).map((event) => event[prop]).filter(Boolean))]
    .toSorted((a, b) => a.localeCompare(b, 'pt-BR'));
  function update(name, pairs, placeholder) {
    const select = form.elements.namedItem(name);
    select.innerHTML = options(pairs, placeholder);
    if (filters[name] && !pairs.some(([key]) => key === filters[name])) {
      select.add(new Option(String(filters[name]), String(filters[name])));
    }
    select.value = filters[name] ?? '';
  }
  update('doctor', asList(dataset.doctors).map((row) => [row.id, row.name]), 'Todos');
  update('model', keys('model').map((key) => [key, key]), 'Todos');
  update('provider', keys('provider').map((key) => [key, key]), 'Todos');
  update('feature', [...new Set([...Object.keys(useCases), ...keys('feature')])].map((key) =>
    [key, label(key, useCases)]), 'Todas');
}

function statusText(container, message, error = false) {
  const status = container.querySelector('[data-ef-status]');
  status.textContent = message;
  status.dataset.error = String(error);
}

function rangeFrom(filters) {
  return {
    start: filters.compareStart && filters.compareStart < filters.start ? filters.compareStart : filters.start,
    end: filters.compareEnd && filters.compareEnd > filters.end ? filters.compareEnd : filters.end,
  };
}

export function mountEfficiency(container, { request, canRead = () => true, today = campoGrandeDay() }) {
  if (!container?.isConnected || !canRead()) return { destroy() {} };
  const [start, end] = period('month', today);
  let filters = { today, start, end, doctor: '', model: '', feature: '', provider: '', sort: 'date' };
  let grain = 'daily';
  const pages = { visits: 0, unassigned: 0 };
  let dataset, report, requestController, active = true;
  const downloadUrls = new Set();
  container.innerHTML = `
    <header class="ef-header"><div><h1>Custos e Consumo</h1>
      <p>Gastos de IA, orçamento e extrato por consulta.</p></div>
      <div class="ef-actions" aria-label="Exportações"><button type="button" data-ef-export="csv" disabled>CSV</button>
      <button type="button" data-ef-export="json" disabled>JSON</button>
      <button type="button" class="ef-primary" data-ef-refresh>Atualizar</button></div></header>
    <form class="ef-filters" data-ef-filters aria-label="Filtros de consumo">
      <label>Período<select name="preset">${Object.entries(presets).map(([key, text]) =>
        '<option value="' + key + '"' + (key === 'month' ? ' selected' : '') + '>' + text + '</option>').join('')}</select></label>
      <div class="ef-custom" data-ef-custom hidden>
        <label>Início<input name="start" type="date" value="${esc(start)}"></label>
        <label>Fim<input name="end" type="date" value="${esc(end)}"></label>
      </div>
      <label>Médico<select name="doctor"><option value="">Todos</option></select></label>
      <label>Modelo<select name="model"><option value="">Todos</option></select></label>
      <label>Provedor<select name="provider"><option value="">Todos</option></select></label>
      <label>Funcionalidade<select name="feature"><option value="">Todas</option></select></label>
      <button type="submit">Aplicar</button>
    </form>
    <p class="ef-status" role="status" data-ef-status>Carregando dados financeiros…</p>
    <div data-ef-report aria-busy="true"></div>`;

  const form = container.querySelector('[data-ef-filters]');
  const content = container.querySelector('[data-ef-report]');
  const canRender = () => active && container.isConnected && canRead();
  const lifecycle = new AbortController();

  function render() {
    if (!canRender() || !dataset) return;
    report = buildReport(dataset, filters);
    const showUnassigned = content.querySelector('[data-ef-unassigned]')?.open;
    content.innerHTML = renderReport(report, filters, grain, pages);
    if (showUnassigned) {
      const unassigned = content.querySelector('[data-ef-unassigned]');
      if (unassigned) unassigned.open = true;
    }
    content.setAttribute('aria-busy', 'false');
    for (const button of container.querySelectorAll('[data-ef-export]')) button.disabled = false;
    statusText(container, report.totals.events ? '' : 'Nenhum consumo registrado para os filtros selecionados.');
  }

  async function load(range) {
    if (!canRender()) return;
    requestController?.abort();
    const local = new AbortController();
    requestController = local;
    dataset = null;
    report = null;
    pages.visits = pages.unassigned = 0;
    content.replaceChildren();
    content.setAttribute('aria-busy', 'true');
    for (const button of container.querySelectorAll('[data-ef-export]')) button.disabled = true;
    statusText(container, 'Carregando dados financeiros…');
    try {
      const data = await request({ method: 'GET', range, signal: local.signal });
      if (!canRender() || local.signal.aborted) return;
      if (!Array.isArray(data?.events) || !Array.isArray(data?.doctors) || !data?.budget) throw Error('RESPONSE_INVALID');
      dataset = data;
      refreshOptions(form, dataset, filters);
      render();
    } catch (error) {
      if (local.signal.aborted || !canRender()) return;
      content.setAttribute('aria-busy', 'false');
      statusText(container, panelMessage(error?.status), true);
    }
  }

  function apply() {
    const range = rangeFrom(filters);
    const coverage = dataset?.coverage;
    if (!dataset || coverage?.start && range.start < coverage.start || coverage?.end && range.end > coverage.end) {
      void load(range);
    } else render();
  }

  function useFilters() {
    const values = new FormData(form);
    const preset = values.get('preset');
    const [from, to] = preset === 'custom' ? [values.get('start'), values.get('end')] : period(preset, today);
    if (!validDate(from) || !validDate(to) || from > to || to > today) {
      statusText(container, 'Informe um período válido até hoje.', true);
      return;
    }
    filters = { ...filters, start: from, end: to,
      doctor: values.get('doctor'), model: values.get('model'),
      provider: values.get('provider'), feature: values.get('feature') };
    pages.visits = pages.unassigned = 0;
    apply();
  }

  function change(event) {
    if (!canRender()) return;
    if (event.target.name === 'preset') {
      form.querySelector('[data-ef-custom]').hidden = event.target.value !== 'custom';
      if (event.target.value !== 'custom') useFilters();
    } else if (event.target.matches('[data-ef-sort]')) {
      filters.sort = event.target.value;
      pages.visits = 0;
      render();
      container.querySelector('[data-ef-sort]')?.focus({ preventScroll: true });
    } else if (['doctor', 'provider', 'model', 'feature'].includes(event.target.name)) useFilters();
  }

  function download(format) {
    if (!report || !canRender()) return;
    const body = format === 'csv' ? exportCSV(report) : exportJSON(report);
    const type = format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8';
    const object = URL.createObjectURL(new Blob([typeof body === 'string' ? body : JSON.stringify(body)], { type }));
    downloadUrls.add(object);
    const anchor = document.createElement('a');
    anchor.href = object;
    anchor.download = 'nexa-custos-' + filters.start + '-' + filters.end + '.' + format;
    anchor.hidden = true;
    container.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => { URL.revokeObjectURL(object); downloadUrls.delete(object); }, 1000);
  }

  async function saveBudget(target) {
    const status = target.parentElement.querySelector('[data-ef-save-status]');
    const submit = target.querySelector('button[type="submit"]');
    const values = new FormData(target);
    const weekly = Math.round(Number(values.get('weekly')) * 1e9);
    const monthly = values.get('monthly') ? Math.round(Number(values.get('monthly')) * 1e9) : null;
    const revision = dataset?.budget.revision;
    if (!Number.isSafeInteger(weekly) || weekly < 1 || monthly !== null &&
        (!Number.isSafeInteger(monthly) || monthly < 1) || !Number.isSafeInteger(revision)) {
      status.textContent = 'Limite inválido ou histórico indisponível. Atualize os dados e tente novamente.';
      return;
    }
    submit.disabled = true;
    try {
      const result = await request({ method: 'PUT', body: {
        weekly_nusd: weekly, monthly_nusd: monthly, expected_revision: revision,
      }, signal: lifecycle.signal });
      if (!canRender() || !dataset || !result?.budget) return;
      dataset = { ...dataset, budget: result.budget };
      render();
      const confirmation = container.querySelector('[data-ef-save-status]');
      confirmation.parentElement.open = true;
      confirmation.textContent = 'Orçamento atualizado.';
    } catch (error) {
      if (canRender()) {
        status.dataset.error = 'true';
        status.textContent = error?.status === 409 ? panelMessage(409) : 'Não foi possível salvar o orçamento.';
      }
    } finally {
      submit.disabled = false;
    }
  }

  function submit(event) {
    if (!canRender()) return;
    if (event.target === form) {
      event.preventDefault();
      useFilters();
    } else if (event.target.matches('[data-ef-budget]')) {
      event.preventDefault();
      void saveBudget(event.target);
    } else if (event.target.matches('[data-ef-compare]')) {
      event.preventDefault();
      const values = new FormData(event.target);
      const compareStart = values.get('compareStart'), compareEnd = values.get('compareEnd');
      if (!validDate(compareStart) || !validDate(compareEnd) || compareStart > compareEnd || compareEnd >= filters.start) {
        statusText(container, 'O período de comparação deve terminar antes do período filtrado.', true);
        return;
      }
      filters = { ...filters, compareStart, compareEnd };
      apply();
    }
  }

  function click(event) {
    if (!canRender()) return;
    const control = event.target.closest('button');
    if (!control) return;
    if (control.hasAttribute('data-ef-refresh')) void load(rangeFrom(filters));
    if (control.dataset.efExport) download(control.dataset.efExport);
    if (control.dataset.efGrain) {
      grain = control.dataset.efGrain;
      render();
      container.querySelector('[data-ef-grain="' + grain + '"]')?.focus({ preventScroll: true });
    }
    if (control.dataset.efPage && report) {
      const [kind, direction] = control.dataset.efPage.split(':');
      const size = kind === 'visits' ? report.consultations.length : report.unassigned_events.length;
      if (Object.hasOwn(pages, kind)) {
        pages[kind] = Math.max(0, Math.min(Math.ceil(size / pageSize) - 1,
          pages[kind] + (direction === 'next' ? 1 : -1)));
        render();
        const next = container.querySelector('[data-ef-page="' + kind + ':' + direction + '"]:not(:disabled)') ??
          container.querySelector('[data-ef-page^="' + kind + ':"]:not(:disabled)');
        next?.focus({ preventScroll: true });
      }
    }
    if (control.hasAttribute('data-ef-clear-compare')) {
      filters = { ...filters, compareStart: null, compareEnd: null };
      render();
    }
  }

  for (const [name, listener] of [['click', click], ['change', change], ['submit', submit]]) {
    container.addEventListener(name, listener, { signal: lifecycle.signal });
  }
  void load();
  return {
    destroy() {
      active = false;
      lifecycle.abort();
      requestController?.abort();
      for (const url of downloadUrls) URL.revokeObjectURL(url);
      downloadUrls.clear();
      dataset = null;
      report = null;
      container.replaceChildren();
    },
  };
}

export function ensureEfficiencyStyle() {
  const id = 'nexaEfficiencyStyle';
  if (document.getElementById(id)) return;
  const stylesheet = document.createElement('link');
  stylesheet.id = id;
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('./nexa-efficiency-panel.css?v=20261203', import.meta.url);
  document.head.append(stylesheet);
}

export function efficiencyRequest(runtime, activeOwner) {
  return async ({ method, range, body, signal }) => {
    const requestedOwner = activeOwner();
    const { data, error } = await runtime?.client?.auth?.getSession?.() ?? {};
    const session = data?.session;
    if (error || !requestedOwner || session?.user?.id !== requestedOwner || !session?.access_token ||
        activeOwner() !== requestedOwner) {
      throw Object.assign(Error('ADMIN_REQUIRED'), { status: 403 });
    }
    const url = new URL('/functions/v1/efficiency-costs', runtime.supabaseUrl);
    if (range) {
      url.searchParams.set('start', range.start);
      url.searchParams.set('end', range.end);
    }
    const response = await fetch(url, { method, signal, cache: 'no-store', headers: {
      Authorization: 'Bearer ' + session.access_token,
      apikey: runtime.publishableKey,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) throw Object.assign(Error('FINANCE_REQUEST_FAILED'), { status: response.status });
    const payload = await response.json();
    if (activeOwner() !== requestedOwner) throw Object.assign(Error('ADMIN_REQUIRED'), { status: 403 });
    return payload;
  };
}
