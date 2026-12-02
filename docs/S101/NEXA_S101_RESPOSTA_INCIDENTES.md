# NEXA S10.1 — Plano de resposta a incidentes (preservação clínica remota e IA)
Escopo: vazamento/acesso indevido, perda/corrupção de preservação, abuso de custo, falha de isolamento entre médicos.
## 1. Interruptores (do mais leve ao mais forte) — todos reversíveis e não destrutivos
1. **Desinscrever médico**: `ops`: `enroll-pilot.sh <email> --revoke` → novos appends recusados na hora; registros ficam.
2. **Desligar flags no cliente** (PR de config com `remotePreservation:false,assistAuthority:false`) → volta ao local-only.
3. **Rollback S9.14**: `S915-CLAUDE/migration/rollback.sh` (`NEXA_S914_ROLLBACK_CONFIRM=REVERTER-S914`) restaura corpos M1 originais e não apaga linhas.
4. **Gate de IA**: manter/restaurar o bloqueio do `assistGateStopped` (HTTP 423) nas funções de IA.
5. **Segredos**: rotacionar chaves (service_role/OpenAI) pelo painel; revogar sessões.
## 2. Classificação
S1 acesso a dados de outro médico/paciente; S2 perda/corrupção de registros; S3 indisponibilidade; S4 custo anômalo.
## 3. Passos
Detectar (monitoramento `ops/s101/preservation-monitoring.sql`) → Conter (interruptores) → Preservar evidências (logs `supabase logs`, contagens, digests; não alterar linhas) → Avaliar escopo (quais owners/encounters, via `nexa_assist.events` e `records`) → Comunicar (proprietário → DPO/jurídico decide prazos e notificações; **não definido aqui**) → Corrigir → Revisão pós-incidente.
## 4. Contatos/prazos
Encarregado/DPO: ____; prazo regulatório de notificação: definido pelo jurídico; responsável técnico: proprietário do projeto.
## 5. Cenários testáveis em laboratório (existentes)
Isolamento A/B, recusa de não inscrito, rollback byte-a-byte: `tests/nexa-s914-server-scope.lab.test.mjs`.
