# NEXA S10.1 — Lote B: custo OpenAI (medido × estimado, separados)
## 1. MEDIDO (logs agregados `supabase logs --service functions --search nexa_ai_usage_v1`, 7 janelas de 24 h até 2026-12-02)
- Eventos de uso: **3, todos da chamada sintética autorizada da S9.12** (final.transcription gpt-4o-transcribe ×1; clinical.documentation e clinical.assistance gpt-5.6-terra ×1 cada). Nenhum evento de médicos.
- Tráfego das Edge Functions (`function-edge`): últimas 24 h = só testes S9.x; 4 dias atrás: 161 requisições, **todas 401/404/503/OPTIONS** (sem POST 200 de IA); demais dias 0.
- Conclusão medida: **a produção atual não gera gasto de IA mensurável** (Gate C bloqueia `process-consultation`, `realtime-radar` e `realtime-call` com HTTP 423 por padrão). Não é possível medir o gasto histórico de ~US$/semana: retenção de logs curta e usage events sem identificador/encontro.
- Faturamento/limites da OpenAI e plano Supabase: **não acessíveis** por CLI → medir no painel da OpenAI (Usage por modelo/dia).
## 2. Superfícies que gastam (código, `supabase/functions/*`)
| Etapa | Modelo padrão | Tamanho (estático) |
|---|---|---|
| Transcrição final | gpt-4o-transcribe (US$0,006/min) | áudio inteiro |
| Documentação | gpt-5.6-terra | prompt-modelo ≈17,3 mil caracteres + até 5 exemplos de estilo + transcrição |
| Assistência | gpt-5.6-terra | ≈2,7 mil caracteres + transcrição + documentação |
| Radar (por mudança de contexto) | gpt-5.6-luna | instruções ≈1,6 mil caracteres + transcrição **inteira** + campos + estado anterior; espaçamento mínimo 1,5 s |
| Realtime (sessão paralela) | gpt-realtime-2.1-mini + gpt-4o-mini-transcribe | áudio em paralelo ao gravador principal (**transcreve o mesmo áudio duas vezes**) |
Não há `max_output_tokens`, retry nem cache de resposta no servidor; há deduplicação no cliente (`remoteKey`) e coalescência em voo no servidor.
## 3. ESTIMADO (modelo `scripts/s101-cost-model.mjs`; preços oficiais lidos em 2026-12-01 de developers.openai.com/api/docs/pricing; premissas marcadas)
Consulta sintética de 15 min, 130 palavras/min, 1,6 token/palavra, mudança de contexto a cada 8 s; áudio realtime ≈600 tokens/min (**premissa**); saídas de 1,8k/0,9k tokens (**premissa**); sem cache.
| Item | US$/consulta |
|---|---|
| Transcrição final | 0,090 |
| Realtime: transcrição (mini) | 0,045 |
| Realtime: tokens de áudio (premissa) | 0,090 |
| Documentação + assistência (terra) | 0,062 |
| Radar @1,5 s | 0,140 |
| **Total base** | **≈0,43** → ≈23 consultas/semana = US$10 |
Radar com espaçamento: @20 s ≈0,048 (−66 % chamadas, −US$0,09/consulta) → total ≈0,34 (≈29 consultas/semana); @45 s ≈0,024. **São estimativas sobre curva sintética, não economia medida.**
## 4. Implementado (seguro, offline, padrão = comportamento atual)
- `radarMinIntervalMs` (APP_CONFIG, padrão 1500): espaçamento mínimo entre chamadas remotas do Radar; só pode **desacelerar** (piso 1500, teto 120000). Teste em `tests/nexa-radar-controller.test.cjs`. **Não alterado em produção**; ativar é decisão clínica (latência dos alertas).
- `scripts/s101-cost-model.mjs` + `scripts/s101-usage-report.mjs` + testes: custo por evento/modelo, por consulta (com contagem agregada de consultas), projeção semanal; eventos sem preço/segundos ficam "não precificados", nunca chutados.
## 5. Propostas NÃO implementadas (exigem medição ou decisão)
1. Radar 20 s em fixtures de qualidade clínica (alertas atrasam ≤20 s) — decisão do médico responsável.
2. Eliminar a transcrição duplicada (realtime × final) ou usar `gpt-4o-mini-transcribe` (−50 %) no final: precisa WER/termos críticos em conjunto sintético; risco clínico → não feito.
3. `prompt_cache_key` por encontro no Radar/terra (cache de prefixo já tende a funcionar porque a transcrição vem primeiro): só validável com 1 chamada paga → não feito.
4. Fundir documentação+assistência em uma chamada; `max_output_tokens` com margem: pode truncar JSON → exige teste com provedor.
5. Enviar ao Radar só o delta + resumo (processamento incremental): muda semântica clínica; exige avaliação.
6. Reduzir exemplos de estilo (5) por similaridade/limite de caracteres.
## 6. Como medir de verdade (sem nova chamada paga agora)
Após ativação autorizada: `supabase logs --service functions --search nexa_ai_usage_v1 --since 24h --output-format json > u.json; node scripts/s101-usage-report.mjs u.json <consultas> 1`.
