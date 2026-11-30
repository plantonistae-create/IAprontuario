# NEXA S80 - diagnostico de requisicoes realtime (offline, sem chamadas hospedadas)

Branch `local/nexa-s80-cost-diagnostics` (base `local/nexa-s79-integration-candidate`). Nada foi publicado, implantado ou consultado em producao. Todas as contagens abaixo vem de fixtures sinteticas na pagina REAL (Playwright, Chromium e WebKit), com relogio virtual (`page.clock`).

## Instrumentacao e harness
- `labs/nexa-cost/s80-request-accounting.LAB-ONLY.cjs`: contadores sanitizados (funcao, tipo `sdp|chunk|radar|process`, resultado `2xx|4xx|5xx|abort|neterr`, motivo enum, faixa de tempo). Nao grava URL, cabecalho, corpo, token, id, e-mail, transcricao, SDP nem audio. Nao e carregado pela pagina de producao.
- `tests/helpers/s80-harness.cjs` + `tests/nexa-s80-request-accounting.e2e.cjs [chromium|webkit|both] [cenario|all] [--assert] [--backoff]`.
- Observacao de metodo: o relogio virtual comprime o tempo da gravacao; o fluxo de finalizar/processar exige timers reais, por isso o cenario de duas consultas roda em tempo real (20 s cada).

## Contagem ANTES de qualquer correcao (Chromium; WebKit equivalente nos cenarios repetidos)
| Cenario | realtime-call | realtime-radar | process-consultation |
|---|---:|---:|---:|
| Consulta normal 15 min, WebRTC ok, 45 falas | 1 (sdp) | 44 | (nao medido no cenario) |
| Negociacao SDP 5xx, 15 min (fallback em chunks) | 110 (1 sdp + 109 chunks) | 109 | - |
| SDP pendurado (timeout 10 s -> fallback), 5 min | 31 chunks | 31 | - |
| Data channel fecha aos 3 min (flapping), 5 min | 16 | 15 | - |
| Chunk 5xx o tempo todo, 5 min | 34 (33 chunks) | 0 | - |
| Radar 5xx, 5 min, 15 falas | 1 | 14 (sem re-tentativa) | - |
| Aba oculta/visivel + online/offline x30, 5 min | 1 | 14 (so falas) | - |
| Duplo/triplo clique em iniciar | 1 | - | - |
| Duas consultas seguidas (20 s cada, fallback) | 3 e 3 por consulta (sdp+chunks) | 2 e 3 | 1 e 1 |
| Recarregar no meio da gravacao | 0 apos recarregar sem acao do usuario | 0 | 0 |

## Causas-raiz (evidencia)
| # | Achado | Evidencia | Status |
|---|---|---|---|
| 1 | Modo fallback em chunks de 8 s gera 1 `realtime-call` a cada 8 s ate o fim da consulta (~7,3/min; 109 em 15 min). Em WebRTC saudavel sao 1 por consulta. A razao ~43/consulta de producao e compativel com consultas em fallback (iPhone/PWA, falha de negociacao, fechamento do data channel) de poucos minutos, mas o offline NAO prova a mistura real. | index.html `startRadarChunkFallback` (loop 8000 ms); `dc.onclose`/timeout 10 s entram no fallback e nunca voltam ao WebRTC | Por desenho; causa provavel da razao. Nao alterado (mudar cadencia afeta transcricao) |
| 2 | Sem backoff: com o endpoint de chunk falhando, o cliente continua a cada 8 s (33 em 5 min). Nao ha re-tentativa do mesmo chunk (sem amplificacao), mas o ritmo e constante. | Cenario `chunk5xx` | CORRIGIDO atras de flag (abaixo) |
| 3 | A requisicao SDP nao e abortada quando o timeout de 10 s dispara o fallback: fica pendente (nenhum registro de abort no cenario `negotiationHang`). Pode resultar em sessao realtime orfa no servidor se a resposta chegar tarde. Nao reduz contagem; so pendencia. | `startRadarChunkFallback` nao chama `radarTransportAbort.abort()` | Nao corrigido (sem efeito mensuravel em contagem) |
| 4 | Radar: ~1 requisicao por fala (44/45), minimo 1,5 s entre chamadas; falhas 5xx nao se repetem sem evidencia nova. | nexa-radar-controller.js `recalculate`/`analyzeRemote` (`aiKey=key` apos erro) | Sem defeito de duplicacao encontrado |
| 5 | 1.118 requisicoes vs 280 faturaveis no Radar: nao reproduzivel offline (diferenca esta no servidor: status-only, coalescencia, negacao). | - | Nao determinado |
| - | Duplo clique, ciclos de visibilidade/online, recarga, segunda consulta (sem vazamento de loop entre consultas): sem requisicoes extras. | cenarios acima | Nenhum defeito |

Reinicializacao duplicada, re-entrada, multiplas sessoes simultaneas e recriacao de token efemero: NAO encontradas no cliente (o cliente nao cria token efemero separado; o SDP e enviado uma vez por inicio).

## Correcao implementada (S80-1): backoff de chunks, flag `APP_CONFIG.radarChunkBackoff` (padrao false)
Com a flag desligada o comportamento e identico (33 chunks/5 min Chromium, 35 WebKit). Com a flag ligada: apos 3 falhas consecutivas, pausa de captura do Radar de 16/32/60 s; sucesso zera. Resultado com chunk 5xx: 33 -> 7 (Chromium), 35 -> 7 (WebKit). Cadencia saudavel inalterada (31 em 5 min). Gravacao principal, preservacao, UI e alertas nao mudam. Durante a pausa nao ha transcricao do Radar (o endpoint ja estava falhando). Rollback: manter a flag false ou reverter o commit. Ativar em producao e decisao posterior, nao feita aqui.

## Separacao das grandezas
- Requisicoes: medidas acima (fixture).
- Tokens: nao mensuravel offline para realtime/transcricao (usa audio). Radar: apenas os numeros de producao ja documentados (~4.683 entrada / 1.028 saida por chamada faturavel, de NEXA_S79_OPTIMIZATION.md); nenhum token novo foi medido.
- Minutos de audio: o chunk cobre ~8 s de audio por requisicao; 109 chunks ~ 14,5 min de audio enviado (igual a duracao da consulta, sem duplicacao); silencio tambem e enviado (nao medido, oscilador sintetico).
- Custo financeiro real: NAO mensuravel offline. Nenhum valor em dolares e afirmado. A meta ~US$10/semana segue nao conciliada.

## Incertezas
Mistura real WebRTC/fallback; proporcao de chunks silenciosos; origem dos 5xx; chamadas faturaveis vs requisicoes; relogio virtual nao reproduz latencia real.

## Reconciliacao somente-leitura em producao (requer autorizacao)
1. Logs de borda 24 h/7 d por funcao: contagem de `realtime-call` por status e por tipo de conteudo (multipart = chunk, JSON = SDP), agregada por hora; nunca corpo.
2. Razao multipart/JSON e quantas consultas distintas (contagem de `process-consultation`) por dia.
3. Distribuicao de User-Agent agregada (iOS Safari vs desktop) apenas em classes.
4. Eventos `nexa_ai_usage_v1` de `realtime.transcription` (usage devolvido pelo provedor) para minutos/tokens de audio.
5. Fatura do provedor por produto (Realtime, transcricoes, modelos) na mesma janela; so entao calcular US$/consulta.
6. Comparar 5xx de `realtime-call` com logs do provedor (status upstream).

## Nao feito
Deteccao de silencio para pular chunks; retorno do fallback para WebRTC; abort do SDP pendente; alteracao da cadencia do Radar; ativacao da flag; medicao em dispositivos iOS reais.
