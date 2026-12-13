# NEXA S10.3 — Shield e governança (consolidação; nada aplicado)
Sem migrações, sem extensões, sem inscrição de médicos, sem ativação, sem afirmação de conformidade jurídica.
## Já entregue (S10.1) e verificado nesta etapa
| Item | Estado |
|---|---|
| Enrollment (preparar `ops/s101/enroll-prepare.sh`; inscrever `S915-CLAUDE/enrollment/enroll-pilot.sh`) | corrigidos para o CLI (SQL posicional; `-c` não existe). Testados até "physician not found" e checagem de migração presente. **Caminho de sucesso não testado** (sem e-mail elegível). |
| Manifestos SHA-256 | `S915-CLAUDE/SHA256SUMS-ALL.txt` (17 arquivos, todos OK) + `migration/SHA256SUMS.txt` |
| Monitoramento de preservação | `ops/s101/preservation-monitoring.sql` (lido no hospedado: 5 registros, 0 lacunas de cadeia, 0 recusas 24 h) |
| Capacidade | `ops/s101/capacity-alert.sh` (DB 36,5 MB; limite assumido 500 MB — **confirmar no painel**) |
| Incidentes, retenção/eliminação, imutáveis, consentimento, risco admin | `docs/S101/*` (rascunhos para jurídico) |
## MFA, membros, cotas, plano
Não acessíveis pelo CLI instalado (`supabase orgs` só lista; `projects` não expõe billing/quota/MFA). **Ação do proprietário** no painel: MFA da conta, membros/papéis das organizações (duas: `hudvnabesldfspahbmxz` com o projeto de produção; `wrogptyanqjvlprcoowv` "NEXA Clinical"), plano e limites de DB/egress/Edge Functions. Projetos inativos listados: `nexa-phase1-staging`, `NEXA Clinical` (INACTIVE).
## pgaudit — avaliação (não instalado)
| Aspecto | Avaliação |
|---|---|
| Benefício | trilha de leitura/escrita por papel privilegiado (hoje 5 papéis ignoram RLS e não há trilha) |
| Privacidade | **alto risco**: com `pgaudit.log_parameter` ou statement logging, o texto clínico (parâmetros SQL) iria para o log; usar apenas `object` auditing (quem acessou qual relação) com `log_parameter=off`, nunca `log_statement_*` completo |
| Custo/impacto | volume de log e retenção do plano; overhead pequeno em baixo volume; log do Supabase é de retenção curta |
| Recomendação | adotar somente após decisão: escopo `read` em `nexa_capture.*`/`consultation_history`, parâmetros desligados, retenção definida; alternativa sem extensão: procedimento escrito de acesso admin + registro manual (M5/M6 do doc de risco) |
## Separação de decisões (inalterada)
Autorização assistencial (flags + inscrição) ≠ retenção R (prazo/eliminação) ≠ treinamento T (`trainingAuthorized=false`). Aprovar uma não aprova as outras.
## Pendências de governança (decisão humana)
Parecer jurídico/DPO; base legal e consentimento; região ca-central-1 (transferência internacional); prazo de retenção; eliminação de registros imutáveis (opção A/B); MFA/membros; pgaudit; rotação da `service_role` pós-piloto; STRICT.
