# **SYNTHETIC — NOT CLINICALLY VALIDATED**

# NEXA S8.0 — NEXA Core phase 3: experimental evaluation of replacement components (report)

Branch `local/nexa-s80-core-phase3` (from `local/nexa-s79-core-phase2`, HEAD 9ad1276). Local commits only; nothing pushed; no hosted service touched; `index.html`, `.github`, `supabase/` untouched. No model was downloaded or run; no audio exists; no component is READY on any evidence (all 11 are `NOT_READY`). Per-component specifications are in `docs/NEXA_S80_CORE_COMPONENTS.md` (generated) and `core/components/specs/*.json`.

## 1. Method and the frozen-test protocol

* Development used **train (212) and validation (37) only** (`core/dev/dev-data.mjs` is the single dev access point; it never returns, counts or digests the held-out split, and its gold map is restricted to dev ids). Calibration and the abstention threshold were learned on train; every reported dev number is on validation.
* The frozen test split (71 records, digest `653edf11110b36d9b5ec678be36bcf190950bbbd9892a1575deb9b083de31f0d`) is read by exactly one script, `core/frozen/run-frozen-once.mjs`, which prints the digest, appends the run to `core/frozen/frozen-test-runs.json` and refuses a second run without `--unfreeze-reason "<>= 15 chars>"` (the reason is logged). `tests/core/frozen.test.mjs` scans every other phase-3 module for test-split references and imports (only `dev-data` may read the manifest), checks that the dev loader's ids are disjoint from the frozen ids, and exercises the refuse-twice/log behaviour on a temporary log. **It ran once** (2026-11-30T13:02:37Z); a second invocation was refused (`FROZEN_TEST_ALREADY_RUN`).
* Honest limit of the protocol: I read the generator (`generate-diverse.mjs`, `catalog.mjs`) while writing rules, and the frozen records come from the same generator. The test split was never opened or scored during development, but it is **not independent of the rules' author or of the phrasing catalog**. A near-perfect test score therefore measures "the rules reverse-engineered the generator", not real-world accuracy.

## 2. What was implemented (`core/components/v2/`, `core/eval/critical-errors.mjs`)

Role-aware extractor (brand->generic ORIGINAL lexicon of 41 trade names, spoken-number dose parser, `meio comprimido`/unknown-dose/in-utterance-correction handling, frequency + route normalization, hedge / negation / third-party / reported-speech handling, clause-scoped negation for comorbidities, vitals incl. colloquial `13 por 11`, fuzzy one-substitution drug names flagged), cue-based text diarizer, turn-level speaker attribution with reported-speech frames, isotonic-calibrated abstention with coverage/risk curves, lexicon-aware source-fidelity verifier, cited template record generator, pending-items radar, benchmark runner (`core/bench/run.mjs`) with a disabled-by-default local-command adapter (latency + peak-RSS hooks), S8.0 readiness scorecard. Everything is a rule/statistical baseline tuned to synthetic phrasing.

## 3. Validation (37 records), phase-2 baseline vs v2 — critical-error rates are PRIMARY

Rates are per-item ratios (n/N); CI = percentile bootstrap over records (1000 it.), shown for v2. Modes: `clean`; `noisy_low`/`noisy_high` = ASR-style corruption of the input scored against the CLEAN reference.

| Class (mode) | Baseline (phase 2) | v2 | v2 95% CI |
|---|---|---|---|
| critical omission (clean) | 80.4% (86/107) | 0.0% (0/107) | 0.0-0.0% |
| critical omission (noisy_low) | 82.2% (88/107) | 10.3% (11/107) | 5.4-16.0% |
| critical omission (noisy_high) | 85.0% (91/107) | 18.7% (20/107) | 12.1-25.7% |
| silent critical omission (noisy_high; omission in a record with no review flag) | 85.0% | 0.9% (1/107) | 0.0-2.9% |
| medication error (clean) | 57.4% (35/61) | 0.0% (0/92) | 0.0-0.0% |
| medication error (noisy_low / noisy_high) | 52.6% / 50.9% | 8.0% (7/88) / 9.4% (8/85) | 3.2-13.8% / 4.0-15.1% |
| negation inversion (clean) | 12.3% (20/162) | 0.0% (0/334) | 0.0-0.0% |
| negation inversion (noisy_low / noisy_high) | 12.3% / 13.7% | 0.0% (0/323) / 1.7% (5/303) | 0.0-0.0% / 0.3-3.1% |
| hallucination, unsupported by source (clean / noisy_high) | 0.0% (0/162) / 6.5% (9/139) | 0.0% / 0.3% (1/303) | 0.0-1.0% (noisy_high) |
| wrong speaker, turn-level input (clean) | 0.0% (0/91) | 0.0% (0/334) | n/a |
| **wrong speaker, end-to-end through a diarizer (clean)** | **20.9% (19/91)** fake diarizer + v1 | **0.3% (1/330)** cue diarizer + v2 | n/a |
| records with any critical error (clean / noisy_low / noisy_high) | 100% / 100% / 100% | 0.0% / 29.7% (11/37) / 51.4% (19/37) | 0.0-0.0 / 16.2-45.9 / 35.1-67.6% |

* Secondary: micro F1 0.367 -> 1.000 (clean), 0.344 -> 0.959 (noisy_low), 0.309 -> 0.889 (noisy_high). HDA duration accuracy (clean) 0.0 -> 1.0.
* Paired bootstrap of the difference (same records) excludes 0 for critical omission and medication error in every mode (see `s80-dev-report`).
* Diarization on validation (text-level; the only diarizers are the phase-2 fake double and the new cue diarizer): speaker-count recovery 0.486 -> 0.892, sentence speaker accuracy 0.679 -> 0.979, recall acompanhante 0.0 -> 0.88, enfermeiro 0.0 -> 0.857.
* Abstention (calibration + tau=0.7 learned on TRAIN for a 2% item-risk target, 5,637 train points): validation ECE of the raw structural confidence 0.167 / 0.157 / 0.117 (clean / low / high) -> 0.020 / 0.013 / 0.028 after isotonic calibration. At tau, noisy_high keeps 96.4% of items with item risk **4.5%** (13/292) — the 2% train target was **not met on validation** (small n, distribution shift to noise); critical sections (meds, prescriptions, allergies, nao_usa) keep 91.5% at risk 3.4%. The real safety lever is the review flag: 17 of the 19 noisy_high records containing a critical error carried a blocking flag, at the price of flagging 29 of 37 records (78% review burden). Coverage/risk curves are in `s80-dev-report` output and the specs.
* Fidelity verifier: injected faults all detected (fabricated entity 55/55, altered dose 51/51, negated-as-current 18/18, hedged-as-current 7/7, wrong vital 28/28; Wilson lower bounds 0.65-0.93 because n is small); **false-alarm rate on correct statements 3.9% (13/334, Wilson 2.3-6.5%)**; generated-record statements entailed 357/371 (96.2%). Faults were injected from the same lexicon the verifier uses (optimistic).
* Radar (record-level, generator-derived pending kinds): hedged fact 18 tp / 0 fp / 0 fn; unknown dose 3/0/0; undocumented allergy 7/0/0.
* **Out-of-template stress probe** (36 hand-written utterances, same author, not independent): baseline F1 0.369; v2 first measured **0.824** (28/4/8), including `Nunca tomei varfarina` asserted as a current medication (a negation inversion) and `A mãe dele toma losartana` asserted for the patient. I then fixed those rules (and the clause scope of negation in comorbidities), giving 0.912 (31/1/5); that post-fix number is **contaminated** by the fixing. Remaining misses are lexicon gaps (frutos do mar, vitamina D, `unidades`, `aumentar`, kinship `irmã` in a negated-allergy sentence).
* Latency (CPU, in-process, validation): baseline 0.13 ms/record, v2 extractor 0.27 ms, cue diarizer 0.05 ms (no warm-up discard); memory not separately measurable in-process (RSS delta 0.5 MB, approximate). Model latency/memory: unmeasured (no model run); registry GB figures are formulas.

## 4. Frozen test, single run (71 records, digest 653edf11..., 2026-11-30T13:02:37Z, `core/frozen/frozen-test-runs.json`, results digest ecc83464...)

| Class | mode | Baseline (phase 2) | v2 | v2 95% CI |
|---|---|---|---|---|
| critical omission | clean | 71.8% (140/195) | 0.0% (0/195) | 0.0-0.0% |
| critical omission | noisy_low / noisy_high | 73.8% / 77.4% | 10.3% (20/195) / 18.5% (36/195) | 6.5-14.4% / 13.3-24.2% |
| silent critical omission | noisy_high | 77.4% | 1.5% (3/195) | 0.0-3.4% |
| medication error | clean / noisy_low / noisy_high | 54.1% / 47.5% / 43.1% | 0.0% (0/165) / 6.3% (10/158) / 8.6% (13/151) | 0.0 / 2.9-10.9 / 4.0-13.7% |
| negation inversion | clean / noisy_low / noisy_high | 12.9% / 13.3% / 13.6% | **0.2% (1/620)** / 0.9% (5/588) / 1.4% (8/577) | 0.0-0.5 / 0.2-1.7 / 0.5-2.3% |
| hallucination | clean / noisy_low / noisy_high | 0.0% / 3.9% / 8.1% | 0.0% / 0.2% (1/588) / 0.9% (5/577) | 0.0 / 0.0-0.6 / 0.2-1.6% |
| wrong speaker, end-to-end via diarizer | clean | 22.8% (42/184) | 0.0% (0/604; 19 unlocatable) | n/a |
| records with any critical error | clean / noisy_low / noisy_high | 93.0% / 95.8% / 94.4% | 1.4% (1/71) / 29.6% / 52.1% | 0.0-4.2 / 18.3-40.8 / 40.8-63.4% |

* Micro F1: baseline 0.396 / 0.354 / 0.334 -> v2 0.999 / 0.941 / 0.908 (clean / noisy_low / noisy_high). Diarization on test: sentence speaker accuracy 0.637 -> 0.971, speaker-count recovery 0.620 -> 0.915, acompanhante recall 0.0 -> 0.874.
* Abstention at the train tau (0.7): noisy_high keeps 96.2% of items at item risk **4.3%** (24/555) against a 5.9% no-abstention error rate; the 2% target is not met on test either.
* The one clean-mode negation inversion on test is most likely a comorbidity (antecedentes is the only section below F1 1.0 on test, 0.993; per-error detail is not stored and I did not look at, fix or tune it). It is evidence the generator-saturated validation score (1.000) slightly overstated even in-distribution accuracy.
* Reading: test ~= validation, as expected when rules are built from the generator. **This is not evidence of clinical performance.** The informative numbers are the noisy-mode residuals (an ASR that drops or garbles a negation/drug/dose token cannot be repaired by a text component: 18.5% of critical facts lost, 8.6% medication errors, 1.4% negation inversions at the hardest noise level) and the stress probe (v2 0.824 before probe-driven fixes).

## 5. Registry (`core/training/model-registry.json`)

33 entries (28 models + 5 code/runtime repos): **27 `VERIFIED_OFFICIAL`, 6 `UNVERIFIED`**, approved: 0 (all flags false; the license gate refuses all 33). New per-entry fields: component ids, `license_risk` (level, categories, `aup_restricts_medical`), weights/code/dependency licenses, commercial+clinical terms, fp16 and 4-bit memory formula estimates, pt-BR evidence. Risk levels: low 17, medium 7, high 5, blocked 1, unknown 3. **AUP restricts medical use (official text read): 1** (Llama 3.1: unlicensed practice of professions incl. medical/health; reached via the llama.com -> developer.meta.com -> dev.meta.ai redirect chain, whose final host I could not independently confirm as official). Card-level clinical-use caveat only: MedGemma (terms unread). Research-only/blocked: Ministral-8B (Mistral Research License text read at mistral.ai). AUP/terms still **UNVERIFIED** for 9 entries (incl. Gemma 3: the policy URL redirected to a non-google host that was not followed). New raw LICENSE reads (summarizing fetcher): openai/whisper MIT, faster-whisper MIT, whisperX BSD-2, pyannote-audio MIT, llama.cpp MIT, Qwen3-8B Apache-2.0 header, Phi-4-mini MIT; cards: BERTimbau MIT (pt-BR), mDeBERTa NLI MIT (pt among training languages), MedGemma. Dependency licenses (PyTorch, transformers, CTranslate2, NeMo...) were **not read** and are `UNVERIFIED`.

## 6. Tests

`node --test tests/core/*.test.mjs tests/nexa-core-capture-eligibility.V523.test.mjs`: see the final counts in the branch report. New suites: `s80-extract`, `s80-eval`, `s80-registry-specs`, `frozen`; `static-safety` gained the single `child_process` exception (disabled-by-default local adapter, `shell:false`) and new writer allowlist entries; `registry-sft` pins were updated for the 33-entry registry (the only existing assertions changed).

## 7. Caveats and not done

1. Circularity: rules were written knowing the generator catalog; validation/test saturation (F1 ~1.0 clean) is expected and is **not** a quality claim. The stress probe is the only (weak) out-of-template signal.
2. No ASR, diarization or LLM model ran. ASR/DER/WER are unmeasured; the text-level cue diarizer is not acoustic diarization.
3. Validation has 37 records; CIs are wide; readiness requires >= 300 synthetic items and real authorized data.
4. Reported-speech and route handling are unit-tested on hand-written cases only (the generator has none).
5. Registry facts come through a summarizing fetch tool; license texts must be re-read by a human; the Gemma terms, HAI-DEF terms, Llama community-license full text and all dependency licenses were not read.
6. The abstention threshold is a single operating point learned on synthetic train; it did not hit its 2% risk target on validation or test.
7. Not done: model downloads/benchmarks, audio harness, real data, clinical review, legal/DPO review, human license approval, push/PR.
