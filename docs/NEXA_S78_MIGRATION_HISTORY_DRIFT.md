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

## Adendo S7.9 — o índice `audit_cases_status_submitted_idx` e o esclarecimento dos nomes
**Índice (somente leitura no catálogo hospedado):**
- Definição no arquivo legado: `(status, submitted_at DESC)`, criado em 2026-09-13 junto de `snapshot_version`.
- Já existe `audit_cases_queue_priority_idx (status, priority DESC, submitted_at)`, criado por `20260925200105_audit_auto_queue_v18101` (posterior), que atende filtros por `status` e a fila ordenada; é a substituição natural.
- A tabela é pequena: ~383 linhas, ~2,2 MB. Nenhuma consulta no código-fonte (funções Edge, JS, `index.html`) ordena `audit_cases` por `submitted_at` isolado.
- **Conclusão:** a ausência é coerente com a substituição; **não há necessidade demonstrada de criar** o índice. Se criado no futuro, seria uma migração nova, idempotente e revisada — **não** reaplicando o arquivo legado (que contém um laço `DROP CONSTRAINT`). Motivo documentado da ausência: **não encontrado** (inferência, não registro).
**Por que “nomes idênticos” exigiam renomeação (esclarecimento do S7.8):** os 13 arquivos locais e as 13 linhas remotas são as *mesmas* migrações (mesmo nome, SQL byte a byte igual). O Supabase identifica migrações pela **versão (timestamp)**; ao aplicar via conector, a versão gravada foi a hora da aplicação (ex.: local `20260925170000` × remota `20260925195800`). Para o CLI, isso parece 14 “não aplicadas” e 13 “desconhecidas”, e um `db push` tentaria reaplicar. Renomear o arquivo para a versão registrada elimina a divergência sem tocar no banco.
**Prevenção de reaplicação:** `supabase migration list` (leitura) deve mostrar 18/18 pareadas após o #194; o arquivo legado fica fora de `supabase/migrations`. Nunca rodar `db push` sem `--dry-run` revisado.
