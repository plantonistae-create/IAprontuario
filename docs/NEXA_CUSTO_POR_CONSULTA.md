# Custo por consulta — Radar, transcrição e documentação

Gerado por `scripts/cost-report.mjs` (sem chamadas pagas, sem rede). Cada número carrega seu rótulo.

## ESTIMADO — consultas sintéticas de 3, 4, 5 e 10 min (US$ por consulta)

| min | A: Radar legado | B: Radar adaptativo | C: B + exemplos de estilo | D: B + cache (NÃO MEDIDO) |
|---|---|---|---|---|
| 3 | 0.128 | 0.118 | 0.116 | 0.099 |
| 4 | 0.155 | 0.140 | 0.138 | 0.118 |
| 5 | 0.181 | 0.160 | 0.158 | 0.136 |
| 10 | 0.321 | 0.274 | 0.271 | 0.232 |

**Hipóteses (todas estimativas):** words_per_min=130, tokens_per_word=1.6, realtime_audio_tokens_per_min=600, doc_prompt_tokens=5000, style_examples_tokens=1500, doc_out_tokens=1800, assist_fixed_tokens=800, assist_docs_tokens=1500, assist_out_tokens=900, radar_fixed_tokens=2600, radar_out_tokens=350.

Realtime audio token rate, output sizes and style-example size are assumptions; OpenAI cached_tokens were never observed (no real traffic in logs) so prefix-cache scenarios are UNMEASURED.

## Sem Radar x com Radar

Sem Radar não há sessão realtime exclusiva nem análise remota do Radar (provado em `tests/nexa-radar3-onoff.e2e.cjs`); o custo restante é transcrição + documentação. Com Radar, a única chamada adicional é a análise do Radar; o motor local do Radar Studio não faz nenhuma chamada ao provedor.

## MEDIDO

Nenhum evento real fornecido (`--events`). Nenhum valor medido é afirmado aqui.

