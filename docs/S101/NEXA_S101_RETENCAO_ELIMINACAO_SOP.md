# NEXA S10.1 — Procedimento operacional: retenção, eliminação e registros imutáveis (RASCUNHO PARA AVALIAÇÃO JURÍDICA)
Não é parecer jurídico nem afirmação de conformidade. Prazos abaixo são **parâmetros em aberto** a decidir pelo controlador com DPO/jurídico; nenhum está em vigor. Nada aqui foi aplicado ao banco.

## 1. Finalidades separadas (decisões independentes)
| Código | Finalidade | Estado |
|---|---|---|
| R | Retenção assistencial: guardar texto original e revisões do médico para recuperação do próprio médico | Decisão pendente; aprovar R **não** aprova T |
| T | Treinamento/avaliação de modelos | NÃO autorizada (`trainingAuthorized=false`); Gate C NO-GO 0/19 |
| A | Auditoria/segurança (eventos de autoridade) | Já existe em `nexa_assist.events` (sem texto clínico) |
Registros M2 carregam proveniência; nenhum caminho de exportação de treino existe habilitado.

## 2. Inventário (hospedado, medido em 2026-12-02 por contagem agregada)
`nexa_capture.records` 5 (sintéticos) · `nexa_assist.events` 8 · `attestations` 2 · `grants` 3 · `pilot_enrollment` 0 · `consultation_history` 624 linhas (pré-existente, mutável) · DB 36 MB.

## 3. Registros imutáveis (`nexa_capture.records`, `nexa_assist.events/attestations`)
- Append-only por trigger; cadeia por digest. Eliminação individual **quebraria a cadeia** e é proibida pelo desenho.
- Tratamento proposto (a validar juridicamente): **eliminação por inutilização criptográfica/segregação**, não DELETE linha a linha:
  1. Conteúdo clínico vive no `payload`; a cadeia verifica digests. Opção A (preferida): migração futura que permita *tombstone* do payload mantendo os digests (precisa de nova migração + revisão; **não existe hoje**).
  2. Opção B: expurgo por *encounter* completo em janela de manutenção (cadeia por encounter), com registro de erasure em tabela própria de auditoria (sem conteúdo).
- Até existir A ou B, o piloto **não deve ser ativado para dados reais sem decisão explícita** de que a imutabilidade é aceitável para a finalidade R (pendência de governança G1).
- Registros sintéticos (≤20 autorizados; 13 contabilizados): permanecem; marcados homologação; excluídos de qualquer uso.

## 4. Pedido de eliminação (titular/médico) — fluxo operacional
1. Receber e registrar pedido (data, solicitante, escopo) fora do banco clínico.
2. Verificar identidade e se há dever de guarda legal do prontuário (jurídico decide).
3. Mutáveis (`consultation_history`, locais): eliminar via procedimento do proprietário com `--read-only` prévio para contar linhas; backup lógico antes (item 6).
4. Imutáveis: aplicar Opção A/B quando aprovada; antes disso, responder ao titular com a limitação técnica documentada.
5. Registrar conclusão (hash do pedido, contagens antes/depois, data), sem conteúdo.
6. Backups: documentar janela de expiração (ver §5) — eliminação só é completa após expirar o backup.

## 5. Parâmetros em aberto (preencher)
Prazo de retenção R: ____ · retenção do evento de auditoria A: ____ · expiração de backup: ____ (plano/PITR do Supabase **não verificável pelo CLI**; conferir no painel) · responsável (DPO/encarregado): ____ · base legal: ____.
