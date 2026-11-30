// TEST SUPPORT: builds every provider flavour used by the contract suite and the adapter tests. All local; nothing leaves the process / 127.0.0.1.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryProvider, FsProvider, FaultyProvider } from '../../../preservation/providers.mjs';
import { FakeClock, Rng } from '../../../preservation/util.mjs';
import { S3LikeProvider } from '../../../preservation/adapters/s3-like.mjs';
import { StorageLikeProvider } from '../../../preservation/adapters/storage-like.mjs';
import { PlainFsProvider, createFsTransport } from '../../../preservation/adapters/fs-transport.mjs';
import { createS3Fake, memoryTransport } from '../../../preservation/adapters/fakes/s3-fake.mjs';
import { createStorageFake, storageMemoryTransport } from '../../../preservation/adapters/fakes/storage-fake.mjs';
import { startLoopback, loopbackTransport } from './loopback.mjs';

export const PRINCIPALS = {
  app: ['put', 'get', 'list', 'delete'],                                   // the compromised-able client: no delete-version, no bypass
  ops: ['put', 'get', 'list', 'delete', 'delete-version', 'legal-hold', 'retention', 'bucket-admin', 'unfreeze', 'bypass-freeze'],
  root: ['put', 'get', 'list', 'delete', 'delete-version', 'bypass-governance', 'legal-hold', 'retention', 'bucket-admin'],
  reader: ['get', 'list'],
  sentinel: ['get', 'list', 'freeze'],                                       // can observe and pull the emergency brake, nothing else
};
export const TOKENS = { 'tok-client': 'client', 'tok-service': 'service' };

export const s3Config = (clock, extra = {}) => ({ enabled: true, name: 'primary-s3', bucket: 'nexa-pres', pageSize: 7, now: () => clock.now(), ...extra });
export const storageConfig = (extra = {}) => ({ enabled: true, name: 'secondary-storage', bucket: 'nexa-bk', pageSize: 7, ...extra });

export function makeS3Memory({ clock = new FakeClock(), fake = null, principal = 'ops', cfg = {}, fakeOpts = {} } = {}) {
  const f = fake ?? createS3Fake({ now: () => clock.now(), bucket: 'nexa-pres', principals: PRINCIPALS, ...fakeOpts });
  return { fake: f, clock, provider: new S3LikeProvider(s3Config(clock, cfg), memoryTransport(f, principal)), cleanup: async () => {} };
}
export async function makeS3Http({ clock = new FakeClock(), principal = 'ops', cfg = {}, fakeOpts = {} } = {}) {
  const f = createS3Fake({ now: () => clock.now(), bucket: 'nexa-pres', principals: PRINCIPALS, ...fakeOpts }), srv = await startLoopback(async (r) => f.handle(r));
  return { fake: f, clock, srv, provider: new S3LikeProvider(s3Config(clock, cfg), loopbackTransport(srv.port, { 'x-principal': principal })), cleanup: () => srv.close() };
}
export function makeStorageMemory({ clock = new FakeClock(), token = 'tok-service', fake = null } = {}) {
  const f = fake ?? createStorageFake({ now: () => clock.now(), bucket: 'nexa-bk', tokens: TOKENS });
  return { fake: f, clock, provider: new StorageLikeProvider(storageConfig(), storageMemoryTransport(f, token)), cleanup: async () => {} };
}
export async function makeStorageHttp({ clock = new FakeClock(), token = 'tok-service' } = {}) {
  const f = createStorageFake({ now: () => clock.now(), bucket: 'nexa-bk', tokens: TOKENS }), srv = await startLoopback(async (r) => f.handle(r));
  return { fake: f, clock, srv, provider: new StorageLikeProvider(storageConfig(), loopbackTransport(srv.port, { authorization: `Bearer ${token}` })), cleanup: () => srv.close() };
}
export function makePlainFs() {
  const dir = mkdtempSync(join(tmpdir(), 'nexa-plainfs-'));
  return { dir, provider: new PlainFsProvider({ enabled: true, name: 'plain-fs' }, createFsTransport(dir)), cleanup: async () => rmSync(dir, { recursive: true, force: true }) };
}
export function makeFaulty(innerFactory, opts = {}) {
  const clock = new FakeClock(), inner = innerFactory(clock);
  return { ...inner, clock, provider: new FaultyProvider(inner.provider, { clock, rng: new Rng('contract'), ...opts }), cleanup: inner.cleanup };
}
export function makeFsPlain() { const d = mkdtempSync(join(tmpdir(), 'nexa-fsprov-')); return { provider: new FsProvider('fs', d), cleanup: async () => rmSync(d, { recursive: true, force: true }) }; }
export const makeMemory = () => ({ provider: new MemoryProvider('mem'), cleanup: async () => {} });
