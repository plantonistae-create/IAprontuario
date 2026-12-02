# NEXA S10.3 — Radar 2.0 + Efficiency + Data + Shield — relatório final
Base de produção: `99d8fd93` (inalterada). Nada foi mesclado, implantado, migrado, ativado ou inscrito; sem chamada paga, sem AWS, sem registro hospedado novo, sem dados reais. `trainingAuthorized=false`, `NEXA_AUTHORITY_STRICT=false`, `remoteAudioBackup=false`, preservação adicional OFF, HTTP 423, Gate C NO-GO 0/19.

## 1. PR #203 (S10.1)
HEAD `0bfc51b3830d5fbe4229c50a5d52cda649725818`, CI verde (3 jobs offline; hospedados pulados), mergeável, Draft. `radarMinIntervalMs=1500` (padrão inalterado). Nenhuma correção adicional foi necessária. Pronta para autorização de merge (a PR #204 está empilhada sobre ela).

## 2–5. Radar 2.0, branch, PR, CI
Branch `local/nexa-s103-radar2`, PR **#204 (Draft, base = branch da #203)**. HEAD e CI: ver seção "Estado final" no fim.

## Status por categoria
| Item | IMPLEMENTADO | TESTADO | PUBLICADO | ATIVADO | PENDENTE |
|---|---|---|---|---|---|
| Respostas rápidas no foco (SIM/NÃO/NSA/NÃO SABE/complemento; febre referida/aferida) | sim | e2e real desktop+mobile; unit | não | não (código carregado, ativo ao fundir) | homologação do médico |
| Lista agrupada + chip de frescor da IA + resumo de encerramento | sim | e2e real | não | idem | — |
| Engine: pareamento através de "Certo/Hum", negativas de alergia, "doenças de base" | sim | 5 testes + comparação antes/depois | não | idem | revisão clínica |
| Radar Data v2 (identidade na publicação, classes de resposta, removida, encerramento) | sim | 9 unit + e2e capture + lab PG | não | não (captura só com piloto+flags) | autorização/inscrição |
| Contrato Core v1 (schema, views, exemplos) | sim | 5 + lab PG | não | n/a | consumo pelo Codex |
| Cadência adaptativa | sim | 8 + benchmark no controlador real | não | **não** (`radarAdaptiveCadence=false`) | homologação clínica dos intervalos |
| Projeções de custo e armazenamento | sim | testadas (modelo) | — | — | medição real |
| Shield (scripts/manifestos/docs) | sim | scripts testados até onde há dado | não | não | decisões humanas |

## 6. Auditoria
`NEXA_S103_RADAR_AUDIT.md` (9 achados; o foco rápido só navegava para a lista — lacuna principal corrigida; identidade tardia na captura corrigida).

## 7–9, 11. Experiência do médico, respostas, essenciais, memória
Foco rápido agora responde em um toque; NSA e NÃO SABE são **status-only** (testado: nada escrito na nota, nada vira negativo; pergunta só reaparece com evidência nova); essenciais (comorbidades, alergias, medicamentos contínuos) só aceitam resposta escrita (não há NSA); "Sim · aferida" exige a temperatura digitada e "referida" grava "temperatura não aferida"; desfazer testado (e2e). Memória por consulta/owner: ledger + `remoteKey` existentes preservados; reabertura só por evidência nova (testado).

## 10, 12. Inteligência contextual e interlocutores
Motor inalterado em respiratório/GI/osteomuscular. Medido em fixtures sintéticas (21 conceitos com verdade conhecida): **antes 12/21 corretos, 9 perguntas redundantes; depois (S10.3b) 21/21, 0 redundantes; 0 falsos negativos e 0 falsos positivos nas duas versões** (`docs/S103/data/engine-compare.txt`). As 5 pendências conservadoras (fala do paciente/acompanhante entre pergunta e resposta) foram resolvidas com: (i) interjeição neutra do paciente/acompanhante (sem termo clínico, dígito, negação, afirmação ou `?`) mantém a pergunta pendente, no máximo 2 seguidas; (ii) "Hum, e depois?", "Entendo, vamos seguir" são reconhecimentos mesmo com `?`; (iii) "Já se medicou?" não é pergunta de medicação contínua (evitou um falso positivo que surgiu no meio da correção). **Ressalva**: as fixtures foram usadas para ajustar; a validação fora da amostra são os testes de redação nova e os controles negativos em `tests/nexa-s103-engine-semantics.test.cjs` (resposta de acompanhante nunca vira negativa do paciente). Interlocutores: resposta do acompanhante continua **não documentando** achado do paciente (decisão conservadora; uma atribuição "informado pelo acompanhante" no motor fica como evolução). Não verificado: qualidade clínica global do motor e qualidade das perguntas da IA remota.

## 13. Cadência e economia (SIMULADO no controlador real; não medido em produção)
Seis consultas sintéticas (3, 4, 5, 5, 4, 10 min; ~1 segmento de fala a cada 5,5 s; provedor simulado 2,5 s):
| Cenário | Chamadas legado 1,5 s → adaptativo | Latência até processar fato relevante (p50 / p95 / máx s) |
|---|---|---|
| resp3 | 31 → 21 | 1,5 / 2,0 / 2,0 |
| gi4 (4 min) | 42 → 27 | 2,0 / 8,5 / 8,5 |
| resp5 / osteo5 (5 min) | 52 → 35 / 52 → 31 | 0 / 5 / 5 · 6 / 9,5 / 9,5 |
| contra4 | 41 → 26 | 0 / 1,5 / 1,5 |
| resp10 | 107 → 62 | 0 / 1,5 / 1,5 |
Redução de chamadas ≈ 33–42 %, 0 fatos relevantes sem cobertura. Comparado a 5/10/20 s fixos (tabela completa em `docs/S103/data/cadence-benchmark.md`): 10 s fixo corta ~42 % mas com latência até 10 s; 20 s fixo corta ~71 % mas até 20 s. **Escolha experimental: `adaptive_default` (agrupa 4 s no início, 10 s em regime contínuo, 3,5 s para termos relevantes, teto 12 s, piso 1,5 s, reavaliação final ao parar).** Intervalos não validados clinicamente; desligado por padrão.

## 14. Modo degradado
`state.remote.status` (pending/current/stale/unavailable), checagens locais sempre ativas, sem retry para a mesma evidência, resposta antiga marcada "desatualizada". Testado (unit + e2e com 503). O registro clínico não depende da IA.

## 15–17, 19. Radar Data, integridade, preservação/exportação
Eventos: gerada/exibida/alterada/removida/respondida (classe)/corrigida/desfeita/alerta/encerramento, cada um com schema v2, `generated_by`, `ai_output_is_clinical_truth=false`, `ignored_is_not_incorrect=true`. **Integridade**: encounter+owner+revisão ligados na publicação; troca de consulta/usuário antes do processamento = descarte contado (nunca re-atribuição); falha de gravação não marca visto (reenvia); chave de dedupe 53 bits (não é prova). Testes: resposta→correção→undo→nova resposta em rajada, reload (visto persistido por owner:consulta), troca de consulta, troca de usuário, falha de transporte. **Laboratório PostgreSQL real**: 19 eventos Radar v2 → fila cifrada → M2 → ACK → `verify_chain` válido → views; isolamento por owner; recuperação em dispositivo novo e exportação cifrada continuam passando. Não testados em página real: logout e interrupção de gravação durante a fila (cobertos só por unit/ten-visits existente).

## 18. Contrato Core
`docs/S103/NEXA_CORE_DATA_CONTRACT_V1.md`, `contracts/nexa-core/` (schema + exemplos sintéticos), `scripts/s103-core-view.mjs`. Todas as linhas: `training_eligible=false`, `label=null`, `adjudication=null`. Nenhum dado real compartilhado com o Codex; nada em `experimental/` ou na frente do Codex foi tocado.

## 20. Custos (SIMULADO; sem medição de faturamento — ausência de logs ≠ ausência de gasto)
Preços oficiais lidos em 2026-12-01. Premissas explícitas: 600 tokens de áudio Realtime/min, saídas de 1,8k/0,9k tokens, exemplos de estilo 1,5k tokens; cache de prefixo **não observado** (cenário D é otimista e não medido).
US$ por consulta (A atual; B Radar adaptativo; C = B + 1 de 5 exemplos de estilo):
| Min | A | B | C |
|---|---|---|---|
| 3 | 0,128 | 0,118 | 0,116 |
| 4 | 0,155 | 0,140 | 0,138 |
| 5 | 0,181 | 0,160 | 0,158 |
| 10 | 0,321 | 0,274 | 0,271 |
Semana (4 min, A→C): 30: 4,64→4,12 · 60: 9,28→8,25 · 90: 13,91→12,37 · 120: 18,55→16,50 · 150: 23,19→20,62. Tabelas completas (3/4/5/10 min × 30–150/semana, componentes) em `docs/S103/data/cost-tables.md` e `cost-projection.json`.
**Leitura honesta**: com consultas curtas o Radar é só ≈27 % do custo; transcrição (final + Realtime) ≈39 %, documentação+assistência ≈34 %. A meta de US$10/semana é atingível até ~60–65 consultas/semana de 4 min (A) ou ~75 (C), **não** para 90–150/semana sem eliminar a transcrição duplicada ou trocar etapas — o que exige benchmark de fidelidade e decisão. Economia **medida**: nenhuma (sem tráfego real). Economia **simulada** da cadência: ≈US$0,015–0,047 por consulta (10–15 %).
Armazenamento dos eventos Radar (estimado, fixtures sintéticas): ≈21,9 KB/consulta (4,5 min, inclui overhead M2 e índice) → 30/sem ≈2,7 MB/mês (33 MB/ano); 150/sem ≈13,6 MB/mês (163 MB/ano), só Radar, sem transcrição/campos. Contra um limite assumido de 500 MB de banco (**não verificável pelo CLI**), 150/sem consumiria 1/3 por ano só com eventos Radar.

## 21. Transcrição duplicada
`docs/S103/NEXA_S103_TRANSCRICAO_DUPLICADA.md`: mapeada; **nada removido**; arquitetura de provedor proposta; exige benchmark de fidelidade antes de qualquer corte.

## 22. Encerramento
Resumo discreto (esclarecidas, pendentes e críticas, a confirmar, alertas a revisar, estado da IA, estado da preservação); não marca nada como resolvido nem preenche campos (e2e).

## 23. Shield
`docs/S103/NEXA_S103_SHIELD_GOVERNANCA.md` + manifesto `S915-CLAUDE/SHA256SUMS-ALL.txt`; pgaudit avaliado (não instalado; só `object` auditing, sem parâmetros); MFA/membros/cotas **não acessíveis** pelo CLI — ação do proprietário.

## 24–25. Homologação sintética e galeria
Seis consultas sintéticas (3–10 min; respiratório, GI, osteomuscular, febre não aferida, negação, medicamentos/doses, comorbidades, alergias, acompanhante, contradição, silêncio) com controles negativos. Visual e2e na página real em 1440 px e 390 px: estrutura, respostas rápidas, Não sabe sem escrita, undo, API indisponível (503), resumo de encerramento, sem erros de página. Galeria (12 imagens) em `~/Documents/NEXA/S103-CLAUDE/galeria/` e como artefato de CI. Não medido: relevância/omissões do Radar remoto (IA) — sem chamada paga.

## 16. Plano de ativação (cada passo exige autorização)
1) merge #203; 2) merge #204 (tudo OFF por padrão: Radar muda para UI nova e respostas rápidas; engine com pareamento melhorado); 3) homologar com o médico responsável; 4) decidir cadência (`radarAdaptiveCadence`); 5) governança → inscrição do piloto → config restrita (S9.15); 6) captura Radar só com piloto+`remotePreservation`.
## 17. Rollback
Reverter o merge (git); `radarAdaptiveCadence=false` e `radarMinIntervalMs=1500` já são o padrão; desinscrever (`enroll-pilot.sh --revoke`) e flags OFF interrompem a captura; `rollback.sh` S9.14 restaura funções M1; nada é apagado.
## 18–20. Pendências, autorizações, GO/NO-GO
| Funcionalidade | GO/NO-GO |
|---|---|
| Merge #203 | GO (autorização do proprietário) |
| Merge #204 (código dormente/UI nova) | GO condicional à sua revisão visual da galeria e ao CI verde |
| Cadência adaptativa ligada | NO-GO até homologação clínica |
| Captura Radar para dados reais | NO-GO até governança + inscrição + parecer |
| Eliminar transcrição duplicada / trocar modelos | NO-GO até benchmark |
| Treinamento, áudio remoto, STRICT, Gate C | NO-GO |

## Estado final
Código verificado por CI: `9b67479c` (PR #204, CI run 46808596186: clinical-regression-focused, remote-preservation-lab — inclui visual e2e + captura Radar + laboratório PostgreSQL —, validate-ui: **SUCCESS**; hospedados pulados). Commits posteriores nesta branch são somente documentação. `npm test` completo local: exit 0.
