const test=require('node:test'),assert=require('node:assert/strict');
const Core=require('../nexa-radar-studio-core.js'),Sync=require('../nexa-radar-studio-sync.js'),seed=require('../studio/radar-studio-seed.json');
const NOTE='Validação clínica de teste com casos sintéticos autorizados';
function device(remote,owner='dr1',admin=true){const storage=Core.memStorage();const store=()=>Core.createStore({seed,owner,isAdmin:true,storage});const sync=Sync.create({core:Core,storage,owner,seed,remote:remote.forOwner(owner,admin)});return{storage,store,sync}}
function publishOn(st,mut){const n=st.createDraft('t');assert.ok(st.edit(n,mut).ok);st.submitForReview(n);st.validateHighRisk(n,{note:NOTE,cases:['x']});st.approve(n);st.publish(n,st.state().active);return n}
test('dois dispositivos: push, pull e isolamento por médico',async()=>{
 const R=Sync.memoryRemote(),A=device(R),B=device(R),other=device(R,'dr2');
 const st=A.store();publishOn(st,c=>{c.q['cefaleia:headTrauma']={order:-2}});assert.equal(A.sync.status().dirty,true);
 const p=await A.sync.push();assert.equal(p.ok,true);assert.equal(A.sync.status().dirty,false);
 const pl=await B.sync.pull();assert.equal(pl.ok,true);assert.equal(B.store().active().version,st.active().version,'dispositivo B recebeu a versão ativa');
 assert.equal(B.store().verifyAudit().ok,true);
 assert.equal((await other.sync.pull()).empty,true,'outro médico não vê nada');
});
test('concorrência: o segundo a gravar recebe conflito (compare-and-swap) e nada é sobrescrito',async()=>{
 const R=Sync.memoryRemote(),A=device(R),B=device(R);const a=A.store();publishOn(a,c=>{c.q['cefaleia:headTrauma']={order:-2}});await A.sync.push();await B.sync.pull();
 publishOn(A.store(),c=>{c.q['cefaleia:patternChange']={priority_eligible:false}});await A.sync.push();
 publishOn(B.store(),c=>{c.q['cefaleia:rash']={enabled:false}});
 const r=await B.sync.push();assert.equal(r.conflict,true);assert.equal(R._rows.dr1.rev,2,'remoto intacto');
 const cv=await B.sync.conflict();assert.ok(cv.diff.only_local.length>=1&&cv.diff.only_remote.length>=1);assert.deepEqual(cv.options,['keep_remote','keep_local','merge_as_drafts']);
 const pl=await B.sync.pull();assert.equal(pl.conflict,true,'pull com alterações locais não sobrescreve');
});
test('resolução: mesclar como rascunhos preserva as duas versões, nunca ativa e mantém a cadeia de auditoria',async()=>{
 const R=Sync.memoryRemote(),A=device(R),B=device(R);publishOn(A.store(),c=>{c.q['cefaleia:headTrauma']={order:-2}});await A.sync.push();await B.sync.pull();
 publishOn(A.store(),c=>{c.q['cefaleia:patternChange']={priority_eligible:false}});await A.sync.push();
 const nB=publishOn(B.store(),c=>{c.q['cefaleia:rash']={enabled:false}});
 const m=await B.sync.resolve('merge_as_drafts');assert.equal(m.ok,true);assert.ok(m.added.length>=1);
 const S=B.store();const added=S.get(m.added[0]);assert.equal(added.state,'draft');assert.notEqual(S.active().version,m.added[0]);assert.equal(S.verifyAudit().ok,true);
 assert.equal(R._rows.dr1.rev,3);
 // keep_remote com backup do local
 const C2=device(R);await C2.sync.pull();publishOn(C2.store(),c=>{c.q['cefaleia:fever']={order:-1}});const kr=await C2.sync.resolve('keep_remote');assert.equal(kr.ok,true);assert.ok(C2.sync.backups().length>=1,'backup antes de substituir');
});
test('recuperação: armazenamento local corrompido/adulterado volta do último backup íntegro',async()=>{
 const R=Sync.memoryRemote(),A=device(R);publishOn(A.store(),c=>{c.q['cefaleia:headTrauma']={order:-2}});A.sync.backup('manual');
 const key='nexa.radarstudio.v1:dr1';const S=JSON.parse(A.storage.getItem(key));S.audit[0].action='adulterado';A.storage.setItem(key,JSON.stringify(S));
 assert.equal(A.store().verifyAudit().ok,false,'adulteração detectada');assert.equal((await A.sync.push()).reason,'AUDIT_CHAIN_BROKEN','não envia estado adulterado');
 const rec=A.sync.recover();assert.equal(rec.ok,true);assert.equal(A.store().verifyAudit().ok,true);assert.ok(A.store().active());
 A.storage.setItem(key,'{corrompido');assert.doesNotThrow(()=>A.store());
});
test('não administrador não grava no remoto',async()=>{const R=Sync.memoryRemote(),A=device(R,'dr3',false);publishOn(A.store(),c=>{c.q['cefaleia:headTrauma']={order:-2}});await assert.rejects(()=>A.sync.push(),/ADMIN_REQUIRED/)});
test('exportação/importação: só configuração, checksum, seed, rascunho; recusa dados de paciente e adulteração',async()=>{
 const R=Sync.memoryRemote(),A=device(R),B=device(R,'dr9');publishOn(A.store(),c=>{c.q['cefaleia:headTrauma']={order:-2}});
 const b=A.sync.exportBundle();assert.equal(b.clinical_config_only,true);assert.equal(JSON.stringify(b).includes('dr1'),false,'sem o identificador do médico');
 const res=B.sync.importBundle(b,B.store());assert.equal(res.ok,true);assert.equal(res.activated,false);assert.equal(B.store().active(),null,'importação nunca ativa');assert.equal(B.store().get(res.imported[0]).state,'draft');
 const t=JSON.parse(JSON.stringify(b));t.versions[0].notes='x';assert.equal(B.sync.importBundle(t,B.store()).reason,'CHECKSUM_MISMATCH');
 const p=JSON.parse(JSON.stringify(b));p.versions[0].paciente_nome='Fulano';delete p.checksum;p.checksum=Core.digest(p);assert.equal(B.sync.importBundle(p,B.store()).reason,'PATIENT_DATA_KEYS');
 const s2=JSON.parse(JSON.stringify(b));s2.seed_digest='x';delete s2.checksum;s2.checksum=Core.digest(s2);assert.equal(B.sync.importBundle(s2,B.store()).reason,'SEED_MISMATCH');
 const ro=Core.createStore({seed,owner:'dr9',isAdmin:false,storage:Core.memStorage()});assert.equal(B.sync.importBundle(b,ro).reason,'ADMIN_REQUIRED');
 // estado com chave de paciente não sobe
 const key='nexa.radarstudio.v1:dr1';const S=JSON.parse(A.storage.getItem(key));S.versions[0].transcricao='x';A.storage.setItem(key,JSON.stringify(S));assert.equal((await A.sync.push()).reason,'PATIENT_DATA_KEYS');
});
test('rollback sincronizado: reverter para versão anterior vira nova revisão remota, histórico preservado',async()=>{
 const R=Sync.memoryRemote(),A=device(R),B=device(R);const st=A.store();const v1=publishOn(st,c=>{c.q['cefaleia:headTrauma']={order:-2}});await A.sync.push();publishOn(A.store(),c=>{c.q['cefaleia:rash']={enabled:false}});await A.sync.push();
 A.store().rollback(v1);await A.sync.push();await B.sync.pull();const act=B.store().active();assert.ok(act.parent===v1&&act.state==='active');assert.equal(R._rows.dr1.rev,3);assert.equal(B.store().verifyAudit().ok,true);
});
