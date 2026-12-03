const MAX_BODY = 2048;
const maxBudget = 100_000_000_000_000;
const dayMs = 86_400_000;
const rpcRead = 'nexa_efficiency_read';
const rpcBudget = 'nexa_efficiency_set_budget';

function day(value) {
  if (!/^20\d\d-\d{2}-\d{2}$/u.test(value ?? '')) return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date.getTime() : null;
}

async function smallJson(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY || !request.body) throw new Error('INVALID_BUDGET');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        throw new Error('INVALID_BUDGET');
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

function budgetInput(body) {
  if (!body || typeof body !== 'object' ||
      Object.keys(body).sort().join(',') !== 'expected_revision,monthly_nusd,weekly_nusd') return false;
  const valid = value => Number.isSafeInteger(value) && value > 0 && value <= maxBudget;
  return valid(body.weekly_nusd) && (body.monthly_nusd === null || valid(body.monthly_nusd)) &&
    Number.isInteger(body.expected_revision) && body.expected_revision > 0 && body.expected_revision < 2_147_483_647;
}

const codes = {
  UNAUTHORIZED: [401, 'Sessão inválida ou expirada.'],
  ADMIN_REQUIRED: [403, 'Acesso administrativo não autorizado.'],
  ORIGIN_NOT_ALLOWED: [403, 'Origem não autorizada.'],
  METHOD_NOT_ALLOWED: [405, 'Método não permitido.'],
  INVALID_RANGE: [400, 'Informe um período válido.'],
  RANGE_TOO_LARGE: [413, 'Selecione um período menor para carregar todos os registros.'],
  INVALID_BUDGET: [400, 'Informe um orçamento válido.'],
  BUDGET_REVISION_CONFLICT: [409, 'O orçamento mudou. Atualize a página e revise os valores antes de salvar.'],
  FINANCE_UNAVAILABLE: [503, 'Central de custos indisponível. Tente novamente mais tarde.'],
};

export function createEfficiencyHandler({ allowedOrigin, sessionClient }) {
  if (new URL(allowedOrigin).origin !== allowedOrigin || typeof sessionClient !== 'function') {
    throw new Error('EFFICIENCY_CONFIG_REQUIRED');
  }
  return async function handle(request) {
    const origin = request.headers.get('origin');
    const headers = {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'X-Content-Type-Options': 'nosniff',
      ...(origin === allowedOrigin ? { 'Access-Control-Allow-Origin': origin } : {}),
    };
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
    const fail = code => json({ code, error: codes[code][1] }, codes[code][0]);
    if (origin !== null && origin !== allowedOrigin) return fail('ORIGIN_NOT_ALLOWED');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET' && request.method !== 'PUT') return fail('METHOD_NOT_ALLOWED');
    const authorization = request.headers.get('authorization') ?? '';
    if (!/^Bearer [^\s]{1,4096}$/u.test(authorization)) return fail('UNAUTHORIZED');

    try {
      const client = sessionClient(authorization);
      const { data: user, error: userError } = await client.auth.getUser();
      if (userError || !user?.user?.id) return fail('UNAUTHORIZED');
      const { data: profile, error: profileError } = await client.from('profiles')
        .select('is_admin,access_status').eq('id', user.user.id).single();
      if (profileError || profile?.is_admin !== true || profile.access_status !== 'active') return fail('ADMIN_REQUIRED');

      if (request.method === 'GET') {
        const url = new URL(request.url);
        const start = url.searchParams.get('start');
        const end = url.searchParams.get('end');
        if ((start === null) !== (end === null)) return fail('INVALID_RANGE');
        if ([...url.searchParams.keys()].some(key => !['start','end'].includes(key)) ||
            url.searchParams.getAll('start').length > 1 || url.searchParams.getAll('end').length > 1) {
          return fail('INVALID_RANGE');
        }
        if (start !== null) {
          const first = day(start), last = day(end);
          if (first === null || last === null || first > last) return fail('INVALID_RANGE');
          if (last - first > 365 * dayMs) return fail('RANGE_TOO_LARGE');
        }
        const { error, data } = await client.rpc(rpcRead, { p_start: start, p_end: end });
        if (error?.code === '42501') return fail('ADMIN_REQUIRED');
        if (error?.message === 'RANGE_TOO_LARGE') return fail('RANGE_TOO_LARGE');
        if (error || !data || !Array.isArray(data.events)) return fail('FINANCE_UNAVAILABLE');
        return json(data);
      }
      let body;
      try {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return fail('INVALID_BUDGET');
        body = await smallJson(request);
      } catch { return fail('INVALID_BUDGET'); }
      if (!budgetInput(body)) return fail('INVALID_BUDGET');
      const { error, data } = await client.rpc(rpcBudget, {
        p_weekly_nusd: body.weekly_nusd,
        p_monthly_nusd: body.monthly_nusd,
        p_expected_revision: body.expected_revision,
      });
      if (error?.code === '42501') return fail('ADMIN_REQUIRED');
      if (error?.message === 'BUDGET_REVISION_CONFLICT') return fail('BUDGET_REVISION_CONFLICT');
      if (error || !data || !Number.isInteger(data.revision) || !Number.isSafeInteger(data.weekly_nusd)) {
        return fail('FINANCE_UNAVAILABLE');
      }
      return json({ budget: data });
    } catch {
      return fail('FINANCE_UNAVAILABLE');
    }
  };
}
