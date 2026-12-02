# NEXA S10.1 — Relatório (Shield + Efficiency)
Base: main 99d8fd93. Branch: local/nexa-s101-shield-efficiency. Nada mesclado, implantado, migrado, ativado; sem chamada paga, sem registro hospedado novo, sem AWS.
## Lote A
Entregues (rascunhos para avaliação jurídica, nada em vigor): SOP retenção/eliminação + tratamento de imutáveis; minuta de consentimento/registro de finalidade (R separado de T); resposta a incidentes; risco de acesso admin (medido); `ops/s101/preservation-monitoring.sql` (testado no hospedado, somente leitura: 5 registros, 0 lacunas de cadeia, 0 recusas 24 h); `ops/s101/capacity-alert.sh` (testado: DB 36,5 MB); `ops/s101/enroll-prepare.sh` (somente leitura, inativo; caminhos de falha testados, caminho PASS não testado — não há e-mail de médico elegível).
Achado/correção: `supabase db query` não aceita `-c`; `S915-CLAUDE/enrollment/enroll-pilot.sh` usava `-c` e **não funcionaria**; corrigido localmente (passa SQL posicional), validado até a checagem "physician not found". Não afeta produção.
Medido: DB 36 MB; região ca-central-1; papéis BYPASSRLS ×5; sem pgaudit/pg_cron; 624 linhas em consultation_history; cota/plano Supabase **não** disponíveis via CLI.
## Lote B
Ver `NEXA_S101_CUSTOS_OPENAI.md`. Medido: 0 eventos de IA de médicos em 7 dias (só os 3 da S9.12). Estimado (não medido): ≈US$0,43/consulta de 15 min; Radar a 20 s economizaria ≈US$0,09/consulta. Implementado: `radarMinIntervalMs` (padrão 1500 = sem mudança) + modelo/relatório de custo + testes. Versão do Radar/SW/CSS reunida em `20261202-s101-gap` (testes de contrato atualizados).
## Testes
`npm test` completo: exit 0. Novos: nexa-s101-cost-model (4), radar-controller (+1).
## Pendências / decisões
Validar Radar 20 s com o médico; medir gasto real no painel OpenAI; decidir R, prazos, jurídico/DPO; MFA/membros da organização; pgaudit; Opção A/B para eliminação de imutáveis; CI hospedado não rodado.
