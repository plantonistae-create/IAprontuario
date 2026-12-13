# S11.0 — NEXA Shield: lacunas de preservação e pacote de ativação individual (NÃO ATIVADO)
Revisão **somente das lacunas remanescentes**; nada foi ativado, inscrito, migrado ou publicado. Estados: PASS / FAIL / NOT_RUN / EXPERIMENTAL.

## 1. Matriz de recuperação e isolamento
| Cenário | Evidência | Estado |
|---|---|---|
| Fechamento abrupto da aba com fila cifrada cheia | `nexa-s91-encrypted-queue.e2e`, `nexa-audio-vault-resilience.e2e` (CI, componentes **inalterados** nesta etapa — não repetidos) | PASS (S9.x/S10.1) |
| Recuperação no mesmo dispositivo + readback íntegro | `nexa-s914-individual-lab.e2e` (re-executado nesta etapa) | PASS |
| Perda de conexão: fila local retém e reenvia na volta; ACK perdido não duplica | laboratório PostgreSQL S9.13/S9.14 (M2 append-only, `verify_chain`) + Codex S10.9 (ACK idempotente, CAS) | PASS em laboratório; **hospedado NOT_RUN** |
| Logout / login / troca de médico — nada cruza | `nexa-s103d-auth-flow.e2e` (fluxo real da UI, Chromium+WebKit, desktop+mobile) | PASS |
| Dez consultas consecutivas sem herança | `nexa-s103c-consecutive.test` (controlador real) + homologação C15 (fluxo real) | PASS |
| Autoria e integridade | M2: digest encadeado; exportação reverificável (`s110-export-center`: manifesto, SHA-256, adulteração detectada) | PASS (sintético) |
| Versionamento | evento `nexa.radar.event.v2` + contrato `nexa.core.views.v1` com bytes fixados pelo Codex (hash idêntico) | PASS |
| Interrupção da gravação **no dispositivo físico** / Windows | — | **NOT_RUN** (sem hardware) |
| Backup remoto de áudio | `remoteAudioBackup=false`; AWS/KMS pendentes | **NOT_RUN / desligado** |

## 2. Lacunas remanescentes (sem fechar por restrição)
1. **Retenção e eliminação**: M2 é *append-only*; solicitação de eliminação do titular conflita com imutabilidade (opção A/B do SOP S10.1) — **sem decisão do DPO/jurídico**.
2. **Capacidade**: ~22 KB/consulta de eventos do Radar (≈ 13,6 MB/mês a 150 consultas/semana, estimado); a cota real do Supabase **não** foi verificada (painel).
3. **Recuperação hospedada**: RPO/RTO não definidos; prova só em laboratório.
4. **Governança**: definição de "revisor independente", rotação de `service_role` pós-piloto, MFA/membros — pendentes no painel.
5. **Autor do relato**: a transcrição ao vivo não separa locutores; mitigação S11.0 (relato de terceiro, sujeito não confirmado) — diarização completa **EXPERIMENTAL**.

## 3. Pacote de ativação individual (PREPARADO, INATIVO)
Pré-condições **todas** exigidas antes de qualquer execução (nenhuma é cumprida automaticamente):
1. Merge **e** publicação da #204 homologadas (médico) — **pendente**.
2. Médico a inscrever: `active`, `clinical_access=true`, slot 1 (`ops/s101/enroll-prepare.sh <arquivo-fora-do-chat>` faz só leitura e gera `~/.nexa-s915/prepared-plan.json` com hash e *confirm token*; **não** grava no banco).
3. Decisão registrada sobre retenção/eliminação e texto de consentimento revisado por jurídico (S10.1).
4. Monitoramento: `ops/s101/preservation-monitoring.sql` e `ops/s101/capacity-alert.sh` conferidos com a cota real.
5. Autorização expressa do proprietário para **esse** médico (por pessoa, não genérica).
Execução (não executada): `enroll-pilot.sh` (S9.15) com o *confirm token* exato → `nexa_assist.pilot_enrollment` (migração S9.14 **já aplicada**, 0 inscritos) → configuração restrita do piloto (flags de cliente `assistAuthority`/`remotePreservation` seguem **false** até a etapa seguinte, por médico).
Reversão: `unenroll-pilot.sh <token>`; flags de cliente permanecem desligadas; nenhum dado é apagado (M2 imutável).
**Este pacote NÃO foi executado. Gate C NO-GO 0/19, HTTP 423, `trainingAuthorized=false`, `NEXA_AUTHORITY_STRICT=false`, preservação adicional OFF.**

## 4. Preservação ≠ autorização de treinamento
A central de exportação (`scripts/s110-export-center.mjs`) recusa a finalidade `training` incondicionalmente (mesmo com *grant*), exige *grant* explícito, não expirado e não revogado para `synthetic_evaluation`, mantém `training_eligible=false`/`label=null`/`adjudication=null` em toda linha, nunca exporta identificador (autor = pseudônimo com sal) e reverifica hashes. Inspetor estático: `export-center/index.html` (Chromium+WebKit PASS).
