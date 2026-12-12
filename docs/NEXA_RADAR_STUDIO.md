# NEXA Radar Studio — editor permanente dos protocolos clínicos do Radar

Entrega C (Radar Studio) + parte da B (catálogo e validação) + correção operacional da barra de gravação (A).
O Radar continua **exclusivamente consultivo**: nada do Studio grava no prontuário. Gate C permanece **NO-GO 0/19 (HTTP 423)**.

## Onde está
- Acesso: área de administração (visão do auditor/administrador) → *Ações rápidas* → **Radar Studio**, ou *Protocolos / Prescrições* → botão **Radar Studio**. Não-administradores (revisores) só leem; qualquer edição é negada e auditada.
- Núcleo puro e testável: `nexa-radar-studio-core.js` (sem DOM/rede). Interface: `nexa-radar-studio-ui.js`. Dados base: `studio/radar-studio-seed.json` (gerado do catálogo congelado da Factory por `scripts/radar-studio-seed.mjs`; **não** reinventa a fonte: 12 trilhas, 111 perguntas, 176 regras, 77 bloqueadas).

## Modelo
O Studio não edita o catálogo da Factory: grava **camadas de personalização versionadas** (`q`, `alert`, `family`, `custom_questions`, `custom_alerts`, `custom_transitions`) sobre o seed (digest registrado). Assim uma atualização científica do catálogo nunca sobrescreve uma preferência do médico: os conflitos aparecem em três vias (anterior × sua × sugerida) com impacto e opções manter/editar/aceitar.

## O que o médico administrador pode editar (sem código, JSON ou prompt)
- Perguntas: criar, editar texto/justificativa, ativar/desativar, reordenar (botões ↑↓ cobertos por teste; arrastar-e-soltar implementado, **não coberto por teste automático**), elegibilidade às 3 prioritárias, condições de apresentação/omissão, ramificações por SIM/NÃO/NSA/Não sabe.
- Alertas: criar/editar título, mensagem, justificativa, gravidade, ativação/desativação/reativação por condições, ativar/desativar.
- Trilhas: ativar/desativar, prioridade relativa, gatilhos de entrada, saída e reativação.
- Transições entre trilhas (personalizadas) e ramificações.
- Condições: editor visual com operadores **controlados** (achado em estado confirmado/suspeito/negado/contraditório/não investigado/investigado; idade; sexo; gestação; sinal vital; duração em dias; região; antecedente; E/OU/NÃO). Validadas (≤40 nós, ≤6 níveis); **nunca executam código**.
- Lógica tri-valorada: dado ausente = “desconhecido”, **nunca** “sem risco”.

## Salvaguardas (testadas)
| Salvaguarda | Como |
|---|---|
| Gravidade nunca atrasa por preferência | o simulador ordena gravidade antes de qualquer ordem personalizada |
| Teto de 3 perguntas não esconde alarme | alertas independem do teto; gravidade excedente vira “informação ausente/fila” |
| Regra bloqueada nunca opera | readiness `blocked_pending_validation` não é editável; descartada no perfil operacional mesmo se “ativada” |
| Gate C/flags/treino/código | chaves proibidas rejeitadas na validação; campos fora da lista editável rejeitados |
| Alto risco ≠ baixo risco | desativar/rebaixar gravidade, alertas, entrada/saída/população, ramificações, regra bloqueada = **alto**; redação/ordem/elegibilidade de não-gravidade = **baixo** |
| Estados | rascunho → em revisão (testes automáticos) → aprovado → ativo → arquivado (+ bloqueado); edição só em rascunho |
| Alto risco exige validação específica | nota ≥20 caracteres + ≥1 caso sintético autorizado, atrelada ao digest do conteúdo; editar invalida |
| Nunca substitui silenciosamente | publicar exige a versão ativa esperada (compare-and-swap) e aprovação do conteúdo atual |
| Rollback | cria **nova** versão ativa idêntica a uma anterior aprovada; sem tocar no código |
| Versão fixa por consulta | `pinEncounter`: publicação durante o atendimento só vale para a próxima consulta |
| Auditoria | cadeia SHA-256 encadeada, tentativa de adulteração detectada; tentativas negadas registradas |
| Isolamento | armazenamento por médico; estado de outro médico é ignorado |

## Simulador
Consulta fictícia (queixas, idade, sexo, gestação, duração, sinais vitais, achados) → trilhas ativadas/desativadas **com motivo**, até 3 perguntas prioritárias (cada uma com SIM/NÃO/NSA/Não sabe e recálculo), alertas com regra/versão, perguntas descartadas com motivo, contradições (“Para confirmar”), informações ausentes, diferenciais **(hipóteses experimentais não aprovadas)**, e comparação lado a lado antes × depois.

## Fila de decisões do médico proprietário
111 itens ordenados por risco: 26 alertas de maior risco, 67 regras bloqueadas (as 77 bloqueadas aparecem **uma vez cada**, somando com os alertas bloqueados), 7 populações específicas e 11 fontes não lidas na íntegra. Decidir (aprovar / pedir edição / rejeitar / adiar) exige justificativa, é auditado, **não desbloqueia nada** e **não é herdado** por nova versão do catálogo (obsoleta se o seed mudar).

## Persistência — limite honesto
Nesta entrega o armazenamento é **local no navegador, por médico** (`localStorage`). Não há migração Supabase nem sincronização entre dispositivos: isso exigiria migração hospedada, que está fora da autorização. As versões publicadas **ainda não alteram o Radar 3.3 em operação**: o Studio produz e valida a configuração; a ligação do Radar 3.3 à configuração ativa é a etapa seguinte (ver “Estado de publicação”).

## Estado de publicação
- Radar Studio: **GO técnico** para homologação local; **NO-GO** para publicação como fonte operacional do Radar até (i) ligação do Radar 3.3 à configuração ativa, (ii) persistência hospedada aprovada, (iii) decisões da fila.
- Nenhuma regra bloqueada foi ativada; nenhuma aprovação foi transferida.
