import { runProviderContract } from './provider-contract.mjs';
import { makeMemory, makeFsPlain, makeS3Memory, makeS3Http, makeStorageMemory, makeStorageHttp, makePlainFs, makeFaulty } from './fakes/factories.mjs';

runProviderContract('memory', async () => makeMemory());
runProviderContract('fs', async () => makeFsPlain());
runProviderContract('s3-like/memory-transport', async () => makeS3Memory());
runProviderContract('s3-like/loopback-http', async () => makeS3Http());
runProviderContract('storage-like/memory-transport', async () => makeStorageMemory());
runProviderContract('storage-like/loopback-http', async () => makeStorageHttp());
runProviderContract('plain-fs-adapter', async () => makePlainFs());
runProviderContract('faulty(memory)', async () => makeFaulty(() => makeMemory()));
runProviderContract('faulty(s3-like)', async () => makeFaulty(() => makeS3Memory(), { latencyMs: [1, 5] }));
runProviderContract('faulty(storage-like)', async () => makeFaulty(() => makeStorageMemory()));
