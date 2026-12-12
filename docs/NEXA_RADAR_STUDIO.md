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

---

# Radar Studio 1.1 — integração operacional (HEAD desta entrega)

## Contrato único catálogo → Studio → motor
- `nexa-radar-studio-runtime.js` (`nexa.radar.runtime-config/1`): compila a versão **ativa, aprovada e com digest verificado** e a aplica sobre o estado do motor operacional (`nexa-radar-engine.js`). Controla perguntas (texto, ordem, ativação, elegibilidade às 3 prioritárias), sinais de alarme, gatilhos de entrada/saída/reativação, transições entre trilhas, diferenciais consultivos e condições demográficas/temporais.
- **Isolamento e reversão:** chave de execução (`store.setRuntime`, padrão DESLIGADA) + versão válida; qualquer falha cai no `E.analyze` original. Versão **fixada por consulta** (`begin/end`). Rollback cria nova versão ativa e restaura o comportamento anterior (testado).
- **Regras bloqueadas (77) nunca são ativadas**; famílias sem fiação no motor (dor abdominal, urinário, síndrome febril) são declaradas e ignoradas.
- Gravidade sempre primeiro; alertas independem do limite de 3 perguntas. O Radar continua consultivo: nada é gravado no prontuário.

## Persistência e sincronização (Parte 7)
- `nexa-radar-studio-sync.js`: adapter remoto (pull/push com compare-and-swap por revisão), isolamento por médico, cadeia de auditoria SHA-256 verificada antes de enviar/receber, backups locais com recuperação do último íntegro, resolução de conflito (`keep_remote`, `keep_local`, `merge_as_drafts`), exportação/importação autorizada **sem dados de paciente** (checksum, seed, só rascunho, nunca ativa).
- `supabase/proposals/RS11/` — tabela por médico, RLS forçada, escrita só via função com CAS, administrador obrigatório, recusa de chaves de paciente, histórico imutável, rollback não destrutivo. **PROPOSTA — não aplicada em ambiente hospedado.** Validada em PostgreSQL descartável: `node tests/lab/radar-studio-pg-lab.mjs` (16 verificações) e no CI.

## Bibliografia e catálogo
`studio/sources-consulted.json` (19 fontes, com profundidade de leitura e bloqueios — NICE/CKS retornam 403 a clientes automatizados e **não foram contornados**), `studio/differentials-proposal.json` (21 diferenciais com fonte lida; hipóteses sem fonte removidas), `studio/catalog-expansion.json` (18 trilhas propostas, não operacionais).

## Fila de decisões
Consolidada em 12 fichas por patologia (100 itens do médico; 11 pendências de pesquisa movidas para "Referências"). Decisão em grupo grava uma decisão auditada por item. Decidir não desbloqueia regra.

## Custo (Parte 8)
`scripts/cost-report.mjs` → `docs/NEXA_CUSTO_POR_CONSULTA.md`; rótulos MEDIDO / ESTIMADO / NÃO MEDIDO; nenhuma chamada paga. Radar ON/OFF provado por `tests/nexa-radar3-onoff.e2e.cjs`.

## Módulos liberáveis de forma independente (Parte 9)
| Módulo | Conteúdo | Parecer |
|---|---|---|
| A | documentação, transcrição, custos | GO condicionado à homologação física |
| B | Radar operacional + trilhas homologadas (Studio desligado por padrão) | GO; Studio→motor só quando o proprietário ligar |
| C | Radar Studio (editor, versões, fila, sync local) | GO para uso do proprietário; sync remoto NO-GO até migração RS11 autorizada |
| D | expansão de catálogo | NO-GO operacional (só propostas) |
| E | NEXA Core experimental | NO-GO; Gate C 0/19, HTTP 423 preservado |

## Reversão
Desligar `store.setRuntime(false)` (ou rollback da versão) devolve o motor original; RS11 tem `rollback.RS11.NON-DESTRUCTIVE.sql`; cada módulo reverte por commit.
