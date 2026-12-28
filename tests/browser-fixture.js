// Os testes do Radar 3.3 validam a reserva; o teste do Radar guiado define true antes desta linha.
if(window.NEXA_RADAR_GUIADO_PADRAO===undefined)window.NEXA_RADAR_GUIADO_PADRAO=false;
// A cobertura de abertura tem teste próprio (nexa-conta-abertura); os demais começam a clicar antes de a tela terminar de montar.
if(window.NEXA_ABERTURA===undefined)window.NEXA_ABERTURA=false;
// Synthetic external services for browser regression. Never included by the production build.
(()=>{
 let session={access_token:'synthetic-token',user:{id:'aaaaaaaa-0000-4000-8000-0000000000a1',email:'qa@example.invalid',user_metadata:{display_name:'Médico QA'}}},authChange;
 /* opt-in (localStorage['sb-synthetic-auth-mode']='real'): the session follows the persisted token, so a real logout -> reload really shows the login gate (S10.3d) */
 try{if(localStorage.getItem('sb-synthetic-auth-mode')==='real'){const t=localStorage.getItem('sb-synthetic-auth-token');session=t?JSON.parse(t):null;}}catch{}
 const qa=window.__qa={requests:[],channels:[],clipboard:'',failRadar:false,denyCapabilities:false,processAuthFailures:0,processDelayMs:0,processFailureStatus:0,capabilities:{access_status:'active',clinical_access:true,is_admin:false,is_reviewer:false,display_name:'Médico QA'},auditDecisions:[],auditSubmissions:[],consultationRows:[],conductTemplates:[
  {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',content:'Oriento retorno imediato em caso de piora clínica.',created_at:'2026-09-29T01:00:00Z',updated_at:'2026-09-29T01:00:00Z'},
  {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',content:'Oriento hidratação oral e sinais de alarme.',created_at:'2026-09-29T01:00:00Z',updated_at:'2026-09-29T01:00:00Z'},
  {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',content:'Orientação sobre analgesia e reavaliação.',created_at:'2026-09-29T01:00:00Z',updated_at:'2026-09-29T01:00:00Z'}
]};
 qa.auditRows=[
  {id:'33333333-3333-4333-8333-333333333331',source_consultation_id:'44444444-4444-4444-8444-444444444441',status:'pending',priority:1,submitted_at:'2026-09-25T10:00:00Z',deidentified_fields:{queixa_principal:'CASO QA A',hda:'HISTÓRICO SINTÉTICO A',hipotese_diagnostica:'HIPÓTESE QA A',conduta:'CONDUTA QA A',cid:'J45'},deidentified_core_context:{case_mode:'upper',radar_learning:{chief_complaint:'CASO QA A',items:[{concept:'bp',state:'known_present',value:80}],answers:{bp:{documented:true}},covered:['PA'],missing:['saturação'],questions:['Teve síncope?'],alerts:['Hipotensão']},clinical_plan:{exams:[{name:'EXAME QA'}],prescription:{items:[{name:'PRESCRIÇÃO QA'}]}},destination:{recommended:'observacao',final:'internacao',status:'altered'},protocol_usage:[{protocol_id:'11111111-1111-4111-8111-111111111111',protocol_version_id:'22222222-2222-4222-8222-222222222222',version_no:3,title:'Condição QA'}],learning_layers:{original_ai:{fields:{hda:'ORIGINAL QA A',conduta:'CONDUTA ORIGINAL QA'},hypothesis:'IA QA A'},physician_final:{fields:{hda:'FINAL QA A',hipotese_diagnostica:'HIPÓTESE QA A',exames_sugeridos:'EXAME QA',prescricao:'PRESCRIÇÃO QA',conduta:'CONDUTA QA A'}},audit_corrected:null}}},
  {id:'33333333-3333-4333-8333-333333333332',source_consultation_id:'44444444-4444-4444-8444-444444444442',status:'pending',priority:0,submitted_at:'2026-09-25T11:00:00Z',deidentified_fields:{queixa_principal:'CASO QA B',hda:'HISTÓRICO SINTÉTICO B',hipotese_diagnostica:'HIPÓTESE QA B',conduta:'CONDUTA QA B'},deidentified_core_context:{case_mode:'upper',learning_layers:{original_ai:{fields:{hda:'ORIGINAL QA B'}},physician_final:{fields:{hda:'FINAL QA B'}},audit_corrected:null}}},
  {id:'33333333-3333-4333-8333-333333333333',source_consultation_id:'44444444-4444-4444-8444-444444444443',status:'pending',priority:0,submitted_at:'2026-09-25T12:00:00Z',deidentified_fields:{queixa_principal:'CASO QA C',hda:'HISTÓRICO SINTÉTICO C',hipotese_diagnostica:'HIPÓTESE QA C',conduta:'CONDUTA QA C'},deidentified_core_context:{case_mode:'upper',learning_layers:{original_ai:{fields:{hda:'ORIGINAL QA C'}},physician_final:{fields:{hda:'FINAL QA C'}},audit_corrected:null}}}
 ];

 // Synthetic Radar v4 RPCs, used only in browser regression tests.
 qa.radarReviews=[];
 const simulateRadarAuditV4=(name,args={})=>{
   if(name==='get_nexa_radar_reviews_v4')return {data:[...qa.radarReviews],error:null};
   if(name==='get_nexa_radar_readiness_v3'){
     const audited=qa.auditRows.filter(r=>['approved','corrected'].includes(r.status)).length;
     const reviewed=qa.radarReviews.filter(r=>r.review_state==='reviewed').length;
     return {data:{audited_total:audited,remaining_to_pilot:Math.max(0,30-audited),radar_reviewed:reviewed,radar_not_reviewed:audited-reviewed},error:null};
   }
   if(!['submit_nexa_audit_review_v4','save_nexa_radar_review_v4'].includes(name))return null;
   const id=String(args?.p_case_id||''),row=qa.auditRows.find(r=>r.id===id);
   if(!row)return {data:null,error:{message:'AUDIT_CASE_NOT_FOUND'}};
   if(qa.capabilities.access_status!=='active'||!(qa.capabilities.is_admin||qa.capabilities.is_reviewer))
     return {data:null,error:{message:'AUDIT_REVIEW_FORBIDDEN'}};
   const prior=qa.radarReviews.find(r=>r.audit_case_id===id),revision=Number(prior?.revision||0)+1;
   if(name==='save_nexa_radar_review_v4'){
     if(!['approved','corrected'].includes(row.status))return {data:null,error:{message:'CASE_NOT_AUDITED'}};
     if(Number(args.p_expected_revision||0)!==Number(prior?.revision||0))
       return {data:null,error:{message:'RADAR_REVIEW_VERSION_CONFLICT'}};
   }else{
     const decision=args.p_decision;
     if(row.status!=='pending')return {data:null,error:{message:'AUDIT_REVIEW_CONFLICT'}};
     if(!['approved','corrected','discarded'].includes(decision))return {data:null,error:{message:'INVALID_DECISION'}};
     if(decision==='discarded'&&!String(args.p_note||'').trim())return {data:null,error:{message:'DISCARD_REASON_REQUIRED'}};
     row.status=decision;row.reviewed_fields=decision==='corrected'?args.p_corrected_fields:decision==='approved'?row.deidentified_fields:null;
     row.review_note=args.p_note||null;row.reviewed_at=new Date().toISOString();
     qa.auditDecisions.push({case_id:id,decision,note:row.review_note,corrected_fields:args.p_corrected_fields||null});
   }
   if(prior)qa.radarReviews.splice(qa.radarReviews.indexOf(prior),1);
   if(row.status!=='discarded')qa.radarReviews.push({
     audit_case_id:id,review_state:args.p_radar_review_state||args.p_review_state||'not_reviewed',
     labels:args.p_radar_labels||args.p_labels||[],capture_meta:args.p_capture_meta||{},
     question_reviews:args.p_question_reviews||[],missing_questions:args.p_missing_questions||[],revision});
   return {data:revision,error:null};
 };
 const empty=()=>{const chain={then:resolve=>Promise.resolve({data:[],error:null}).then(resolve)};for(const k of ['select','eq','gte','order','limit','update','insert','delete','upsert','maybeSingle','single','in'])chain[k]=()=>chain;return chain;};
 const historyQuery=()=>{const s={filters:{},payload:null,op:'select'};const wait=async()=>{if(s.op!=='select'&&qa.beforeHistoryWrite)await qa.beforeHistoryWrite(s);if(qa.historyDelayMs>0&&s.op!=='select')await new Promise(r=>setTimeout(r,qa.historyDelayMs))};   /* V5.20: slow-network emulation for writes */const finish=single=>{if(s.op==='upsert'||s.op==='insert'){const row={...s.payload,updated_at:new Date().toISOString(),sync_version:Number(s.payload?.sync_version||0)+1};const i=qa.consultationRows.findIndex(x=>String(x.id)===String(row.id));if(i>=0)qa.consultationRows[i]={...qa.consultationRows[i],...row};else qa.consultationRows.unshift(row);return{data:single?row:[row],error:null}}if(s.op==='update'){(qa.historyWrites=qa.historyWrites||[]).push({filters:{...s.filters},body:JSON.stringify(s.payload)});const rows=qa.consultationRows.filter(r=>Object.entries(s.filters).every(([k,v])=>String(r[k])===String(v)));rows.forEach(r=>Object.assign(r,s.payload,{updated_at:new Date().toISOString()}));return{data:single?(rows[0]||null):rows,error:null}}if(s.op==='delete'){qa.consultationRows=qa.consultationRows.filter(r=>!Object.entries(s.filters).every(([k,v])=>String(r[k])===String(v)));return{data:[],error:null}}const rows=qa.consultationRows.filter(r=>Object.entries(s.filters).every(([k,v])=>String(r[k])===String(v)));return{data:single?(rows[0]||null):rows,error:null}};const chain={select(){return chain},eq(k,v){s.filters[k]=v;return chain},gte(){return chain},order(){return chain},in(){return chain},limit:async()=>{await wait();return finish(false)},upsert(v){s.payload=v;s.op='upsert';return chain},insert(v){s.payload=v;s.op='insert';return chain},update(v){s.payload=v;s.op='update';return chain},delete(){s.op='delete';return chain},maybeSingle:async()=>{await wait();return finish(true)},single:async()=>{await wait();return finish(true)},then(resolve){return wait().then(()=>finish(false)).then(resolve)}};return chain};
 const conductQuery=()=>{
  const state={op:'select',filters:{},payload:null};
  const matches=row=>Object.entries(state.filters).every(([k,v])=>row[k]===undefined||String(row[k])===String(v));
  const finish=()=>{
   if(state.op==='update'){
    const modified=qa.conductTemplates.filter(matches);
    modified.forEach(row=>Object.assign(row,state.payload));
    return{data:modified,error:null};
   }
   if(state.op==='delete'){
    const deleted=qa.conductTemplates.filter(matches);
    qa.conductTemplates=qa.conductTemplates.filter(row=>!matches(row));
    return{data:deleted,error:null};
   }
   return{data:[...qa.conductTemplates].filter(matches).sort((a,b)=>(a.sort_order??0)-(b.sort_order??0)),error:null};
  };
  const chain={
   select(){return chain},eq(k,v){state.filters[k]=v;return chain},order(){return chain},
   insert:async rows=>{
    const list=Array.isArray(rows)?rows:[rows];
    qa.conductTemplates.push(...list);
    return{data:list,error:null}
   },
   update(v){state.op='update';state.payload=v;return chain},
   delete(){state.op='delete';return chain},
   maybeSingle:async()=>{const x=finish();return{...x,data:x.data[0]||null}},
   then(resolve){return Promise.resolve(finish()).then(resolve)}
  };
  return chain;
 };

 window.supabase={createClient:(url,key)=>({supabaseUrl:url,supabaseKey:key,auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>session?{data:{user:session.user},error:null}:{data:{user:null},error:{message:'invalid session'}},refreshSession:async()=>session?{data:{session},error:null}:{data:{session:null},error:{message:'invalid refresh'}},onAuthStateChange:fn=>{authChange=fn;return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>{session=null;localStorage.removeItem('sb-synthetic-auth-token');authChange?.('SIGNED_OUT',null);return {error:null};},signInWithPassword:async({email})=>{const ids={'a@example.invalid':'aaaaaaaa-0000-4000-8000-0000000000a1','b@example.invalid':'bbbbbbbb-0000-4000-8000-0000000000b2'};session={access_token:'synthetic-token',user:{id:ids[email]||'cccccccc-0000-4000-8000-0000000000c3',email,user_metadata:{display_name:'Médico '+String(email).slice(0,1).toUpperCase()}}};persistSession();authChange?.('SIGNED_IN',session);return {data:{session,user:session.user},error:null};}},rpc:async (name,args)=>{(qa.rpcNames=qa.rpcNames||[]).push(String(name));if(/^nexa_transcricao_/.test(name))return window.__transcricao?window.__transcricao(name,args||{}):{data:null,error:{message:'function not found'}};if(/^nexa_prefs_/.test(name))return window.__contaPrefs?window.__contaPrefs(name,args||{}):{data:null,error:{message:'function not found'}};   /* conta simulada: só no teste nexa-conta-abertura */ if(name==='nexa_admin_preservation_summary')return{data:qa.capabilities.is_admin?(qa.adminPreservation||{audio:{},capture:{},eligibility_note:''}):{error:'ADMIN_REQUIRED'},error:null};   /* V5.25 */ if(qa.denyCapabilities)return{error:{message:'Unavailable'}};const syntheticAudit=simulateRadarAuditV4(name,args);if(syntheticAudit)return syntheticAudit;if(name==='reorder_conduct_templates'){const ids=args?.p_ids||[];if(ids.length!==qa.conductTemplates.length||new Set(ids).size!==ids.length)return{data:null,error:{message:'CONDUCT_ORDER_MUST_INCLUDE_ALL'}};const byId=new Map(qa.conductTemplates.map(item=>[item.id,item]));if(ids.some(id=>!byId.has(id)))return{data:null,error:{message:'INVALID_CONDUCT_ID'}};qa.conductTemplates=ids.map((id,i)=>({...byId.get(id),sort_order:i}));return{data:null,error:null}}return{data:name==='get_my_capabilities'?[{...qa.capabilities}]:[],error:null}},from:table=>table==='consultation_history'?historyQuery():table==='conduct_templates'?conductQuery():empty(),functions:{invoke:async(slug,{body}={})=>{const res=await fetch('https://synthetic.supabase.co/functions/v1/'+slug,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});const data=await res.json().catch(()=>null);return res.ok?{data,error:null}:{data:null,error:{message:data?.error||'Function error',context:{status:res.status}}}}}})};
 const persistSession=()=>localStorage.setItem('sb-synthetic-auth-token',JSON.stringify(session));persistSession();
 qa.switchUser=id=>{session={...session,user:{id,email:'qa@example.invalid'}};persistSession();authChange?.('SIGNED_IN',session);};
 qa.speak=(id,transcript,index=qa.channels.length-1)=>{const channel=qa.channels[index];channel.receive?.({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript})});};
 window.RTCPeerConnection=class {addTrack(track){qa.track=track;}createDataChannel(){const channel={close(){this.onclose?.();},send(){}};Object.defineProperty(channel,'onmessage',{set(fn){this.handler=fn;if(fn)this.receive=fn;},get(){return this.handler;}});qa.channels.push(channel);return this.channel=channel;}async createOffer(){return {sdp:'synthetic'};}async setLocalDescription(){}async setRemoteDescription(){this.channel.onopen?.();}close(){}};
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{qa.clipboard=text;}}});
 const nativeFetch=window.fetch.bind(window);window.fetch=async(input,init={})=>{
 const url=String(input?.url||input);if(url.includes('.supabase.co')){
  qa.requests.push({url,method:init.method,body:typeof init.body==='string'?init.body:null});
  if(url.includes('/rpc/get_my_capabilities'))return qa.denyCapabilities?Response.json({error:'Unavailable'},{status:503}):Response.json([{...qa.capabilities}]);
  const radarRpcNames=['submit_nexa_audit_review_v4','save_nexa_radar_review_v4','get_nexa_radar_reviews_v4','get_nexa_radar_readiness_v3'];
  const radarRpc=radarRpcNames.find(name=>url.includes('/rpc/'+name));
  if(radarRpc){const result=simulateRadarAuditV4(radarRpc,JSON.parse(init.body||'{}'));return result.error?Response.json({message:result.error.message},{status:409}):Response.json(result.data);}
  if(url.includes('/rpc/get_audit_queue_v2')||url.includes('/rpc/get_audit_queue'))return Response.json(qa.auditRows);
  if(url.includes('/rpc/get_audit_dashboard')){const c={pending:0,approved:0,corrected:0,discarded:0};qa.auditRows.forEach(r=>c[r.status]=(c[r.status]||0)+1);const completed=c.approved+c.corrected+c.discarded;return Response.json([{total_received:qa.auditRows.length,...c,completed,agreement_rate:(c.approved+c.corrected)?Math.round(100*c.approved/(c.approved+c.corrected)):0,documentation_quality:80}]);}
  if(url.includes('/rpc/nexa_admin_preservation_summary'))return Response.json(qa.capabilities.is_admin?(qa.adminPreservation||{audio:{},capture:{},eligibility_note:''}):{error:'ADMIN_REQUIRED'});   /* V5.25 */
  if(url.includes('/rpc/get_core_dataset_summary'))return Response.json([{total_cases:qa.auditRows.filter(r=>['approved','corrected'].includes(r.status)).length,approved_cases:qa.auditRows.filter(r=>r.status==='approved').length,corrected_cases:qa.auditRows.filter(r=>r.status==='corrected').length,documentation_ready_cases:qa.auditRows.filter(r=>['approved','corrected'].includes(r.status)).length,clinical_plan_ready_cases:0,radar_ready_cases:0,last_published_at:null}]);
  if(url.includes('/rpc/submit_audit_review')){const body=JSON.parse(init.body||'{}'),row=qa.auditRows.find(r=>r.id===body.case_id);if(!row)return Response.json({message:'AUDIT_CASE_NOT_FOUND'},{status:404});if(row.status!=='pending')return Response.json({message:'AUDIT_REVIEW_CONFLICT'},{status:409});if(body.decision==='discarded'&&!String(body.note||'').trim())return Response.json({message:'DISCARD_REASON_REQUIRED'},{status:400});row.status=body.decision;row.reviewed_fields=body.decision==='corrected'?body.corrected_fields:body.decision==='approved'?row.deidentified_fields:null;row.review_note=body.note||null;row.reviewed_at=new Date().toISOString();qa.auditDecisions.push({case_id:body.case_id,decision:body.decision,note:body.note||null,corrected_fields:body.corrected_fields||null});return Response.json(null);}
  if(url.includes('realtime-call'))return Response.json(init.body instanceof FormData?{text:'Cefaleia. Nega febre.'}:{sdp:'synthetic'});
  if(url.includes('realtime-radar'))return qa.failRadar?Response.json({error:'unavailable'},{status:503}):Response.json({items:[],observations:[]});
  if(url.includes('process-consultation')){{const HOSTED_ALLOW=['authorization','apikey','content-type','x-nexa-encounter-id','x-nexa-capture-transcript'],hn=init.headers instanceof Headers?[...init.headers.keys()]:Object.keys(init.headers||{});const names=hn.map(k=>k.toLowerCase());(qa.processCalls=qa.processCalls||[]).push({headers:names,captureHeader:names.includes('x-nexa-capture-transcript'),json:typeof init.body==='string'});if(names.some(n=>!HOSTED_ALLOW.includes(n)))throw new TypeError('Failed to fetch (CORS preflight: header not in hosted Access-Control-Allow-Headers)')}if(qa.processDelayMs>0)await new Promise(r=>setTimeout(r,qa.processDelayMs));if(qa.processAuthFailures>0){qa.processAuthFailures--;return Response.json({error:'Sessão inválida ou expirada.'},{status:401})}if(qa.processFailureStatus)return Response.json({error:'Falha sintética de estruturação.'},{status:qa.processFailureStatus});return Response.json({fields:{queixa_principal:'Cefaleia',hda:'Cefaleia desde hoje. A dor começou de repente. Nega febre. Sem demais queixas.',alergias:'Nega alergias.',comorbidades:'Nega comorbidades.',medicacoes:'Nega uso contínuo.',antecedentes:'Sem antecedentes informados.',exame_fisico:qa.syntheticExamOutput||'',hipotese_diagnostica:'Cefaleia a esclarecer — R51',conduta:'Reavaliar e orientar retorno.'},model:'synthetic',provider:'test',...(String((init.headers instanceof Headers?init.headers.get('x-nexa-capture-transcript'):(init.headers||{})['x-nexa-capture-transcript'])||'')==='1'?{transcript:'Paciente refere cefaleia desde hoje, início súbito, nega febre. (transcrição sintética)',transcript_source:'server_transcription'}:{})});}   /* mirrors the server: the final transcript is returned only on the explicit opt-in header */
  if(url.includes('submit-audit-case')){const payload=JSON.parse(init.body||'{}'),source=String(payload.source_consultation_id||'');if(qa.auditSubmissions.some(x=>x.source_consultation_id===source))return Response.json({error:'ALREADY_SUBMITTED'},{status:409});qa.auditSubmissions.push({source_consultation_id:source});return Response.json({ok:true,id:'audit-'+qa.auditSubmissions.length});}
  if(url.includes('clinical-assistant'))return Response.json({answer:'{"destination":"em_avaliacao","reason":"Dados insuficientes no caso sintético"}'});
  if(url.includes('cid10-catalog'))return Response.json({items:[{code:'A09',description:'Diarreia e gastroenterite de origem infecciosa presumível'},{code:'J06.9',description:'Infecção aguda das vias aéreas superiores não especificada'}]});
  if(url.includes('clinical-plan'))return Response.json({exames:[{nome:'Exame de teste',justificativa:'Caso sintético'}],prescricao:[{principio_ativo:'Medicamento QA sem uso clínico',apresentacao:'apresentação sintética',quantidade_total:'1 item de teste',via:'oral',manual_text:'Texto sintético para validar cópia, sem finalidade clínica.',sugerido:true}],orientacoes_alta:['Orientação de teste'],condutas:['Reavaliar o caso sintético.']});
  if(url.includes('protocol-library'))return Response.json({items:[{id:'11111111-1111-4111-8111-111111111111',title:'Condição QA',diagnosis_key:'condicao-qa',cid10:['J45'],match_terms:['condição qa','termo qa'],version:{id:'22222222-2222-4222-8222-222222222222',version_no:3,clinical_scope:'Contexto sintético QA.',source_label:'Fonte sintética QA',source_page:'1',prescription_text:'',prescription_items:[{principio_ativo:'ITEM QA',apresentacao:'FORMATO QA',quantidade_total:'QTD QA',via:'outra',manual_text:'INSTRUÇÃO SINTÉTICA QA',categoria:'QA',sugerido:true}],guidance_text:'Orientação sintética QA.',criteria_text:'Critério sintético QA.',contraindications_text:'Texto sintético QA.',required_data_text:'Dados sintéticos QA.',published_at:'2026-09-25T00:00:00Z'}}],total:1});
  return Response.json([]);
 }return nativeFetch(input,init);
 };
})();
