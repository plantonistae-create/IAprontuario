# NEXA S10.1 — Risco de acesso administrativo ao banco (medido por consulta somente leitura, 2026-12-02)
## Achados
- Papéis com BYPASSRLS: `postgres`, `service_role`, `supabase_admin`, `supabase_etl_admin`, `supabase_read_only_user`. RLS **não protege** contra eles. `service_role` é membro de `postgres`, `authenticator` e `supabase_realtime_admin`.
- Quem tem a chave `service_role`, o login do proprietário no CLI/painel ou acesso ao `supabase db query --remote` **lê qualquer texto clínico** (inclusive `consultation_history`, 624 linhas, e os `payload` de `nexa_capture.records`).
- `nexa_capture.records`: sem SELECT para `authenticated`/`service_role` no nível de privilégio, mas `postgres`/superusuários continuam podendo ler.
- Admin da aplicação: 1 perfil `is_admin`; 3 perfis clínicos ativos.
- Extensões: `supabase_vault`, `pgcrypto` presentes; **`pgaudit` e `pg_cron` ausentes** → sem trilha de auditoria de leitura por administradores e sem agendador interno.
- Projeto na região **ca-central-1** (Canadá).
## Riscos
R1 leitura administrativa sem trilha; R2 credencial única do proprietário (sem MFA verificável pelo CLI); R3 chave service_role em segredos de Edge Functions; R4 payload em texto legível para o banco.
## Mitigações propostas (nenhuma aplicada)
M1 Confirmar MFA da conta do proprietário e lista de membros da organização (painel). M2 Rotacionar service_role após o piloto e restringir quem a vê. M3 Avaliar `pgaudit`/log de consultas (exige decisão e custo) . M4 Cifragem de payload no cliente antes do envio (M2 hoje recebe texto; os digests permitiriam) — mudança de arquitetura, proposta separada. M5 Procedimento escrito de acesso admin (quem, quando, registro). M6 Nunca usar `db query --remote` em tabelas clínicas sem registro da finalidade.
