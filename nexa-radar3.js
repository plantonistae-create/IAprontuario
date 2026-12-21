/* NEXA Radar 3.2 — Smart Clinical Workspace (consultive only: NEVER writes to the clinical record). Based on 3.1.
 * NEXA Radar 3.0 — Clinical Fast Flow. ONE consolidated presentation layer over the existing clinical contracts (window.nexaRadar: state, respond, undoLast, reviewAlert, setEnabled).
 * It does NOT own clinical state and does NOT interpret transcripts: every channel (live transcript, quick answers, typed fields, corrections) already feeds the single controller state, which this module only renders.
 * Areas: A header (status, coverage, switch) · B alerts · C three essentials · D focused question · E next items + clarified + closing summary.
 * Never changes the focus while the physician is typing; never writes to the clinical note by itself; NSA / Não sabe are never negations. */
(function(root){
 'use strict';
 const doc=root.document,$=id=>doc.getElementById(id);
 const ESS=[['allergies','Alergias'],['comorbidities','Comorbidades'],['medicines','Medicamentos de uso contínuo']];
 const ESS_IDS=new Set(ESS.map(e=>e[0]));
 const PR={critical:0,high:1,moderate:2,low:3};
 const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const api=()=>root.nexaRadar,gate=()=>root.nexaRadarGate;
 let pinned=[],essOpen=null,trOpen=false,focusId=null,manual=false,shown=[],seenConf=new Set(),skipped=new Map(),lastTrAt=0,trLen=0,scope='',lastHtml={},tempMode=false,openAlert=null,undoable=false;
 // ---------------------------------------------------------------- style
 const CSS=`
 #nexaR3{--r3-bg:var(--nexa-surface,#fff);--r3-bg2:var(--nexa-surface-2,#f8fbfd);--r3-ink:var(--nexa-text,#102333);--r3-mute:var(--nexa-muted,#667785);--r3-line:var(--nexa-line,#dbe4ea);--r3-brand:var(--nexa-brand,#087ca7);--r3-brand2:var(--nexa-brand-2,#05a6c7);--r3-ok:var(--nexa-ok,#1b9a68);--r3-warn:var(--nexa-warn,#d98a12);--r3-danger:var(--nexa-danger,#df3d43);
  display:flex;flex-direction:column;gap:10px;color:var(--r3-ink);font-size:14px;line-height:1.35}
 #nexaR3 *{box-sizing:border-box}
 #nexaR3 button{font:inherit;cursor:pointer;border:1px solid var(--r3-line);background:var(--r3-bg);color:var(--r3-ink);border-radius:10px;min-height:44px;padding:0 14px;font-weight:700}
 #nexaR3 button:focus-visible,#nexaR3 input:focus-visible,#nexaR3 textarea:focus-visible{outline:3px solid color-mix(in srgb,var(--r3-brand) 45%,transparent);outline-offset:1px}
 #nexaR3 input,#nexaR3 textarea{width:100%;border:1px solid var(--r3-line);border-radius:10px;background:var(--r3-bg2);color:var(--r3-ink);padding:10px 12px;min-height:44px;font:inherit}
 .r3-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 .r3-title{font-weight:900;letter-spacing:.02em;font-size:15px}
 .r3-chip{font-size:11px;font-weight:800;padding:4px 9px;border-radius:99px;border:1px solid var(--r3-line);color:var(--r3-mute);background:var(--r3-bg2)}
 .r3-chip[data-s="active"]{color:var(--r3-ok);border-color:color-mix(in srgb,var(--r3-ok) 40%,var(--r3-line))}
 .r3-chip[data-s="paused"],.r3-chip[data-s="unavailable"]{color:var(--r3-warn);border-color:color-mix(in srgb,var(--r3-warn) 45%,var(--r3-line))}
 .r3-switch{margin-left:auto;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;font-weight:800;font-size:12px;color:var(--r3-mute);background:none!important;border:0!important}
 .r3-switch i{width:42px;height:24px;border-radius:99px;background:var(--r3-line);position:relative;transition:.15s;flex:none}
 .r3-switch i:after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:.15s;box-shadow:0 1px 3px rgba(0,0,0,.25)}
 .r3-switch[aria-checked="true"] i{background:var(--r3-brand)}.r3-switch[aria-checked="true"] i:after{left:21px}
 .r3-cov{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--r3-mute);font-weight:700}
 .r3-bar{flex:1;height:6px;border-radius:99px;background:var(--r3-line);overflow:hidden}.r3-bar b{display:block;height:100%;background:linear-gradient(90deg,var(--r3-brand),var(--r3-brand2));transition:width .25s}
 .r3-alerts{display:flex;flex-direction:column;gap:8px}
 .r3-alert{border:1px solid color-mix(in srgb,var(--r3-danger) 45%,var(--r3-line));background:color-mix(in srgb,var(--r3-danger) 7%,var(--r3-bg));border-radius:12px;padding:10px 12px;display:grid;gap:4px}
 .r3-alert[data-priority="attention"]{border-color:color-mix(in srgb,var(--r3-warn) 50%,var(--r3-line));background:color-mix(in srgb,var(--r3-warn) 8%,var(--r3-bg))}
 .r3-alert strong{font-size:14px}.r3-alert q{color:var(--r3-mute);font-size:12px;quotes:"“" "”"}.r3-alert .r3-need{font-size:11px;font-weight:800;color:var(--r3-danger)}
 .r3-alert[data-priority="attention"] .r3-need{color:var(--r3-warn)}
 .r3-alert .r3-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 .r3-alert button{min-height:40px;font-size:12.5px}
 .r3-reviewed{font-size:12px;color:var(--r3-mute)}.r3-reviewed summary{cursor:pointer;min-height:32px;display:flex;align-items:center}
 .r3-ess{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
 .r3-ess button{display:grid;gap:2px;text-align:left;padding:8px 10px;min-height:56px;border-radius:12px}
 .r3-ess small{font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.04em}
 .r3-ess span{font-size:12.5px}
 .r3-ess [data-st="pending"] small{color:var(--r3-warn)}.r3-ess [data-st="informed"] small,.r3-ess [data-st="denied"] small{color:var(--r3-ok)}.r3-ess [data-st="unknown"] small{color:var(--r3-mute)}.r3-ess [data-st="confirm"] small{color:var(--r3-warn)}
 .r3-ess [data-st="pending"],.r3-ess [data-st="confirm"]{border-color:color-mix(in srgb,var(--r3-warn) 50%,var(--r3-line))}
 .r3-ess [aria-current="true"]{box-shadow:0 0 0 2px var(--r3-brand)}
 #nexaR3 #r3EssEdit:empty{display:none!important;margin:0;padding:0;border:0;min-height:0}#nexaR3 #r3EssEdit{margin-top:8px}
 .r3-focus{border:1px solid color-mix(in srgb,var(--r3-brand) 35%,var(--r3-line));background:var(--r3-bg);border-radius:14px;padding:14px;display:grid;gap:10px;box-shadow:0 6px 18px color-mix(in srgb,var(--r3-brand) 8%,transparent)}
 .r3-tag{font-size:11px;font-weight:900;letter-spacing:.05em;text-transform:uppercase;color:var(--r3-brand)}
 .r3-tag[data-p="critical"]{color:var(--r3-danger)}.r3-tag[data-confirm="1"]{color:var(--r3-warn)}
 .r3-q{font-size:21px;font-weight:900;letter-spacing:-.01em;line-height:1.2}
 .r3-quote{font-size:13px;color:var(--r3-mute);border-left:3px solid var(--r3-warn);padding:2px 0 2px 10px}.r3-quote b{display:block;font-size:11px;color:var(--r3-warn);text-transform:uppercase;letter-spacing:.04em}
 .r3-big{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.r3-big.two{grid-template-columns:repeat(2,minmax(0,1fr))}
 .r3-big button{min-height:56px;font-size:16px;letter-spacing:.02em}
 .r3-big [data-r3="yes"]{border-color:color-mix(in srgb,var(--r3-brand) 55%,var(--r3-line))}
 .r3-note{font-size:11px;color:var(--r3-mute);margin-top:4px}
 .r3-temp{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end}.r3-temp label{font-size:12px;font-weight:800;color:var(--r3-mute);display:block;margin-bottom:4px}
 .r3-sec{display:flex;gap:8px;flex-wrap:wrap}.r3-sec button{min-height:44px;font-size:13px;color:var(--r3-mute)}
 .r3-primary{background:var(--r3-brand)!important;border-color:var(--r3-brand)!important;color:#fff!important}
 .r3-msg{font-size:12px;color:var(--r3-mute);min-height:16px}
 .r3-next{display:grid;gap:6px}.r3-next h4,.r3-clar h4{margin:0;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--r3-mute)}
 .r3-next button{display:flex;justify-content:space-between;gap:8px;text-align:left;font-weight:700;font-size:13px;min-height:44px}
 .r3-next em{font-style:normal;font-size:10.5px;font-weight:800;color:var(--r3-mute);white-space:nowrap}.r3-next em[data-p="critical"]{color:var(--r3-danger)}
 .r3-clar{font-size:12.5px;color:var(--r3-mute)}.r3-clar summary{cursor:pointer;min-height:36px;display:flex;align-items:center;font-weight:800;color:var(--r3-ink)}
 .r3-clar ul{margin:4px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px}.r3-clar li{border:1px solid var(--r3-line);border-radius:99px;padding:3px 10px;background:var(--r3-bg2)}
 .r3-close{border:1px solid var(--r3-line);border-radius:12px;padding:10px 12px;background:var(--r3-bg2);display:grid;gap:4px;font-size:13px}.r3-close strong{font-size:14px}
 .r3-off{border:1px dashed var(--r3-line);border-radius:14px;padding:16px;text-align:center;color:var(--r3-mute);display:grid;gap:10px}
 .r3-off button{justify-self:center}
 .r3-empty{border:1px dashed var(--r3-line);border-radius:14px;padding:16px;color:var(--r3-mute);text-align:center;font-size:13px}
 .r3-toggle-pre{display:flex;align-items:center;gap:10px;width:min(760px,100%);margin:0 0 12px;padding:9px 12px;border:1px solid var(--nexa-line,#dbe4ea);border-radius:12px;background:var(--nexa-surface,#fff)}
 .r3-toggle-pre span{display:flex;flex-direction:column;gap:1px;min-width:0;font-size:11px}.r3-toggle-pre small{font-size:10px;color:var(--nexa-muted,#667785)}
 .r3-toggle-pre .r3-seg{flex-direction:row;margin-left:auto}.r3-toggle-pre{margin-left:auto!important;margin-right:auto!important}
 .r3-tr{display:grid;gap:6px}.r3-tr h4{margin:0;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--nexa-muted,#667785)}
 .r3-tr-box{max-height:230px;overflow:auto;font-size:13px;line-height:1.5;border:1px solid var(--nexa-line,#dbe4ea);border-radius:12px;padding:10px 12px;background:var(--nexa-surface-2,#f8fbfd);color:var(--nexa-text,#102333);white-space:pre-wrap}
 .r3-tr-box:empty:before{content:"A transcrição aparece aqui durante a consulta.";color:var(--nexa-muted,#667785)}
 /* the previous Radar UI keeps running internally but is not displayed */
 body[data-nexa-radar3="1"] #realtimeRadarCard>:not(#nexaR3){display:none!important}
 body[data-nexa-radar3="1"] #realtimeRadarCard{padding:14px!important;background:transparent!important;border:0!important;box-shadow:none!important}
 body[data-nexa-radar3="1"] .nexa-radar-mobile-dock,body[data-nexa-radar3="1"] #nexaRadarStableDock{display:none!important}
 /* ===== Radar 3.2 workspace ===== */
 .r3-link{min-height:36px!important;font-size:12px;color:var(--r3-brand)!important;border:0!important;background:none!important;padding:0 6px!important;text-decoration:underline}
 .r3-note{font-size:11px;color:var(--r3-warn);font-weight:700;flex:1 1 100%}
 .r3-ind{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--r3-mute)}.r3-ind b{color:var(--r3-ink);font-weight:800;margin-right:4px}.r3-ind [data-w="1"] b{color:var(--r3-danger)}
 .r3-chip[data-s="waiting"],.r3-chip[data-s="connecting"]{color:var(--r3-warn)}.r3-chip[data-s="idle"],.r3-chip[data-s="ended"]{color:var(--r3-mute)}
 .r3-main{display:grid;grid-template-columns:minmax(0,65fr) minmax(0,35fr);gap:10px;align-items:start}.r3-main:has(.r3-exam-box:empty){grid-template-columns:minmax(0,1fr)}
 .r3-focus{display:grid;gap:10px;border:0!important;background:none!important;padding:0!important;box-shadow:none!important}
 .r3-card{border:1px solid color-mix(in srgb,var(--r3-brand) 30%,var(--r3-line));background:var(--r3-bg);border-radius:14px;padding:9px 12px;display:grid;gap:5px}
 .r3-card[data-idx="0"]{box-shadow:0 6px 18px color-mix(in srgb,var(--r3-brand) 9%,transparent);border-color:color-mix(in srgb,var(--r3-brand) 45%,var(--r3-line))}
 .r3-card:not([data-idx="0"]) .r3-q{font-size:16px}
 .r3-big.four{grid-template-columns:repeat(4,minmax(0,1fr))}.r3-big.four button{font-size:13.5px;padding:0 6px}
 .r3-exam-box{border:1px solid var(--r3-line);background:var(--r3-bg2);border-radius:14px;padding:10px 12px;display:grid;gap:8px}.r3-exam-box:empty{display:none}
 .r3-exam-box h4,.r3-sec2 h4{margin:0;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--r3-mute)}
 .r3-hint{margin:0;font-size:11px;color:var(--r3-mute)}
 .r3-exam{display:grid;gap:6px;padding-top:6px;border-top:1px solid var(--r3-line)}.r3-exam>span{font-size:13px;font-weight:800}
 .r3-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.r3-3 button{min-height:44px;font-size:12px;padding:0 4px}
 .r3-row2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px}
 .r3-sec2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:start}.r3-sec2:not(:has(*:not(:empty))){display:none}
 .r3-pend{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12.5px;color:var(--r3-mute);font-weight:700}.r3-pend [data-w="1"]{color:var(--r3-danger)}
 .r3-pendbox{display:grid;gap:6px}.r3-pendbox h4{margin:0}.r3-pendbox button{display:flex;justify-content:space-between;gap:8px;text-align:left;font-size:12.5px;min-height:40px}.r3-pendbox em{font-style:normal;font-size:10.5px;color:var(--r3-mute)}
 .r3-card .r3-big button{min-height:44px}.r3-card .r3-msg:empty{display:none}
 .r3-clar ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}
 .r3-clar li{border-radius:9px;overflow-wrap:anywhere}
 .r3-sec2:has(> #r3Clar:not(:empty)){grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
 #r3Clar{grid-column:1 / -1;grid-row:2}
 .r3-related{margin:0;padding-left:18px;font-size:12px;overflow-wrap:anywhere}
 .r3-reviewed-state{font-weight:700;color:var(--r3-mute)}
 .r3-clar li small{margin-left:6px;opacity:.7;font-size:10px;text-transform:uppercase}
 .r3-trp{border:1px solid var(--r3-line);border-radius:12px;padding:10px 12px;background:var(--r3-bg2);display:grid;gap:6px}.r3-trp h4{margin:0;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--r3-mute)}
 .r3-trp[hidden]{display:none}
 /* initial screen + operational bar: one consent, one start action, one timer/pause/finish bar (the existing top bar) */
 body[data-nexa-radar3="1"] #nfConsent,body[data-nexa-radar3="1"] #nfRecHead .nf-rec-title~*,body[data-nexa-radar3="1"] #nexaRecordingKicker{display:none!important}
 body[data-nexa-radar3="1"] #nfRecHead{min-height:0!important;padding:0!important;height:0!important;border:0!important;overflow:hidden}
 /* pre-consultation ("Nova consulta"): big round mic + label, consent, Radar ON/OFF, quick access. No timer / pause / finish / pendency indicators until recording starts. */
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfPause,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfFinish,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfProcess,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfClear,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecBody #status,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecBody #timer,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecBody .wave-wrap,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecBody #nfRecMeta,body[data-r3-phase="pre"][data-nexa-radar3="1"] .nf-score,body[data-r3-phase="pre"][data-nexa-radar3="1"] .nf-top-metric,body[data-r3-phase="pre"][data-nexa-radar3="1"] .nf-timer,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfTopEnd,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfTopProcess,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfTopClear,body[data-r3-phase="pre"][data-nexa-radar3="1"] .nexa-desktop-session-actions,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaDesktopRecording,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaFlowLive .nf-protected,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecHead,body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-section-head p{display:none!important}body[data-r3-phase="rec"][data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-section-head p{display:none!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaUnifiedFlow,body[data-r3-phase="rec"][data-nexa-radar3="1"] #nexaUnifiedFlow{padding-top:12px!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-section-head{margin:0 0 8px!important;min-height:0!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecMain{min-height:0!important;height:auto!important;padding:0!important;gap:0!important;display:flex!important;flex-direction:column;align-items:center}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecBody{display:flex!important;flex-direction:column;align-items:center;padding:6px 0 0!important;min-height:0!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #recBtn{display:grid!important;width:112px!important;height:112px!important;min-width:112px!important;margin:0 auto 4px!important;box-shadow:0 10px 30px color-mix(in srgb,var(--accent,#0b9d8a) 35%,transparent)}body[data-r3-phase="pre"][data-nexa-radar3="1"] #recBtn svg{width:46px!important;height:46px!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfRecActions{display:flex!important;justify-content:center;margin:0 0 8px}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfStart{background:none!important;border:0!important;box-shadow:none!important;min-height:36px;width:auto!important;font-size:0!important;color:var(--accent,#0b9d8a)}body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfStart:after{content:"Iniciar gravação";font-size:17px;font-weight:800}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaFlowLive .rec-zone{padding:14px 16px!important;min-height:0!important;border:0!important;box-shadow:none!important;background:none!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body{gap:8px!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaUnifiedConsent{max-width:720px;margin:0 auto 8px!important;width:100%}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuick{margin-top:8px!important;border:0!important;background:none!important;padding:0!important}body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuickGrid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important}body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuickGrid button{min-height:64px!important;height:auto!important;padding:8px!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #realtimeRadarCard{display:none!important}
 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaMobileHeader ~ div:has(>div>#nmRadarValue),body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaMobileHeader ~ div:has(>div>#nmPendingValue),body[data-r3-phase="pre"][data-nexa-radar3="1"] :is(div):has(>#nmRadarValue),body[data-r3-phase="pre"][data-nexa-radar3="1"] :is(div):has(>#nmPendingValue),body[data-r3-phase="pre"][data-nexa-radar3="1"] :is(div):has(>#nmAlertValue){display:none!important}
 @media(max-width:700px){.r3-toggle-pre{flex-direction:column;align-items:stretch!important}.r3-toggle-pre .r3-seg{margin:0;width:100%}.r3-seg button{flex:1;min-width:0}.r3-toggle-pre>span:first-child{width:100%!important}.r3-toggle-pre>span:first-child strong{display:block!important;height:auto}}
 body[data-r3-phase="pre"][data-nexa-radar3="1"]{--nm-header:56px}body[data-r3-phase="pre"][data-nexa-radar3="1"] #nexaMobileHeader{height:56px!important}body[data-r3-phase="pre"][data-nexa-radar3="1"] .nm-metrics{display:none!important}
 @media(max-width:820px){body[data-r3-phase="pre"][data-nexa-radar3="1"] #mainApp>main{padding-top:64px!important}}
 html.nexa-mobile-v1867 body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuick{display:block!important}
 @media(max-width:700px){body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuickGrid{grid-template-columns:repeat(2,minmax(0,1fr))!important}body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuickGrid button{min-height:52px!important}body[data-r3-phase="pre"][data-nexa-radar3="1"] #nfQuick h3{margin:0 0 6px!important}}
 /* mobile: during the consultation the single operational bar (timer, pause, finish) sits under the header */
 @media(max-width:820px){body[data-r3-phase="rec"][data-nexa-radar3="1"] #nfTop{display:flex!important;position:fixed;left:0;right:0;top:var(--r3-hdr,116px);z-index:17900;height:48px;padding:0 10px;gap:8px;align-items:center;justify-content:space-between;background:var(--nexa-surface,#fff);border-bottom:1px solid var(--nexa-line,#dbe4ea)}
  body[data-r3-phase="rec"][data-nexa-radar3="1"] #nfTop>*{display:none!important}body[data-r3-phase="rec"][data-nexa-radar3="1"] #nfTop>.nf-timer,body[data-r3-phase="rec"][data-nexa-radar3="1"] #nfTop>#nfTopEnd{display:flex!important;align-items:center;gap:10px}body[data-r3-phase="rec"][data-nexa-radar3="1"] #nfTop .nf-timer strong{font-size:20px}body[data-r3-phase="rec"][data-nexa-radar3="1"] #nfTop .nf-top-btn{min-height:36px;height:36px;font-size:12px}
  body[data-r3-phase="rec"][data-nexa-radar3="1"] #mainApp>main{padding-top:calc(var(--r3-hdr,116px) + 56px)!important}}
 /* Radar ON/OFF segmented control: the active side is filled */
 .r3-seg{display:inline-flex;border:1.5px solid var(--nexa-brand,#087ca7);border-radius:12px;overflow:hidden;flex:none}
 .r3-seg button{min-height:44px;min-width:104px;padding:0 14px;border:0!important;border-radius:0!important;font-weight:800;font-size:13px;background:transparent!important;color:var(--nexa-muted,#667785);cursor:pointer}
 .r3-seg button[aria-checked="true"]{background:var(--nexa-brand,#087ca7)!important;color:#fff!important}
 .r3-seg button[data-r3pre="off"][aria-checked="true"]{background:#5b6472!important}
 .r3-seg button[aria-checked="true"]:before{content:"✓ "}
 .r3-seg button:disabled{opacity:.5}
 body[data-r3-phase="rec"][data-nexa-radar3="1"] #nexaFlowLive .rec-zone,body[data-nexa-radar3="1"]:not([data-r3-phase="post"]) #nexaFlowLive .field.suggestions{display:none!important}
 .r3-toggle-pre{width:100%!important}
 body[data-r3-phase="post"][data-nexa-radar3="1"] #nfRecBody,body[data-r3-phase="post"][data-nexa-radar3="1"] #nfStart,body[data-r3-phase="post"][data-nexa-radar3="1"] #nfPause,body[data-r3-phase="post"][data-nexa-radar3="1"] #nexaUnifiedConsent,body[data-r3-phase="post"][data-nexa-radar3="1"] #r3PreToggle{display:none!important}
 body[data-nexa-radar3="1"] #r3Transcript{display:none!important}
 body[data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body{display:flex!important;flex-direction:column;gap:12px}
 body[data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body>#realtimeRadarCard{width:100%;position:static}
 @media(min-width:1100px){
  body[data-nexa-radar3="1"] #nexaFlowLive .rec-zone{max-width:760px}
 }
 @media(max-width:1099px){
  body[data-nexa-radar3="1"] #realtimeRadarCard{padding:8px 0!important;scroll-margin-bottom:110px}
  #nexaR3{padding-bottom:calc(92px + env(safe-area-inset-bottom))}
  .r3-main,.r3-sec2,.r3-sec2:has(> #r3Clar:not(:empty)){grid-template-columns:minmax(0,1fr)}
  #r3Clar{grid-row:auto}
  .r3-q{font-size:19px}.r3-ess small{font-size:9.5px}.r3-ess span{font-size:11.5px}
  .r3-big.four{grid-template-columns:repeat(2,minmax(0,1fr))}
 }
 @media(max-width:420px){.r3-ess{gap:6px}.r3-ess button{padding:7px 8px}}
 `;
 function style(){if($('nexaR3Style'))return;const s=doc.createElement('style');s.id='nexaR3Style';s.textContent=CSS;doc.head.appendChild(s)}
 // ---------------------------------------------------------------- derivation (read only)
 const labelOf=c=>{try{return root.NexaRadarEngine?.concepts?.[c]?.label||''}catch{return''}};
 function conceptLabel(item){return item.label||labelOf(item.concept)||item.question||item.concept}
 function ledgerOf(id){return (api()?.state?.ledger||{})[id]||null}
 function essentialState(concept){
  const st=api().state,conf=(st.confirm||[]).find(i=>i.concept===concept),led=ledgerOf(concept),clar=(st.clarified||[]).find(c=>c.id===concept);
  if(conf)return{k:'confirm',t:'A confirmar'};
  if(led){
   if(led.action==='does_not_know'||/n[aã]o sabe/i.test(String(led.value||'')))return{k:'unknown',t:'Não sabe'};
   if(led.action==='answer')return/^n[aã]o\b/i.test(String(led.value||'').trim())&&!/n[aã]o sabe/i.test(String(led.value||''))?{k:'denied',t:'Negado'}:{k:'informed',t:'Informado'};
  }
  if(clar)return clar.state==='known_absent'?{k:'denied',t:'Negado'}:{k:'informed',t:'Informado'};
  return{k:'pending',t:'Pendente'};
 }
 const isExam=i=>i.response?.kind==='exam';
 const ekey=i=>String(i.evidenceKey||'');
 function openItems(){
  const st=api().state;return (st.items||[]).filter(i=>{
   const r=ledgerOf(i.id);if(r&&i.status!=='confirm'&&ESS_IDS.has(i.concept))return false;   // essentials answered in the Radar stay closed until a contradiction (separate item) reopens them
   return true});
 }
 function ordered(){
  const items=openItems(),conf=items.filter(i=>i.status==='confirm'),open=items.filter(i=>i.status!=='confirm');
  const ess=open.filter(i=>ESS_IDS.has(i.concept)),rest=open.filter(i=>!ESS_IDS.has(i.concept));
  const base=[...conf.filter(i=>!ESS_IDS.has(i.concept)),...rest.filter(i=>(PR[i.priority]??2)<=1),...ess,...rest.filter(i=>(PR[i.priority]??2)>1)];
  return [...conf.filter(i=>ESS_IDS.has(i.concept)),...base].filter((i,k,a)=>a.findIndex(x=>x.id===i.id)===k);
 }
 /* a skipped (deferred) question leaves the focus until NEW evidence for it appears, a contradiction, or the physician picks it again — no immediate return */
 function isDeferred(i){if(!skipped.has(i.id))return false;return skipped.get(i.id)===ekey(i)}
 function queue(){return ordered().filter(i=>!isDeferred(i)&&!isExam(i))}
 /* 4.1.1: allergies / comorbidities / continuous medicines live ONLY in their permanent cards (voice or manual answer through the card's own editor).
    The lower priority section is reserved for contextual questions; a contradiction on an essential is an alert and stays there. */
 const isPermanentCard=i=>ESS_IDS.has(i.concept)&&i.category!=='contradiction'
 function deferred(){return ordered().filter(isDeferred)}
 function examItems(){return ordered().filter(i=>isExam(i)&&!isDeferred(i))}
 const isUnknown=e=>e?.action==='does_not_know'||e?.action==='answer'&&/^não sabe(?: informar)?$/i.test(e.value);
 function manualList(){
  const led=api().state.ledger||{};return Object.entries(led).filter(([,e])=>e?.action==='answer'&&!isUnknown(e)).map(([id,e])=>({id,label:labelOf(id.replace(/^conflict:/,''))||id,question:e.question,value:String(e.value||'')}));
 }
 function coverage(){
  const st=api().state,led=st.ledger||{};
  const act=id=>(led[id]||{}).action;
  const man=manualList(),manIds=new Set(man.map(m=>m.id.replace(/^conflict:/,'')));
  const autoIds=(st.clarified||[]).filter(c=>!isUnknown(led[c.id])&&!manIds.has(c.id)).map(c=>c.id);
  const clar=autoIds.length+manIds.size;
  const open=openItems().filter(i=>!['not_applicable','dismissed','evaluated','does_not_know'].includes(act(i.id))||i.status==='confirm');
  const openIds=open.filter(i=>!manIds.has(i.concept)||i.status==='confirm');
  const unknownAnswered=Object.entries(led).filter(([id,e])=>isUnknown(e)&&!openIds.some(i=>i.id===id)).length;
  const d=clar+openIds.length+unknownAnswered;
  const al=alertsView().filter(a=>a.status!=='reviewed').length;
  return{clarified:clar,auto:autoIds.length,manual:manIds.size,open:openIds.length,deferred:deferred().length,unknown:unknownAnswered,alerts:al,total:d,pct:d?Math.round(clar/d*100):0,autoPct:clar?Math.round(autoIds.length/clar*100):0};
 }
 function alertsView(){
  const st=api().state, journal=new Map((st.alertJournal||[]).map(a=>[a.id,a]));
  const active=(st.alerts||[]).map(a=>({...journal.get(a.id),...a,status:journal.get(a.id)?.status||'active',active:true}));
  const activeIds=new Set(active.map(a=>a.id));
  return [...active,...journal.values()].filter(a=>a.active||!activeIds.has(a.id));
 }
 const respiratoryAlerts=new Set(['respiratory','dyspnea','effort','speechLimit','cyanosis','spo2','rr','hemoptysis','stridor','chest','wheeze']);
 function relatedFindings(a){
  const st=api().state,ids=new Set(a.relatedConcepts||[]);
  if(respiratoryAlerts.has(a.concept))for(const id of ['spo2','rr','auscultation'])ids.add(id);
  return [...ids].flatMap(id=>{
   const recorded=ledgerOf(id),fact=st.facts?.[id],ev=fact?.currentEvidence;
   if(recorded?.action==='answer'&&!isUnknown(recorded))return [{id,text:recorded.value,source:'registro manual no Radar'}];
   if(!fact?.conflict&&['known_present','known_absent'].includes(fact?.state)&&ev?.quote)
    return [{id,text:ev.quote,source:ev.section==='transcript'?'transcrição':'registro da consulta'}];
   return [];
  });
 }
 // ---------------------------------------------------------------- render
 function setHtml(id,html){const el=$(id);if(!el)return;if(lastHtml[id]===html)return;lastHtml[id]=html;el.innerHTML=html}
 function editingNow(){const f=$('r3Focus');if(!f)return false;const a=doc.activeElement;if(a&&f.contains(a)&&(a.matches('input,textarea')))return true;return [...f.querySelectorAll('input,textarea')].some(x=>String(x.value||'').trim())}
 function editingEss(){const f=$('r3EssEdit');if(!f)return false;const a=doc.activeElement;if(a&&f.contains(a)&&a.matches('input,textarea'))return true;return [...f.querySelectorAll('input,textarea')].some(x=>String(x.value||'').trim())}
 function statusOf(st){
  if(st.radarEnabled===false||!gate().isOn())return['off','Desligado',''];
  const T=root.nexaRadarTransport,rec=!!T?.recording?.(),ts=st.transcriptStatus,remote=st.remote?.status;
  if(!rec)return[ts==='stopped'||ts==='structured'?'ended':'idle',ts==='stopped'||ts==='structured'?'Consulta encerrada':'Aguardando início',''];
  if(T?.paused?.())return['paused','Pausado',''];
  if(ts==='unavailable'||ts==='stale')return['unavailable','Sem transcrição','A transcrição ao vivo não está disponível; o Radar não está acompanhando a fala. A gravação principal segue normalmente.'];
  if(ts==='connecting')return['connecting','Conectando…',''];
  const note=remote==='unavailable'?'Análise remota indisponível; checagens locais ativas.':'';
  if(!trLen)return['waiting','Conectado — aguardando fala',note];
  if(Date.now()-lastTrAt>90000)return['waiting','Sem fala recente',note];
  return['active','Acompanhando',note]}
 function headHtml(st,cov){const[s,t,note]=statusOf(st),on=s!=='off';
  const ind=on?`<div class="r3-ind" role="group" aria-label="Indicadores do Radar"><span><b>Reconhecimento automático</b> ${cov.auto}/${cov.clarified} — ${cov.autoPct}%</span><span><b>Respondidos manualmente</b> ${cov.manual}</span><span><b>Pendências</b> ${cov.open}</span><span data-w="${cov.alerts?1:0}"><b>Alertas não revisados</b> ${cov.alerts}</span></div>`:'';
  return `<div class="r3-head"><span class="r3-title">Radar clínico</span><span class="r3-chip" data-s="${s}" role="status" ${note?`title="${esc(note)}"`:''}>${t}</span>${note?`<span class="r3-note">${esc(note)}</span>`:''}
   <button type="button" class="r3-link" data-r3="tr-toggle" aria-expanded="${trOpen}">Transcrição ao vivo</button>
   <button type="button" class="r3-switch" role="switch" aria-checked="${on}" data-r3="switch" aria-label="Radar clínico nesta consulta"><i></i><span>${on?'Ligado':'Desligado'}</span></button></div>
   ${on?`<div class="r3-cov"><span>Cobertura contextual: ${cov.clarified} de ${cov.total} aspectos esclarecidos — ${cov.pct}%</span><div class="r3-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cov.pct}"><b style="width:${cov.pct}%"></b></div></div>${ind}`:''}`}
 function alertHtml(alerts){
  return alerts.map(a=>{
   const lab=esc(labelOf(a.concept)||a.label||a.concept),q=(a.evidence||[])[0],reviewed=a.status==='reviewed';
   const severity=a.priority==='critical'?'Alerta crítico':a.priority==='high'?'Achado que requer atenção':'Alerta anterior';
   const related=(a.related||[]).find(id=>itemById(id));
   const findings=relatedFindings(a);
   return `<div class="r3-alert" data-priority="${a.priority==='critical'?'critical':'attention'}" data-alert="${esc(a.id)}">
    <strong>${severity} · ${lab}</strong>${q?.quote?`<q>${esc(String(q.quote).slice(0,160))}</q>`:''}
    ${reviewed?`<span class="r3-reviewed-state">Revisado pelo médico · revisão não indica resolução${a.active?' · achado ainda ativo':''}</span>${a.reason?`<span>${esc(a.reason)}</span>`:''}`:`<span class="r3-need">Aguardando revisão médica</span>`}
    ${findings.length?`<ul class="r3-related" aria-label="Informações relacionadas registradas">${findings.map(f=>`<li><b>${esc(labelOf(f.id)||f.id)}</b> — ${esc(String(f.text).slice(0,160))} <small>(${f.source})</small></li>`).join('')}</ul>`:''}
    <div class="r3-row">${related?`<button type="button" data-r3="evaluate" data-q="${esc(related)}">Avaliar agora</button>`:''}
    <button type="button" data-r3="${reviewed?'review-reopen':'review-open'}" data-a="${esc(a.id)}">${reviewed?'Reabrir revisão':'Marcar como revisado'}</button></div>
    ${openAlert===a.id&&!reviewed?`<div class="r3-row"><input type="text" maxlength="240" data-r3="review-reason" aria-label="Justificativa da revisão (mínimo 12 caracteres)" placeholder="Justificativa da revisão (mín. 12 caracteres)"><button type="button" class="r3-primary" data-r3="review-save" data-a="${esc(a.id)}">Registrar revisão</button><small role="status" class="r3-review-msg"></small></div>`:''}
   </div>`;
  }).join('');
 }
 function essHtml(st){
  return ESS.map(([c,l])=>{const s=essentialState(c),item=(st.items||[]).find(i=>i.concept===c);const target=item?item.id:c;
   return `<button type="button" data-r3="ess" data-c="${c}" data-q="${esc(target)}" data-st="${s.k}" ${focusId===target?'aria-current="true"':''} aria-label="${esc(l)}: ${s.t}"><small>${s.t}</small><span>${esc(l.replace('Medicamentos de uso contínuo','Medicamentos contínuos'))}</span></button>`}).join('');
 }
 function cardHtml(item,st,idx){
  if(!item)return `<div class="r3-empty">${(st.hasContext?'Sem perguntas abertas no momento. O Radar acompanha a conversa.':'O Radar começa a sugerir perguntas quando houver contexto da consulta.')}</div>`;
  const core=ESS_IDS.has(item.concept),confirm=item.status==='confirm',contra=item.category==='contradiction',spec=item.response||{},fever=spec.temperature;
  const quick=['binary','mixed'].includes(spec.kind);
  const tag=confirm?(contra?'Contradição — confirmar':conceptLabel(item).toUpperCase()+' — A CONFIRMAR'):(item.priority==='critical'?'Prioridade crítica':item.priority==='high'?'Prioridade alta':'Pergunta em foco');
  const q=(item.evidence||[]).find(e=>e&&e.quote),ev=st.evidenceStates?.[item.concept];
  const quote=confirm&&q?`<div class="r3-quote"><b>${esc(ev?.label||(q.attribution?.source==='companion'?'Relato de acompanhante':'Origem a confirmar'))}</b>“${esc(String(q.quote).slice(0,220))}”</div>`:'';
  let main='';
  if(confirm&&contra)main=`<textarea data-r3="comp" rows="2" maxlength="400" aria-label="Retificação médica com justificativa" placeholder="Retificação médica com justificativa (mín. 12 caracteres)"></textarea>`;
  else if(confirm&&core)main=`<div class="r3-big"><button type="button" data-r3="v" data-v="Não">${item.concept==='allergies'?'Confirmar ausência':'Confirmar ausência'}</button><button type="button" data-r3="detail" data-prefix="">${item.concept==='allergies'?'Informar alergia':'Informar'}</button><button type="button" data-r3="v" data-v="Não sabe informar">Não sabe</button></div><input type="text" data-r3="comp" maxlength="400" hidden aria-label="Descrição" placeholder="Descreva o que foi confirmado">`;
  else if(core)main=`<div class="r3-big"><button type="button" data-r3="detail" data-prefix="" class="r3-yes">SIM — descrever</button><button type="button" data-r3="v" data-v="Não">NÃO</button><button type="button" data-r3="v" data-v="Não sabe informar">Não sabe</button></div><input type="text" data-r3="comp" maxlength="400" hidden aria-label="Descrição" placeholder="${item.concept==='medicines'?'Nome, dose, frequência, contínuo/pontual, suspenso':item.concept==='allergies'?'Substância e reação':'Qual condição'}">`;
  else if(fever)main=`<div class="r3-big four"><button type="button" data-r3="v" data-v="Febre: sim">SIM</button><button type="button" data-r3="v" data-v="Nega febre">NÃO</button><button type="button" data-r3="v" data-v="Febre referida, temperatura não aferida">Referida, não aferida</button><button type="button" data-r3="s" data-a="does_not_know" data-v="Não sabe">Não sabe</button></div>
    <div class="r3-temp"><div><label for="r3Temp">Temperatura aferida (°C)</label><input id="r3Temp" type="text" inputmode="decimal" autocomplete="off" maxlength="5" data-r3="temp" placeholder="38,5"></div><button type="button" class="r3-primary" data-r3="temp-save">Registrar</button></div>`;
  else if(spec.kind==='pain')main=`<div class="r3-big" role="group" aria-label="Intensidade qualitativa da dor"><button type="button" data-r3="pain-lvl" data-lvl="fraca">FRACA</button><button type="button" data-r3="pain-lvl" data-lvl="moderada">MODERADA</button><button type="button" data-r3="pain-lvl" data-lvl="forte">FORTE</button></div>
    <div class="r3-temp"><div><label for="r3Pain${idx}">Escala numérica 0 a 10 (opcional; 0 = sem dor)</label><input id="r3Pain${idx}" type="text" inputmode="numeric" autocomplete="off" maxlength="2" data-r3="pain-num" placeholder="0–10"></div><button type="button" class="r3-primary" data-r3="pain-save">Registrar</button></div>
    <input type="text" data-r3="comp" maxlength="300" aria-label="Complemento opcional" placeholder="Complemento (local, caráter, piora…)">
    <div class="r3-note">Qualitativa e numérica são registradas separadamente; uma não converte a outra.</div>`;
  else if(quick)main=`<div class="r3-big four"><button type="button" data-r3="v" data-v="Sim" data-complement="1">SIM</button><button type="button" data-r3="v" data-v="Não" data-complement="1">NÃO</button><button type="button" data-r3="s" data-a="not_applicable" data-v="Não se aplica">NSA</button><button type="button" data-r3="s" data-a="does_not_know" data-v="Não sabe">Não sabe</button></div>${spec.kind==='mixed'?'<input type="text" data-r3="comp" maxlength="400" hidden aria-label="Complemento opcional" placeholder="Complemento opcional">':''}`;
  else if(spec.kind==='numeric')main=`<div class="r3-temp"><label>${esc(spec.label)}<input type="text" data-r3="number" inputmode="${spec.format==='decimal'?'decimal':spec.format==='ratio'?'text':'numeric'}" maxlength="12" placeholder="${esc(spec.example)}"></label><button type="button" class="r3-primary" data-r3="number-save">Registrar</button></div>`;
  else main='<input type="text" data-r3="comp" maxlength="400" aria-label="Resposta" placeholder="Descreva a resposta"><div class="r3-sec"><button type="button" class="r3-primary" data-r3="save">Registrar</button></div>';
  const unk=(!core&&!contra&&!fever&&!quick)?'<button type="button" data-r3="s" data-a="does_not_know" data-v="Não sabe">Não sabe</button>':'';
  const save=confirm&&contra?'<button type="button" class="r3-primary" data-r3="save">Registrar retificação</button>':'';
  return `<div class="r3-card" data-r3item="${esc(item.id)}" data-idx="${idx}" data-response="${esc(spec.kind||'descriptive')}"><div class="r3-tag" data-p="${esc(item.priority)}" data-confirm="${confirm?1:0}">${esc(tag)}</div><div class="r3-q"${idx===0?' id="r3Q"':''}>${esc(item.question)}</div>${quote}${main}
   <div class="r3-sec">${save}${unk}${spec.kind==='mixed'&&!core&&!fever?'<button type="button" data-r3="detail">Adicionar complemento</button>':''}<button type="button" data-r3="skip">Avançar sem responder</button>${idx===0?`<button type="button" data-r3="undo" ${undoable?'':'disabled'}>Desfazer</button>`:''}</div><div class="r3-msg" role="status" aria-live="polite"${idx===0?' id="r3Msg"':''}></div></div>`;
 }
 function focusHtml(list,st){
  if(!list.length)return `<div class="r3-empty">${(st.hasContext?'Sem perguntas prioritárias no momento. O Radar acompanha a conversa.':'O Radar começa a sugerir perguntas quando houver contexto da consulta.')}</div>${undoable?'<div class="r3-sec"><button type="button" data-r3="undo">Desfazer última resposta</button></div>':''}`;
  return list.map((it,i)=>cardHtml(it,st,i)).join('');
 }
 function examHtml(list){
  if(!list.length)return '';
  return `<h4>Lembretes de exame físico</h4><p class="r3-hint">Auxílio à avaliação — nada é lançado no prontuário.</p>`+list.map(i=>`<div class="r3-exam" data-r3item="${esc(i.id)}"><span>${esc(conceptLabel(i))}</span><div class="r3-3"><button type="button" data-r3="ex" data-v="Sem alterações">Sem alterações</button><button type="button" data-r3="ex-alt">Alterado</button><button type="button" data-r3="s" data-a="does_not_know" data-v="Não avaliado">Não avaliado</button></div></div>`).join('');
 }
 function nextHtml(rest){
  if(!rest.length)return'';
  return `<h4>Próximas perguntas</h4>`+rest.map(i=>`<button type="button" data-r3="pick" data-q="${esc(i.id)}"><span>${esc(i.question)}</span><em data-p="${esc(i.priority)}">${i.status==='confirm'?'a confirmar':i.priority==='critical'?'crítica':i.priority==='high'?'alta':''}</em></button>`).join('');
 }
 function clarHtml(st){
  const man=manualList(),manIds=new Set(man.map(m=>m.id.replace(/^conflict:/,'')));
  const auto=(st.clarified||[]).filter(c=>!manIds.has(c.id)&&!isUnknown(st.ledger?.[c.id]));
  const unk=Object.entries(st.ledger||{}).filter(([,e])=>isUnknown(e)).length;
  if(!auto.length&&!man.length&&!unk)return'';
  return `<details class="r3-clar" open><summary>Informações esclarecidas (${auto.length+man.length})${unk?` · ${unk} sem esclarecimento`:''}</summary><ul>${auto.map(c=>`<li data-o="auto">${esc(c.label||labelOf(c.id)||c.id)}${c.state==='known_absent'?' — negado':''}${c.temporal==='prior'?' — prévio':c.temporal==='resolved'?' — resolvido':''}<small>automático</small></li>`).join('')}${man.map(m=>`<li data-o="manual">${esc(m.question||m.label)} — ${esc(m.value.slice(0,80))}<small>manual</small></li>`).join('')}</ul></details>`;
 }
 function pendHtml(cov,def){
  if(!cov.open&&!cov.alerts&&!def.length)return'';
  return `<h4>Resumo das pendências</h4><div class="r3-pend"><span>${cov.open} pendente(s)</span>${cov.alerts?`<span data-w="1">${cov.alerts} alerta(s) não revisado(s)</span>`:''}${def.length?`<span>${def.length} adiada(s)</span>`:''}</div>${def.slice(0,4).map(i=>`<button type="button" data-r3="pick" data-q="${esc(i.id)}"><span>${esc(i.question)}</span><em>adiada — reabrir</em></button>`).join('')}`;
 }
 function closeHtml(st,cov){
  if(st.transcriptStatus!=='stopped')return'';
  const crit=(st.items||[]).filter(i=>i.status!=='asked'&&(i.redFlag||i.priority==='critical')).length;
  return `<div class="r3-close" role="status"><strong>Resumo da consulta</strong><span>${cov.clarified} esclarecidos · ${cov.open} pendentes${crit?` (${crit} críticas)`:''}</span><span>${cov.alerts?cov.alerts+' alerta(s) ainda não revisado(s)':'Nenhum alerta pendente de revisão'}</span><span class="r3-msg">A cobertura não indica consulta completa nem segurança clínica. A finalização não é bloqueada por pendências.</span></div>`;
 }
 function render(){
  style();const host=ensureRoot();if(!host||!api())return;
  const sc=String(api().state?.encounter||'');if(sc!==scope){$('r3Focus')?.replaceChildren();scope=sc;focusId=null;essOpen=null;lastHtml.r3EssEdit=null;$('r3EssEdit')?.replaceChildren();manual=false;shown=[];pinned=[];seenConf=new Set();skipped=new Map();openAlert=null;lastHtml={}}
  const st=api().state,on=st.radarEnabled!==false&&gate().isOn(),cov=coverage();
  setHtml('r3Head',headHtml(st,cov));
  doc.body.dataset.nexaRadar3State=on?'on':'off';
  if(!on){['r3Alerts','r3Ess','r3Next','r3Clar','r3Close','r3Exam','r3Pend'].forEach(id=>setHtml(id,''));const f=$('r3Focus');if(f&&!f.dataset.off){f.innerHTML=`<div class="r3-off"><span>Radar desligado nesta consulta. A gravação, a transcrição final e o prontuário seguem normalmente.</span><button type="button" class="r3-primary" data-r3="switch">Ligar Radar</button></div>`;f.dataset.off='1';lastHtml.r3Focus=null}return}
  const f=$('r3Focus');if(f&&f.dataset.off){delete f.dataset.off;lastHtml.r3Focus=null}
  const v=alertsView(),q=queue();
  setHtml('r3Alerts',alertHtml(v));setHtml('r3Ess',essHtml(st));
  {const pq=q.find(i=>i.id===essOpen&&isPermanentCard(i));if(!pq)essOpen=null
   if(!editingEss()||!$('r3EssEdit')?.innerHTML)setHtml('r3EssEdit',pq?cardHtml(pq,st,9)+'<div class="r3-sec"><button type="button" data-r3="ess-close">Fechar</button></div>':'')}
  const editing=editingNow();
  q.forEach(i=>{if(i.status==='confirm')seenConf.add(i.id)});
  /* up to three simultaneous priority questions: a question the physician picked stays first; the rest follow the clinical ranking (ambiguities/contradictions first, then critical/high, essentials, others). Frozen while typing. */
  if(!editing||!f.innerHTML){
   const pq0=q.filter(i=>!isPermanentCard(i)),ids=new Set(pq0.map(i=>i.id));pinned=pinned.filter(id=>ids.has(id));
   let keep=[...pinned,...pq0.map(i=>i.id).filter(id=>!pinned.includes(id))];
   keep=keep.slice(0,3);shown=keep;focusId=keep[0]||null;
   const list=keep.map(id=>pq0.find(i=>i.id===id)).filter(Boolean);
   const html=focusHtml(list,st)+(undoable?'<!--u-->':'');if(lastHtml.r3Focus!==html){lastHtml.r3Focus=html;f.innerHTML=html}
  }
  const rest=q.filter(i=>!isPermanentCard(i)&&!shown.includes(i.id)).slice(0,3);
  if(![...($('r3Exam')?.querySelectorAll('input')||[])].some(x=>x===doc.activeElement||String(x.value||'').trim()))setHtml('r3Exam',examHtml(examItems()));setHtml('r3Next',nextHtml(rest));setHtml('r3Clar',clarHtml(st));setHtml('r3Pend',pendHtml(cov,deferred()));setHtml('r3Close',closeHtml(st,cov));
  const tp=$('r3TrPanel');if(tp)tp.hidden=!trOpen;
 }
 // ---------------------------------------------------------------- root + interactions
 function ensureRoot(){
  const card=$('realtimeRadarCard');if(!card)return null;let h=$('nexaR3');
  if(!h){h=doc.createElement('section');h.id='nexaR3';h.setAttribute('aria-label','Radar clínico');
   h.innerHTML='<div id="r3Head"></div><div class="r3-alerts" id="r3Alerts"></div><div class="r3-ess" id="r3Ess" role="group" aria-label="Pendências essenciais"></div><div class="r3-focus r3-essedit" id="r3EssEdit" aria-live="off"></div><div class="r3-main"><div class="r3-focus" id="r3Focus" aria-live="off"></div><aside class="r3-exam-box" id="r3Exam" aria-label="Lembretes de exame físico"></aside></div><div class="r3-sec2"><div class="r3-next" id="r3Next"></div><div class="r3-clar" id="r3Clar"></div><div class="r3-pendbox" id="r3Pend"></div></div><div id="r3Close"></div><div id="r3TrPanel" class="r3-trp" hidden></div>';
   card.prepend(h);doc.body.dataset.nexaRadar3='1';h.addEventListener('click',onClick);h.addEventListener('input',()=>{});
  }
  return h;
 }
 function itemById(id){return (api().state.items||[]).find(i=>i.id===id)||null}
 function answer(id,value,action='answer',extra){
  const it=itemById(id);if(!it)return;
  try{const ok=api().respond(it.id,value,action,extra);if(ok===false){say('Resposta não aceita para esta pergunta.',id);return}
   undoable=true;pinned=pinned.filter(x=>x!==id);manual=false;essOpen=null;lastHtml.r3Focus=null;lastHtml.r3EssEdit=null;lastHtml.r3Exam=null;$('r3Focus')?.replaceChildren();$('r3EssEdit')?.replaceChildren();render();
  }catch(e){say(String(e&&e.message||'Resposta não aceita.'),id)}
 }
 const say=(t,id)=>{const c=id?doc.querySelector(`#r3Focus [data-r3item="${CSS_.escape?CSS_.escape(id):id}"] .r3-msg,#r3EssEdit [data-r3item="${CSS_.escape?CSS_.escape(id):id}"] .r3-msg`):null;const m=c||$('r3Msg');if(m)m.textContent=t};
 const CSS_=root.CSS||{};
 function onClick(e){
  const b=e.target.closest('[data-r3]');if(!b||b.disabled)return;const k=b.dataset.r3;
  if(k==='switch'){const on=gate().isOn();gate().set(!on,{mid:true});lastHtml={};render();return}
  if(k==='tr-toggle'){trOpen=!trOpen;lastHtml.r3Head=null;render();return}
  if(!api()||!gate().isOn())return;
  const card=b.closest('[data-r3item]'),cid=card?.dataset.r3item||focusId;
  const comp=card?card.querySelector('[data-r3="comp"]'):null;
  if(k==='ess-close'){essOpen=null;lastHtml.r3EssEdit=null;render();return}
  if(k==='ess'){const id=b.dataset.q,it=itemById(id);if(it&&isPermanentCard(it)){essOpen=essOpen===id?null:id;lastHtml.r3EssEdit=null;render();if(essOpen)doc.querySelector('#r3EssEdit button')?.focus({preventScroll:true})}return}
  if(k==='pick'||k==='evaluate'){const id=b.dataset.q;if(itemById(id)){skipped.delete(id);pinned=[id,...pinned.filter(x=>x!==id)].slice(0,3);focusId=id;manual=true;lastHtml.r3Focus=null;render();doc.querySelector('#r3Focus [data-r3item="'+(CSS_.escape?CSS_.escape(id):id)+'"] input,#r3Focus [data-r3item] button')?.focus({preventScroll:true})}else if(k==='ess'){say('')}return}
  if(k==='v'){const t=String(comp?.value||'').trim(),v=b.dataset.v;answer(cid,t&&b.dataset.complement?v+', '+t:v);return}
  if(k==='s'){answer(cid,b.dataset.v,b.dataset.a);return}
  if(k==='ex'){answer(cid,b.dataset.v);return}
  if(k==='ex-alt'){const row=b.closest('.r3-exam');if(!row.querySelector('input')){const w=doc.createElement('div');w.className='r3-row2';w.innerHTML='<input type="text" data-r3="comp" maxlength="300" aria-label="Descrição do achado" placeholder="Descreva o achado (apenas auxílio; não vai ao prontuário)"><button type="button" class="r3-primary" data-r3="ex-save">Registrar</button>';row.appendChild(w)}row.querySelector('input').focus({preventScroll:true});return}
  if(k==='ex-save'){const t=String(comp?.value||'').trim();if(!t){comp?.focus();return}answer(cid,'Alterado: '+t);return}
  if(k==='detail'){if(comp){comp.hidden=false;comp.focus({preventScroll:true});let s2=card.querySelector('[data-r3="save"]');if(!s2&&(card.dataset.response!=='mixed'||ESS_IDS.has(itemById(cid)?.concept))){s2=doc.createElement('button');s2.type='button';s2.className='r3-primary';s2.dataset.r3='save';s2.textContent='Registrar';card.querySelector('.r3-sec').prepend(s2)}}return}
  if(k==='save'){const t=String(comp?.value||'').trim();if(!t){say('Digite o complemento.',cid);comp?.focus();return}answer(cid,t);return}
  if(k==='number-save'){
   const field=card?.querySelector('[data-r3="number"]'),spec=itemById(cid)?.response,raw=String(field?.value||'').trim();
   if(!field||!spec)return;
   const valid=spec.format==='ratio'?/^\d{2,3}\s*\/\s*\d{2,3}$/.test(raw):spec.format==='decimal'?/^\d+(?:[.,]\d+)?$/.test(raw):/^\d+$/.test(raw);
   if(!valid||(spec.format==='scale'&&Number(raw)>10)||(spec.unit==='%'&&Number(raw)>100)){say('Informe um valor no formato indicado.',cid);field.focus();return}
   answer(cid,raw.replace(/\s/g,'')+(spec.unit==='/10'?'/10':' '+spec.unit));return
  }
  if(k==='pain-lvl'||k==='pain-save'){
   const numRaw=String(card?.querySelector('[data-r3="pain-num"]')?.value||'').trim(),extra=String(comp?.value||'').trim();
   if(numRaw&&!/^\d{1,2}$/.test(numRaw)||numRaw&&Number(numRaw)>10){say('A escala numérica vai de 0 a 10.',cid);card.querySelector('[data-r3="pain-num"]')?.focus();return}
   const lvl=k==='pain-lvl'?b.dataset.lvl:'';
   if(!lvl&&numRaw===''&&!extra){say('Escolha FRACA, MODERADA ou FORTE, ou informe a escala de 0 a 10.',cid);return}
   const parts=[lvl&&'Intensidade da dor: '+lvl,numRaw!==''&&'Escala numérica: '+Number(numRaw)+'/10',extra&&'Complemento: '+extra].filter(Boolean);
   answer(cid,parts.join('; '),'answer',{pain:{qualitative:lvl||undefined,numeric:numRaw===''?undefined:Number(numRaw),complement:extra||undefined}});return
  }
  if(k==='temp-save'){const raw=String($('r3Temp')?.value||'').trim().replace(',','.');if(!/^\d{2}(\.\d)?$/.test(raw)){say('Informe a temperatura em °C (ex.: 38,5).',cid);$('r3Temp')?.focus();return}const n=Number(raw);if(n<30||n>45){say('Valor fora do intervalo plausível (30–45 °C).',cid);return}answer(cid,'Febre aferida: '+raw.replace('.',',')+' °C');return}
  if(k==='skip'){card?.querySelectorAll('input,textarea').forEach(x=>{x.value=''});if(cid){try{api().noteDeferred&&api().noteDeferred(cid)}catch{}const it=itemById(cid);skipped.set(cid,it?ekey(it):'');pinned=pinned.filter(x=>x!==cid);manual=false;lastHtml.r3Focus=null;render()}return}
  if(k==='undo'){try{const ok=api().undoLast();undoable=false;lastHtml.r3Focus=null;lastHtml.r3Exam=null;shown=[];render();if(ok===false)say('Nada para desfazer.')}catch{}return}
  if(k==='review-open'){openAlert=b.dataset.a;lastHtml.r3Alerts=null;render();$('r3Alerts').querySelector('[data-r3="review-reason"]')?.focus();return}
  if(k==='review-save'){const inp=b.closest('[data-alert]')?.querySelector('[data-r3="review-reason"]');const ok=api().reviewAlert(b.dataset.a,String(inp?.value||''));if(ok===false){const msg=b.closest('[data-alert]')?.querySelector('.r3-review-msg');if(msg)msg.textContent='Informe uma justificativa de pelo menos 12 caracteres.';inp?.focus();return}openAlert=null;lastHtml={};render();return}
  if(k==='review-reopen'){if(api().reopenAlert(b.dataset.a)){openAlert=null;lastHtml.r3Alerts=null;render()}return}
 }
 // ---------------------------------------------------------------- pre-consultation switch (next to the consent; independent of it)
 function mountPreToggle(){
  const consent=$('nexaUnifiedConsent');if(!consent||$('r3PreToggle')||!gate())return;
  const w=doc.createElement('div');w.id='r3PreToggle';w.className='r3-toggle-pre';
  const on=gate().preferenceFor();
  w.innerHTML=`<span><strong>Radar clínico nesta consulta</strong><small>Independente do consentimento. A escolha é lembrada para a próxima consulta.</small></span><span class="r3-seg" role="radiogroup" aria-label="Utilizar Radar clínico nesta consulta"><button type="button" role="radio" aria-checked="${on}" data-r3pre="on">Radar ligado</button><button type="button" role="radio" aria-checked="${!on}" data-r3pre="off">Desligado</button></span>`;
  consent.after(w);
  w.addEventListener('click',e=>{const b=e.target.closest('[data-r3pre]');if(!b)return;const next=b.dataset.r3pre==='on';gate().set(next,{persist:true,mid:!!root.nexaRadarTransport?.recording?.()});syncPre()});
 }
 function syncPre(){if(!gate())return;const on=gate().isOn(),cap=gate().capability('radar');doc.querySelectorAll('#r3PreToggle [data-r3pre]').forEach(b=>{const act=(b.dataset.r3pre==='on')===on;b.setAttribute('aria-checked',String(act));b.disabled=!cap&&b.dataset.r3pre==='on'})}
 // ---------------------------------------------------------------- live transcript (read only; left column on desktop)
 function mountTranscript(){
  const tp=$('r3TrPanel');if(!tp||$('r3TrBox'))return;
  tp.innerHTML='<h4>Transcrição ao vivo (somente leitura)</h4><div class="r3-tr-box" id="r3TrBox" tabindex="0" aria-label="Transcrição ao vivo"></div>';tp.hidden=!trOpen;
 }
 let lastTr='';
 function syncTranscript(){const tx=root.nexaRadarTransport?root.nexaRadarTransport.transcript():'';if(tx.length!==trLen){trLen=tx.length;lastTrAt=Date.now();if(tx.length)lastHtml.r3Head=null}const box=$('r3TrBox');if(!box)return;if(tx===lastTr)return;lastTr=tx;const atEnd=box.scrollTop+box.clientHeight>=box.scrollHeight-24;box.textContent=tx;if(atEnd)box.scrollTop=box.scrollHeight}
 let everRec=false;   // 'post' needs a recording that really happened; toggling the Radar OFF/ON before recording also reports 'stopped'
 function phase(){const T=root.nexaRadarTransport,ts=api()?.state?.transcriptStatus;if(T?.recording?.()){everRec=true;return 'rec'}return(ts==='structured'||(ts==='stopped'&&everRec))?'post':'pre'}
 function syncTitle(ph){const h=doc.querySelector('#nexaFlowLive .nexa-flow-section-head h2');if(!h)return;if(ph==='pre'){if(h.textContent!=='Nova consulta')h.textContent='Nova consulta'}else if(h.textContent==='Nova consulta')h.textContent='Consulta em andamento · Radar automático'}
 function syncHdr(){const h=$('nexaMobileHeader');if(h&&h.offsetHeight)doc.body.style.setProperty('--r3-hdr',Math.max(0,Math.round(h.getBoundingClientRect().bottom))+'px')}   /* clamped: a scrolled-away header must never push the fixed toolbar (Finalizar) off-screen */
 var hdrRaf=0;function hdrSoon(){if(hdrRaf)return;hdrRaf=requestAnimationFrame(function(){hdrRaf=0;if(doc.body.dataset.r3Phase==='rec')syncHdr()})}
 try{window.addEventListener('scroll',hdrSoon,{passive:true});window.addEventListener('resize',hdrSoon,{passive:true})}catch(e){}
 function setPhase(ph){syncHdr();const b=doc.body,prev=b.dataset.r3Phase;if(prev===ph){syncTitle(ph);return false}b.dataset.r3Phase=ph;syncTitle(ph);if(ph==='post'&&everRec)root.dispatchEvent(new Event('nexa:radar3-post-recording'));if(prev==='pre'&&ph==='rec'){const up=()=>{try{root.scrollTo(0,0);['nexaStageHost','mainApp'].forEach(i=>{const e=$(i);if(e)e.scrollTop=0})}catch{}};up();const upIfRec=()=>{if(b.dataset.r3Phase==='rec')up()};setTimeout(upIfRec,350);setTimeout(upIfRec,1000)}return true}
 function tick(){try{mountPreToggle();mountTranscript();syncPre();syncTranscript();const ph=phase();if(setPhase(ph)){lastHtml.r3Head=null;render()}else if(ph==='rec'){const h=$('r3Head');if(h)render()}}catch{}}
 function boot(){
  if(!api()||!gate()||!$('realtimeRadarCard')){setTimeout(boot,300);return}
  style();root.addEventListener('nexa:radar-state',()=>{try{render()}catch(e){console.warn('radar3',e)}});root.addEventListener('nexa:radar-enabled',()=>{lastHtml={};try{render();syncPre()}catch{}});
  root.addEventListener('nexa:consultation-reset',()=>{everRec=false;undoable=false;focusId=null;manual=false;seenConf=new Set();skipped=new Map();openAlert=null;lastHtml={};lastTr='';setTimeout(()=>{try{render();syncPre()}catch{}},0)});
  root.addEventListener('nexa:continuous-soap-mounted',()=>setTimeout(tick,0));
  render();tick();setInterval(tick,1000);setInterval(()=>{try{setPhase(phase())}catch{}},250);
 }
 root.nexaRadar3=Object.freeze({render,coverage:()=>api()?.state&&gate()?.isOn()&&api().state.radarEnabled!==false?coverage():{pct:0,open:0,alerts:0},queue:()=>queue().map(i=>i.id),shown:()=>shown.slice(),exam:()=>examItems().map(i=>i.id),essentialState});
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})(window);
