# Duplicidade de transcrição (Realtime × final) — mapa, estratégias e gate de fidelidade
**Status:** estratégia e *harness* implementados e testados **offline e sintéticos**. **Nenhuma remoção foi feita**, nenhuma chamada paga, nenhuma flag alterada. Os perfis de erro abaixo são **suposições** para provar que o gate discrimina; **não medem nenhum ASR real**.

## 1. Mapa (código)
1. **Final**: `process-consultation` → `gpt-4o-transcribe` (US$ 0,006/min) sobre o áudio inteiro → texto de referência da documentação.
2. **Ao vivo**: `realtime-call` abre sessão WebRTC `gpt-realtime-2.1-mini` só como transporte (`create_response:false`) com `gpt-4o-mini-transcribe` (US$ 0,003/min) + tokens de áudio de entrada (premissa 600 tokens/min a US$ 10/M ≈ US$ 0,006/min). Fallback por *chunks* de 8 s.
3. Os dois processam **o mesmo áudio**. Custo só de transcrição por consulta de 4 min: **≈ US$ 0,060 de ≈ US$ 0,155 (≈ 39 %)** — maior que a fatia do Radar após a cadência adaptativa.

## 2. Estratégias (custo de áudio por consulta, USD; estimado, não medido)
| Min | T0 atual | T1 chunk ao vivo + final | T2 só ao vivo (sem final) | T3 Realtime + final seletiva | T4 chunk + final seletiva | T5 fluxo único (4o-transcribe em chunks c/ sobreposição) | T6 final mini |
|---|---|---|---|---|---|---|---|
| 3 | 0,045 | 0,027 | 0,027 | 0,034 | 0,016 | 0,018 | 0,036 |
| 4 | 0,060 | 0,036 | 0,036 | 0,046 | 0,022 | 0,024 | 0,048 |
| 5 | 0,075 | 0,045 | 0,045 | 0,057 | 0,027 | 0,030 | 0,060 |
| 10 | 0,150 | 0,090 | 0,090 | 0,104 | 0,044 | 0,060 | 0,120 |
Fração de áudio em janelas críticas (T3/T4) nas fixtures sintéticas: 23–51 % (depende da densidade clínica da fixture; **não** extrapolar).
Economia semanal vs T0 em consultas de 4 min (150/semana): T1/T2 ≈ US$ 3,60; T5 ≈ US$ 5,40; T4 ≈ US$ 5,70. Combinada com a cadência adaptativa (docs/S103/data/cost-tables.md) leva a meta de US$ 10/semana a ≈ 98–100 consultas de 4 min (0,138 − 0,036 = 0,102 por consulta com T5) (cálculo derivado; depende das premissas).

## 3. Riscos por estratégia
- **T2 (sem final)**: documentação passa a depender do texto do modelo *mini* ao vivo. Maior risco de dose/unidade/negação. Só com gate ELIGIBLE em amostra real.
- **T3/T4 (final seletiva)**: a seleção usa o texto **ao vivo**; um erro que esconde um token crítico esconde também a janela que o corrigiria. Medido (sintético, perfis supostos): 1 de 37 segmentos críticos perdido com negação suprimida e 1 de 37 com dose suprimida. O planejador exige, portanto, *recall* de segmentos críticos medido em áudio real antes de qualquer uso.
- **T5 (fluxo único)**: melhor modelo para tudo e sem Realtime, mas depende de latência de *chunk* para o Radar e de costura de fronteiras (palavras cortadas). Precisa de benchmark de fronteira com áudio.
- **T1/T6**: ganho menor, risco menor; T1 só piora a latência do Radar.

## 4. Gate de fidelidade (implementado: `scripts/s103-transcription-strategies.cjs`)
- Extrator de tokens críticos: medicamento, dose+unidade, negação, número, exame, temporalidade.
- Pontuação: *recall* por categoria (multiconjunto), WER, **flips de polaridade** por linha.
- Regra de não inferioridade: **tolerância zero** nas categorias críticas, nenhum flip de polaridade a mais, WER ≤ base + 1 p.p.; amostra mínima de **150 tokens por categoria** — abaixo disso o veredito é `INSUFFICIENT_SAMPLE`, **nunca** `ELIGIBLE`.
- Controles negativos (testados): negação suprimida, dose suprimida e troca de fármaco → `REJECT` com a categoria nomeada; texto idêntico em amostra grande → `ELIGIBLE` (o gate não é "sempre rejeita"). O corpus sintético atual tem 18 negações, 8 doses, 10 medicamentos e 0 exames: **insuficiente por construção**.
- Dados: `docs/S103/data/transcription-strategies.json`. Testes: `tests/nexa-s103-transcription-strategies.test.cjs`.

## 5. O que falta para decidir (bloqueio real)
Um benchmark com **pares de transcrições de áudio real/sintético** (pipeline atual × candidato) em ≥ 150 tokens críticos por categoria, com adjudicação humana por médico responsável. Isso exige **chamadas pagas** (estimativa: 40 áudios de 4 min × (0,006 + 0,003 + 0,006) ≈ **US$ 2,40**, mais a geração do áudio sintético, que não foi orçada) e **autorização expressa**. Sem ela: **NO-GO para remover qualquer transcrição**; recomendação provisória, condicionada ao benchmark: avaliar T5 e T4 primeiro (maior economia), com T2 como último.

## 6. Independência de provedor
Interface proposta `TranscriptionProvider {live(stream)->events, final(audio)->text, usage()}` com proveniência (`provider/model/model_version/pipeline_version`) por registro; o contrato Core v1 (views ASR/RADAR/CLINICAL/QUALITY) é o insumo da comparação cega. Nada disso foi ligado ao produto.
