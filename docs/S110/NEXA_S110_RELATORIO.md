# NEXA S11.0 — relatório
Candidato: PR #204 (Draft, base `main` `509b7a88`). O HEAD a homologar é o exibido no topo da interface e o informado no fechamento da sessão. Tudo sintético; sem merge, deploy, migração, flag, enrollment, AWS ou gasto (US$ 0,00).

| Módulo | Estado | Evidência |
|---|---|---|
| Interlocutores (contenção de atribuição) | **PASS** (sintético) / diarização **EXPERIMENTAL** | `docs/S110/NEXA_S110_INTERLOCUTORES.md`; 7 testes + 14 casos + e2e no app real (C09: "Relato de terceiro", revisão exigida) |
| Homologação médica (interface única) | **PRONTA, NÃO HOMOLOGADA** | `Homologar-NEXA.command`; 19 cenários (C03 substituído por inédito; C09 reescrito; C16–C19 novos); conferência automática 29/29; verificador por HEAD exato |
| Publicação da #204 | **BLOQUEADA** (falta homologação médica independente) | permanece Draft |
| Codex S10.12–S10.16 | **NOT_RUN** | S10.14/S10.16: pastas de entrega **vazias**, repositórios ainda no `453552d`; nada a importar |
| S10.11 / worktree | PASS (sem repetir) | `local/nexa-s103d-core-integration` `640a0454` (não publicada) |
| Shield | **PASS (lab) / NOT_RUN (hospedado, dispositivo físico)** | `NEXA_S110_SHIELD_PACOTE_ATIVACAO.md`; pacote de ativação **preparado e inativo** |
| Exportação / inspeção | **PASS** (sintético) | `s110-export-center` (JSONL+manifesto+SHA-256+autoria+gate de finalidade, treinamento recusado), inspetor estático Chromium+WebKit |
| Benchmark T0×T5 | **NOT_RUN** (sem credencial dedicada) | kit preservado; gasto US$ 0,00 |
| Regressões | PASS: unit completa; e2e visual, s914, drafts, auth-flow (4 perfis), homologação, inspetor, ps-mode, capture (1 falha isolada não reproduzida; 4 passes seguintes) | — |
