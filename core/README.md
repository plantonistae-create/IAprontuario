# NEXA Core (offline, synthetic-only infrastructure)

> **NOT A VALIDATED CLINICAL MODEL.** Nothing in `core/` is clinical software, nothing has been validated on patients, and no result produced here supports a clinical claim. Every report carries the banner **SYNTHETIC — NOT CLINICALLY VALIDATED**.

Scope: the offline scaffolding that a future in-house NEXA Core (pt-BR clinical transcription/structuring models) would need: strict record schemas, a rights-aware dataset pipeline, replaceable component interfaces with adapters and a router, a reproducible benchmark harness, original synthetic fixtures, and fine-tuning *preparation* (no training). It contains **no network code, no model weights, no real data, no dependencies** (Node built-ins only; enforced by `tests/core/static-safety.test.mjs`). It does not touch `index.html`, any served file, or `.github`.

## Layout

| Path | What |
|---|---|
| `core/lib/` | hashing, canonical JSON, seeded PRNG, JSONL, `CoreError` |
| `core/lexicon/` | small original pt-BR lexicon + critical-token extractor (medicamento, dose, unidade, negação, número, exame, alergia) |
| `core/schemas/` | versioned strict schemas (unknown fields rejected): capture record, provenance, rights grant, review history, QC flags, dataset/integrity manifest, authorization manifest |
| `core/dataset/` | PII detection, dedupe, group-aware split, rights gate, pipeline + writer + verifier |
| `core/cli/build-dataset.mjs` | CLI over the pipeline (tmpdir-only unless `--allow-path`; synthetic-only unless a valid `--authorized-manifest`) |
| `core/components/` | 11 component contracts, registry, router (fallback, shadow-compare, provenance stamping), managed router (versioned config, breaker, timeout, API fallback), contract suite, adapters |
| `core/eval/` | WER/CER, critical-token recall/precision, fidelity, bootstrap CI, non-inferiority rule, JSON+Markdown reports; S7.9: gold-based section F1 / omission / hallucination / polarity / speaker attribution (`diverse-eval`), diarization structure, template-diversity, calibration, critical-token NI with CI, shadow report, readiness scorecard |
| `core/fixtures/` | `generate.mjs` (seeded) + checked-in `synthetic-consultations.jsonl` (48 TEMPLATE consultations) + digest; `diverse/` (S7.9): seeded generator, 320 diverse consultations + gold sidecar, digests, `splits-manifest.json` (frozen test digest + release chain) |
| `core/radar/` + `core/schemas/radar-record.mjs` | Radar 3.3: versioned Radar consult record (rides on chain kind `radar`), builder from the controller snapshot, tamper-evident change log, A/B/C/D data-class split, verifiable export manifest (real-data export disabled, training disabled) |
| `core/export/` | S6.2 lab: Ed25519 signed export envelope (ephemeral key, SPKI-pinned trust store, nonce store), V5.23-compatible chain verification, export authorization with rights-gate recheck |
| `core/training/` | SFT formatters, config templates, license gate + registry (25 candidates, 20 VERIFIED_OFFICIAL license ids, nothing approved), dry-run planners, SFT dataset builder over the diverse train split |
| `tests/core/` | `node:test` suites; run with `core/run-tests.sh` |

## Data flow

```
 SYNTHETIC JSONL (synthetic:true, source_policy:synthetic)
        |
        v
 [1 validate]--bad schema / unknown field / non-synthetic / dup id--> quarantine.jsonl (codes only, never text)
        |
        v
 [2 PII scan: CPF CNPJ RG tel e-mail CEP nome DN prontuário]--hit--> quarantine
        |
        v
 [3 dedupe]  exact dup -> dropped (smallest id kept)
        |    normalized near-dup (shingle Jaccard) -> CLUSTERED, forced into one split
        v
 [4 split by protected group + near-dup component, salted hash]  (no group in two splits)
        |
        v
 [5 rights gate per split: train/validation need `training` grant, test needs `evaluation` grant;
        |   tuple owner|encounter|task|purpose|modality|source_policy; expired/revoked/missing => blocked;
        |   machine_generated labels never reach training]
        v
 train.jsonl validation.jsonl test.jsonl quarantine.jsonl quality-report.json
        + manifest.json (per-file SHA-256, overall digest, banner) + integrity.json
        |
        +--> core/training: formatters (train/validation only) -> license gate -> dry-run PLAN (no training)
        +--> core/eval: baseline vs candidate -> non-inferiority decision -> JSON/Markdown report

 Components (runtime, separate from the dataset flow):
   input -> router --primary--> adapter --(error/invalid output)--> fallback chain
                  \--shadow--> candidate adapter (frozen input copy; diff logged; NEVER affects output)
   router stamps provenance {provider, model, model_version, pipeline_version} on every result
```

## Adapters, honestly labeled

* `fake.*` — deterministic test doubles. `fake.medicacoes` and `fake.alergias` are deliberately naive (no negation / third-party handling) so they make useful shadow candidates.
* `rule_based.medicacoes`, `rule_based.alergias` — kind `rule_based_baseline`: regex + lexicon heuristics **tuned to the phrasing of the synthetic fixtures**. They score high on those fixtures because the fixtures are template-generated; this says nothing about real speech.
* `api_chatgpt.*` — interface/mapping stub only. No network code; `run` throws `API_CLIENT_NOT_INJECTED` unless the caller injects a client. Requests are refused if the PII heuristic fires.
* No Core model exists yet (`kind: core_model` is reserved).

## Principles inherited from the V5.23 / S6.2 contracts (kept, not weakened)

Capture is not eligibility; provider output is never a training label; a physician correction is not a Core review; identity is pseudonymized with a caller-supplied salt (>= 16 chars, never written); provenance must be complete (not `unreported`); rights are per-tuple, expiring, revocable (revocation is sticky), and training never implies evaluation. `experimental/nexa-core-capture-eligibility.V523.mjs` and `labs/` are untouched and their test still runs in `core/run-tests.sh`.

## S7.9 (phase 2)

See `docs/NEXA_S79_CORE_PHASE2_REPORT.md` (real counts and honest limits) and `docs/NEXA_S79_CORE_ROADMAP.md`. `node core/cli/eval-diverse.mjs` reproduces every reported number. The rule-based baselines score ~1.0 on the 48 template fixtures and ~0.35 micro-F1 on the 320 diverse ones: the template scores were an artifact.

## S8.0 (phase 3)

Experimental evaluation of components that might progressively replace the OpenAI API: `docs/NEXA_S80_CORE_PHASE3_REPORT.md` (validation + the single frozen-test run), `docs/NEXA_S80_CORE_COMPONENTS.md` + `core/components/specs/*.json` (11 component specs: candidates with license/AUP/hardware/pt-BR facts, benchmark definitions, abstention, fallback, measurement method). `core/components/v2/` holds the rule/statistical baselines (extractors, cue diarizer, attribution, verifier, abstention, record+radar); `core/eval/critical-errors.mjs` scores critical-error rates (critical omission, hallucination, medication error, negation inversion, wrong speaker) with bootstrap CIs as PRIMARY metrics; `core/bench/run.mjs` benchmarks any adapter (a user-provided local command is supported but DISABLED by default, `shell:false`, synthetic data only); `core/dev/dev-data.mjs` exposes only train+validation; `core/frozen/run-frozen-once.mjs` is the only module that reads the frozen test split and refuses to run twice without `--unfreeze-reason`. Registry: 33 entries, 27 VERIFIED_OFFICIAL / 6 UNVERIFIED, none approved, `license_risk` incl. AUP-medical flag. All 11 components remain NOT_READY.

## Limits

PII detection is a conservative heuristic, **not** proof of de-identification. `--authorized-manifest` is validated structurally and fail-closed (digest binding, expiry, revocation, purposes, task, de-id attestation) but offline code cannot prove authority; real data additionally needs legal review (DPO), explicit grants, and the S6.2 signed-envelope worker, none of which exist here. No model is license-approved.

## Run

```
core/run-tests.sh
node core/fixtures/generate.mjs --write          # regenerate fixtures (digest test will tell you to update the pin)
node core/cli/build-dataset.mjs --input in.jsonl --out /tmp/x/out --seed s --salt <>=16 chars>
node core/training/dry-run.mjs --config core/training/configs/lora-sft.template.json --dataset /tmp/x/out
```
(use the bundled Node 24 path if `node` is not on PATH)
