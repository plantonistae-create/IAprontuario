const {readFileSync}=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const test=require('node:test')
const assert=require('node:assert/strict')

const source=readFileSync(path.join(__dirname,'../nexa-commercial-41.js'),'utf8')
const code=source.slice(source.indexOf('async function waitForState('),source.indexOf('const radarOn='))+
  source.slice(source.indexOf('let ending=false'),source.indexOf('function liveDecor('))

function harness({saveResult='salvo no servidor',empty=false,saveDelay=1200,resetDelay=1800,phaseDelay=800,cancelReset=false,audioDelay=1300,recording=false}={}){
 let now=0,nextTimer=0
 const timers=new Map(),calls=[],messages=[]
 const scope={owner:'doctor',visit:'encounter',reviewing:!recording,phase:recording?'rec':'post',recording}
 const state={textContent:'não salvo'},process={disabled:true,click(){calls.push('process');this.disabled=true}}
 const window=new EventTarget()
 const later=(fn,ms)=>{const id=++nextTimer;timers.set(id,{at:now+ms,fn});return id}
 const sleep=ms=>new Promise(resolve=>later(resolve,ms))
 const buttons={
  saveState:state,
  updateHistoryBtn:{click(){calls.push('save');if(empty)return;state.textContent='salvando…';if(saveResult)later(()=>{state.textContent=saveResult},saveDelay)}},
  resetBtn:{},
  nfTopEnd:{click(){calls.push('end');scope.recording=false;if(audioDelay!==null)later(()=>{process.disabled=false},audioDelay)}},
  processBtn:process
 }
 window.nexaRadarTransport={recording:()=>scope.recording}
 window.nexaAuditOutbox18919={async beforeReset(button){
  assert.equal(button,buttons.resetBtn)
  calls.push('reset');await sleep(resetDelay)
  if(cancelReset)return
  window.dispatchEvent(new Event('nexa:consultation-reset'))
  scope.visit='next-encounter';scope.reviewing=false
  later(()=>{scope.phase='pre'},phaseDelay)
 }}
 const ctx=vm.createContext({window,document:{body:{dataset:{}}},revision:0,
  account:()=>scope.owner,visit:()=>scope.visit,validScope:()=>true,reviewing:()=>scope.reviewing,phase:()=>scope.phase,
  byId:id=>buttons[id],navigate:page=>calls.push(page),toast:message=>messages.push(message),
  Date:{now:()=>now},setTimeout:later,clearTimeout:id=>timers.delete(id)})
 window.addEventListener('nexa:consultation-reset',()=>{ctx.revision++})
 vm.runInContext(code,ctx)
 async function advance(ms){
  const target=now+ms
  for(;;){
   const next=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0]
   if(!next)break
   const [id,timer]=next;now=timer.at;timers.delete(id);timer.fn()
   await new Promise(resolve=>setImmediate(resolve))
  }
  now=target
 }
 return {conclude:ctx.conclude,endAndProcess:ctx.endAndProcess,advance,calls,messages,scope,buttons}
}

test('concluir aguarda salvamento, reset nativo e retorno à fase inicial, uma única vez',async()=>{
 const h=harness({saveResult:'salvo localmente · envio pendente'})
 const task=h.conclude();await h.conclude()
 await h.advance(600);assert.deepEqual(h.calls,['save'])
 await h.advance(750);assert.deepEqual(h.calls,['save','reset'])
 await h.conclude();await h.advance(1950);assert.deepEqual(h.calls,['save','reset'])
 await h.advance(1000);await task
 await h.conclude()
 assert.deepEqual(h.calls,['save','reset','home']);assert.deepEqual(h.messages,[])
})

test('ficha sem conteúdo segue imediatamente para o reset nativo',async()=>{
 const h=harness({empty:true})
 const task=h.conclude();assert.deepEqual(h.calls,['save','reset'])
 await h.advance(5000);await task
 assert.deepEqual(h.calls,['save','reset','home']);assert.deepEqual(h.messages,[])
})

test('salvamento que requer revisão aguarda o término e delega a decisão ao reset nativo',async()=>{
 for(const cancelReset of [false,true]){
  const h=harness({saveResult:'salvamento requer revisão',cancelReset})
  const task=h.conclude();await h.advance(600);assert.deepEqual(h.calls,['save'])
  await h.advance(750);assert.deepEqual(h.calls,['save','reset'])
  await h.advance(5000);await task
  assert.deepEqual(h.calls,cancelReset?['save','reset']:['save','reset','home'])
  assert.equal(h.scope.reviewing,cancelReset)
 }
})

test('salvamento que não termina não prende o médico: a decisão vai ao reset nativo, que confere a cópia local',async()=>{
 const h=harness({saveResult:null})
 const task=h.conclude();await h.advance(19000);assert.deepEqual(h.calls,['save'])
 await h.advance(8000);await task;assert.deepEqual(h.calls,['save','reset','home'])
})

test('reset cancelado mantém a revisão aberta e permite nova tentativa',async()=>{
 const h=harness({cancelReset:true})
 const task=h.conclude();await h.advance(5000);await task
 assert.deepEqual(h.calls,['save','reset']);assert.match(h.messages[0],/Conclusão não confirmada/)
 const retry=h.conclude();await h.advance(5000);await retry
 assert.deepEqual(h.calls,['save','reset','save','reset'])
})

test('reset demorado alerta sem soltar o bloqueio enquanto o núcleo ainda encerra',async()=>{
 const h=harness({resetDelay:62000})
 const task=h.conclude();await h.advance(61500);await h.conclude()
 assert.deepEqual(h.calls,['save','reset']);assert.match(h.messages[0],/Encerramento ainda em andamento/)
 await h.advance(4000);await task
 assert.deepEqual(h.calls,['save','reset','home'])
})

test('reset confirmado sem retorno à fase inicial orienta o acesso ao Início',async()=>{
 const h=harness({phaseDelay:30000})
 const task=h.conclude();await h.advance(23500);await task
 assert.deepEqual(h.calls,['save','reset']);assert.match(h.messages[0],/Atendimento concluído/)
})

test('encerrar e transcrever aguarda disponibilidade real e ignora clique duplo',async()=>{
 const h=harness({recording:true})
 const task=h.endAndProcess();await h.endAndProcess()
 await h.advance(600);assert.deepEqual(h.calls,['end'])
 await h.advance(1000);await task;await h.endAndProcess()
 assert.deepEqual(h.calls,['end','process']);assert.deepEqual(h.messages,[])
})

test('áudio indisponível no limite não dispara processamento',async()=>{
 const h=harness({recording:true,audioDelay:null})
 const task=h.endAndProcess();await h.advance(20100);await task
 assert.deepEqual(h.calls,['end']);assert.match(h.messages[0],/Áudio ainda não disponível/)
})

test('mudança de atendimento durante espera impede ações tardias',async()=>{
 for(const action of ['conclude','endAndProcess']){
  const h=harness({recording:action==='endAndProcess'})
  const task=h[action]();h.scope.visit='different-encounter';await h.advance(2000);await task
  assert.deepEqual(h.calls,[action==='conclude'?'save':'end'])
 }
})
