const test=require('node:test'),assert=require('node:assert/strict'),A=require('../nexa-account-prefs.js')
const P=(x={})=>({caps:'upper',mode:'Contínuo',copy:'Com títulos',fav:[0],sites:[],templates:[],site:'',...x}),S=(id,name,x={})=>({id,name,...x}),T=(id,name,text='t')=>({id,name,text})
const nomes=p=>p.sites.map(s=>s.name)
/* banco de mentira com a mesma regra de revisão da migração */
const banco=(inicio=null)=>{const b={row:inicio,saves:0,call:async(n,a)=>{if(b.fora)return{data:null,error:{message:'x'}};if(n==='nexa_prefs_load')return{data:b.row&&A.clone(b.row),error:null};b.saves++;await b.antes?.();if((b.row?.rev||0)!==a.p_rev)return{data:{ok:false,rev:null},error:null};b.row={rev:a.p_rev+1,prefs:A.clone(a.p_prefs)};return{data:{ok:true,rev:b.row.rev},error:null}}};return b}
const pc=(b,prefs)=>{const c={prefs,base:undefined,sync:async o=>{const r=await A.sync({call:b.call,valid:p=>Array.isArray(p?.sites),get:()=>c.prefs,set:p=>{c.prefs=p},base:c.base,...o});if(r)c.base=r.base;return r}};return c}
test('computador novo recebe tudo da conta, inclusive padrões e local ativo',()=>{
 const r=A.merge(null,P(),P({caps:'normal',site:'a',sites:[S('a','UPA')],templates:[T('m','X')]}));assert.deepEqual(r,P({caps:'normal',site:'a',sites:[S('a','UPA')],templates:[T('m','X')]}))})
test('dois navegadores com cadastros diferentes se juntam sem duplicar o mesmo nome; o modelo do local é religado',()=>{
 const r=A.merge(null,P({site:'x',sites:[S('x','upa '),S('y','Hospital',{template:'m2'})],templates:[T('m2','M')]}),P({site:'',sites:[S('a','UPA')],templates:[T('m1','M')]}))
 assert.deepEqual(nomes(r),['UPA','Hospital']);assert.equal(r.site,'a');assert.equal(r.templates.length,1);assert.equal(r.sites[1].template,'m1')})
test('mesmo nome de modelo com texto diferente: guarda os dois',()=>assert.equal(A.merge(null,P({templates:[T('1','M','a')]}),P({templates:[T('2','M','b')]})).templates.length,2))
test('três vias: remoção vale, edição dos dois lados vale, edição vence remoção',()=>{
 const base=P({sites:[S('a','A'),S('b','B'),S('c','C')]})
 const r=A.merge(base,P({caps:'normal',sites:[S('b','B'),S('c','C local')]}),P({copy:'Linha única',sites:[S('a','A'),S('b','B2')]}))
 assert.deepEqual(nomes(r),['B2','C local']);assert.equal(r.caps,'normal');assert.equal(r.copy,'Linha única')})
test('cada computador mantém o seu local ativo, e local removido deixa de ser ativo',()=>{
 const b=P({site:'a',sites:[S('a','A'),S('b','B')]});assert.equal(A.merge(b,P({...b,site:'b'}),b).site,'b');assert.equal(A.merge(b,b,P({sites:[S('b','B')],site:'b'})).site,'')
 assert.equal(A.pending(P({...b,site:'b'}),b),false)})
test('jsonb muda a ordem das chaves e tira undefined: não conta como mudança',()=>assert.equal(A.pending({...P(),radar:undefined},Object.fromEntries(Object.entries(P()).reverse())),false))
test('primeiro envio, segundo computador e depois sem envio à toa',async()=>{
 const b=banco(),c1=pc(b,P({sites:[S('a','UPA')],site:'a'})),c2=pc(b,P())
 assert.equal((await c1.sync()).sent,true);await c2.sync();assert.deepEqual(nomes(c2.prefs),['UPA']);assert.equal(b.saves,1);await c1.sync();await c2.sync();assert.equal(b.saves,1)})
test('computador novo e conta vazia: não envia o padrão em branco',async()=>{const b=banco(),c=pc(b,P());assert.equal(await c.sync({push:false}),null);assert.equal(b.row,null)})
test('disputa: os dois gravam ao mesmo tempo e nada se perde',async()=>{
 const b=banco({rev:1,prefs:P()}),c=pc(b,P());await c.sync();c.prefs.sites.push(S('a','A'))
 let uma=true;b.antes=async()=>{if(uma){uma=false;b.row={rev:2,prefs:P({sites:[S('b','B')]})}}}
 await c.sync();assert.deepEqual(nomes(b.row.prefs).sort(),['A','B']);assert.deepEqual(nomes(c.prefs).sort(),['A','B']);assert.equal(b.row.rev,3)})
test('sem conexão falha sem mexer na cópia local; formato estranho é recusado',async()=>{
 const b=banco(),c=pc(b,P({sites:[S('a','A')]}));b.fora=true;await assert.rejects(c.sync(),/ACCOUNT/);assert.deepEqual(nomes(c.prefs),['A']);b.fora=false;await c.sync();assert.equal(b.row.rev,1)
 b.row={rev:9,prefs:{sites:'x'}};await assert.rejects(c.sync(),/FORMAT/);assert.deepEqual(nomes(c.prefs),['A'])})
test('computador novo: cadastrar logo depois de receber a conta, sem recarregar, não se perde',async()=>{
 const b=banco({rev:1,prefs:P({sites:[S('a','A')]})}),c=pc(b,P());await c.sync();c.prefs.sites.push(S('b','B'));await c.sync();assert.deepEqual(nomes(b.row.prefs),['A','B'])})
