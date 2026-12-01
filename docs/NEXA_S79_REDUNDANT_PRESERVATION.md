# NEXA S7.9 — Redundant clinical-audio preservation lab (OFFLINE, simulated)

Branch `local/nexa-s79-preservation-lab` (from `local/nexa-s78-pr-core-offline`). Status: **laboratory only**. Nothing here is wired to the app, to Supabase, to AWS or to any network. No file outside `preservation/`, `tests/preservation/` and this document was changed; `index.html`, `.github/` and `supabase/` are untouched. All data is synthetic random bytes, never clinical audio.

Goal (highest priority of the project): **never lose clinical audio**. The engine models what must be true before the product may say "this chunk is preserved", and how a session is rebuilt when the device, a provider, a key custodian or a manifest copy is gone.

## 1. Architecture

```
 recording device (browser/app)                       independent remotes (any 2+ vendors/regions)
 ┌──────────────────────────────────────────┐       ┌──────────────────────┐  ┌──────────────────────┐
 │ MediaRecorder chunk (plaintext, in RAM)  │       │ PRIMARY provider     │  │ SECONDARY provider   │
 │        │ AES-256-GCM, AAD=owner|enc|ses|seq│      │ c/<handle>/<seq>     │  │ c/<handle>/<seq>     │
 │        ▼                                  │  put  │ m/<handle>/<index>   │  │ m/<handle>/<index>   │
 │ local encrypted vault (durable) ──────────┼──────►│  (ciphertext +       │  │  (ciphertext +       │
 │        │ readback (re-read+digest)        │ +read │   signed manifest    │  │   signed manifest    │
 │        ▼                                  │ back  │   records only)      │  │   records only)      │
 │ Replicator + JSON-lines journal (tmpdir)  ├──────►│  opaque handle,      │  │  opaque handle,      │
 │   backoff 500ms..cap, injected clock      │       │  no raw ids, no keys │  │  no raw ids, no keys │
 │   crash-safe, idempotent, no duplicates   │       └──────────────────────┘  └──────────────────────┘
 │        │                                  │
 │ Signed manifest (Ed25519, hash chain,     │       key custody (never co-located with ciphertext)
 │  per-chunk digest, seal+count, revoke)    │       ┌─────────────┐ ┌─────────────┐ ┌─────────────────────────┐
 │        │ DEK wrapped for >=2 providers ───┼──────►│ KMS-like A  │ │ KMS-like B  │ │ OWNER recovery (offline)│
 └────────┴─────────────────────────────────┘       │ (vendor 1)  │ │ (vendor 2)  │ │ X25519 key = Shamir k/n │
                                                     └─────────────┘ └─────────────┘ └─────────────────────────┘
 NEW DEVICE: list handles on providers -> read+verify manifest -> unwrap DEK via ANY one recipient -> verify digests
             -> decrypt with AAD -> recovery report (verified / missing / corrupt)  [no local profile needed]
```

Module map (`preservation/`): `providers.mjs` (interface + Memory/Fs/Faulty fakes) · `shamir.mjs` (GF(256) k-of-n, from scratch) · `envelope.mjs` (chunk AEAD, KMS-like fakes, owner recipient, keyring) · `manifest.mjs` (signed hash chain + verifier) · `replicator.mjs` (dual-remote replication, readback, journal, backoff, scrub) · `session.mjs` (producer side) · `recovery.mjs` · `retention.mjs` · `audit.mjs` · `separation.mjs` · `sim/world.mjs`, `sim/scenarios.mjs`.

### Definitions that the invariants enforce
- **local-durable**: chunk ciphertext written to the local vault and re-read with matching digest. Not "preserved".
- **preserved**: local-durable AND >=1 remote has the chunk with a **readback-verified** digest AND that same remote holds the manifest prefix up to the record that names the chunk (so the chunk is recoverable from that remote alone).
- **redundant**: the same on >=2 independent remotes. Policy is configurable (`preservedMinRemotes`, `redundantMinRemotes`).
- **lost**: local copy gone before any remote copy existed. Reported as such; never promoted.

Simulator invariants (`sim/scenarios.mjs`, function `check`):
- **I1** at the moment a chunk is first reported preserved, reading the RAW stores (bypassing fault wrappers and replicator state): local holds it, >=1 remote holds the exact digest, and that remote holds the manifest record naming it. (Later upgrade to *redundant* may be repaired from a verified remote, so local is only required at first confirmation.)
- **I2** every confirmed chunk is recoverable from the remotes alone given one key recipient (owner shares), byte-exact.
- **I3** no duplicates: object counts per remote equal what was submitted; manifest chains verify without duplicate-chunk warnings.
- **I4** the replicator's `lost` set equals the recovery report's `missing` set; no lost chunk is ever reported preserved.

## 2. Design notes per component
1. **Provider interface**: `put(key, bytes, {overwrite})`, `get`, `head`, `list(prefix)`, `delete(key, guard)`. `put` is idempotent for identical bytes; different bytes on an existing key is `EXISTS_DIFFERENT` (the replicator then deliberately overwrites with readback, which is how partial-write leftovers heal). `delete` throws unless handed a guard minted by the retention module (WeakSet-registered; forged objects are refused). `FaultyProvider` is driven by a seeded RNG and the injected clock: outage windows, latency (advances only the fake clock), partial writes (truncated bytes stored + error), corrupt reads, rate limits, eventual consistency (new keys invisible for N ms), corrupt-on-write (acks success, stores damage).
2. **Replicator**: order per remote is manifest prefix (strictly in order, each record read back) then chunks (put, readback, digest compare). Remote-wide failures (unavailable / rate-limited / readback mismatch on the manifest) put the whole remote into exponential backoff (`baseMs*2^n`, cap, seeded jitter); chunk-scoped failures back off per chunk. Journal = append-only JSON lines; a torn last line is trimmed on load, corruption mid-file refuses to start (`JOURNAL_CORRUPT`). The manifest record is signed and journaled **before** anything is pushed, so a crash can never create two different records at one index. Crash-point enumeration (every `hook` call, 79 points for a 3-chunk session, half with a torn journal tail) converges to exactly-once state. `scrub()` re-verifies remote copies and re-queues damaged ones (repair from local, else from the other remote).
3. **Envelope/custody**: per-session 256-bit DEK; chunk object = `NXP1|iv|tag|ct`; AAD = `owner|encounter|session|seq` (ids validated against `|` injection), so swaps across sessions, owners, encounters and seq positions fail authentication. IV is synthetic (HMAC of key, AAD and plaintext digest): resubmitting the same chunk after a crash yields identical bytes (idempotence) and a different plaintext for the same seq never reuses an IV. DEK is wrapped for >=2 recipients from >=2 distinct providers (`CUSTODY_NOT_REDUNDANT` otherwise): `KmsLikeRecipient` fakes "A" and "B" (AES-GCM under a master key never exported, wrap bound to the session handle) and the offline owner recipient (X25519 ECIES; the private key exists only as Shamir shares, 2-of-3 by default). Shamir: GF(2^8) with the AES polynomial, shares carry a 32-bit secret check so wrong/insufficient sets are detected rather than silently wrong; duplicates, mixed sets and a bad share beyond k are rejected. The session identifiers are stored **encrypted under the DEK** in the init record; providers only see an opaque HMAC handle and sequence numbers.
4. **Manifest**: one provider object per record (never rewritten): `{v,handle,index,prev,type,body,ts,hash,sig}`. Verifier detects tamper (`TAMPERED`, `BAD_SIGNATURE`), gaps/truncation (`GAP`, `CHAIN_BROKEN`, `SEAL_COUNT_MISMATCH`, anchor `TRUNCATED_OR_ROLLED_BACK`), reordering, replay (`REPLAYED_RECORD`, duplicate chunk record warning, cross-session `WRONG_SESSION`), forks (`detectFork`, anchor `FORK`) and rights escalation in `init` (`RIGHTS_ESCALATION`). Whole-chain forgery is detectable only when the signer fingerprint is pinned out of band (recovery warns `SIGNER_NOT_PINNED` otherwise).
5. **Recovery**: reads every reachable provider's manifest, refuses if two valid chains fork, uses the longest valid chain, unwraps the DEK from any non-revoked presented recipient, checks every provider's copy of every chunk (status per copy: ok/missing/corrupt/unreachable), decrypts the first good copy. If the key is unavailable it still reports digest-verified presence (`present_encrypted_no_key`). If manifest tails were lost but chunk objects survive, authenticated orphans are recovered and flagged `recovered_unmanifested`.
6. **Retention/deletion**: `retainDays` window, legal hold, tombstone + grace (`graceDays`) + second authorization by a *different* principal + execution; cancel path; logout hook is a proven no-op; every refusal is audited. Audit log is hash-chained, allow-listed actions and metadata keys, salted HMAC for actor and target, forbidden-substring guard for known plaintext ids.
7. **Separation**: init record pins `purpose=assistential_preservation` and all rights false; verifier rejects anything else. Tests feed every artifact the module produces into `core` (`validateCaptureRecord`, `validateGrant`, `buildDataset`) and assert zero accepted rows; a core-valid record is still blocked by the rights gate without a separate grant; the module never imports `core/`.

## 3. Threat / failure matrix
| Failure or attack | Mitigation modelled | Where tested | Residual risk |
|---|---|---|---|
| Primary or secondary provider outage during recording | other remote preserves; local keeps durable copy; backoff + resume | `outage_during_recording`, `both_down_then_up`, `network_flapping` | both down + local lost before upload = loss (reported `lost`) |
| Local vault/device lost mid-session | confirmed chunks live on remotes; unconfirmed reported lost precisely | `perfect_local_loss_mid_session` | chunks not yet uploaded are unrecoverable by design; shrink with small chunks + fast upload |
| Network flapping, rate limits, latency | per-remote and per-chunk exponential backoff, idempotent puts | `network_flapping`, 60-minute scenario | none new |
| Partial/truncated write, silent corruption on write | mandatory readback + digest; overwrite heal | `replicator`, `secondary_corrupt` | provider that lies consistently on readback AND write is only caught by the other remote |
| Bit rot at rest after confirmation | `scrub()` + repair from other copy | `secondary_corrupt` | scrub cadence is an operational choice (not scheduled here) |
| Eventual consistency | readback miss is a retry, not a confirmation | `network_flapping` | real vendor semantics differ (see limits) |
| Crash at any pipeline step, torn journal | journal replay, sign-before-push, idempotent sealing | `crash_point_enumeration`, crash storm | journal fsync not modelled; DEK/signer persistence is the host's job |
| Duplicate / out-of-order delivery | seq-keyed dedupe, conflict refused, seal needs 0..n-1 | `duplicate_delivery`, `out_of_order_delivery` | none new |
| Provider reads clinical content | AES-256-GCM, no key at provider, opaque handle | `envelope` segregation test | traffic metadata (sizes, timing, chunk count) visible |
| Key custodian reads content | custodian sees only wrapped DEKs, never ciphertext | `envelope` segregation test | a party holding BOTH custody and storage can decrypt: keep them contractually/technically separate |
| One KMS/vendor account closed or unavailable | DEK wrapped for 2 KMS vendors + offline Shamir | `key_custodian_unavailable` | Shamir ceremony and share safekeeping are human processes |
| Chunk swap across sessions/owners/seq | AAD binding + manifest digest | `envelope`, `ten_consecutive_sessions` | none known |
| Manifest tamper / truncate / reorder / replay / fork | signed chain, anchor, fork detection | `manifest`, `recovery` | forgery by an attacker holding the signing key; unpinned first-use trust |
| Compromised recipient | `revoke` record; recovery skips revoked | `recovery` | revocation cannot un-disclose a DEK already unwrapped, only stop future use; old wraps remain |
| Accidental or malicious deletion | tombstone + grace + 2nd authorizer + legal hold + provider guard; logout never deletes | `retention-audit` | an insider with provider-console credentials bypasses app logic (needs object-lock/versioning at the vendor) |
| Audit log tamper | hash chain (detects edits, not wholesale replacement of the tail without an external anchor) | `retention-audit` | anchor the head externally |
| Re-use of preserved audio for training/export | no rights in records; rights only via separate grant; core rejects | `separation` | policy, not just code: needs governance |

## 4. Honest limits: simulated vs real
- **Simulated**: all providers are in-memory/tmpdir objects; "KMS-like" custodians are AES-GCM in-process objects, not AWS/GCP/Azure; time is a fake clock; faults are seeded random draws. 1800 small random chunks stand in for a 60-minute session (the byte size of real audio is not reproduced).
- **Not modelled**: real vendor consistency/durability/SLA behaviour, TLS, authentication to providers, IAM, multipart uploads, multi-GB objects, quotas and billing, clock skew between device and servers, browser storage eviction, iOS/Safari backgrounding, MediaRecorder behaviour, power loss during `fsync` (journal uses append without fsync), concurrent writers from two devices to one session, memory-scraping or side-channel attacks on the device, or a compromised device holding the signing key.
- **Host responsibilities this lab assumes**: the DEK and the Ed25519 signing key are persisted in the app's local encrypted vault across crashes (`exportKey()`); the signer fingerprint is recorded out of band (printed recovery sheet) for pinned recovery; Shamir shares are given to independent people; retention/legal-hold inputs come from real governance.
- **Passing tests means** the logic holds under the modelled faults and seeds run in CI, not that a deployed system is safe. Nothing here has been validated against real providers or real audio, and nothing here is a legal opinion.

## 5. Vendors, regions, costs, legal dependencies
Source: `docs/research/CUSTODIA-E-CONTINUIDADE.md` (the research input dated 2026-11-29; in the working tree it lives outside this branch at `S78-PESQUISA/CUSTODIA-E-CONTINUIDADE.md` and was not copied here). That document is engineering input, **not legal advice**, and marks what it could not confirm as "NÃO VERIFICADO". This lab adds no prices and verifies none. Carried over as-is:
- **Cost**: AWS KMS is listed there at US$ 1 per key per month with a 20,000 requests/month free tier, but sa-east-1 vs região atual (privada) regional pricing is **unverified**; Google Cloud KMS and Azure Key Vault prices and Brazilian-region availability are **unverified**; object-storage prices for S3/Supabase Storage are **unverified**. Any cost for a second storage vendor, cross-region egress, object lock/versioning, or the Shamir ceremony is **unknown** and must be quoted.
- **Region/residency**: Supabase sa-east-1 exists but a project's region cannot be changed in place (new project + migration); whether the current project is in Brazil is unconfirmed in the research. The research flags LGPD art. 33 / ANPD Res. 19/2024 international-transfer questions for KMS in região atual (privada) and for storage outside Brazil as **requiring legal opinion**; the effect of storing only ciphertext with Brazil-held keys is **unverified**. Health data is sensitive (LGPD art. 11); an RIPD and processor/controller contracts are open items.
- **Continuity**: the research identifies the AWS free-plan auto-closure (plan expiry date to be confirmed in Billing, unverified) as a single point of failure: without the CMK all audio becomes unrecoverable. This lab's answer is structural: DEK wrapped for two KMS vendors **plus** an offline Shamir owner key (the research's hybrid (b)+(e) recommendation), and two storage vendors.
- **Per-vendor facts to obtain before a design freeze** (all currently unknown): durability/SLA, object-lock/versioning and delete-protection options, consistency model, egress/API-call pricing, DPA and SCC availability, data-processing locations, account-closure and retention behaviour after non-payment, and a tested export path.
- Two-vendor storage multiplies contract, DPA and legal-review work; it is a business decision, not a code change.

## 6. Mapping to the current Supabase/AWS design, and what wiring would require
| Lab concept | Current product (per `nexa-audio-checkpoint-p0.js`, `supabase/proposals/V523/audio_backup.CANDIDATE.sql`) | Gap to close |
|---|---|---|
| Local-durable chunk | IndexedDB vault, AES-GCM per owner, persistent queue | add readback verification and the journal semantics; persist DEK/signer in vault |
| Primary provider | Edge function -> envelope objects, `nexa_audio_backup.chunks(owner,encounter,session,source_version,sequence,envelope,digest,size)` | key layout uses opaque handle in the lab; the SQL stores owner/encounter ids in plaintext columns (RLS-protected). Decide whether to keep ids or hash them |
| Secondary provider | none | a second, independent store (other vendor/region) and its credentials/DPA |
| Manifest | `nexa_audio_backup.manifests` (chunk list + digest, committed once) | lab manifest is append-only, signed, per-record; needs a new table/objects, signer key management and an out-of-band pin |
| Envelope | `nexa-backup-v2` per-session key, wrapped by AWS KMS | add a second KMS vendor recipient and the Shamir owner recipient to `session_keys`; whether the v2 envelope binds owner|encounter|session|seq as AAD was not verified in this lab; confirm before reuse (lab AAD is its own format) |
| Recovery | multi-device recovery via Edge function | lab recovers from provider + manifest + recipient only (no Edge function, no profile) |
| Retention/deletion | `purge` in the checkpoint module; rollback notes are non-destructive | add tombstone/grace/second authorization, legal hold, logout no-op guarantee, vendor-side object lock |
| Rights | purpose `clinical_backup`, "never AI egress, never training" | already aligned; lab enforces it structurally |

Authorizations/decisions needed before any real wiring (none obtained or assumed): written owner approval to enable remote preservation (it is OFF today); a second storage vendor account and signed DPA; second KMS vendor account/keys; legal opinion on LGPD art. 33 and art. 11 for each region/vendor; paid-plan confirmation for AWS (free-plan expiry); Shamir custodians chosen and a recovery drill scheduled; a reviewed SQL/Edge change (V5.2x candidate) applied by the owner, because `supabase/` and hosted services are out of scope for this lab; security review of the DEK/signer persistence in the browser vault and of the shared-computer model.

## 7. Running
```
NODE=/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node
$NODE --test tests/preservation/*.test.mjs        # all lab tests (offline, no installs)
$NODE preservation/sim/scenarios.mjs seed-1 seed-2  # print one JSON line per scenario and seed
$NODE --test tests/core/*.test.mjs                  # pre-existing core tests (unchanged)
```
Scenarios (all seeded, each asserts I1-I4): outage during recording, perfect local loss mid-session, network flapping, both providers down then up, secondary corrupt (+ heal + bit rot + scrub), key custodian unavailable (Shamir recovery, wrong/insufficient shares), duplicate delivery, out-of-order delivery, crash-point enumeration (+ torn journal + crash storm), 10 consecutive sessions (+ cross-session swap), 60-minute/1800-chunk session, profile loss with new-device recovery.
