# NEXA S7.8 — otimização do NEXA existente (backlog; nada aplicado)
Regra: nenhuma mudança estética, de fluxo ou de qualidade clínica; só com medição. **Sem telemetria real de uso/custo neste ambiente**, portanto não há benefício demonstrado aqui — apenas candidatos.
## Já na main (verificado por ancestralidade)
`perf/radar-coalesced-metrics`, `perf/radar-inflight-coalesce` (e demais perf/ de 2026-11-05 a verificar um a um).
## Candidatos fora da main (ancestralidade; podem ter sido squash — confirmar diff)
`fix/radar-status-only-no-extra-ai-call-20261107` (evita chamada extra ao Radar só para status), `fix/core-safe-radar-reset-audio`, `fix/core-unprocessed-audio-exit-guard`, `fix/core-owner-switch-isolation`.
## Medições necessárias antes de implementar
1. Chamadas por consulta (Radar, assistente, processamento) e tokens por chamada — usar `docs/NEXA_AI_USAGE_TELEMETRY.md` com dados sintéticos de consulta longa.
2. Memória e CPU em gravação ≥60 min em computador modesto (Windows), com vault ligado e desligado.
3. `vaultTimesliceMs` 10 s vs 2 s (ver `NEXA_S78_WEBKIT_TIMESLICE.md`).
## Não fazer
Cache de saída clínica entre consultas diferentes (risco de contaminação); reduzir qualidade de áudio sem não-inferioridade provada (WER/termos críticos).
