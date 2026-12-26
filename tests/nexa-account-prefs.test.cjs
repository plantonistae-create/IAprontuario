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
test('mesmo nome de modelo com texto diferente: guarda os dois, com nomes distintos',()=>assert.deepEqual(A.merge(null,P({templates:[T('1','M','a')]}),P({templates:[T('2','M','b')]})).templates.map(t=>t.name+t.text),['Mb','M (2)a']))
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
/* achados da revisão do Codex, 26/12/2026 */
test('local removido e recriado sem conexão com o mesmo nome não some',()=>{const b=P({sites:[S('a','UPA',{mode:'x'})]});assert.deepEqual(A.merge(b,P({sites:[S('n','UPA',{mode:'y'})],site:'n'}),b),P({sites:[S('n','UPA',{mode:'y'})],site:'n'}))})
test('mudanças em campos diferentes do mesmo local valem as duas',()=>{const s=(mode,copy)=>P({sites:[S('a','UPA',{mode,copy})]});assert.deepEqual(A.merge(s('C','t'),s('C','linha'),s('SOAP','t')).sites[0],S('a','UPA',{mode:'SOAP',copy:'linha'}))})
test('dois textos diferentes no mesmo modelo: ficam as duas versões',()=>{const t=x=>P({templates:[T('1','M',x)]});assert.deepEqual(A.merge(t('0'),t('aqui'),t('la')).templates.map(x=>x.name+':'+x.text),['M:aqui','M (2):la'])})
test('locais de mesmo nome e configuração diferente ficam os dois; iguais viram um',()=>{
 const r=A.merge(null,P({sites:[S('b','UPA',{mode:'SOAP'})],site:'b'}),P({sites:[S('a','UPA',{mode:'C'})]}));assert.deepEqual(nomes(r),['UPA','UPA (2)']);assert.equal(r.site,'b')
 assert.equal(A.merge(null,P({sites:[S('b','UPA',{mode:'C',archived:false})]}),P({sites:[S('a','UPA',{mode:'C',caps:'upper'})]})).sites.length,1)})
test('favoritos: soma as inclusões e respeita as remoções dos dois lados',()=>assert.deepEqual(A.merge(P({fav:[0,1,2]}),P({fav:[0,2,8]}),P({fav:[0,1,9]})).fav,[0,9,8]))
test('juntar de novo não muda nada (não cria cópias em série)',()=>{const b=P({sites:[S('a','UPA',{mode:'C'})]}),r=A.merge(null,P({sites:[S('b','UPA',{mode:'SOAP'})]}),b);assert.ok(A.same(A.merge(r,r,r),r));assert.ok(A.same(A.merge(b,r,r),r))})
test('sorteio de 3000 histórias: nada criado ou editado some, e nomes de locais são únicos',()=>{
 let x=7;const R=n=>(x=(x*1103515245+12345)&0x7fffffff)%n,mexe=(p,q)=>{p=A.clone(p);for(let i=0;i<1+R(3);i++){const o=R(4);if(o===0||!p.sites.length)p.sites.push(S(q+R(1e6),'N'+R(4),{mode:'m'+R(3)}));else if(o===1)p.sites.splice(R(p.sites.length),1);else if(o===2)p.sites[R(p.sites.length)].mode='e'+q+R(99);else p.sites[R(p.sites.length)].name='N'+R(4)+q}return p}
 for(let i=0;i<3000;i++){const b=mexe(mexe(P(),'b'),'b'),l=mexe(b,'l'),r=mexe(b,'r'),m=A.merge(b,l,r),ids=new Set(m.sites.map(s=>s.id)),modos=(p)=>p.sites.filter(s=>!b.sites.some(z=>z.id===s.id))
  assert.equal(new Set(nomes(m).map(n=>n.trim().toLowerCase())).size,m.sites.length,JSON.stringify(m.sites));for(const s of modos(r))assert.ok(ids.has(s.id));for(const s of modos(l))assert.ok(ids.has(s.id)||m.sites.some(z=>z.mode===s.mode),JSON.stringify({b,l,r,m}))}})
