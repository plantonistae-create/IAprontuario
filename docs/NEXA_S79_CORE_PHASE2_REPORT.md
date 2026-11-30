# NEXA S7.9 — NEXA Core phase 2: infrastructure + evaluation (report)

**SYNTHETIC — NOT CLINICALLY VALIDATED.** Branch `local/nexa-s79-core-phase2` (from `local/nexa-s78-pr-core-offline`). Local commits only; nothing pushed. Gate C remains NO-GO 0/19; no served file, `.github`, `supabase/`, `index.html` or hosted state was touched. This phase is **infrastructure and evaluation only**. No model was trained, downloaded or run; no Core model exists; no clinical claim is made or supported.

Every number below is reproduced by `node core/cli/eval-diverse.mjs` (prints JSON, writes nothing) and pinned by tests in `tests/core/`.

## 1. Fixture diversity (`core/fixtures/diverse/`)

* `generate-diverse.mjs` (seeded, `nexa-s79-diverse`) -> `diverse-consultations.jsonl` (**320 records**, same strict capture-record schema; `SPEAKERS` gained `enfermeiro`) + `diverse-gold.jsonl` sidecar (speaker-attributed facts with polarity and subject, ASR-noisy turn variants at two levels) + `diverse-consultations.sha256`. 10 of the 320 are deliberately injected near-duplicates (re-ingested consultation under another group).
* Variety actually produced: 12 specialties, 4 dialect flavours, 2/3/4-speaker consultations (histogram 2: 175, 3: 118, 4: 27 across the whole file, includes interruption/overlap turns), roles medico/paciente/acompanhante/enfermeiro, brand vs generic names, dose formats (`digits`, `words`, `unit_spelled`, `comprimido_de`, `half` = "meio comprimido", `unknown`), frequency paraphrases ("de oito em oito horas", "2x ao dia", "de manhã e de noite"), negation/hedging ("nega alergia", "não tem diabetes", "acho que tomou"), in-utterance corrections ("não, espera, eram 20 mg"), numbers spoken as words, disfluencies, interruptions with `[fala sobreposta]`, ASR noise (homophones, dropped negations, 15/50-style digit confusions, drug misspellings).
* **Measured template diversity** (`core/eval/diversity.mjs`, equal-size comparison, 48 vs 48 records, seeded sample): distinct sentence skeletons **53 (template) vs 494 (diverse) = 9.3x**; skeleton ratio 0.083 vs 0.490; vocabulary 255 vs 515; distinct-sentence ratio 0.324 vs 0.562; skeleton 4-gram distinctness 0.079 vs 0.585; all 48 template records have exactly 2 speakers.
* **Baseline scores drop** (rule-based baselines = `core/components/extractors.mjs`, unchanged code; micro-F1 over seven sections; bootstrap 95% CI on per-section F1):

| Section | Template (48) | Diverse (320) clean | Diverse ASR-noisy (high) | Diverse clean 95% CI | Frozen test only (71) |
|---|---|---|---|---|---|
| medicacoes | 1.000 | **0.214** | 0.203 | 0.182-0.249 | 0.262 |
| nao_usa | 1.000 | 0.849 | 0.699 | n/a | 0.844 |
| alergias | 1.000 | **0.468** | 0.334 | 0.416-0.526 | 0.484 |
| antecedentes | 1.000 | 0.472 | 0.456 | 0.418-0.525 | 0.576 |
| exame_fisico | 1.000 | 0.313 | 0.277 | 0.279-0.350 | 0.340 |
| prescricao | 1.000 | 0.286 | 0.205 | 0.230-0.344 | 0.308 |
| exames_solicitados | 1.000 | 0.243 | 0.178 | 0.184-0.305 | 0.237 |
| **micro (all)** | **1.000** | **0.354** | 0.297 | | 0.396 |
| HDA duration accuracy | 1.000 | 0.006 | 0.003 | | 0.014 |

The baseline's high S7.8 scores were therefore an artifact of template-generated fixtures (regexes tuned to the fixture phrasing). `nao_usa` stays high because third-party/"não uso mais" patterns are simple.

## 2. Evaluation (`core/eval/`)

* `diverse-eval.mjs`: per-section P/R/F1 + bootstrap CI; **omission** (gold fact missing), **hallucination** (extracted fact whose support is not in the source; in noisy mode the source is the CLEAN transcript), **polarity errors** (negated / hedged / third-party / allergy status flips asserted as patient facts), attribute errors (right entity, wrong dose/unit), **speaker attribution** (support located in the turns, compared to the gold speaker; also end-to-end through a diarizer), **multi-speaker structure** (`evaluateDiarization`: speaker-count recovery, sentence-level speaker accuracy, per-role recall, confusions), per-field clinical F1.
* `critical-ni.mjs`: critical-token **non-inferiority with paired bootstrap CI** per category (recall-difference lower bound >= -2 pp; INCONCLUSIVE below a reference-token floor). `calibration.mjs`: reliability bins / ECE / Brier. `shadow-report.mjs`: shadow-mode comparison report. `readiness.mjs`: see section 6.
* Results on the diverse set (all counts are real, from `eval-diverse`):
  * Baseline errors (clean, 320 records): omissions **2159**, polarity errors **168**, attribute errors 199, other false positives 249, unsupported-by-source hallucinations **0**, speaker-attribution errors 0/759 checked. On noisy input: hallucinations (facts caused by ASR corruption, absent from the clean source) **93**, omissions 2308.
  * Honest reading: hallucination = 0 and attribution = 0 on clean input are **structural** for an extractive, sentence-supported baseline (it cannot fabricate and it quotes the speaker's own sentence); the detectors are validated by test systems that do fabricate / flip / misattribute (oracle = perfect; injected fabricated fact detected 320/320; swapped diarizer -> >50% attribution errors). The informative speaker finding is end-to-end: with the S7.8 fake diarizer feeding the baseline, **174 of 759 (22.9%)** correctly extracted facts are attributed to the wrong speaker.
  * Diarization (the only diarizer is the fake rule-based double): speaker-count recovery 100% on template vs **54.7%** on diverse; sentence-level speaker accuracy 97.3% vs **65.6%**; recall for `acompanhante` and `enfermeiro` = **0** (the double only knows medico/paciente).
  * Calibration of the baseline's structural confidence (derived from field completeness, not model-provided): ECE **0.110** on template (accuracy 100%, n=129) vs **0.368** on diverse (accuracy 31.1%, n=746; the 0.4-0.6 confidence bin is 6% accurate).
  * Critical-token non-inferiority (low-noise ASR variant as baseline vs high-noise as candidate, margin 2 pp, min 100 reference tokens): verdict **INFERIOR**; INFERIOR in medicamento (-6.2 pp, CI lower -9.0), dose, unidade, negacao (-10.2 pp), numero, alergia; NON_INFERIOR in exame. Same-text comparison yields no INFERIOR category (tested).
  * Shadow-mode report (`rule_based.*` served, `fake.*` shadow, 60 diverse records, medicacoes and alergias): served output byte-identical to the primary-only control in all 120 runs, provenance complete, shadow differs (it is a deliberately naive double).

## 3. Splits and releases (`core/dataset/diverse-splits.mjs`, `core/fixtures/diverse/splits-manifest.json`)

* 70/10/20 hash split by protected group with near-duplicate clustering (3-shingle Jaccard >= 0.5 forces both records into one split). Result: train 212 / validation 37 / test **71**. Independent audit (all cross-split pairs, not only clustered ones): group leakage 0, owner leakage 0, cross-split near-duplicates 0; the maximum natural cross-split Jaccard is below the 0.5 threshold (only the 10 injected pairs exceed 0.3 anywhere in the corpus, and the splitter keeps all 10 together).
* **Frozen test set**: digest `653edf11110b36d9b5ec678be36bcf190950bbbd9892a1575deb9b083de31f0d` pinned in the manifest **and** in `tests/core/splits.test.mjs`.
* Versioned releases (semver + digest chain, genesis zeros): a frozen-test change requires MAJOR, train/validation change at least MINOR, version must increase, no-op releases refused, chain/parent/digest verified. Tampering with a test record, moving an id, forging the pinned digest or the gold digest is detected by `verifyManifest`.

## 4. S6.2 signed envelope (`core/export/`)

* `chain.mjs`: re-implementation of the V5.23 chain rules (not a copy); `tests/core/export.test.mjs` cross-checks it against `planEncounterExport` over 14 valid/tampered chain cases (every reason ours raises is raised by V5.23).
* `envelope.mjs`: Ed25519 (ephemeral in-memory test key; private key never leaves the signer closure) over a versioned, domain-separated encoding of the 13 S6.2 claims (issuer, key_id, audience, environment, schema_version, owner_id, encounter_id, count, head, snapshot_digest, issued_at, expires_at, nonce); TTL <= 15 min; trust store pins keys by **SPKI sha256**; verifier checks expectations supplied by the verifier (issuer/audience/environment/scope), never the envelope's own claims; single-use nonce store; revocation is sticky.
* `authorize.mjs`: envelope + chain + **rights gate** (`evaluateRights`, default deny). The envelope proves integrity/issuer only and never grants rights; rights are re-read from a live grants source immediately before release; refused rights do not burn the nonce.
* Adversarial tests (all pass): forged and bit-flipped signatures, attacker key with a trusted key_id, unpinned key, pin mismatch, wrong key type, wrong audience/environment/issuer/scope, expired, not-yet-valid, bad clock, replayed nonce, swapped / reordered / altered snapshot, extra claims and `valid:true` smuggling, revoked key, revoked grant (including revocation racing the check), expired / wrong-purpose / wrong-task / wrong-tuple grants.

## 5. Model registry + license evaluation (`core/training/model-registry.json`)

* 25 entries: **20 `VERIFIED_OFFICIAL`, 5 `UNVERIFIED`** (Bode, Sabiá-3, and the three S7.8 placeholders). Facts were read on **2026-11-29** from Hugging Face model pages/cards via WebFetch (a summarizing fetcher: values were relayed by it, not read raw — a human must re-read each card/LICENSE before any decision). `VERIFIED_OFFICIAL` means only that the license identifier (and where noted gating/terms) was shown by an official page. License use-rights for permissive licenses are the standard reading of the SPDX id; custom licenses (Llama 3.1, Gemma, Mistral Research) carry their terms only as far as the page showed them (Gemma 3's Terms of Use text was NOT read: the official terms URL redirected to another host and was not followed, so its use rights are `UNVERIFIED`).
* Approval flags (`license_reviewed`, `commercial_use`, `fine_tuning_allowed`, `redistribution_allowed`, `reviewed_by`...) are **false/null for all 25**; `license_facts` are inputs to a human review, not approvals. Tests prove the gate refuses every model, is not fooled by `license_facts`/`verification_status`/string `"true"`, rejects unknown fields, and only passes when all flags + a named reviewer + evidence are present (test-only registry).
* Reconciliation with `docs/research/MODELOS-ABERTOS-PTBR.md` (the file lives in `S78-PESQUISA/`, outside this repo):

| Claim in the research note | Result |
|---|---|
| Whisper large-v3-turbo MIT, 809M | **Confirmed** (card: mit, 809M) |
| Whisper large-v3 "MIT base" | **Conflict**: official card says `apache-2.0`; registry follows the card |
| zuazo/whisper-large-v3-pt Apache-2.0; freds0 distil MIT | **Confirmed**; training-data provenance not audited |
| Parakeet-TDT-0.6B-v3: license conflict NGC vs build.nvidia | HF card says `cc-by-4.0`, pt listed, 0.6B; NGC/build.nvidia pages not re-read; pt-BR vs pt-PT training claim **not confirmed** |
| Canary-1B-v2 NOT VERIFIED | Now cc-by-4.0, 978M, pt listed (**confirmed**) |
| pyannote community-1 CC-BY-4.0 gated | **Confirmed**; page states no attribution text beyond CC-BY; internal mirroring under the conditions **not verified** |
| pyannote 3.1 MIT per GitHub mirror, official unconfirmed | Official page shows MIT, gated, requires accepting conditions of `segmentation-3.0` too (**confirmed**) |
| Qwen3 4B/8B/14B Apache-2.0 | **Confirmed** (4.0B / 8.2B / 14.8B); 2507 variants not checked |
| Gemma 4 Apache-2.0 | **Confirmed** for E4B only (card page; gating not stated); other sizes not checked |
| Gemma 3 custom terms | License id `gemma` + gating **confirmed**; terms content **not read** |
| Llama 3.x community license (secondary source) | Terms **confirmed from the official model page** (700M MAU, "Built with Llama", "Llama" naming for derivative models, AUP, gated); full text not read; fine-tune permission not explicitly confirmed |
| Mistral Small 3 Apache-2.0 | **Confirmed** (2501 and 3.2 cards); "Ministral 3 family Apache" **not checked** — note `Ministral-8B-Instruct-2410` is the Mistral **Research** License (commercial use needs a separate license): do not assume Ministral = Apache |
| Phi-4-mini NOT VERIFIED | MIT, 3.8B, Portuguese listed (**confirmed**) |
| Tucano Apache-2.0, <= ~2.4B | **Confirmed** (2b4 = 2.44B, 1b1 = 1.1B); extraction capability unverified |
| Bode MIT vs Llama 2 conflict | **Confirmed as unresolved** (card metadata MIT, base Llama 2): stays `UNVERIFIED` |
| Sabiá-3 API-only | **Not verified** (no official page read) |
| VRAM estimates (0.5-0.6 B/param) | Registry uses `params_b*0.55+1.0` GB; an estimate, not a measurement |
| Not checked at all | wav2vec2 pt-BR checkpoints, medical pt-BR ASR, dataset licenses (HealthQA-BR, MedPT, SemClinBr...), WER benchmarks, rental GPU prices |

## 6. Routing, shadow, fallback, readiness (`core/components/managed-router.mjs`, `core/eval/readiness.mjs`)

* Managed router: versioned configs (strictly increasing semver, validated before activation, frozen, digest-stamped, rollback), per-adapter circuit breaker (threshold/cooldown, half-open probe), per-attempt timeout, deterministic chain `primary -> fallbacks -> api_chatgpt.<component>` (the current-API adapter stub or an injected client), shadow on a frozen clone that can never alter output (mutation, throw, hang and open-breaker cases tested), provenance stamped (provider, model, model_version, pipeline_version + component, adapter, kind, config version/digest); adapters with degraded provenance never serve.
* Readiness scorecard with explicit thresholds (table in the roadmap): verdicts `NOT_READY` / `SHADOW_ONLY` / `READY_FOR_PILOT_REVIEW`; there is **no** plain "ready". Synthetic evidence can reach at most `SHADOW_ONLY`; `READY_FOR_PILOT_REVIEW` additionally needs real authorized evidence, >= 200 items, a named clinical sign-off and an authorization-manifest digest, and still is not clinical validation. Every row carries `NOT_CLINICALLY_VALIDATED`. Computed on the baseline over the frozen test split: **11/11 components `NOT_READY`** (7 for failed thresholds, 4 with `NO_EVIDENCE`; the 71-record test split is also below the 300-item synthetic minimum).

## 7. Fine-tuning prep (`core/training/sft-builder.mjs`, `configs/*.diverse.template.json`)

`buildSftDataset` verifies the manifest/digests, reads only train/validation (the test split is never read; a train record near-duplicating a test record aborts), enforces synthetic-only + per-record training rights, optionally adds ASR-noisy inputs with CLEAN targets (train only), re-scans every turn text and target string for PII (fail-closed), and returns chat JSONL strings + a report (`test_split_touched:false`, per-file sha256). `planSftDryRun` adds the license gate and prints a plan with `executes_training:false`. `formatters.mjs` gained a `structuring` task (all sections). Built with the shipped data: structuring train 424 examples (212 clean + 212 noisy), validation 37, 0 PII findings. **No training executed; no model downloaded.**

## 8. Tests actually run (`core/run-tests.sh`, bundled Node v24)

* `node --test tests/core/*.test.mjs tests/nexa-core-capture-eligibility.V523.test.mjs`: **115 tests, 115 pass, 0 fail** (110 in `tests/core/` over 14 files + 5 pre-existing V5.23). S7.8 baseline was 64 tests.
* `core/run-tests.sh --count`: **67,298 assertion calls executed** (sum over the 15 test processes; loops over 320 records and over all-pairs checks dominate this number — it is an execution count, not a count of distinct claims).
* Existing tests changed: `training.test.mjs` (the shipped registry now holds real candidates, so `license_id === 'UNVERIFIED'` is required only of entries that are UNVERIFIED); `static-safety.test.mjs` (two new explicit writers, `generate-diverse.mjs` and `build-manifest.mjs`). No other S7.8 test was weakened.

## 9. Limits and caveats (read before quoting any number)

1. The diverse set is **generated by the same author as the baselines** from finite hand-written catalogs (30 complaints, 20 chronic-use meds, ~9 antecedents...). Skeleton ratio 0.49 means it still repeats structure. It is harder than the S7.8 templates, but it is not natural speech and not an independent benchmark. Baseline scores on it measure robustness to the perturbations I chose, not real-world accuracy.
2. Gold labels are generator ground truth; hedged/negated facts are intentionally excluded from positive labels (a policy choice).
3. Critical-token lexicon (`core/lexicon`) knows generic drug names only; brand names are not critical tokens, so ASR damage to brands is invisible to `criticalNonInferiority`.
4. The frozen test split has only **71** records; CIs are wide and below the readiness sample floor.
5. Signed envelope: lab code; in-memory nonce store (not durable), ephemeral keys, no custody/rotation/worker/ACL, no real data path. Offline code cannot prove authority.
6. Registry facts came through a summarizing fetch tool and were not cross-checked against raw LICENSE files; flags remain unapproved. Several candidates' fine-tune/redistribution rights are `UNVERIFIED` by design.
7. No ASR/LLM/diarization model ran anywhere; WER/DER on audio and on real or model-generated outputs are **not measured**. ASR is exercised only through simulated noise.
8. PII detection is a heuristic (it even flags `paciente: Tenho`-style prefixes, hence the builder scans content surfaces rather than prompt prefixes); not proof of de-identification.

## 10. Not done

Training, model download/execution, real-audio evaluation, real/authorized data, clinical review, legal/DPO review, human license approval of any model, hosted envelope worker, durable nonce/grant stores, key custody, WER/DER measurement, cost figures (none sourced), push/PR.
