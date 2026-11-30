# NEXA S7.9 — NEXA Core replacement roadmap (ordered, per component)

**SYNTHETIC — NOT CLINICALLY VALIDATED.** This is an engineering plan, not a clinical or legal approval. Nothing here authorizes a rollout, a data export, a training run or the use of any model. Every step is gated by the prerequisites in section 3. Candidate models come from `core/training/model-registry.json` (all unapproved; see the S7.9 report for what was and was not verified). Cost figures: **none were sourced in this phase, so none are given** (GPU rental prices and current API spend are `UNVERIFIED`/not researched).

## 1. Principles

1. Shadow first: a candidate runs beside the current API adapter, output is only compared (`managed-router` shadow; served output provably unchanged). No component is switched on the strength of synthetic evidence (`readiness.mjs`: synthetic evidence tops out at `SHADOW_ONLY`).
2. Every component keeps the current-API adapter as the last fallback and a config-version rollback (`activate` / `rollback`); the physician review step is never removed.
3. Frozen test set (`splits-manifest.json`, digest pinned) is used only for final comparison, never for tuning or threshold choice. Real-data test sets need their own frozen digest + authorization manifest.
4. Provider/model output is never a training label (V5.23); only synthetic ground truth or human Core-reviewed labels train.
5. No model is used before a named human approves its license text (`license-gate`), and training data rights are per tuple (owner, encounter, task, purpose, modality, source policy).

## 2. Ordered plan

Order follows risk (lowest clinical risk and easiest-to-measure first), as in the research note. `Thresholds` are the engineering gates encoded in `core/eval/readiness.mjs` (`THRESHOLDS`); they are *entry gates for the next stage*, not clinical acceptance criteria, which a physician panel must set.

| # | Component | Current provider | Candidates (registry, unapproved) | Data needed | Eval criteria / thresholds | Infra | Rollback |
|---|---|---|---|---|---|---|---|
| 1 | transcription (ASR) | API | whisper-large-v3 (apache-2.0 per card), large-v3-turbo (MIT), pt fine-tunes (training data unaudited), parakeet-tdt-0.6b-v3 / canary-1b-v2 (cc-by-4.0) | audio + reference transcripts with consent; pt-BR clinical speech; noisy rooms; dose/drug dictation | WER delta <= 1.0 pp vs API AND critical-token non-inferiority NON_INFERIOR (per-category CI lower bound >= -2 pp; min 100 reference tokens per category); drug/dose/negation recall reported separately; latency < real time | GPU or Apple-silicon worker, isolated, no outbound network for PHI; model files hash-pinned | feature flag/config version back to the API adapter |
| 2 | diarization | API/heuristic | pyannote community-1 (CC-BY-4.0, gated) / 3.1 (MIT, gated) | same recordings with speaker labels incl. companion and nurse roles | sentence speaker accuracy >= 0.90 and speaker-count recovery >= 0.90 (today: fake double 0.656 / 0.547 on the diverse set; roles `acompanhante`/`enfermeiro` recall 0); end-to-end attribution error reported | CPU/MPS worker; gated download needs an HF account/token: custody decision first | fallback: turn/channel heuristic |
| 3 | consultation_structuring | API | Qwen3-8B / Gemma-4-E4B / Mistral-Small (Apache-2.0 per cards), Tucano (pt-native, small) | transcript + physician-approved note pairs (S6.2-authorized) | no automated metric exists yet: needs section-level fidelity (omission/hallucination/polarity), JSON validity, blind physician review | LLM server (llama.cpp/vLLM class), quantized; memory estimates in the registry are formula estimates | flag to API |
| 4 | hda | API | same LLMs, constrained JSON | gold HDA + duration annotations | token F1 >= 0.85 and duration accuracy >= 0.90 (baseline today: 0.008 / 0.006 on diverse) | as 3 | flag to API |
| 5 | antecedentes | API | same | gold antecedentes incl. negations and family-history exclusions | F1 >= 0.95, CI lower >= 0.90, polarity errors = 0 (baseline 0.472; 168 polarity errors baseline-wide) | as 3 | flag to API |
| 6 | medicacoes | API | same | gold meds: generic+brand, dose formats, hedged/negated/third-party | F1 >= 0.98, CI lower >= 0.95, recall >= 0.98, polarity errors = 0, unsupported hallucinations = 0; physician sets the real recall floor (baseline 0.214) | as 3 | flag to API; review stays mandatory |
| 7 | alergias | API | same | gold allergies incl. negated/hedged/unknown | F1 >= 0.98, CI lower >= 0.95, recall >= 0.99, zero polarity errors, zero hallucinations (baseline 0.468) | as 3 | flag to API |
| 8 | exame_fisico | API | same + deterministic parsers | vitals/exam statements incl. spoken numbers, nurse triage | F1 >= 0.95, CI lower >= 0.90 (baseline 0.313: spoken-number and unit variants) | as 3 | flag to API |
| 9 | radar_clinico | API | none proposed | physician-labeled alert cases | none defined: highest risk, last; needs recall on critical alerts + false-positive burden; stays `NOT_READY / NO_EVIDENCE` | as 3 | disable radar, keep API |
| 10 | documentacao | API | medium LLM | physician-approved examples | acceptance-without-edit rate, factual fidelity vs structured sections; none automated yet | as 3 | flag to API |
| 11 | quality_evaluation (QC) | deterministic | existing WER/CER + eval harness | n/a | cross-check metrics on frozen sets; keep deterministic | CPU | n/a |

Cross-cutting engineering work before stage 1 shadows anything real: (a) real-audio WER/DER harness (current ASR path is simulated), (b) independent fixtures not written by the baseline author (second annotator / physician-written cases), (c) test split >= 300 items per component (frozen test is 71), (d) durable nonce and grant stores and key custody for the S6.2 worker, (e) brand names added to the critical-token lexicon.

## 3. Authorizations and data-governance prerequisites (all currently MISSING)

1. **Legal/DPO assessment**: legal basis for processing clinical audio/text for model evaluation and training; voice data is a separate modality needing its own decision; residence/transfer analysis for any hosted GPU.
2. **Per-tuple rights** from an independent authority source (S6.2): owner, encounter, head/version, task, purpose, modality, source policy; revisions, expiry, revocation inventory (what datasets a revocation affects).
3. **De-identification process**: named human verification bound to the derived digest and purpose; regexes are defense in depth only.
4. **Signed export worker** (S6.2): isolated identity, least privilege, consistent snapshot, dedicated signing key (not the backup key), pinned/revocable public keys, durable replay protection; current code is lab-only.
5. **Model license approval by a named human** per model (flags + evidence ref in the registry); gated models (pyannote, Llama, Gemma) need an account/terms-acceptance decision; terms of any third-party fine-tune's training data.
6. **Clinical governance**: physician panel defines acceptance thresholds and recall floors; blind review protocol; sign-off recorded in `human_clinical_sign_off`; no autonomous clinical output.
7. **Gate C** (hosted go/no-go, physical homologation) remains NO-GO 0/19 and is independent of this roadmap.
8. **Security**: no PHI to an external API without the existing PII block and contract review; AWS custody/MFA items from S6.2 remain blockers.

## 4. Stage exit rule

A component advances `NOT_READY -> SHADOW_ONLY` (synthetic, engineering) when its thresholds are met on a >= 300-item frozen synthetic set; to `READY_FOR_PILOT_REVIEW` only with real, authorized, frozen-test evidence (>= 200 items), a named clinical sign-off and an authorization-manifest digest; and only a separate human decision, outside this repository, can move a pilot to use. Rollback is always one config version away.

## 5. S8.0 update (phase 3) — what changed in the plan

**SYNTHETIC — NOT CLINICALLY VALIDATED.** Details: `docs/NEXA_S80_CORE_PHASE3_REPORT.md`, `docs/NEXA_S80_CORE_COMPONENTS.md`.

1. Component list is now 11 *replacement* components with per-component specs (`core/components/specs/`): asr, diarization, speaker_attribution, symptom_extraction, negation_temporality, comorbidities, medications_allergies, clinical_structuring, pending_items_radar, record_generation, source_fidelity_verification. The stage table in section 2 still applies; ordering by risk is unchanged (ASR/diarization measurement first, structuring/medications last).
2. Gates are now expressed in **critical-error rates with the UPPER CI bound** on the hardest noise mode (`core/eval/readiness-s80.mjs`, `CEILINGS`): critical omission <= 2%, medication error <= 1%, hallucination <= 0.5%, negation inversion <= 0.5%, wrong speaker <= 1%, records with any critical error <= 5%; plus >= 300 items. Current verdict: **11/11 NOT_READY** (ASR has no evidence; the rest fail thresholds and the sample-size gate; validation has 37 items).
3. New prerequisites before any shadow pilot: (a) an **audio** harness and a consented pt-BR audio set (ASR and diarization are unmeasured), (b) an independent test set not written by the rule author (the synthetic set is saturated by the v2 rules; stress probe v2 0.82 first measurement), (c) the abstention policy must meet its target risk on held-out data (it did not: 4.5% vs 2% on validation noisy_high, 4.3% on test), (d) a human license review per model with the new `license_risk` fields (Llama 3.1 AUP restricts medical practice use; Ministral-8B is research-only; Gemma/MedGemma terms unread), (e) dependency-license inventory (PyTorch/transformers/CTranslate2/NeMo were not read), (f) a review-burden study: v2 flags ~78% of noisy_high validation records.
4. Frozen test protocol: the held-out split is evaluated once per decision by `core/frozen/run-frozen-once.mjs`; any re-run requires a logged `--unfreeze-reason`. It was run once in S8.0 (log committed).
5. Local-model trials, when authorized, plug in through `core/bench/local-command-adapter.mjs` (disabled by default; synthetic inputs only; latency and peak-RSS hooks) and are scored by `core/bench/run.mjs` against the same critical-error metrics.
