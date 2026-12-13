# NEXA S10.3 — Auditoria do Radar existente (código lido; nada reescrito)
## Camadas (o que existe)
| Camada | Arquivo | Papel | Estado |
|---|---|---|---|
| Motor local | `nexa-radar-engine.js` (591 l.) | fatos, lacunas, prioridade, ledger (`answer`), contradições | funciona; **preservado** |
| Controlador | `nexa-radar-controller.js` | estado, ledger, alert journal, undo, trilha, chamada remota, UI completa (abas Perguntas/Riscos) | funciona; estendido |
| Foco rápido (PS) | `nexa-radar-dynamic-focus-v18.16.js`, `nexa-radar-ps-mode-v18.14.js`, `nexa-radar-visual-flow-v18.13.js`, `nexa-radar-auto-review-v18.12.js` | "Pergunta prioritária", "Histórico essencial 0/3", próxima pergunta, métricas | **só navegava** até a linha da lista completa para responder (lento p/ consulta de 3–5 min) → lacuna P0 |
| Servidor | `supabase/functions/realtime-radar` | OpenAI luna, `store:false`, coalescência em voo | bloqueado por Gate C (HTTP 423) |
| Transporte de fala | `realtime-call` (WebRTC mini) + fallback por *chunks* de 8 s | texto ao vivo | funciona; duplica o áudio (ver doc de transcrição) |
| Captura de eventos | `nexa-radar-capture-v524.js` → `nexa-capture-v516.js` → M2 | sugestões, respostas, correção, undo, alertas | existia; **identidade resolvida tarde** → corrigido |
## Achados e o que foi feito
| # | Achado | Evidência | Ação |
|---|---|---|---|
| 1 | Identidade (consulta/proprietário) era resolvida **quando a fila assíncrona processava**, não quando o estado era publicado | `process(state)` chamava `encounterId()` dentro da cadeia de promessas | vinculação no ato da publicação + `expectedOwner` + descarte **contado** se o contexto mudou; testes `tests/nexa-s103-radar-data.test.mjs` |
| 2 | Chave de deduplicação djb2 de 32 bits: colisão = evento perdido em silêncio | código | cyrb53 (53 bits)+comprimento; 5000 chaves distintas no teste; integridade continua sendo a cadeia M2 |
| 3 | Sem registro de pergunta removida/ignorada nem de encerramento | código | `suggestion_removed` (motivo; nunca "incorreta") e `session_close` (contagens, sem texto) |
| 4 | Sem "Não sabe" como ação de status; "Não sabe informar" virava texto na nota | `rowHtml` | ação `does_not_know` (status-only, nada escrito); essenciais e contradições continuam exigindo resposta escrita |
| 5 | Febre: "Sim" era resposta única | `rowHtml`/engine | opções "referida (não aferida)" e "aferida (°C)"; nunca inventa temperatura |
| 6 | Resposta remota antiga podia parecer atual após falha | `analyzeRemote` | `state.remote.status` = pending/current/stale/unavailable + chip "IA: …" |
| 7 | Cadência fixa 1,5 s: 1 chamada por segmento de fala | benchmark no controlador real | cadência adaptativa **desligada por padrão** |
| 8 | Lista única sem hierarquia | UI | grupos Essencial agora / Contradições e revisão / Informações essenciais / Perguntas importantes (sem esconder itens) |
| 9 | Sem resumo no encerramento | UI | resumo discreto (contagens; nada marcado como resolvido) |
## Verificado e preservado (não alterado)
Deduplicação `remoteKey`; uma requisição em voo; invalidação por época; sem retry automático para a mesma evidência; essenciais pendentes até esclarecidos (comorbidades/alergias/medicamentos contínuos); `evidenceSpeaker` e estados Negado/Informado/Acompanhante/Incerto/Contraditório; undo; alert journal; contradição exige retificação.
## Não verificado / limites
Qualidade clínica das perguntas do motor não foi reavaliada (motor inalterado → relevância/omissões/falsos negativos **idênticos** entre Radar atual e 2.0; o benchmark mede cadência, chamadas, latência, custo e integridade). Radar remoto (IA) não foi exercitado com provedor real (sem chamada paga).
