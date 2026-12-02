# NEXA S10.1 — Minuta de termo de consentimento e registro de finalidade (PARA AVALIAÇÃO JURÍDICA)
Minuta técnica. Não é aconselhamento jurídico; não afirma conformidade com LGPD/CFM. Linguagem final, base legal e necessidade de consentimento do paciente (vs. outra base) são decisões do jurídico/DPO.

## A. Registro de finalidade (estrutura)
| Campo | Valor proposto |
|---|---|
| Controlador/operador | a definir |
| Finalidade R (retenção assistencial) | guardar o texto da transcrição original e das revisões do médico para recuperação por ele mesmo |
| Finalidade T (treinamento) | **fora de escopo; exige consentimento/base legal próprios e separados** |
| Dados | texto clínico (pode conter dados de saúde); sem áudio remoto (`remoteAudioBackup=false`) |
| Provedores | Supabase (região do projeto: ca-central-1 — avaliar transferência internacional); OpenAI apenas quando Gate C permitir |
| Acesso | somente o médico titular (RLS); administração do banco com acesso técnico (ver risco admin) |
| Retenção/eliminação | ver SOP S10.1 (prazos em aberto) |
| Limitação conhecida | registros M2 são imutáveis; eliminação exige procedimento específico |

## B. Texto-base para o médico participante do piloto (rascunho)
"Autorizo que o NEXA preserve, em servidor, o **texto** das minhas transcrições e correções dos atendimentos que eu iniciar com o recurso ativado, apenas para que **eu** possa recuperá-las. Entendo que: (1) não há gravação de áudio no servidor; (2) estes dados **não** serão usados para treinar modelos; (3) alguns registros não podem ser alterados individualmente; (4) posso pedir a desativação a qualquer momento (novos registros cessam; os já criados seguem o procedimento de eliminação); (5) o NEXA não garante ausência de perda de dados."
Registrar: versão do termo, data/hora, identificador do médico (hash), aceite explícito, sem texto clínico.

## C. Aviso ao paciente
Se o jurídico concluir que há informação ao paciente: modelo a definir. Não preparado como definitivo.

## D. Perguntas ao jurídico
Base legal para R; necessidade de consentimento do paciente; papel (controlador/operador) do NEXA e do Supabase; transferência internacional (Canadá/EUA); prazo de guarda do prontuário vs. pedido de eliminação; aceitabilidade de registros imutáveis.
