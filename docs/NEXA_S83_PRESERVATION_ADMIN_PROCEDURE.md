# NEXA S8.3 — procedimento administrativo único para a preservação remota
Escrito para ser executado por você (proprietário). **Nada aqui foi feito por mim**; nada contrata, cria ou ativa recursos. Ao final você preenche `labs/nexa-preservation-admin/admin-attestation.template.json` (sem segredos) e roda o verificador offline.

## A. Obrigatório (14 itens — todos precisam ser SIM antes de qualquer ativação)
| # | Ação | Por quê | Como comprovar (sem segredo) |
|---|---|---|---|
| 1 | Definir o **titular** da conta de nuvem (você ou a organização) e registrar quem responde por ela | custódia/continuidade | nome do papel + data |
| 2 | **MFA na conta raiz** (autenticador ou chave física) e **não usar a raiz no dia a dia** | evita tomada total da conta | captura do painel de segurança sem códigos |
| 3 | **Dois contatos de recuperação independentes** (e-mails/telefones que você controla) | perda de acesso | sim/não |
| 4 | **Alerta de orçamento** com e-mail monitorado | custo inesperado/encerramento | sim/não + data do teste |
| 5 | Confirmar o **estado real do plano** (gratuito/pago, data de término) e decidir se migra para plano pago ou conta própria | conta gratuita pode ser encerrada e o material cifrado ficar irrecuperável | data registrada em cofre privado |
| 6 | **Região e residência**: decisão escrita (Brasil vs exterior) | LGPD | referência do documento |
| 7 | **Parecer jurídico/DPO** sobre transferência, retenção e direito de eliminação | base legal | referência |
| 8 | **Política de retenção** aprovada (prazo, exclusão em dois passos, retenção legal) | evita exclusão acidental e retenção indevida | referência |
| 9 | **Dois custodiantes de chave independentes** (fornecedores/contas distintas) | sem ponto único de falha | nomes dos papéis |
| 10 | **Cerimônia da chave do dono** (3 de 5 partes, custodiantes humanos distintos, envelopes lacrados) | recuperação se a conta sumir | data + lista de papéis |
| 11 | **Fornecedor secundário** de armazenamento em conta independente | sobrevivência a perda de um fornecedor | sim/não |
| 12 | **Menor privilégio**: papéis separados (gravar, ler, administrar chaves); nenhuma credencial compartilhada | contenção de incidente | sim/não |
| 13 | **Ensaio de recuperação** com dados sintéticos (perda de dispositivo, de conta, de um custodiante) | prova de que recupera | data + resultado |
| 14 | Autorização escrita específica para ligar a flag, por usuário | governança | referência |
## B. Opcional (reforça, não bloqueia)
Imutabilidade/object-lock no armazenamento; cópia em outra região; exportação de logs de acesso para conta separada; ensaio trimestral agendado.
## C. Verificadores offline (já prontos, sem rede)
- `node labs/nexa-preservation-admin/verify-admin-attestation.mjs minha-atestacao.json` → `NOT_READY` até os 14 itens serem SIM; recusa segredos/números de conta.
- `node labs/nexa-preservation-admin/lint-iam-policy.mjs supabase/ops/V533/aws/*.json` → revisa os modelos de política (sem curinga em Allow de identidade, sem principal `*`). Resultado atual: sem FAIL.
## D. O que **eu** faço depois (quando houver conta/credenciais): implementar os transportes reais dos adaptadores já testados, repetir o E1 sobre a infraestrutura definitiva e preparar o pedido de ativação. Gate C continua NO-GO 0/19.
