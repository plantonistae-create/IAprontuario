# NEXA S7.8 — pacote para futura autorização do piloto desktop individual
**Este documento não autoriza nada.** Gate C permanece **NO-GO 0/19**. Cada camada abaixo tem requisitos próprios; aprovar uma **não** aprova as seguintes.

## Camadas
| # | Camada | Requisitos obrigatórios (todos) | Estado |
|---|---|---|---|
| 1 | Fluxo assistencial existente (produção atual) | nenhum novo; sem mudança | em produção |
| 2 | Piloto com preservação **local** (vault) | (a) executor Windows PASS no navegador-alvo (Chrome/Edge) com mic real + abrupto + bloqueio; (b) computador apto (`NEXA_S78_SHARED_COMPUTER_SECURITY` §3, E01–E15); (c) lista `vaultPilot.ownerIdHashes` com 1 médico, 1 dispositivo; (d) aceite escrito do risco "perda do perfil = perda do áudio" **ou** preservação remota ativa; (e) rollback testado | NOT_RUN físico |
| 3 | Preservação remota | parecer jurídico/DPO sobre região; custódia AWS definitiva (plano pago/conta própria, autenticação forte na conta raiz, alerta de orçamento com e-mail); decisão de retenção; restauração testada a partir de chave de recuperação; E1 repetido após qualquer mudança | bloqueado |
| 4 | Coleta prospectiva (captura M2) | base legal e consentimento definidos; captura separada de elegibilidade | bloqueado |
| 5 | Revisão médica | revisor nomeado; revisão vinculada ao digest do registro; resultado ≠ direito de treino | proposta |
| 6 | Uso em treinamento | direito por tupla (dono, atendimento, tarefa, finalidade, modalidade), desidentificação verificada por humano, licença do modelo revisada, finalidade `training` explícita | bloqueado |
| 7 | Exportação | worker isolado, envelope assinado, revalidação de direitos na entrega, nada de áudio | só laboratório |
| 8 | Substituição da API | não-inferioridade por categoria crítica em conjunto autorizado, fallback e rollback, aprovação do médico responsável | só laboratório sintético |

## Critérios de entrada do piloto local (camada 2) — todos
1. HEAD publicado idêntico ao candidato aprovado; hashes servidos conferidos (`index.html`, vault) antes e depois.
2. Um único usuário/dispositivo na lista; `vaultPilot.off` (kill switch por dispositivo) documentado.
3. Resultado JSON do executor Windows anexado (`S73-RESULT-*.json`) sem FAIL; abrupto recuperado; lock avaliado.
4. Checklist institucional assinado (TI + médico) cobrindo E11–E15.
5. Plano de contingência: o médico mantém o fluxo atual como alternativa; nenhum paciente depende exclusivamente do cofre.
## Critérios de interrupção (qualquer um ⇒ desligar)
Áudio não confirmado como durável ao final de consulta; recuperação que associa áudio ao atendimento errado; erro de isolamento entre contas; falha de cifra/chave; regressão do fluxo atual; solicitação do médico; incidente de segurança no computador.
## Monitoramento (somente agregados, sem conteúdo clínico)
Por consulta: trechos confirmados × esperados, falhas de `append`, uso de armazenamento, tempo até confirmação. Admin: M4 `nexa_admin_preservation_summary()` (só admin ativo) — lembrar que as linhas sintéticas do K1-B (imutáveis) aparecem nos agregados.
## Rollback não destrutivo
1. `APP_CONFIG.vaultPilot.enabled=false` (ou remover o hash) — **o cofre local e os dados permanecem**; o app volta ao fluxo anterior.
2. Kill switch local `nexa.vaultPilot.off` no dispositivo.
3. Backend: `supabase/proposals/V533/rollback.M*.NON-DESTRUCTIVE.sql` (REVOKE/desligar; não apaga dados); `NEXA_AUDIO_BACKUP` permanece ausente.
4. Proibido: purge automático, `DROP`, truncar tabelas imutáveis.
## Verificações pré/pós-publicação
Pré: `npm test`; e2e vault Chromium+WebKit; guarda de CI (`nexa-ci-hosted-guard`); `post-apply-verify` em leitura. Pós: hashes servidos, `migration list` (leitura), fumaça de produção, flags ainda desligadas para os demais.
## Incidentes
Registrar horário, usuário (hash), dispositivo, sintoma; desligar flag; **não** apagar cofre; preservar evidências sanitizadas; acionar DPO se houver suspeita de acesso indevido.
## Limites operacionais
1 médico, 1 computador, consultas de duração normal; sem coleta prospectiva; sem exportação; sem treino.
## Autorização (procedimento)
Pedido formal do dono listando: camada, usuário/dispositivo, janela, evidências anexas (executor, eligibility, checklist), aceite de risco. Resposta explícita por escrito; nova camada ⇒ novo pedido.
