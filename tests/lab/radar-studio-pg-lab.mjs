// Laboratório descartável: valida a proposta RS11 (RLS, CAS, imutabilidade) em PostgreSQL local temporário. Nada hospedado.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const BIN = ['/opt/homebrew/opt/postgresql@16/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(p => { try { readFileSync(join(p, 'initdb')); return true; } catch { return false; } });
if (!BIN) { console.log('SKIP: PostgreSQL ausente'); process.exit(0); }
const root = mkdtempSync(join(tmpdir(), 'rs11-')), data = join(root, 'd'), sock = root, port = '55411';
const env = { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C' };
execFileSync(join(BIN, 'initdb'), ['-D', data, '-A', 'trust', '-U', 'postgres'], { env, stdio: 'ignore' });
execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-o', `-k ${sock} -p ${port} -c listen_addresses=''`, '-w', '-l', join(root, 'log'), 'start'], { env, stdio: 'ignore' });
const psql = (sql, role = 'postgres', uid = '') => { const r = spawnSync(join(BIN, 'psql'), ['-h', sock, '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', (role !== 'postgres' ? `set role ${role}; select set_config('request.jwt.claim.sub','${uid}',false);` : '') + sql], { env, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout.trim().split('\n').pop(), err: r.stderr }; };
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', N = '00000000-0000-0000-0000-00000000000c';
const st = o => JSON.stringify(o).replace(/'/g, "''");
const dg = 'a'.repeat(64);
try {
  const stub = `create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    create table public.profiles(id uuid primary key, is_admin boolean default false); grant select on public.profiles to authenticated;
    insert into auth.users values('${A}'),('${B}'),('${N}'); insert into public.profiles values('${A}',true),('${B}',true),('${N}',false);`;
  assert.ok(psql(stub).ok, 'stub');
  const mig = readFileSync(new URL('../../supabase/proposals/RS11/radar_studio_state.PROPOSAL.sql', import.meta.url), 'utf8');
  const m = spawnSync(join(BIN, 'psql'), ['-h', sock, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'], { env, input: mig, encoding: 'utf8' }); assert.equal(m.status, 0, m.stderr);
  const push = (uid, exp, s) => psql(`select ok||':'||rev from public.radar_studio_push(${exp}, '${st(s)}'::jsonb, '${dg}')`, 'authenticated', uid);
  let r = push(A, 0, { owner: A, versions: [] }); assert.equal(r.out, 'true:1', 'primeiro push');
  r = push(A, 0, { owner: A, versions: [1] }); assert.equal(r.out, 'false:1', 'CAS: revisão desatualizada recusada');
  r = push(A, 1, { owner: A, versions: [1] }); assert.equal(r.out, 'true:2', 'push com revisão correta');
  r = push(B, 0, { owner: A }); assert.ok(!r.ok && /OWNER_MISMATCH/.test(r.err), 'não grava em nome de outro');
  r = push(N, 0, { owner: N }); assert.ok(!r.ok && /ADMIN_REQUIRED/.test(r.err), 'não administrador recusado');
  r = push(B, 0, { owner: B, x: { paciente_nome: 'f' } }); assert.ok(!r.ok && /PATIENT_DATA_KEYS/.test(r.err), 'chave de paciente recusada em qualquer nível');
  r = push(B, 0, { owner: B, v: [{ transcricao: 'x' }] }); assert.ok(!r.ok && /PATIENT_DATA_KEYS/.test(r.err), 'chave dentro de array recusada');
  r = psql('select count(*) from public.radar_studio_state', 'authenticated', B); assert.equal(r.out, '0', 'RLS: B não vê o estado de A');
  r = psql('select count(*) from public.radar_studio_state', 'authenticated', A); assert.equal(r.out, '1');
  r = psql(`update public.radar_studio_state set rev=99`, 'authenticated', A); assert.ok(!r.ok, 'escrita direta negada');
  r = psql(`insert into public.radar_studio_state(owner,rev,state,state_digest,updated_by) values('${B}',1,'{}','${dg}','${B}')`, 'authenticated', B); assert.ok(!r.ok, 'insert direto negado');
  r = psql('select count(*) from public.radar_studio_state', 'anon', ''); assert.ok(!r.ok, 'anon sem acesso');
  r = psql('select count(*) from public.radar_studio_state_history', 'authenticated', A); assert.equal(r.out, '2', 'histórico por revisão');
  r = psql('update public.radar_studio_state_history set rev=7', 'postgres'); assert.ok(!r.ok && /IMMUTABLE/.test(r.err), 'histórico imutável até para o dono do banco');
  r = psql('delete from public.radar_studio_state_history', 'postgres'); assert.ok(!r.ok, 'histórico não apagável');
  r = psql('select rev from public.radar_studio_pull()', 'authenticated', A); assert.equal(r.out, '2', 'pull do próprio');
  // rollback não destrutivo
  const rb = readFileSync(new URL('../../supabase/proposals/RS11/rollback.RS11.NON-DESTRUCTIVE.sql', import.meta.url), 'utf8');
  const x = spawnSync(join(BIN, 'psql'), ['-h', sock, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'], { env, input: rb, encoding: 'utf8' }); assert.equal(x.status, 0, x.stderr);
  r = psql('select count(*) from public.radar_studio_state_archived'); assert.equal(r.out, '1', 'dados preservados após reversão');
  console.log('OK radar-studio-pg-lab (16 verificações)');
} finally { spawnSync(join(BIN, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { env }); rmSync(root, { recursive: true, force: true }); }
