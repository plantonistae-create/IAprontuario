// Isolated contract for a future frozen Core Lab delivery. No clinical engine,
// provider or new database fields. Not imported by the operational runtime.
export const handoffVersion='nexa-operational-handoff-v1';
export function projectHistory(documentation){
 const legacy=documentation?.antecedentes;
 const hmp=documentation?.hmp;
 if(legacy!=null&&typeof legacy!=='string'||hmp!=null&&typeof hmp!=='string')
  throw Error('HMP_TYPE');
 if(legacy!=null&&hmp!=null&&legacy!==hmp)throw Error('HMP_CONFLICT');
 return {antecedentes:legacy??hmp??''};
}
export function elapsedCalendarDays(reference,event){
 const day=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const timestamp=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value?timestamp:null;
 };
 const r=day(reference),e=day(event);
 if(r===null||e===null||r<e)return {precision:'unknown',days:null,literal:event??null};
 return {precision:'exact_calendar_days',days:(r-e)/86400000,literal:event,reference};
}
