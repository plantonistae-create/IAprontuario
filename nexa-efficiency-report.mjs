// Finance-only reporting, shared by the Auditor and the offline test harness.
const USD = 1_000_000_000;
const DAY = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu;
const LABEL = /^[\w.:/-]{1,100}$/u;
const DETAILS = /^[^\u0000-\u001f\u007f]{1,160}$/u;
const zone = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande', year: 'numeric', month: '2-digit', day: '2-digit' });
const attempts = new Set(['initial', 'retry', 'reprocess', 'unknown']);
const outcomes = new Set(['success', 'error', 'unknown']);
export const featureLabels = Object.freeze({
  'realtime.transcription': 'Transcrição ao vivo',
  'final.transcription': 'Transcrição final',
  'realtime.radar': 'Radar clínico',
  'clinical.documentation': 'Estruturação do prontuário',
  'clinical.assistance': 'Assistência clínica',
  complementary: 'Processamentos complementares',
  other: 'Outras chamadas',
});
const transcript = row => row.feature === 'realtime.transcription' || row.feature === 'final.transcription';

const int = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const dateText = value => typeof value === 'string' && DATE.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : null;
const timestamp = value => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) &&
  dateText(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const at = value => Date.parse(value + 'T00:00:00Z');
const dayFromTime = value => new Date(value).toISOString().slice(0, 10);
const addDays = (value, delta) => dayFromTime(at(value) + delta * DAY);
const elapsed = (start, end) => Math.round((at(end) - at(start)) / DAY) + 1;
const week = day => addDays(day, -((new Date(at(day)).getUTCDay() + 6) % 7));
const month = day => day.slice(0, 7) + '-01';
const endMonth = day => {
  const d = new Date(at(month(day)));
  d.setUTCMonth(d.getUTCMonth() + 1);
  return dayFromTime(d.getTime() - DAY);
};
const within = (value, start, end) => value >= start && value <= end;
const inRange = (rows, start, end) => rows.filter(row => within(row.day, start, end));

export function campoGrandeDay(date = new Date()) {
  return zone.format(date);
}

function sumKnown(values) {
  let total = null;
  for (const value of values) {
    if (value !== null) {
      total = (total ?? 0) + value;
      if (!Number.isSafeInteger(total)) throw new RangeError('EFFICIENCY_SUM_RANGE');
    }
  }
  return total;
}
const rounded = value => int(Math.round(value));
function byValue(rows, identify) {
  const groups = new Map();
  for (const row of rows) {
    const key = identify(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}
const divide = (numerator, denominator) => numerator === null || !(denominator > 0) ? null : rounded(numerator / denominator);
const sum = (rows, key) => sumKnown(rows.map(row => row[key]));
const visitKey = row => row.doctor_id && row.encounter_id ? row.doctor_id + '/' + row.encounter_id : null;
const label = value => typeof value === 'string' && DETAILS.test(value) ? value : null;
const choice = value => typeof value === 'string' && LABEL.test(value) ? value : null;
const opaqueId = value => typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null;

function normalizeEvent(value) {
  const event_id = opaqueId(value?.event_id);
  if (!event_id) return null;
  const occurred_at = timestamp(value.occurred_at);
  const provider = choice(value.provider);
  const model = value.model == null ? null : choice(value.model);
  if (!occurred_at || !provider || (value.model != null && !model) ||
      !Object.hasOwn(featureLabels, value.feature)) return null;
  const estimated = int(value.estimated_nusd);
  const price_version = choice(value.price_version);
  const input_tokens = int(value.input_tokens);
  const cached = int(value.cached_tokens);
  return {
    event_id, doctor_id: opaqueId(value.doctor_id), encounter_id: opaqueId(value.encounter_id),
    occurred_at, day: campoGrandeDay(new Date(occurred_at)),
    provider, model, feature: value.feature,
    audio_ms: int(value.audio_ms), input_tokens, output_tokens: int(value.output_tokens),
    cached_tokens: input_tokens !== null && cached !== null && cached <= input_tokens ? cached : null,
    billable_requests: int(value.billable_requests),
    estimated_nusd: price_version !== null ? estimated : null,
    billed_nusd: int(value.billed_nusd),
    price_version, usage_source: value.usage_source === 'provider' ? 'provider' : 'unreported',
    attempt_kind: attempts.has(value.attempt_kind) ? value.attempt_kind : 'unknown',
    status: outcomes.has(value.status) ? value.status : 'unknown',
  };
}

function normalizeEvents(input) {
  let duplicates = 0;
  let invalid = 0;
  const byId = new Map();
  const conflicts = new Set();
  for (const value of Array.isArray(input) ? input : []) {
    const row = normalizeEvent(value);
    if (!row) { invalid++; continue; }
    const prior = byId.get(row.event_id);
    if (!prior) { byId.set(row.event_id, row); continue; }
    duplicates++;
    if (JSON.stringify(prior) !== JSON.stringify(row)) conflicts.add(row.event_id);
  }
  for (const id of conflicts) byId.delete(id);
  return { rows: [...byId.values()], duplicates, invalid, conflicting_duplicates: conflicts.size };
}

function durationForVisit(rows) {
  // Paid requests may retransmit the same audio. Take one reported length per visit.
  const initial = rows.filter(row => transcript(row) && row.audio_ms !== null &&
    row.attempt_kind !== 'retry' && row.attempt_kind !== 'reprocess' && row.status !== 'error');
  const final = initial.filter(row => row.feature === 'final.transcription');
  const lengths = final.length ? final : initial;
  return lengths.length ? Math.max(...lengths.map(row => row.audio_ms)) : null;
}

function metrics(rows) {
  const byVisit = byValue(rows, visitKey);
  byVisit.delete(null);
  const visits = [...byVisit.values()];
  const transcriptionEvents = rows.filter(transcript);
  // The live transport handshake has no measured transcription. Failed
  // attempts remain in spend and request totals, outside completed counts.
  const transcriptions = transcriptionEvents.filter(row => row.status === 'success' &&
    row.usage_source === 'provider' && [row.audio_ms,row.input_tokens,row.output_tokens].some(value => value !== null));
  const duration = visits.map(durationForVisit).filter(value => value !== null);
  const attributable = rows.filter(visitKey);
  const estimated_nusd = sum(rows, 'estimated_nusd');
  const pricedDuration = sumKnown(duration);
  const pricedTranscriptions = transcriptions.every(row => row.estimated_nusd !== null);
  return {
    estimated_nusd, billed_nusd: sum(rows, 'billed_nusd'), events: rows.length,
    provider_events: rows.filter(row => row.usage_source === 'provider').length,
    unpriced: rows.filter(row => row.estimated_nusd === null).length,
    unattributed: rows.length - attributable.length, unattributed_nusd: sum(rows.filter(row => !visitKey(row)), 'estimated_nusd'),
    consultations: visits.length, transcriptions: transcriptions.length, audio_ms: pricedDuration,
    charged_audio_ms: sum(transcriptionEvents, 'audio_ms'), measured_consultations: duration.length,
    billable_requests: sum(rows, 'billable_requests'), input_tokens: sum(rows, 'input_tokens'),
    output_tokens: sum(rows, 'output_tokens'), cached_tokens: sum(rows, 'cached_tokens'),
    additional: rows.filter(row => row.attempt_kind === 'retry' || row.attempt_kind === 'reprocess').length,
    avg_consultation_nusd: attributable.some(row => row.estimated_nusd === null) ? null :
      divide(sum(attributable, 'estimated_nusd'), visits.length),
    avg_transcription_nusd: pricedTranscriptions ? divide(sum(transcriptions, 'estimated_nusd'), transcriptions.length) : null,
    avg_audio_minute_nusd: pricedTranscriptions && transcriptions.every(row => row.audio_ms !== null) ? divide(sum(transcriptions, 'estimated_nusd'),
      (sum(transcriptions, 'audio_ms') ?? 0) / 60_000) : null,
    avg_duration_ms: divide(pricedDuration, duration.length),
  };
}

function groups(rows, keyOf, labelOf) {
  return [...byValue(rows, keyOf)].map(([key, items]) => ({ key, label: labelOf(items[0]), ...metrics(items) }))
    .sort((a, b) => (b.estimated_nusd ?? -1) - (a.estimated_nusd ?? -1) || a.label.localeCompare(b.label, 'pt-BR'));
}
const featureGroups = rows => groups(rows, row => row.feature, row => featureLabels[row.feature]);
function timeline(rows, start, end, group, increment) {
  const byPeriod = byValue(rows, row => group(row.day));
  const result = [];
  for (let key = group(start); key <= end; key = increment(key)) {
    result.push({ key, ...metrics(byPeriod.get(key) ?? []) });
  }
  return result;
}

function filterOptions(input, rows) {
  const feature = Object.keys(featureLabels).map(key => ({ key, label: featureLabels[key] }));
  const provider = [...new Set(rows.map(row => row.provider))].sort();
  const model = [...new Set(rows.map(row => row.model).filter(Boolean))].sort();
  return { doctors: [...input].map(([id, name]) => ({ id, name })), feature, provider, model };
}

function consultationRows(rows, names, sort) {
  const grouped = byValue(rows, visitKey);
  grouped.delete(null);
  return [...grouped.values()].map(items => {
    items.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.event_id.localeCompare(b.event_id));
    const { encounter_id: id, doctor_id, occurred_at } = items[0];
    const usage = metrics(items);
    const reconciled = items.filter(row => row.billed_nusd !== null).length;
    return { id, doctor_id, doctor: names.get(doctor_id) ?? 'Médico sem nome cadastrado', occurred_at,
      status: items.some(row => row.status === 'error') ? 'error' : items.every(row => row.status === 'success') ? 'success' : 'unknown',
      reconciliation: reconciled === items.length ? 'reconciled' : reconciled > 0 ? 'partial' :
        usage.estimated_nusd === null ? 'unpriced' : 'unreconciled',
      ...usage, byFeature: featureGroups(items), details: items,
    };
  }).sort((a, b) => {
    const numericKey = sort === 'duration' ? 'audio_ms' : sort === 'cost' ? 'estimated_nusd' : null;
    return (numericKey ? (b[numericKey] ?? -1) - (a[numericKey] ?? -1) : 0) ||
      b.occurred_at.localeCompare(a.occurred_at) || a.id.localeCompare(b.id);
  });
}

function normalizeCoverage(input, quality) {
  return { complete: input?.complete === true && quality.invalid === 0 && quality.conflicting_duplicates === 0,
    start: dateText(input?.start), end: dateText(input?.end), all_provider_paths: input?.all_provider_paths === true,
    direct_webrtc: input?.direct_webrtc === 'UNVERIFIED_CLIENT_ONLY' ? 'UNVERIFIED_CLIENT_ONLY' : null,
    source: choice(input?.source) ?? 'unknown', currency: 'USD', duplicates: quality.duplicates,
    invalid: quality.invalid, conflicting_duplicates: quality.conflicting_duplicates };
}
const covers = (coverage, start, end) => !!(coverage.complete && coverage.start && coverage.end &&
  coverage.start <= start && coverage.end >= end);
const moneyOr = (value, fallback = null) => int(value) !== null && value > 0 ? value : fallback;
function normalizeBudget(source = {}) {
  const history = (Array.isArray(source?.history) ? source.history : []).flatMap(row => {
    const changed_at = timestamp(row?.changed_at);
    const weekly_nusd = moneyOr(row?.weekly_nusd);
    if (!changed_at || weekly_nusd === null) return [];
    return [{ changed_at, weekly_nusd, monthly_nusd: moneyOr(row.monthly_nusd) }];
  }).sort((a, b) => b.changed_at.localeCompare(a.changed_at));
  return { weekly_nusd: moneyOr(source?.weekly_nusd, 10 * USD), monthly_nusd: moneyOr(source?.monthly_nusd), history };
}

function budgetMetrics(used, limit, start, current, last, complete, subset) {
  const totalDays = elapsed(start, last);
  const days = elapsed(start, current);
  const used_nusd = used.estimated_nusd;
  const basis = used_nusd !== null && days > 0 && complete && used.unpriced === 0;
  const projected_nusd = basis ? rounded((used_nusd / days) * totalDays) : null;
  const progress = limit !== null && used_nusd !== null ? used_nusd / limit : null;
  const consumed = progress >= 1 ? 100 : progress >= .8 ? 80 : progress >= .5 ? 50 : null;
  const daysToLimit = basis && used_nusd > 0 && limit !== null ? Math.ceil(limit * (days / used_nusd)) : null;
  return { start, end: last, limit_nusd: limit, used_nusd, projected_nusd, progress,
    remaining_nusd: limit === null || used_nusd === null ? null : Math.max(0, limit - used_nusd),
    alert: consumed, exhaustion_date: daysToLimit !== null && daysToLimit <= totalDays ?
      addDays(start, Math.max(days, daysToLimit) - 1) : null,
    complete, scope: subset ? 'filtered_estimate' : 'observed_estimate', unpriced: used.unpriced,
  };
}

function comparison(rows, dateScope, coverage) {
  const { before_start, before_end, after_start, after_end } = dateScope;
  const before = before_start && before_end;
  const after = after_start && after_end;
  if (!before || !after || before_start > before_end || after_start > after_end || before_end >= after_start ||
      elapsed(before_start, before_end) > 3660 || elapsed(after_start, after_end) > 3660) return null;
  const rollup = (start, end) => ({ start, end, complete: covers(coverage, start, end), ...metrics(inRange(rows, start, end)) });
  const a = rollup(before_start, before_end);
  const b = rollup(after_start, after_end);
  const daysA = elapsed(a.start, a.end);
  const daysB = elapsed(b.start, b.end);
  const comparable = a.complete && b.complete && a.unpriced === 0 && b.unpriced === 0 &&
    a.estimated_nusd !== null && b.estimated_nusd !== null;
  const savings_nusd = comparable && daysA === daysB ? a.estimated_nusd - b.estimated_nusd : null;
  return { before: a, after: b, savings_nusd, savings_fraction: savings_nusd !== null && a.estimated_nusd > 0 ?
    savings_nusd / a.estimated_nusd : null, daily_savings_nusd: comparable ?
    Math.round(a.estimated_nusd / daysA - b.estimated_nusd / daysB) : null, basis: 'estimates' };
}

function normalizeFx(source) {
  const brl_per_usd = source?.brl_per_usd;
  const as_of = dateText(source?.as_of);
  const supplier = label(source?.source);
  return Number.isFinite(brl_per_usd) && brl_per_usd > 0 && brl_per_usd <= 1000 && as_of && supplier ?
    { brl_per_usd, source: supplier, as_of } : null;
}
export function convertBrl(nusd, fx) {
  const rate = normalizeFx(fx);
  return Number.isSafeInteger(nusd) && rate ? (nusd / USD) * rate.brl_per_usd : null;
}

function invoices(input, filters) {
  if (filters.doctor || filters.model || filters.feature) return [];
  const clean = (Array.isArray(input) ? input : []).flatMap(row => {
    const provider = choice(row?.provider);
    const start = dateText(row?.start);
    const end = dateText(row?.end);
    const billed_nusd = int(row?.billed_nusd);
    const verified_at = timestamp(row?.verified_at);
    const receipt_sha256 = /^[a-f0-9]{64}$/u.test(row?.receipt_sha256 ?? '') ? row.receipt_sha256 : null;
    if (!provider || !start || !end || start > end || billed_nusd === null || !verified_at ||
        !receipt_sha256 || row.source !== 'provider_invoice' || !within(start, filters.start, filters.end) ||
        !within(end, filters.start, filters.end) || (filters.provider && provider !== filters.provider)) return [];
    return [{ provider, start, end, billed_nusd, source: row.source, verified_at, receipt_sha256, attribution: 'provider_only' }];
  });
  const distinct = [...new Map(clean.map(row => [JSON.stringify(row), row])).values()];
  return distinct.filter((row, i) => !distinct.some((other, j) =>
    i !== j && other.provider === row.provider && other.start <= row.end && row.start <= other.end));
}

export function buildReport(data = {}, filter = {}) {
  const today = dateText(filter.today) ?? campoGrandeDay();
  const start = dateText(filter.start) ?? week(today);
  const end = dateText(filter.end) ?? today;
  if (start > end || elapsed(start, end) > 3660) throw new RangeError('EFFICIENCY_DATE_RANGE');
  const filters = { today, start, end, doctor: opaqueId(filter.doctor), model: choice(filter.model),
    provider: choice(filter.provider), feature: choice(filter.feature),
    compareStart: dateText(filter.compareStart), compareEnd: dateText(filter.compareEnd),
    sort: ['date', 'duration', 'cost'].includes(filter.sort) ? filter.sort : 'date' };
  const input = normalizeEvents(data.events);
  const coverage = normalizeCoverage(data.coverage, input);
  const names = new Map((Array.isArray(data.doctors) ? data.doctors : []).flatMap(doctor => {
    const name = label(doctor?.name);
    const id = opaqueId(doctor?.id);
    return id && name ? [[id, name]] : [];
  }));
  const dimensionScoped = input.rows.filter(row => (!filters.doctor || row.doctor_id === filters.doctor) &&
    (!filters.model || row.model === filters.model) && (!filters.provider || row.provider === filters.provider) &&
    (!filters.feature || row.feature === filters.feature));
  const rows = inRange(dimensionScoped, start, end);
  const totals = metrics(rows);
  const budget = normalizeBudget(data.budget);
  const subset = !!(filters.doctor || filters.model || filters.provider || filters.feature);
  const weekStart = week(today), monthStart = month(today);
  const period = (from, to) => ({ start: from, end: to, ...metrics(inRange(rows, from, to)),
    complete: covers(coverage, from, to) && start <= from && end >= to });
  const periods = { today: period(today, today), week: period(weekStart, today),
    month: period(monthStart, today), accumulated: { start, end, ...totals, complete: covers(coverage, start, end) } };
  const doctorBuckets = byValue(rows, row => row.doctor_id);
  const doctorIds = filters.doctor ? [filters.doctor] : [...new Set([...names.keys(), ...doctorBuckets.keys()])];
  const doctors = doctorIds.flatMap(id => {
    const items = doctorBuckets.get(id) ?? [];
    if (subset && !items.length && id !== filters.doctor) return [];
    const stats = metrics(items);
    return [{ id, name: id ? names.get(id) ?? 'Médico sem nome cadastrado' : 'Não atribuído', ...stats,
      share: stats.estimated_nusd !== null && totals.estimated_nusd > 0 ? stats.estimated_nusd / totals.estimated_nusd : null,
      history: timeline(items, start, end, date => date, date => addDays(date, 1)), byFeature: featureGroups(items) }];
  }).sort((a, b) => (b.estimated_nusd ?? -1) - (a.estimated_nusd ?? -1) || a.name.localeCompare(b.name, 'pt-BR'));
  const optimization = (Array.isArray(data.optimization_markers) ? data.optimization_markers : []).flatMap(row => {
    if (!choice(row?.id) || !label(row?.label)) return [];
    const result = comparison(dimensionScoped, {
      before_start: dateText(row.before_start), before_end: dateText(row.before_end),
      after_start: dateText(row.after_start), after_end: dateText(row.after_end),
    }, coverage);
    return result ? [{ id: row.id, label: row.label, ...result }] : [];
  });
  return { schema: 'nexa.efficiency.report.v1', filters, options: filterOptions(names, input.rows), totals, periods,
    timeline: { daily: timeline(rows, start, end, date => date, date => addDays(date, 1)),
      weekly: timeline(rows, start, end, week, date => addDays(date, 7)),
      monthly: timeline(rows, start, end, month, date => addDays(endMonth(date), 1)) },
    doctors, features: featureGroups(rows), models: groups(rows,
      row => row.provider + '/' + (row.model ?? 'unknown'), row => row.model ?? 'Modelo não informado'),
    consultations: consultationRows(rows, names, filters.sort),
    unassigned_events: rows.filter(row => !visitKey(row)).map(row => ({
      ...row, doctor: names.get(row.doctor_id) ?? 'Não atribuído',
    })).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || a.event_id.localeCompare(b.event_id)),
    budget: { ...budget, week: budgetMetrics(periods.week, budget.weekly_nusd, weekStart, today,
      addDays(weekStart, 6), periods.week.complete, subset),
    month: budgetMetrics(periods.month, budget.monthly_nusd, monthStart, today, endMonth(today), periods.month.complete, subset) },
    fx: normalizeFx(data.fx), reconciliations: invoices(data.reconciliations, filters), coverage,
    comparison: comparison(dimensionScoped, { before_start: filters.compareStart, before_end: filters.compareEnd,
      after_start: start, after_end: end }, coverage), optimization,
  };
}

function csvCell(value) {
  const text = String(value ?? '');
  const guarded = typeof value === 'string' && /^[\s\u0000-\u001f]*[=+@-]/u.test(text) ? "'" + text : text;
  return '"' + guarded.replaceAll('"', '""') + '"';
}
function usdColumn(amount) {
  if (amount === null) return null;
  const remainder = amount % USD;
  return String((amount - remainder) / USD) + '.' + String(remainder).padStart(9, '0');
}
export function exportCSV(report) {
  const rows = [['Tipo', 'Identificador', 'Médico', 'Momento inicial', 'Fim do período conciliado', 'Provedor', 'Modelo', 'Função',
    'Estado', 'Origem do consumo', 'Tabela de preço', 'Tentativa', 'Áudio (ms)', 'Tokens entrada', 'Tokens saída', 'Tokens cache',
    'Requisições', 'Consultas', 'Transcrições', 'Estimado USD', 'Conciliado USD', 'Estimado BRL', 'BRL por USD', 'Fonte câmbio', 'Data câmbio']];
  const rowFor = (type, { id, name, doctor, occurred_at, provider, model, feature, status, usage_source, price_version, attempt_kind,
    audio_ms, input_tokens, output_tokens, cached_tokens, billable_requests, consultations, transcriptions, estimated_nusd = null,
    billed_nusd = null, end }) => [type, id, name ?? doctor, occurred_at, end, provider, model, feature ? featureLabels[feature] : null,
    status, usage_source, price_version, attempt_kind, audio_ms, input_tokens, output_tokens, cached_tokens,
    billable_requests, consultations, transcriptions, usdColumn(estimated_nusd), usdColumn(billed_nusd),
    convertBrl(estimated_nusd, report.fx)?.toFixed(2), report.fx?.brl_per_usd, report.fx?.source, report.fx?.as_of];
  rows.push(rowFor('consolidado', { ...report.totals, occurred_at: report.filters.start, end: report.filters.end }));
  for (const period of ['daily', 'weekly', 'monthly']) {
    const type = { daily: 'dia', weekly: 'semana', monthly: 'mês' }[period];
    for (const item of report.timeline[period]) rows.push(rowFor(type, { ...item, occurred_at: item.key }));
  }
  for (const doctor of report.doctors) rows.push(rowFor('médico', doctor));
  for (const visit of report.consultations) {
    rows.push(rowFor('consulta', visit));
    for (const detail of visit.details) rows.push(rowFor('evento de consulta', { ...detail, id: detail.event_id, doctor: visit.doctor }));
  }
  for (const detail of report.unassigned_events) {
    rows.push(rowFor('evento sem atribuição completa', { ...detail, id: detail.event_id }));
  }
  for (const invoice of report.reconciliations) rows.push(rowFor('fatura do provedor',
    { ...invoice, id: invoice.receipt_sha256, occurred_at: invoice.start, status: 'sem atribuição a médico' }));
  return '\ufeff' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export const exportJSON = report => JSON.stringify(report, null, 2) + '\n';
