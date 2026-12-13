# Benchmark T0 × T5 (áudio 100 % sintético) — como executar
Nada aqui roda sozinho. O padrão é **dry-run** (sem rede, sem ler chave, sem gasto).

```bash
node benchmark/s103c/run.cjs                       # plano e orçamento (dry-run)
```
Execução real (somente após você criar uma **chave dedicada** com limite de projeto de US$ 5 no painel da OpenAI e exportá-la só no seu shell):
```bash
export OPENAI_API_KEY=...            # chave dedicada; nunca colar em chat
export NEXA_BENCH_CAP_USD=4.5        # teto operacional (<= 5; acima disso o runner recusa)
node benchmark/s103c/run.cjs --execute --limit 2   # piloto: 2 consultas, calibra o custo real
node benchmark/s103c/run.cjs --execute             # 40 consultas, retomável (reaproveita o que já foi pago)
```
- Estimativa (oficial × duração estimada de 47,9 min): **nominal ≈ US$ 1,49; pior caso ≈ US$ 2,29** (TTS ×2, transcrição ×1,1).
- Ledger em `benchmark/s103c/out/ledger.json` (persistido a cada chamada; para ANTES de uma chamada cujo pior caso passe do teto). Após 2 consultas, projeta o total e aborta se passar do teto.
- Só fala com `api.openai.com`. Não toca Supabase, produção, flags nem registros do NEXA. A chave nunca é gravada/registrada.
- Estágios por consulta: TTS por turno (vozes distintas) → WAV → **T0** (`gpt-4o-transcribe`, áudio inteiro) → **T5** (`gpt-4o-transcribe`, chunks de 12 s com 2 s de sobreposição, costura por sobreposição de palavras) → **T2** (live: `gpt-4o-mini-transcribe`, chunks de 8 s). T4 fica como alternativa experimental **não executada**.
- Avaliação contra gabarito **independente** (construído junto com o roteiro; ≥ 150 tokens por categoria: medicamento, dose+unidade, negação, número, exame, exame físico, temporalidade). Gate: tolerância zero vs T0 por categoria + piso absoluto (negação, dose e medicamento ≥ 98 %). Amostra pequena ⇒ `INSUFFICIENT_SAMPLE`.
- Limites: modelos TTS aparecem como *deprecated* nas páginas oficiais; o runner testa a disponibilidade (consulta gratuita a `/models/{id}`) e aborta se não houver TTS. O custo é **estimado** (a API de TTS não devolve uso): conferir na página de uso da OpenAI.
