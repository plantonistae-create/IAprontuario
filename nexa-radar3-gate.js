/* NEXA Radar 3.0 — activation gate, per-physician preference, capability seam and per-feature usage meter.
 * ONE source of truth: window.nexaRadar.enabled (controller). This module only coordinates the transport (realtime session / chunk fallback), the stored preference and the capability decision.
 * - Preference is stored per physician (localStorage key includes the account id) and never shared between accounts. Only the pre-consultation choice is remembered; turning the Radar off DURING a consultation applies to that consultation only.
 * - Capability seam (future NEXA Plus): `currentProf.capabilities.radar === false` disables the Radar. Absent = allowed (all authorised physicians may choose today). The frontend decision is advisory: the server must authorise the same capability
 *   (see supabase/proposals/s1111-capabilities.REVIEW-ONLY.sql); hiding UI is never the control.
 * - OFF never touches the main recording, the final transcript or the record structuring: only the Radar-exclusive realtime session, chunk fallback and remote analysis are stopped, and nothing re-enables them automatically.
 * - Meter: simulated per-feature counters (calls/sessions/chunks/seconds on) for the future cost centre. No money values, no estimates.
 */
(function(root){
 'use strict';
 const PREFIX='nexa_radar3_pref:v1:';
 const uid=u=>String(u!==undefined?u:(root.currentProf&&root.currentProf.id)||'');
 const store={get(k){try{return root.localStorage.getItem(k)}catch{return null}},set(k,v){try{root.localStorage.setItem(k,v)}catch{}}};
 function capability(name,user){
  const p=root.currentProf,caps=p&&p.capabilities;
  if(caps&&typeof caps==='object'&&caps[name]===false)return false;
  return true;   // today every physician authorised for clinical care may choose; the server enforces plan limits in the future
 }
 function preferenceFor(user){
  if(!capability('radar',user))return false;
  const id=uid(user);if(!id)return true;
  return store.get(PREFIX+id)!=='off';
 }
 function savePreference(on,user){const id=uid(user);if(!id)return false;store.set(PREFIX+id,on?'on':'off');return true}
 // ---- usage meter (simulated, per feature) ----
 const meterState={radar_remote_analysis:0,radar_media_session:0,radar_fallback_chunk:0,radar_on_ms:0,radar_off_ms:0,since:0,last:0,on:true};
 function tick(){const t=Date.now();if(meterState.last){meterState[meterState.on?'radar_on_ms':'radar_off_ms']+=t-meterState.last}meterState.last=t}
 function record(kind){if(kind in meterState&&typeof meterState[kind]==='number'&&!kind.endsWith('_ms'))meterState[kind]++}
 const meter={record,snapshot(){tick();return{...meterState}},reset(){Object.assign(meterState,{radar_remote_analysis:0,radar_media_session:0,radar_fallback_chunk:0,radar_on_ms:0,radar_off_ms:0,since:Date.now(),last:Date.now(),on:isOn()})}};
 function isOn(){const r=root.nexaRadar;return capability('radar')&&(r?r.enabled!==false:preferenceFor())}
 function transport(){return root.nexaRadarTransport||null}
 function emit(reason){root.dispatchEvent(new CustomEvent('nexa:radar-enabled',{detail:{enabled:isOn(),reason}}))}
 /** Applies the choice. opts.persist = true only for the pre-consultation choice. opts.mid = switch during a consultation. */
 function set(on,opts={}){
  on=!!on&&capability('radar');
  tick();meterState.on=on;
  if(opts.persist)savePreference(on);
  const r=root.nexaRadar;
  if(!on){
   r&&r.setEnabled&&r.setEnabled(false);          // timers, remote request (aborted) and contextual processing stop
   try{transport()&&transport().stop()}catch{}     // Radar-exclusive realtime session + chunk fallback only
  }else{
   r&&r.setEnabled&&r.setEnabled(true);
   if(opts.mid){try{transport()&&transport().start()}catch{}}   // explicit user action only; nothing re-enables automatically
  }
  document.body.dataset.nexaRadar3State=on?'on':'off';
  emit(opts.mid?'mid_consultation':'preference');
  return on;
 }
 // New consultation / account switch: the controller re-reads the preference of the CURRENT physician in reset(); mirror it into the UI.
 root.addEventListener('nexa:consultation-reset',()=>{meter.reset();document.body.dataset.nexaRadar3State=isOn()?'on':'off';emit('reset')});
 root.nexaRadarGate=Object.freeze({isOn,set,preferenceFor,savePreference,capability,meter,PREFIX});
 try{document.body&&(document.body.dataset.nexaRadar3State=preferenceFor()?'on':'off')}catch{}
})(window);
