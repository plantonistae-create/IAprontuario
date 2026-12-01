import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

globalThis.window = globalThis;
await import('../nexa-preservation-adapters-v523.js');
const P = window.nexaPreservationAdaptersV523;
const A = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const B = 'bbbbbbbb-0000-4000-8000-0000000000b1';
const scope = {
  ownerId: A, encounterId: '22222222-0000-4000-8000-000000000001',
  sessionId: '33333333-0000-4000-8000-000000000001', sourceVersion: 1
};
const bytes = new Uint8Array([11,22,33,44]);
const digest = createHash('sha256').update(bytes).digest('hex');
const session = id => ({ data: { session: { access_token: 'fixture', user: { id } } } });
const receipt = () => Response.json({ readback:true,trainingAuthorized:false,sourceVersion:1,sha256:digest });
const deferred = () => Promise.withResolvers();
const adapter = (owner, getSession, fetchImpl) => P.backup({
  sb:{auth:{getSession}}, supabaseUrl:'http://127.0.0.1:1', anonKey:'fixture',
  authority:{transport:()=>({})}, vault:{chunkBuffers:async()=>({buffers:[bytes]})},
  owner, allowLoopbackHttp:true, fetchImpl
});

test('switching owner while resolving the session prevents the pending upload', async () => {
  let owner=A, sends=0;
  const auth=deferred();
  const b=adapter(()=>owner,()=>auth.promise,async()=>{sends++;return receipt();});
  const write=b.putChunk(scope,0,bytes);
  owner=B;
  auth.resolve(session(B));
  await assert.rejects(write,/PRESERVATION_OWNER_CHANGED/);
  assert.equal(sends,0);
});

test('an authenticated session for a different owner is refused even if the view is stale', async () => {
  let sends=0;
  const b=adapter(()=>A,async()=>session(B),async()=>{sends++;return receipt();});
  await assert.rejects(b.putChunk(scope,0,bytes),/PRESERVATION_OWNER_CHANGED/);
  assert.equal(sends,0);
});

test('logout before a delayed reply prevents an old session receipt from being accepted', async () => {
  let owner=A;
  const response=deferred(), sent=deferred();
  const b=adapter(()=>owner,async()=>session(A),async()=>{sent.resolve();return response.promise;});
  const write=b.putChunk(scope,0,bytes);
  await sent.promise;
  owner=null;
  response.resolve(receipt());
  await assert.rejects(write,/PRESERVATION_OWNER_CHANGED/);
});

test('synthetic quota is a failed partial upload, and retry reuses the committed object key', async () => {
  const records=new Map();
  let overQuota=true;
  const b=adapter(()=>A,async()=>session(A),async url=>{
    const key=url.searchParams.get('seq');
    if (key==='1' && overQuota) return Response.json({ error:'quota' },{status:507});
    const duplicate=records.has(key);
    records.set(key,digest);
    return Response.json({readback:true,trainingAuthorized:false,sourceVersion:1,sha256:digest,duplicate});
  });
  assert.equal((await b.putChunk(scope,0,bytes)).duplicate,false);
  await assert.rejects(b.putChunk(scope,1,bytes),/PRESERVATION_HTTP_507/);
  assert.equal(records.size,1);
  overQuota=false;
  assert.equal((await b.putChunk(scope,0,bytes)).duplicate,true);
  assert.equal((await b.putChunk(scope,1,bytes)).duplicate,false);
  assert.equal(records.size,2);
});

test('an unauthenticated caller emits no write request', async () => {
  let sends=0;
  const b=adapter(()=>A,async()=>({data:{session:null}}),async()=>{sends++;return receipt();});
  await assert.rejects(b.putChunk(scope,0,bytes),/PRESERVATION_NO_SESSION/);
  assert.equal(sends,0);
});

test('a delayed list result is not delivered after an account switch', async () => {
  let owner=A;
  const response=deferred(), sent=deferred();
  const b=adapter(()=>owner,async()=>session(A),async()=>{sent.resolve();return response.promise;});
  const read=b.listRemote();
  await sent.promise;
  owner=B;
  response.resolve(Response.json({ownerId:A,trainingAuthorized:false,sessions:[]}));
  await assert.rejects(read,/PRESERVATION_OWNER_CHANGED/);
});
