# NEXA S7.8 — deriva do histórico de migrações (análise somente leitura + plano)

Método: `SELECT version,name,md5(statements)` em `supabase_migrations.schema_migrations` (`--read-only`) comparado, por nome e por MD5 do texto, com `supabase/migrations`. Nada foi escrito no banco; não houve `db push`, `migration up/repair` nem reset.

## Achado
A deriva "14 só locais / 13 só remotas" era **só de versão (timestamp)**: 13 dos 14 arquivos locais têm o **mesmo nome e conteúdo byte a byte idêntico** ao registrado no histórico hospedado (aplicados depois, via conector, com a hora da aplicação como versão). Resta **1** arquivo local sem registro: `20260913034000_audit_pipeline_core_dataset_v18919`.
Verificação de catálogo (leitura) dos efeitos desse arquivo no banco: coluna `audit_cases.snapshot_version` ✔, constraint `audit_cases_source_snapshot_key` ✔, função `submit_audit_review` ✔, RLS em `audit_cases` e `nexa_core_cases` ✔; índice `audit_cases_status_submitted_idx` **ausente** (pode ter sido renomeado/substituído; **não determinado**).

## Esta branch (somente arquivos, sem ação hospedada)
- Renomeia os 13 arquivos locais para a **versão registrada no histórico hospedado** (conteúdo inalterado) ⇒ `supabase migration list` passa a casar 18/18 versões das migrações conhecidas.
- Move o arquivo sem registro para `supabase/legacy-unrecorded/` para que um futuro `db push` **não** tente aplicá-lo (ele contém `DROP CONSTRAINT` em laço; não é seguro reaplicar às cegas).
- Alternativa **não escolhida** (exigiria escrita no histórico hospedado, portanto autorização): `supabase migration repair --status applied/reverted` por versão.

## Pendências de decisão
1. Decidir se o índice `audit_cases_status_submitted_idx` é desejado (criar por migração nova, idempotente, com revisão) ou foi descartado de propósito.
2. Só depois disso, validar com `supabase migration list` (leitura) e nunca rodar `db push` sem `--dry-run` revisado.
