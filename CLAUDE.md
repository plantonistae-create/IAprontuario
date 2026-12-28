# NEXA — permanent repository instructions

## NEXA Core rule (permanent, from Radar 3.3)
Every change related to transcription, the Radar or clinical interpretation MUST address its impact on **Data, Audit, preservation, recovery, export and the future evolution of the NEXA Core**.
No new clinical feature is considered fully done until those requirements are assessed (state the result in the delivery report: covered / gap / not applicable).

How to comply without creating parallel infrastructure:
- Reuse the Data/Audit contracts and the PostgreSQL export infrastructure already built: `core/schemas/*` (capture record, provenance, rights grant, review history, manifests, **radar-consult-record**), `core/export/*` (chain kind `radar`, signed envelope, rights-gate re-check), `nexa-radar-capture-v524.js` (append-only capture of Radar events), `scripts/s110-export-center.mjs`.
- New Radar/transcription information must be representable in `core/schemas/radar-record.mjs` (versioned, strict) and, when it changes what is captured, in `nexa-radar-capture-v524.js`; add a focused test in `tests/core/radar-record.test.mjs` or the capture test.
- Keep the four logical data classes apart: **A** authorised care data · **B** audit and corrections · **C** evaluation-eligible · **D** training-eligible. Never presume C or D: eligibility requires an explicit, purpose-specific rights grant. Training stays disabled until the owner says otherwise.
- Minimise: transcript text and free-text justifications are stored/exported only when explicitly authorised; protected ids (professional, encounter, consult) are never exported raw; use pseudonyms.
- Never overwrite silently: revised answers keep their earlier versions (append-only history); automatic recognition is never physician-validated truth.
- Real-data export is disabled (`core/radar/export.mjs: REAL_EXPORT_ENABLED=false`). Do not enable it, a flag, a pilot or training without the owner's explicit decision.

## Radar contract
- The Radar is **consultive only**: its answers, interpretations and exam reminders never write to the medical record (HDA, queixa, alergias, antecedentes, medicações, exame físico, avaliação, plano) nor to the original transcript.
- Questions come from the local pathway library first (`nexa-radar-pathways.js`, versioned); AI is complementary and cannot create questions outside an activated pathway. At most five priority questions are shown at once (owner decision, 2026-12-25). The guided Radar (`nexa-radar-guiado.js`, `nexa-radar-guiado-core.js`, `nexa-radar-roteiros.js`: 48 complaints approved by the owner) is the default; Radar 3.3 stays loaded as the fallback and keeps three.
- The guided Radar may show a collapsed "Conduta proposta" with sources (owner decision, 2026-12-25). It never goes to the record. The only record field the guided panel fills is "Sinais vitais", with what the physician TYPES in the vitals boxes or accepts with Tab (owner decision, 2026-12-27; the greyed value is offered only when it is normal for the marked patient). In the assessment, the Radar hypotheses are shown as buttons: they enter only when the physician taps them (owner decision, 2026-12-27). Discharge alarm signs (`nexa-alarmes-alta.js`) are suggested from the assessment, the Radar hypothesis, a CID or a body system, and enter the plan only after the physician reviews them and taps Inserir (owner decision, 2026-12-27).
- Guided profile, vitals, answers and corrections are an append-only log inside `nexaRadar.snapshot().guided`, representable by `RadarGuidedRecordSchema` (`core/schemas/radar-record.mjs`, builder `core/radar/guided.mjs`).
- Pain intensity is standardised: [FRACA][MODERADA][FORTE] plus optional 0–10, recorded separately with origin and time; never converted into each other.

## Standing restrictions
Gate C stays NO-GO 0/19 (HTTP 423). No merge, deploy, hosted migration, paid call, real clinical data, flag/pilot activation or training without explicit owner approval. Preserve PR #204, hotfix #205, Cost Center and historical data. No secrets in chat.
