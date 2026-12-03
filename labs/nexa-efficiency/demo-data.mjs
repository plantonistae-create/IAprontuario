// Financial-only fixtures. The labels are fictitious examples of the physician directory.
import { campoGrandeDay } from '../../nexa-efficiency-report.mjs';

export const demoPhysicians = [
  { id: 'aaaaaaaa-0000-4000-8000-000000000011', name: 'Peri · simulação' },
  { id: 'aaaaaaaa-0000-4000-8000-000000000022', name: 'Éder · simulação' },
];
const stamp = shift => campoGrandeDay(new Date(Date.now() + shift * 86_400_000));
const uuid = (group, n) => group + '-0000-4000-8000-' + String(n).padStart(12, '0');
const names = [
  ['realtime.transcription','gpt-4o-transcribe',310_000_000],
  ['final.transcription','whisper-1',140_000_000],
  ['clinical.documentation','gpt-4.1-mini',32_000_000],
  ['realtime.radar','gpt-4.1-mini',18_000_000],
  ['clinical.assistance','gpt-4.1-mini',6_000_000],
];

export function demoFinanceData() {
  let sequence = 0;
  const today = stamp(0);
  const backwards = days => stamp(-days);
  const events = Array.from({ length: 16 }, (_, i) => {
    const physician = demoPhysicians[i % 2];
    const encounter_id = uuid('bbaaaaaa', i + 1);
    const [day, hour] = [backwards(i % 8), String(14 + i % 5).padStart(2,'0')];
    const duration = (6 + i % 9) * 60_000;
    return names.map(([feature,model,nano], j) => ({
      event_id: uuid('cbaaaaaa', ++sequence), doctor_id: physician.id, encounter_id,
      occurred_at: day + 'T' + hour + ':' + String(j).padStart(2,'0') + ':00Z',
      provider:'openai', feature, model, usage_source:'provider', status:i===15&&j===4?'error':'success',
      audio_ms:j<2?duration:null, input_tokens:j>=2?450+i*17:null, output_tokens:j>=2?190+i*7:null,
      cached_tokens:j>=2?100:null, price_version:'synthetic-demo-v1',
      estimated_nusd:Math.floor(nano*(0.72+(i%9)*0.09)), billable_requests:1,
      attempt_kind:i===2&&j===2?'reprocess':'initial',
    }));
  }).flat();
  events.push({
    event_id: uuid('cbaaaaaa',++sequence), doctor_id:demoPhysicians[0].id, encounter_id:null,
    provider:'openai', feature:'realtime.transcription', model:'gpt-4o-transcribe',
    occurred_at:today+'T04:00:00Z', audio_ms:null, input_tokens:null, output_tokens:null, cached_tokens:null,
    billable_requests:null, price_version:null, estimated_nusd:null, usage_source:'unreported',status:'unknown',attempt_kind:'unknown',
  });
  return {
    events, doctors: demoPhysicians, budget: { revision: 2, weekly_nusd: 10e9, monthly_nusd: 40e9, history: [
      { revision:2, changed_at:backwards(8)+'T11:00:00Z', weekly_nusd:10e9, monthly_nusd:40e9 },
      { revision:1, changed_at:backwards(20)+'T11:00:00Z', weekly_nusd:10e9, monthly_nusd:null },
    ] },
    fx:{ as_of:backwards(1), brl_per_usd:5.42, source:'Cotação fictícia de demonstração' },
    reconciliations:[{provider:'openai',start:backwards(2),end:backwards(1),billed_nusd:720e6,source:'provider_invoice',
      verified_at:today+'T04:00:00Z',receipt_sha256:'1'.repeat(64)}],
    optimization_markers:[],
    coverage:{complete:true,start:backwards(365),end:today,all_provider_paths:false,source:'synthetic_fixture',currency:'USD'},
  };
}
