# NEXA Gate C — suíte negativa de autoridade (offline, 13/11/2026)

## Escopo e resultado

- Projeto lido: `plantonistae-create/IAprontuario`, checkout LAB local. HEAD local `994e172a1042a5fa8d9e319aa5868f5db5976ac7`. Os HEADs remotos de #160/#167/#168/#169 são apenas o checkpoint informado; rede proibida, portanto **NOT_VERIFIED** nesta sessão.
- O arquivo `supabase/functions/submit-audit-case/index.ts` está **modificado no working tree** em relação a esse HEAD. A leitura abaixo se refere ao working tree local, não a uma PR publicada ou função hospedada.
- `database_connection=NOT_RUN`; `lab_run=NOT_RUN`; `paid_calls=NONE`; `hosted_changes=NONE`; `C01–C10=NOT_RUN`; `Gate C=NO-GO`.
- Node não estava disponível (`node --version` retornou `command not found`). Os nove testes foram **preparados, não executados**. Nenhum PASS de comportamento ou segurança real foi atribuído.

## Fronteiras identificadas no código local

| Entrada ou operação | Evidência estática | Classificação |
|---|---|---|
| `body.source_consultation_id`, `snapshot_version` | `index.ts:57–60`; parâmetros de seleção fornecidos pelo cliente | Seletores, jamais prova de autoria ou revisão |
| `body.fields`, `body.core_context` | `index.ts:76–82` rejeita ambos e usa `source.fields`/`sourceCoreContext({},source)` | Bloqueio local no working tree; não publicado nem testado no handler |
| `body.reviewed_documentation`, `learning_layers`, `destination`, metadados | Não há rejeição nominal geral no handler; `sourceCoreContext` ainda aceita `body.core_context` se outro caller passar `body` (`index.ts:21–44`) | Alegações cliente sem autoridade; o STOP atual impede o caminho posterior |
| Fonte persistida e autoria | `index.ts:62–75` consulta `consultation_history` com cliente do usuário, confere `source.user_id`, `encounter_id` e chama verificação estrutural | Leitura limitada por RLS presumida; autoria transacional e política efetiva não provadas |
| Auth e capacidade | `index.ts:51–55` usa `auth.getUser()` e `get_my_capabilities` | Checagens prévias; vínculo da identidade ao futuro commit com `service_role` não comprovado |
| Consentimento e ACK | `index.ts:64` lê `consent_recorded_at`; helper `nexa-gate-c-review-only...mjs:32–36` diz expressamente que timestamp legado não prova consentimento pré-egress | Prova durável específica e ACK final por versão/digest ausentes |
| IA externa | `index.ts:84–86` retorna STOP antes de `executeCapability`/`fetch` em `:103–108` | Código de IA posterior inalcançável no fluxo local lido; execução real NOT_VERIFIED |
| `service_role` e `audit_cases` | `index.ts:88–94` cria cliente admin e faz leitura depois do STOP; `:129–131` contém segundo STOP no lugar das escritas | Nenhuma prova de transação/lock/idempotência; alterações locais não demonstram estado hospedado |

O teste antigo `labs/nexa-audit-attestation/source-authority.P0.test.mjs:40–50` fixa o blob histórico com fallback. Não foi repetido: sua premissa de blob não corresponde ao working tree atual. O contrato novo prioriza a mistura de contexto, o vínculo de identidade e o segundo controle antes de escrita, sem alegar cobrir o handler real.

## Casos preparados

| Caso | Tentativa negativa | Exigência do modelo puro | Execução |
|---|---|---|---|
| N01 | Fonte ausente + `body.fields` | STOP, sem elegibilidade de IA e sem mutação do ledger sintético | NOT_VERIFIED / NOT_RUN |
| N02 | `core_context`, revisão, `learning_layers`, `destination` ou metadados forjados | STOP antes de usar contexto cliente | NOT_VERIFIED / NOT_RUN |
| N03 | Outro médico autenticado para consulta de A | STOP por owner | NOT_VERIFIED / NOT_RUN |
| N04 | Consentimento sem prova durável, finalidade ou anterioridade à IA | STOP pré-IA | NOT_VERIFIED / NOT_RUN |
| N05 | ACK ausente ou divergente em `syncVersion`/digest | STOP pré-IA | NOT_VERIFIED / NOT_RUN |
| N06 | Versão/digest alterados na releitura antes do commit | STOP, sem novo envio nem commit | NOT_VERIFIED / NOT_RUN |
| N07 | Duas pré-verificações com a mesma chave; segundo commit | Segundo STOP sem segunda transição sintética | NOT_VERIFIED / NOT_RUN |
| N08 | Estado terminal `audited`/`discarded`/`locked` e equivalentes | STOP sem alterar estado | NOT_VERIFIED / NOT_RUN |
| N09 | Reuso do recibo em outro médico/consulta | STOP por escopo | NOT_VERIFIED / NOT_RUN |

`pure-authority-model.mjs` contém apenas funções puras e um `Map` fictício. O campo de resultado `externalAiAuthorized` e os campos de autorização de escrita/transição são **sempre false**, inclusive em `SIMULATED_ELIGIBLE` e `SIMULATED_ACCEPTED`. O `Map` representa apenas a regra candidata de unicidade. Em N07, a primeira transição é preparação sintética; a tentativa negativa é a segunda, que não deve transicionar. Isso **não testa concorrência real**, locks, isolamento de transação, RLS, função Edge ou chamadas de IA. Uma alteração entre leitura e commit não pode desfazer uma IA já legitimamente executada; o requisito verificável nesse caso é impedir novo egress e impedir commit com fonte divergente.

## Bloqueios para integração

1. Consentimento específico e pré-IA, ACK médico final vinculado a versão/digest e recibos de uso único precisam de emissão e validação por backend confiável. Flags no modelo são ficção e não comprovam produtor real.
2. O handler hospedado, a revisão final transacional com identidade do ator, a mediação de `service_role`, o bloqueio de estado terminal e a idempotência precisam de prova separada. O STOP local não autoriza remover a barreira.
3. O Gate C depende ainda de baseline/proveniência legítimos, isolamento físico e autorização específica para uma futura sessão PostgreSQL. Nenhum desses requisitos foi reavaliado aqui.
4. Para executar somente esta suíte pura em sessão futura: confirmar Node padrão já instalado, inspecionar os dois `.mjs` e rodar `node --test outputs/NEXA_AUDIT_AUTHORITY_NEGATIVE_TESTS_20261113/negative-contract.test.mjs` sem importar o handler. Isso exige decisão futura; não executado agora.

## Comandos locais relevantes usados nesta sessão

```text
git rev-parse HEAD
shasum -a 256 outputs/NEXA_GATE_C_BASELINE_RLS_ACL_STATIC_2026-11-13.md outputs/NEXA_GATE_C_BASELINE_FAIL_CLOSED_READONLY_NOT_RUN_2026-11-13.sql
rg -n 'body\\??\\.(fields|core_context|reviewed_documentation|destination|learning_layers|snapshot_version)|source\\??\\.|auth.getUser|service_role|audit_cases|openai|AI|fetch\\(' supabase/functions/submit-audit-case/index.ts
nl -ba supabase/functions/submit-audit-case/index.ts | sed -n '1,150p'
git diff -U0 -- supabase/functions/submit-audit-case/index.ts
node --version
```

`node --version` falhou antes de qualquer teste. Inspeção de texto e hashes usou apenas arquivos locais. Não houve rede, execução SQL, DDL/DML, serviço/container, alteração de checkout ou de PR.

## Integridade dos arquivos

- Relatório RLS/ACL anterior: `4dd7c8cd79aa783f7e59c6b03759ac66794b58c455fd43760956e9fd38720527` — corresponde ao checkpoint.
- SQL fail-closed anterior: `5cc1531c9d4b7d5a9c61ebc5253eaeb252573ab7809bdafc1ecb8272c25c4002` — corresponde ao checkpoint; não executado.
- Handler do working tree: `80c62565838c9626c42a0d8d350b2064161dcefae7c592100387233b1fc30018` — apenas snapshot local.
- Hashes SHA-256 dos dois artefatos novos: ver entrega final. Integridade interna não prova autenticidade ou segurança do código.
