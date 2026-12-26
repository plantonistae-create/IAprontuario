// Laboratório descartável: valida a migração das preferências na conta em PostgreSQL local temporário. Nada hospedado.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const BIN = ['/opt/homebrew/opt/postgresql@16/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(p => existsSync(join(p, 'initdb')));
if (!BIN) { console.log('SKIP: PostgreSQL ausente'); process.exit(0); }
const root = mkdtempSync(join(tmpdir(), 'prefs-')), data = join(root, 'd'), port = '55412', env = { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C' };
const run = (sql) => spawnSync(join(BIN, 'psql'), ['-h', root, '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-q'], { env, input: sql, encoding: 'utf8' });
const q = (sql, role, uid = '') => { const r = run(role ? `set request.jwt.claim.sub='${uid}'; set role ${role};\n${sql};` : sql + ';'); return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr }; };
const file = f => run(readFileSync(new URL('../../supabase/' + f, import.meta.url), 'utf8'));
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', D = '00000000-0000-0000-0000-00000000000d', N = '00000000-0000-0000-0000-00000000000e';
execFileSync(join(BIN, 'initdb'), ['-D', data, '-A', 'trust', '-U', 'postgres'], { env, stdio: 'ignore' });
try {
  execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-o', `-k ${root} -p ${port} -c listen_addresses=''`, '-w', '-l', join(root, 'log'), 'start'], { env, stdio: 'ignore' });
  // como no Supabase: tabelas e funções novas nascem liberadas para anon/authenticated; a migração precisa fechar isso
  assert.ok(q(`create role anon nologin; create role authenticated nologin; create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth, public to authenticated, anon; insert into auth.users values('${A}'),('${B}'),('${D}'),('${N}');
    create table public.perfis(id uuid primary key, access_status text, clinical_access boolean); insert into public.perfis values('${A}','active',true),('${B}','active',true),('${D}','disabled',true),('${N}','active',false);
    create function public.get_my_capabilities() returns table(access_status text, clinical_access boolean) language sql stable security definer set search_path='' as $$ select p.access_status,p.clinical_access from public.perfis p where p.id=auth.uid() $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated`).ok);
  const m = file('migrations/20261226170000_nexa_user_prefs.sql'); assert.equal(m.status, 0, m.stderr);
  const m2 = file('migrations/20261226180000_nexa_user_prefs_owner_guard.sql'); assert.equal(m2.status, 0, m2.stderr);
  const P = n => JSON.stringify({ sites: [{ id: n }], templates: [] });
  const dono = u => u ? `'${u}'` : 'null';
  const save = (u, rev, p, o = u) => q(`select public.nexa_prefs_save(${dono(o)}, ${rev}, '${p}'::jsonb)`, 'authenticated', u), load = (u, o = u) => q(`select public.nexa_prefs_load(${dono(o)})`, 'authenticated', u);
  assert.equal(load(A).out, '', 'conta nova: vazio');
  assert.deepEqual(JSON.parse(save(A, 0, P('a1')).out), { ok: true, rev: 1 });
  assert.deepEqual(JSON.parse(save(A, 0, P('x')).out), { ok: false, rev: null }, 'segundo computador não apaga o primeiro');
  assert.deepEqual(JSON.parse(save(A, 1, P('a2')).out), { ok: true, rev: 2 });
  assert.deepEqual(JSON.parse(save(A, 1, P('velho')).out), { ok: false, rev: null }, 'revisão antiga recusada');
  assert.deepEqual(JSON.parse(load(A).out), { rev: 2, prefs: JSON.parse(P('a2')) });
  assert.deepEqual(JSON.parse(q(`select previous from public.nexa_user_prefs where owner='${A}'`).out), JSON.parse(P('a1')), 'guarda a versão anterior');
  assert.equal(load(B).out, '', 'B não vê A');
  assert.ok(save(B, 0, P('b')).ok); assert.equal(JSON.parse(load(A).out).prefs.sites[0].id, 'a2', 'B não mexe em A');
  for (const sql of ['select * from public.nexa_user_prefs', `update public.nexa_user_prefs set rev=9`, 'delete from public.nexa_user_prefs', `insert into public.nexa_user_prefs(owner,prefs) values('${B}','{}')`])
    for (const role of ['authenticated', 'anon']) assert.match(q(sql, role, B).err, /permission denied/, role + ': ' + sql);
  assert.match(q('select public.nexa_prefs_load(null)', 'anon').err, /permission denied/); assert.match(q(`select public.nexa_prefs_save(null,0,'{}')`, 'anon').err, /permission denied/);
  assert.match(save('', 0, P('z')).err, /AUTH_REQUIRED/); assert.match(save(A, 2, '[]').err, /BAD_PREFS/); assert.match(save(A, 2, '{"sites":[]}').err, /BAD_PREFS/);
  assert.match(save(A, 2, JSON.stringify({ sites: [], templates: [{ t: 'x'.repeat(530000) }] })).err, /PREFS_TOO_LARGE/);
  assert.match(load(B, A).err, /OWNER_MISMATCH/); assert.match(save(B, 1, P('de A'), A).err, /OWNER_MISMATCH/, 'aba de A com sessão de B não grava');
  for (const u of [D, N]) { assert.match(load(u).err, /ACCESS_DENIED/); assert.match(save(u, 0, P('z')).err, /ACCESS_DENIED/); }
  const rb = file('ops/PREFS/rollback.NON-DESTRUCTIVE.sql'); assert.equal(rb.status, 0, rb.stderr);
  assert.match(load(A).err, /permission denied/); assert.equal(q('select count(*) from public.nexa_user_prefs').out, '2', 'desfazer não apaga');
  assert.ok(q(`delete from auth.users where id='${B}'`).ok); assert.equal(q('select count(*) from public.nexa_user_prefs').out, '1', 'conta excluída leva as preferências');
  console.log('OK user-prefs-pg-lab');
} finally { spawnSync(join(BIN, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { env }); rmSync(root, { recursive: true, force: true }); }
