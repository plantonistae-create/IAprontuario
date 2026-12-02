# NEXA S9.5 — verificação somente-leitura da M2 hospedada (2026-12-02)

Consultas `supabase db query --read-only` ao projeto de produção (3 tentativas de diagnóstico; 1 retornou 502 transitório, 1 erro de SQL próprio, resultados abaixo das tentativas bem-sucedidas). Nada foi escrito, aplicado ou alterado.

## Presente e correto
- Migrações registradas: `20261127124745 nexa_v534_m1_assist_authority`, `20261127124810 nexa_v534_m2_capture`.
- Funções internas (`nexa_capture.append/read_chain/verify_chain/core_export_eligibility`, `nexa_assist.*`): SECURITY DEFINER, `search_path=pg_catalog`; **sem EXECUTE** para `authenticated`, `anon`, `service_role` (só via wrappers).
- Wrappers `public.nexa_capture_append(uuid,text,jsonb,bigint)`, `nexa_capture_read_chain(uuid)`, `nexa_capture_verify_chain(uuid)`, `nexa_capture_core_eligibility(uuid)`, `nexa_assist_attest/issue/verify/revoke`: SECURITY DEFINER, EXECUTE **somente** `authenticated` (anon/PUBLIC/service_role não).
- `nexa_capture.records`: RLS **ativada e forçada**; sem SELECT/INSERT/UPDATE/DELETE para `authenticated`, `anon` ou `service_role`; trigger `records_immutable` presente; `authenticated` e `anon` sem USAGE no schema.
- `nexa_assist.attestations/grants/events`: RLS ativada (não forçada), sem privilégio de tabela para os papéis de API; imutabilidade por triggers no M1 (attestations/events imutáveis; grants só aceita `revoked_at` uma vez).
- `public.get_my_capabilities()` é a função de perfil (retorna a linha de `auth.uid()`; para anon retorna vazio); EXECUTE aberto é anterior e não faz parte da M2.

## Compatível com o contrato S9.4?
Sim no nível de esquema: kinds `transcript_provisional/final/corrected`, `physician_edit`, `provenance` (recusa sem provider/model/model_version/pipeline_version), CAS por `seq`, `duplicate:true` na repetição idêntica, `read_chain` e `verify_chain` por dono.

## Aplicada ≠ operacional (não presumir)
- **`nexa_capture.records` tem 0 linhas** (16 KB): nunca foi exercitada no hospedado por nenhum dono. Nenhum teste real de append/readback/verify foi feito aqui.
- Pré-condição operacional: `append` exige grant vivo `assistance` (≤12 h) para (dono, atendimento), que exige perfil `active` + `clinical_access=true` + vaga em `private.clinical_slots` e uma attestation do próprio dono. Existem 2 linhas em `nexa_assist.grants` (origem/estado não inspecionados).
- O cliente continua com `remotePreservation=false` e `assistAuthority=false`: nenhum caminho de produção chama esses wrappers hoje.
- Limite: 256 KB por payload; sem validação servidor-lado do vínculo semântico entre revisões (cliente impõe).
