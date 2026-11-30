# NEXA S7.6 — reconciliação das cinco migrações aplicadas no Supabase

Este PR **só adiciona arquivos**. Não aplica nada, não altera workflow e não muda código de produção.
Nenhum workflow em `.github/workflows` referencia `supabase/migrations`, `db push` ou `migration up` (verificado por grep).

## Origem do conteúdo
Os arquivos foram gerados a partir do **histórico hospedado** (`supabase_migrations.schema_migrations`, projeto `fmkrcieubrlltiggyauc`), lido somente com `SELECT` e `--read-only`. O texto é exatamente o gravado pelo Supabase; nada foi editado.

| Versão | Nome hospedado | sha256 do arquivo | Equivalente no repositório |
|---|---|---|---|
| 20261127124745 | nexa_v534_m1_assist_authority | 03f5700d1c0f2c87…41e7 | `supabase/proposals/V515/assist_authority.CANDIDATE.sql` (idêntico byte a byte) |
| 20261127124810 | nexa_v534_m2_capture | 7fb1fd8994831c23…b60d | `supabase/proposals/V523/capture.CANDIDATE.sql` (idêntico) |
| 20261127124826 | nexa_v534_m3_audio_backup | 6fb4d478a929947…b5f2 | `supabase/proposals/V523/audio_backup.CANDIDATE.sql` (idêntico) |
| 20261127210800 | nexa_v534_m4_admin_preservation | 7aeb3758591b18cc…2e02 | `supabase/proposals/V525/admin_preservation.CANDIDATE.sql` (idêntico) |
| 20261127212912 | nexa_s6_m4_active_admin | 80c0db73164c307c…32ee8 | `supabase/proposals/V533/M4-active-admin.S6.REVIEW-ONLY.sql` (só existe na linha S6; idêntico) |

Cada versão tem uma única instrução gravada no histórico. A versão `20261127112912` **não** deve ser usada (a correta é `…212912`).

## Atenção: deriva anterior e não tratada aqui
`supabase migration list` (leitura) mostra 32 linhas: 5 em ambos (as acima), 14 só locais e 13 só remotas, de migrações **anteriores** a estas cinco, aplicadas com versões diferentes das dos arquivos. Por isso **não rodar `supabase db push` / `migration up` / `db reset` contra o projeto hospedado** a partir deste repositório sem uma reconciliação própria desse histórico. Este PR não a faz.

## Como conferir
```
shasum -a 256 supabase/migrations/20261127*.sql
```
