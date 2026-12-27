import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src=fs.readFileSync(new URL('../nexa-auth-session-v1.js',import.meta.url),'utf8');
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const onboarding=fs.readFileSync(new URL('../nexa-password-onboarding-v1.js',import.meta.url),'utf8');
const authKey='sb-fmkrcieubrlltiggyauc-auth-token';
const keepKey='nexa.auth.remember.v1';

function browser(initial={}){
  const items=new Map(Object.entries(initial));
  const localStorage={
    getItem:k=>items.has(k)?items.get(k):null,
    setItem:(k,v)=>items.set(k,String(v)),
    removeItem:k=>items.delete(k),
  };
  /* aba nova = sessionStorage vazio; recarregar = o mesmo */
  let aba=new Map(),agora=1_800_000_000_000;
  const sessionStorage={getItem:k=>aba.has(k)?aba.get(k):null,setItem:(k,v)=>aba.set(k,String(v)),removeItem:k=>aba.delete(k)};
  function load(tipo='reload'){
    const window={},performance={getEntriesByType:()=>[{type:tipo}]};
    vm.runInNewContext(src,{window,localStorage,sessionStorage,performance,Date:{now:()=>agora}}, {timeout:1500});
    return window.nexaAuthSession;
  }
  return {load,localStorage,sessionStorage,items,novaAba(){aba=new Map();return load()},passar(h){agora+=h*3600000}};
}

test('legacy localStorage session is not silently remembered after upgrade',()=>{
  const b=browser({[authKey]:'old-supabase-session'});
  const auth=b.load();
  assert.equal(auth.remembered,false);
  assert.equal(auth.storage.getItem(authKey),null);
  assert.equal(b.localStorage.getItem(authKey),null);
});
test('default unchecked: recarregar mantém, fechar a aba encerra, nada fica no aparelho',()=>{
  const b=browser(),app=b.load();
  app.setRemembered(false);app.storage.setItem(authKey,'session-1');
  assert.equal(b.localStorage.getItem(authKey),null);
  assert.equal(b.load().storage.getItem(authKey),'session-1');
  assert.equal(b.novaAba().storage.getItem(authKey),null);
});
test('sem marcar: aba restaurada, reaberta ou duplicada pede senha',()=>{
  for(const tipo of ['navigate','back_forward']){const b=browser(),app=b.load();app.setRemembered(false);app.storage.setItem(authKey,'s');
    assert.equal(b.load(tipo).storage.getItem(authKey),null);assert.equal(b.sessionStorage.getItem(authKey),null);}
});
test('manter conectado: vale em outra aba até 12 h sem uso; depois pede senha e desmarca a opção',()=>{
  const b=browser(),app=b.load();
  app.setRemembered(true);app.storage.setItem(authKey,'s');
  b.passar(11.9);assert.equal(b.novaAba().storage.getItem(authKey),'s');
  b.passar(0.2);const depois=b.novaAba();
  assert.equal(depois.encerrada,true);assert.equal(depois.remembered,false);
  assert.equal(depois.storage.getItem(authKey),null);assert.equal(b.localStorage.getItem(authKey),null);
});
test('sem marcar: a mesma aba aberta também vence em 12 h sem uso',()=>{
  const b=browser(),app=b.load();app.setRemembered(false);app.storage.setItem(authKey,'s');
  b.passar(12);assert.equal(app.estado(),'ocioso');app.tocar();assert.equal(app.estado(),'ocioso','tocar não ressuscita');
  assert.equal(b.load().storage.getItem(authKey),null);
});
test('usando sem parar, vence em 24 h desde a entrada; renovar o token não estende',()=>{
  const b=browser(),app=b.load();app.setRemembered(true);app.storage.setItem(authKey,'s');
  for(let h=0;h<23;h++){b.passar(1);app.tocar();app.storage.setItem(authKey,'s'+h)}
  assert.equal(app.estado(),'');b.passar(1);assert.equal(app.estado(),'total');
});
test('acesso guardado pela versão antiga, sem prazo, é encerrado na primeira abertura',()=>{
  const b=browser({[keepKey]:'1',[authKey]:'antigo'}),app=b.load();
  assert.equal(app.encerrada,true);assert.equal(app.storage.getItem(authKey),null);assert.equal(b.localStorage.getItem(keepKey),null);
});
test('entrar de novo recomeça o prazo; relógio adiantado não estende',()=>{
  const b=browser(),app=b.load();app.setRemembered(true);app.storage.setItem(authKey,'s');
  b.passar(13);app.setRemembered(true);assert.equal(app.estado(),'');
  b.passar(-5);assert.notEqual(app.estado(),'');
});
test('checked option persists token across reload and user remains logged in',()=>{
  const b=browser(),app=b.load();
  app.setRemembered(true);
  app.storage.setItem(authKey,'session-2');
  assert.equal(b.localStorage.getItem(keepKey),'1');
  assert.equal(b.load().storage.getItem(authKey),'session-2');
});
test('turning on remember after invitation moves in-memory session into durable storage',()=>{
  const b=browser(),app=b.load();
  app.storage.setItem(authKey,'invitation-session');
  app.setRemembered(true);
  assert.equal(b.load().storage.getItem(authKey),'invitation-session');
});
test('turning off remember moves token to this tab and clears persistent credentials',()=>{
  const b=browser(),app=b.load();
  app.setRemembered(true);
  app.storage.setItem(authKey,'session-3');
  app.setRemembered(false);
  assert.equal(app.storage.getItem(authKey),'session-3');
  assert.equal(b.localStorage.getItem(authKey),null);
  assert.equal(b.novaAba().storage.getItem(authKey),null);
});
test('explicit logout clears local remember flag, memory and any persistent tokens',()=>{
  const b=browser(),app=b.load();
  app.setRemembered(true);app.storage.setItem(authKey,'session');
  app.clear();
  assert.equal(b.localStorage.getItem(keepKey),null);
  assert.equal(b.localStorage.getItem(authKey),null);
  assert.equal(app.storage.getItem(authKey),null);
  assert.equal(b.load().storage.getItem(authKey),null);
});
test('login and logout user controls are wired in all major UI modes',()=>{
  for(const id of ['authRememberMe','nexaLogoutHeaderBtn','nexaLogoutSidebarBtn','nexaLogoutMoreBtn'])assert.match(index,new RegExp('id="'+id+'"'));
  assert.match(index,/nexa-auth-session-v1\.js\?v=20261227/);
  assert.match(index,/auth:\{persistSession:!!window\.nexaAuthSession/);
  assert.match(index,/storage:window\.nexaAuthSession\.storage/);
  assert.match(index,/setRemembered\(\$\('authRememberMe'\)\?\.checked===true\)/);
  assert.match(index,/if\(event==='SIGNED_OUT'\)\{clearClinicalSession\(\{preserveDraft:true\}\)/);
  // S9.6 (275e3eda): same contract, now with an explicit branch for the preserved draft: a preserved draft only hides the restore banner, anything else clears the persisted session
  assert.match(index,/if\(preserveDraft\)nexaHideRestoreBanner\(\);else nexaClearPersistedSession\(\)/);
  assert.match(index,/await sb\.auth\.signOut\(\{scope:'local'\}\)/);
  assert.match(index,/location\.replace\(location\.pathname\+location\.search\)/);
  assert.match(index,/if\(recording\|\|audioBlob\)\{alert/);
  assert.match(onboarding,/id="nexaPasswordRemember"/);
  assert.match(onboarding,/nexaAuthSession\?\.setRemembered/);
});
