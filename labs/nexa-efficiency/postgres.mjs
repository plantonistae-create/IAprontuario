import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { userInfo } from 'node:os';
import { fileURLToPath } from 'node:url';

export const schemaDirectory = fileURLToPath(new URL('../../supabase/proposals/EFFICIENCY20/', import.meta.url));
export const migration = join(schemaDirectory, '20261203130000_nexa_efficiency_20.PROPOSAL.sql');
export const sqlLiteral = value => value === null ? 'NULL' : "'" + String(value).replaceAll("'", "''") + "'";

export async function withFinancePostgresLab(run) {
  const bin = process.env.NEXA_PG_BIN ?? '/opt/homebrew/opt/postgresql@16/bin';
  const env = { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C', TZ: 'UTC' };
  const runBin = (tool, args) => execFileSync(join(bin, tool), args, {
    env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 25000,
  });
  const version = runBin('postgres', ['--version']).trim();
  if (!/PostgreSQL\) 16\./.test(version)) throw new Error('PG16_REQUIRED');
  const osUser = userInfo().username;
  if (!/^[A-Za-z0-9._-]+$/.test(osUser)) throw new Error('UNEXPECTED_LAB_OS_USER');
  const root = mkdtempSync('/private/tmp/nexa-eff20-pg.');
  const data = join(root, 'db');
  const socket = join(root, 'sock');
  const port = '55438';
  const ctl = (args) => runBin('pg_ctl', ['-D', data, ...args]);
  const sql = statement => {
    const result = spawnSync(join(bin, 'psql'), ['-X', '-Atq', '-v', 'ON_ERROR_STOP=1', '-h', socket,
      '-p', port, '-U', 'postgres', '-d', 'postgres'], { env, input: statement, encoding: 'utf8', timeout: 15000 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr.trim());
    return result.stdout.trim().split('\n').at(-1) ?? '';
  };
  let initialized = false;
  try {
    mkdirSync(socket, { mode: 0o700 });
    runBin('initdb', ['-D', data, '--username=postgres', '--auth-local=peer', '--auth-host=reject', '--no-locale', '--encoding=UTF8']);
    initialized = true;
    // Map only this operating-system account to the synthetic bootstrap role.
    writeFileSync(join(data, 'pg_ident.conf'), 'efficiency ' + osUser + ' postgres\n', { mode: 0o600 });
    writeFileSync(join(data, 'pg_hba.conf'), 'local all postgres peer map=efficiency\n', { mode: 0o600 });
    ctl(['-l', join(root, 'server.log'), '-o', '-p ' + port + " -c listen_addresses='' -c unix_socket_directories='" +
      socket + "' -c unix_socket_permissions=0700", '-w', 'start']);
    if (sql("SELECT (inet_client_addr() IS NULL AND current_setting('listen_addresses')='')::text;") !== 'true') {
      throw new Error('LAB_SOCKET_BOUNDARY_NOT_PROVEN');
    }
    return await run({ sql, version });
  } finally {
    if (initialized) {
      try { ctl(['status']); ctl(['-w', '-m', 'fast', 'stop']); }
      catch (error) { if (error.status !== 3) throw error; }
    }
    rmSync(root, { recursive: true });
  }
}
