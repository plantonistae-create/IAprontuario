# NEXA S7.4 — reconciliação da M4 com o estado hospedado (somente leitura de documentos; nada reaplicado, nada alterado)
> **ATUALIZAÇÃO S7.5 (2026-11-28) — estado CONFIRMADO pelo ChatGPT diretamente no Supabase (não verificado por mim; sem acesso ao banco):** `20261127124745` = M1; `20261127124810` = M2; `20261127124826` = M3; `20261127210800` = **M4 Admin Preservation (APLICADA)**; `20261127212912` = **M4 Active Admin (APLICADA; versão correta)**. `20261127112912` **não deve ser usada**. Este documento foi escrito antes dessa confirmação: onde disser “M4 não aplicada”, vale esta nota. **Nada deve ser reaplicado.** O roteiro S5 abaixo ficou **obsoleto**; resta apenas o POST/PRE de conferência já feito pelo ChatGPT (M4: POST 131 PASS relatado em S6). A M4 original deixava um administrador com `access_status='disabled'` ainda ver o resumo (defeito reproduzido no S6); a M4 Active Admin exige `is_admin` **e** `access_status='active'`.
> **Deriva repositório × hospedado:** a `main` (6394e56) **não contém** arquivos em `supabase/migrations` para essas cinco versões (foram aplicadas por SQL via conector). O histórico hospedado está à frente do repositório. Pendência: materializar as cinco migrações no repositório por PR próprio, com o SQL **exatamente** aplicado (obter do ChatGPT), antes de qualquer `supabase db push`/reset.
**Limite desta verificação:** não tenho credencial de banco nem executei SQL hospedado. O estado hospedado abaixo vem de relatórios anteriores (S2: ChatGPT aplicou M1–M3, verificador 128 PASS; S4/K1-B; encerramento do S4 verificado pelo ChatGPT). Qualquer afirmação “aplicado/não aplicado” precisa ser **confirmada pelo PRE do verificador** antes da M4.

## Estado (ver ATUALIZAÇÃO S7.5 no topo)
| Item | Estado | Fonte |
|---|---|---|
| M1 `assist_authority`, M2 `capture`, M3 `audio_backup` | aplicadas (S2), verificador 128 PASS | relatório S2 do ChatGPT |
| Edge: `audio-backup` v2 (+4 funções), `NEXA_AUDIO_BACKUP` ausente | deploy S3 feito; E1 52/52 após a janela K1-B | S4 |
| **M4** `proposals/V525/admin_preservation.CANDIDATE.sql` (sha256 `7aeb3758…`; runbook V5.34) | **NÃO aplicada** (S5 pendente) | runbook; nunca autorizada |
| Linhas sintéticas permanentes (tabelas imutáveis) | K1-B gravou 1 sessão: 2 trechos v2, 1 manifesto, 1 chave de sessão (v2), grants/atestação/eventos — dono = conta sintética A (agora `disabled`) | k1b 19/19 |

## O que a M4 faz e do que depende
- Cria **uma** função `public.nexa_admin_preservation_summary()` (`CREATE FUNCTION`, **não** `OR REPLACE`): se já existir, falha e a transação reverte → proteção natural contra reaplicação.
- `SECURITY DEFINER`, `search_path=pg_catalog`, EXECUTE só para `authenticated`; retorna `{"error":"ADMIN_REQUIRED"}` se `get_my_capabilities().is_admin` não for verdadeiro; só agregados (sem owner/encounter/sessão/digest); não escreve.
- Dependências (todas de M1–M3): `public.get_my_capabilities()` com coluna `is_admin`; `nexa_audio_backup.{manifests,chunks,session_keys}`; `nexa_capture.records`. Rollback: `rollback.M4.NON-DESTRUCTIVE.sql` (REVOKE EXECUTE); religar: `reenable.M4.sql`.

## Efeito dos dados sintéticos do K1-B nos números (esperado após a M4)
`sessions_protected=1`, `physicians_with_backup=1`, `chunks_total=2`, `envelope_v2_chunks=2`, `envelope_v1_chunks=0`, `session_keys_v2=1`, `pending_backups=0` (manifesto existe). `capture.*` = zeros se nenhuma captura foi gravada (M2 não foi exercitada). Se o painel mostrar isso antes de qualquer médico real, **é sintético** — não apagar (imutável) e não confundir com adoção.

## Roteiro (S5, com autorização própria)
1. PRE: rodar `post-apply-verify.V533.READ-ONLY.sql` (hash do manifesto). Esperado: M1–M3 PASS; objetos da M4 `NOT-APPLIED`; baseline das nove RPCs antigas inalterada; `P99 PASS`. Se a função da M4 já existir → STOP (alguém aplicou); comparar `md5` da definição com o candidato, não reaplicar.
2. Pré-checagem adicional somente leitura: `SELECT to_regprocedure('public.get_my_capabilities()'), to_regclass('nexa_audio_backup.manifests'), to_regclass('nexa_capture.records'), to_regprocedure('public.nexa_admin_preservation_summary()');` (3 primeiros não nulos, último nulo).
3. Aplicar o arquivo sem alteração (hash conferido) → POST do verificador → checar com sessão admin (retorna números) e com não admin (retorna `ADMIN_REQUIRED`) — **nenhuma chamada do cliente existe**; o painel só consome se a UI de preservação estiver publicada (flags continuam desligadas).
4. FAIL no POST → `rollback.M4.NON-DESTRUCTIVE.sql` só da M4.
**Nota de rastreabilidade:** os arquivos do runbook foram conferidos no checkout do Codex (`supabase/ops/V533`), mas as cópias de trabalho do S4 (scripts AWS/K1, relatórios k1a/k1b/e1 e os commits 830f064…8fe4a27) **não existem mais no disco**: restam o `S4-RELATORIO-HOMOLOGACAO.md` e o histórico desta conversa. Reconstituir antes de qualquer auditoria.
