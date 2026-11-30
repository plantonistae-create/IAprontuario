# NEXA S7.9 — otimização do NEXA existente (somente medições já existentes; nada implementado)
Sem acesso a faturamento nem a logs novos nesta sessão; **nenhuma economia é afirmada**. A meta histórica (~US$ 10/semana) foi informada pelo proprietário e **nunca foi conciliada** com a cobrança (`NEXA_AI_USAGE_TELEMETRY.md`).

## Dados existentes (agregados, 2026-11-01, 24 h)
| Função | Requisições | 5xx |
|---|---:|---:|
| `realtime-call` | 1.306 | 17 |
| `realtime-radar` | 1.118 | 6 |
| `process-consultation` | 30 | 0 |
| `clinical-assistant` | 16 | 0 |
Radar (`gpt-5.6-luna`, 280 chamadas faturáveis medidas): 1.311.380 tokens de entrada (82,5 % em cache), 287.937 de saída — **≈4.683 in / 1.028 out por chamada**.

## Leituras (hipóteses a medir, não conclusões)
1. **Razão requisições/consulta:** ~30 `process-consultation` para ~1.306 `realtime-call` sugere dezenas de chamadas de sinalização por consulta (reconexões? renegociação?). Pode ser desenho normal ou *churn* de retry; medir por consulta antes de qualquer mudança.
2. **Requisições ≠ chamadas faturadas:** 1.118 requisições do Radar vs 280 eventos faturáveis medidos indicam muitas requisições que não chegam ao provedor (status-only, coalescidas ou negadas). Já na `main`: coalescência (`perf/radar-coalesced-metrics`, `perf/radar-inflight-coalesce`). Fora da `main` por ancestralidade (pode ter sido squash): `fix/radar-status-only-no-extra-ai-call-20261107`.
3. **Cache de entrada alto (82,5 %)** — otimizar prefixo estável do contexto já rendeu; ganho adicional incerto.
4. **Qualidade de áudio/bitrate:** mudar de 128 kbps só com não-inferioridade provada (WER/termos críticos); sem ASR local autorizado não há prova.

## O que falta para otimizar com segurança
(a) conciliar uso agregado com fatura do provedor (US$/semana real); (b) telemetria por capacidade (ASR ao vivo, ASR final, documentação, assistente) **sem conteúdo clínico**; (c) custo por consulta em conjunto sintético de consulta longa; (d) memória/CPU em computador modesto Windows.
## Regras
Sem cache de saída clínica entre consultas; sem reduzir contexto do Radar sem teste de regressão clínica; sem mudança estética.
