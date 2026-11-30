# NEXA S7.8 — NEXA Core offline infrastructure (report)

**SYNTHETIC — NOT CLINICALLY VALIDATED.** Branch `local/nexa-s78-core-offline` (from `local/nexa-s76-desktop-candidate` e9d7d9f). Local commits only; nothing pushed. Gate C remains NO-GO 0/19; this work changes no served file, no `.github`, no hosted state.

## What exists (all under `core/`, tests under `tests/core/`)

1. **Schemas** (`core/schemas/`): capture record envelope, provenance, rights/consent grant (tuple owner|encounter|task|purpose|modality|source_policy, revision, expiry, revocation), review/correction history (digest-chained, role-checked), QC flags, dataset manifest, integrity manifest, authorization manifest. Hand-written engine; `schema_version` on every top-level record; unknown fields rejected at every depth.
2. **Dataset pipeline** (`core/dataset/`, `core/cli/build-dataset.mjs`): validate, PII scan (CPF, CNPJ, RG, telefone, e-mail, CEP, nomes by heuristic with drug/exam allowlist, data de nascimento, prontuário), exact + shingle near-duplicate detection, salted hash group-aware split (near-dup clusters forced into one split), per-split rights gate (training != evaluation, sticky revocation, fail-closed), manifest with per-file SHA-256 + overall digest + quality report, verifier. CLI refuses paths outside `os.tmpdir()` (symlink/`..` aware) without `--allow-path`, refuses non-synthetic input without a valid `--authorized-manifest` and never auto-issues grants for non-synthetic data.
3. **Components** (`core/components/`): 11 contracts, registry (provenance validated at registration), router (per-component provider, fallback chain, shadow-compare that cannot affect output, provenance stamping), adapter contract suite, fake adapters for all 11 components, `rule_based_baseline` medicações/alergias, `api_chatgpt` stub (no network code; throws `API_CLIENT_NOT_INJECTED`; blocks requests containing PII).
4. **Eval** (`core/eval/`): WER/CER, per-category critical-token recall/precision (medicamento, dose, unidade, negação, número, exame, alergia), omission/hallucination/unsupported/polarity checks, seeded bootstrap CI, non-inferiority rule (WER increase <= 1.0 pp AND no net loss of critical tokens in any category), JSON + Markdown reports with mandatory banner, API-vs-Core comparison API.
5. **Fixtures** (`core/fixtures/`): seeded generator + checked-in JSONL, 48 original fictitious consultations (12 multi-encounter groups), pinned SHA-256 `6abe92df824920904e827246373d589737100cdbeed8f7b7d9ceb45a98c172a6`.
6. **Training prep** (`core/training/`): chat/instruction SFT formatters (train/validation only; machine/physician-only labels refused), LoRA/QLoRA config templates, license gate over `model-registry.json` (all entries `license_reviewed:false`, no model approved), dry-run planner (never trains, downloads or writes).
7. `core/README.md` (architecture, ASCII data flow, "NOT A VALIDATED CLINICAL MODEL"), `core/run-tests.sh`, `core/count-assertions.mjs`.

## Test results actually run (Node v24 bundled with ChatGPT.app; `core/run-tests.sh`)

* `tests/core/*.test.mjs` (8 files): **59 tests, 59 pass, 0 fail**; **1783 assertion calls executed** (`--count`, loops counted per iteration).
* Including the pre-existing `tests/nexa-core-capture-eligibility.V523.test.mjs` (unchanged, still green): **64 tests, 64 pass, 0 fail**; 1871 assertion calls.
* Adversarial coverage includes: group leakage, near-duplicate split sharing, expired / revoked / not-yet-valid / ambiguous grants, training-vs-evaluation grant separation, PII in text and PII non-echo in quarantine, forged dataset/integrity digests, tampered files, unexpected files, path escape (`..`, symlink), non-synthetic refusal, forged/expired/revoked authorization manifests, adapter provenance forging, shadow mutation/failure, license-gate flag omissions, string `"true"` flags, test-split refusal for training, static offline/zero-dependency/no-stray-write checks.

## Baseline vs placeholder (honest labeling)

* **Baseline (measured on synthetic fixtures only):** `rule_based.medicacoes`, `rule_based.alergias` — regex+lexicon heuristics tuned to the fixture phrasing; they score >= 0.95 precision/recall on the fixtures *because the fixtures are template-generated*. Not evidence of any real-world performance.
* **Test doubles:** all `fake.*` adapters (including deliberately naive medicações/alergias that leak distractor drugs and flip allergy polarity), the simulated ASR profiles used to exercise the non-inferiority rule.
* **Placeholders/stubs:** `api_chatgpt.*` (interface only), `model-registry.json` entries (`open-*-candidate` ids, license `UNVERIFIED`), training config templates (`REPLACE_WITH_*`), `core_model` adapter kind (reserved, none exists).

## Explicitly NOT done

* No training run, no model or dataset download, no network access, no hosted service contact, no push.
* No real patient data; no real audio; no ASR/LLM model of any kind; no Core model exists.
* No clinical validation, no claim of clinical accuracy; PII scan is a heuristic, not proof of de-identification.
* No legal/DPO review, no license review of any model (registry has zero approved models), no rights authority source: `--authorized-manifest` is structural and fail-closed but cannot prove authority offline.
* No signed export envelope / isolated export worker / Ed25519 proof (S6.2 lab work) and no integration with `experimental/nexa-core-capture-eligibility.V523.mjs` beyond keeping it untouched and tested; V5.23 chain-verification logic is not re-implemented in `core/`.
* No audio processing; the ASR component is exercised only through a synthetic-reference fake.
* No changes to `index.html`, served files, `.github`, `labs/`, `experimental/`.
