// S9.13 — disposable local PostgreSQL 16 lab for the REAL migrations M1 (assist authority) + M2 (capture). Loopback/unix socket only, trust auth inside a private temp dir; destroyed at the end.
// A thin Supabase shim (roles, auth.uid(), public.profiles, private.clinical_slots) stands in for the hosted platform; the migration files are applied VERBATIM from supabase/migrations.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, chmodSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
// PostgreSQL binaries: NEXA_PG_BIN, Homebrew 16 (macOS) or the Debian/Ubuntu packages (CI runner). No network, no service: a private cluster on a unix socket.
const debian = (() => { try { return readdirSync('/usr/lib/postgresql').filter((v) => /^\d+$/.test(v) && Number(v) >= 14).sort((x, y) => Number(y) - Number(x)).map((v) => `/usr/lib/postgresql/${v}/bin`); } catch { return []; } })();
const BIN = [process.env.NEXA_PG_BIN, '/opt/homebrew/opt/postgresql@16/bin', ...debian].find((d) => d && existsSync(join(d, 'initdb')));
if (!BIN) throw new Error('PG_BINARIES_NOT_FOUND (set NEXA_PG_BIN)');
const ENV = { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C', TZ: 'UTC' };
export function startLab(root = resolve(new URL('../..', import.meta.url).pathname)) {
  const dir = mkdtempSync(join(existsSync('/private/tmp') ? '/private/tmp' : tmpdir(), 's913-pg-')); chmodSync(dir, 0o700);
  const data = join(dir, 'data'), sock = join(dir, 's');
  execFileSync(join(BIN, 'initdb'), ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8'], { env: ENV, stdio: 'ignore' });
  execFileSync('/bin/mkdir', ['-m', '700', sock]);
  execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-o', `-c listen_addresses='' -c unix_socket_directories='${sock}' -c fsync=off`, '-l', join(dir, 'log'), '-w', 'start'], { env: ENV, stdio: 'ignore' });
  const psql = (sql, { user = 'postgres', sub = null, role = null } = {}) => {
    const pre = (sub ? `select set_config('request.jwt.claim.sub','${sub}',false);` : '') + (role ? `set role ${role};` : '');
    const r = spawnSync(join(BIN, 'psql'), ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-h', sock, '-U', user, '-d', 'nexa', '-c', pre + sql], { env: ENV, encoding: 'utf8' });
    if (r.status !== 0) throw Object.assign(new Error('psql: ' + (r.stderr || '').slice(0, 300)), { stderr: r.stderr });
    return r.stdout.trim().split('\n').filter(Boolean).pop() || '';
  };
  spawnSync(join(BIN, 'createdb'), ['-h', sock, '-U', 'postgres', 'nexa'], { env: ENV });
  const file = (f) => { const r = spawnSync(join(BIN, 'psql'), ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', sock, '-U', 'postgres', '-d', 'nexa', '-f', f], { env: ENV, encoding: 'utf8' }); if (r.status !== 0) throw new Error('apply ' + f + ': ' + (r.stderr || '').slice(0, 400)); };
  psql(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; grant authenticated, anon, service_role to postgres;
    create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
    create schema private; grant usage on schema public to anon, authenticated, service_role;
    create table public.profiles(id uuid primary key, display_name text not null, access_status text default 'pending', is_admin boolean default false, is_reviewer boolean default false, clinical_access boolean default false);
    create table private.clinical_slots(slot_no smallint primary key, profile_id uuid unique, assigned_at timestamptz, assigned_by uuid);
    insert into private.clinical_slots(slot_no) select generate_series(1,5);`);
  for (const m of ['20261127124745_nexa_v534_m1_assist_authority.sql', '20261127124810_nexa_v534_m2_capture.sql']) file(join(root, 'supabase/migrations', m));
  const addUser = (id, name, clinical) => psql(`insert into public.profiles(id,display_name,access_status,clinical_access) values ('${id}','${name}','${clinical ? 'active' : 'pending'}',${clinical});` + (clinical ? `update private.clinical_slots set profile_id='${id}', assigned_at=now() where slot_no=(select min(slot_no) from private.clinical_slots where profile_id is null);` : ''));
  // PostgREST-like RPC: executes the public wrapper as role authenticated with the caller's sub; returns the parsed jsonb
  const rpc = (sub, name, args) => {
    const lit = (v) => v === null ? 'null' : typeof v === 'number' ? String(v) : `'${String(typeof v === 'string' ? v : JSON.stringify(v)).replaceAll("'", "''")}'`;
    const order = { nexa_capture_append: ['p_encounter', 'p_kind', 'p_payload', 'p_expected_seq'], nexa_capture_read_chain: ['p_encounter'], nexa_capture_verify_chain: ['p_encounter'], nexa_capture_list: ['p_limit'], nexa_assist_attest: ['p_encounter', 'p_statement_digest'], nexa_assist_issue: ['p_encounter', 'p_purpose'], nexa_assist_verify: ['p_encounter', 'p_purpose'], nexa_assist_revoke: ['p_grant', 'p_reason'] }[name];
    if (!order) throw new Error('rpc not allowed in lab: ' + name);
    const cast = { p_limit: '::integer', p_encounter: '::uuid', p_payload: '::jsonb', p_expected_seq: '::bigint', p_grant: '::uuid' };
    const callArgs = order.map((k) => lit(args[k]) + (cast[k] || '')).join(',');
    const out = psql(`select public.${name}(${callArgs})::text;`, { sub, role: 'authenticated' });
    return out ? JSON.parse(out) : null;
  };
  const stop = () => { try { execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { env: ENV, stdio: 'ignore' }); } catch {} rmSync(dir, { recursive: true, force: true }); };
  const applyProposal = (rel) => file(join(root, rel));
  return { psql, rpc, addUser, stop, dir, applyProposal };
}
