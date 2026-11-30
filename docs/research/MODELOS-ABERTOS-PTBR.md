# NEXA — Modelos abertos para pt-BR (ASR, diarização, LLM) e plano de substituição da API ChatGPT

Data de recuperação das fontes: 2026-11-29. Insumo de engenharia; licenças devem ser relidas no LICENSE do repositório exato antes de qualquer uso (não baixei nada). "NÃO VERIFICADO" = não confirmado em fonte primária nesta sessão. Números de VRAM/RAM são estimativas minhas (regra: parâmetros × 0,5–0,6 byte para 4-bit + KV cache), não medições.

## 1. Tabela de modelos e licenças

### 1.1 ASR
| Modelo | Tam. | Licença (fonte) | Uso comercial / fine-tune / redistribuir derivados | Observações pt-BR / viabilidade |
|---|---|---|---|---|
| openai/whisper-large-v3-turbo | 809M | MIT (https://huggingface.co/openai/whisper-large-v3-turbo; https://simonwillison.net/2024/Oct/1/whisper-large-v3-turbo-model) | Sim / sim / sim (MIT) | Decodificador podado (4 camadas). Cópias de terceiros podem ter licença diferente (um repack aparece como apache-2.0): checar o repo exato. Roda em 16 GB Apple Silicon (~2–4 GB; estimativa). |
| Whisper large-v3 (1,55B) e fine-tunes pt | 1,55B | MIT base; fine-tunes variam: zuazo/whisper-large-v3-pt = Apache-2.0 (https://huggingface.co/zuazo/whisper-large-v3-pt); freds0/distil-whisper-large-v3-ptbr = MIT (https://huggingface.co/freds0/distil-whisper-large-v3-ptbr) | Conforme licença do card; porém **dados de treino de cada fine-tune** (ex. Common Voice, dataset privado transcrito com Whisper) devem ser auditados | WER reportados pelos autores (CV13 4,6; distil CV16 8,93; BuzzASR CV25 11,58, FLEURS 4,12) não são comparáveis entre si (https://huggingface.co/BuzzASR/portuguese). Nenhum é fala clínica. |
| NVIDIA Parakeet-TDT-0.6B-v3 | 0,6B | **Conflito**: NGC diz CC-BY-4.0; build.nvidia.com diz "NVIDIA open model license" (https://catalog.ngc.nvidia.com/orgs/nim/nvidia/containers/parakeet-0.6b-tdt/1.3.0 ; https://build.nvidia.com/nvidia/parakeet-tdt-0_6b/modelcard) | NÃO VERIFICADO (ler o card HF atual) | Suporta português, mas treino usa **português europeu**; usuários de pt-BR podem ter acurácia diferente (mesma fonte). |
| NVIDIA Canary-1B-v2 | 1B | NÃO VERIFICADO | NÃO VERIFICADO | 25 línguas europeias incl. pt (https://arxiv.org/abs/2509.14128v2). |
| wav2vec2/XLS-R pt-BR checkpoints | 0,3–1B | NÃO VERIFICADO (varia por checkpoint) | NÃO VERIFICADO | Não pesquisei checkpoints específicos. |
| ASR pt-BR médico-específico | — | NÃO VERIFICADO | — | Não encontrei modelo médico pt-BR aberto verificável nesta sessão. |

### 1.2 Diarização
| Modelo | Licença | Observações |
|---|---|---|
| pyannote/speaker-diarization-community-1 | CC-BY-4.0, **gated** (aceitar condições + token HF) (https://huggingface.co/pyannote/speaker-diarization-community-1 ; https://pyannote.ai/blog/community-1) | Gate não altera a licença aberta, mas exige conta HF e aceite de condições (fricção para deploy automatizado; verificar se cache/espelho interno é permitido pelas condições: NÃO VERIFICADO). |
| pyannote/speaker-diarization-3.1 | MIT segundo espelho GitHub; página oficial NÃO confirmada; gating inferido (https://www.github.com/pyannote/hf-speaker-diarization-3.1) | Releitura obrigatória no card oficial. |
Viabilidade: modelos de diarização são pequenos; CPU/MPS viável (estimativa, sem fonte).

### 1.3 LLMs de extração (pt-BR)
| Modelo | Tam. | Licença (fonte) | Comercial / fine-tune / derivados | 4-bit (estimativa) | 16 GB Apple Silicon? |
|---|---|---|---|---|---|
| Qwen3 4B/8B/14B (dense originais) | 4–14B | Apache-2.0 (https://qwenlm.github.io/blog/qwen3/ ; HF Qwen3-4B tag apache-2.0). 2507 variants: NÃO VERIFICADO. Modelos maiores mais novos podem ter licença custom (https://www.eweek.com/news/alibaba-qwen3-8-27b-license-apac-china/) | Sim/sim/sim | 4B ~3 GB; 8B ~5–6 GB; 14B ~9–10 GB | 4B/8B sim; 14B apertado |
| Gemma 4 (E2B, E4B, 12B, 26B-A4B MoE, 31B) | 2–31B | **Apache-2.0** (https://blog.google/innovation-and-ai/technology/developers-tools/gemma-4/ ; https://ai.google.dev/gemma/docs/core/model_card_4) | Sim/sim/sim | E4B ~3 GB; 12B ~7–8 GB; 26B-A4B ~15–16 GB (pesos), 31B ~18 GB | E4B/12B sim; 26B+ não |
| Gemma 3 | 1–27B | Gemma Terms of Use (não OSI): comercial permitido sujeito a Prohibited Use Policy; repassar restrições na redistribuição; derivados e saídas sintéticas ficam sob os termos; Google pode restringir uso em violação (https://ai.google.dev/gemma/terms) | Sim c/ restrições | 4B ~3 GB; 12B ~8 GB; 27B ~16 GB | 4B/12B |
| Llama 3.x (3.3 70B, 3.1 8B) | 8–70B | Llama Community License: teto 700M MAU, notice/atribuição, derivados sujeitos à licença (https://bestllmfor.com/guides/llm-license-commercial-use/, fonte secundária; ler texto oficial) | Sim c/ condições | 8B ~5 GB; 70B ~40 GB | 8B sim |
| Mistral Small 3 (24B) | 24B | Apache-2.0 (https://mistral.ai/news/mistral-small-3/) ; Portuguese listado | Sim/sim/sim | ~14–15 GB | Não (16 GB) |
| Ministral 3 family | 3–14B? | Apache-2.0 segundo Mistral (https://mistral.ai/news/mistral-3) ; tamanhos NÃO VERIFICADOS | Sim | — | — |
| Phi-4-mini | ~3,8B | NÃO VERIFICADO | NÃO VERIFICADO | — | — |
| Tucano (nativo pt) | até ~2,4B | Apache-2.0 (https://nkluge-correa.github.io/Tucano) | Sim/sim/sim | <2 GB | sim; capacidade de extração estruturada NÃO VERIFICADA (modelos pequenos) |
| Bode (Llama-2) | 7–13B | **Conflitante**: MIT (diretório USP) vs Llama 2 Community License (paper) (https://sites.usp.br/keml/en/language-models-for-portuguese/ ; https://aclanthology.org/2024.sigul-1.3.pdf) | NÃO VERIFICADO | — | Tratar como licença Llama 2 (mais restritiva) até esclarecer |
| Sabiá-3 / Sabiazinho-3 (Maritaca) | — | Modelos de API; abertura de pesos NÃO VERIFICADA (https://arxiv.org/abs/2410.12049v4) | Não assumir | — | — |

Máquina de aluguel (GPU pequena 24 GB, ex. L4/4090): suporta 4-bit até ~32B dense ou 8-bit até ~14B (estimativa). Preço de aluguel: NÃO VERIFICADO (não pesquisado).

### 1.4 Dados/benchmarks médicos pt-BR (licença antes de qualquer treino)
| Recurso | Descrição | Licença | Status |
|---|---|---|---|
| HealthQA-BR | 1.777 questões Revalida + 2.691 Enare (https://arxiv.org/abs/2506.21578) | NÃO VERIFICADO; questões de provas públicas podem ter direitos autorais | Só avaliação, após checar; **não treinar** |
| MedPT | 384.095 pares QA paciente-médico (https://arxiv.org/html/2511.11878v2) | Artigo CC-BY-4.0; licença do dataset NÃO VERIFICADA | Não treinar até verificar (origem: interações reais, risco de privacidade) |
| SemClinBr | 1.000 notas clínicas anotadas (https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9080187/) | NÃO VERIFICADO (provável acesso restrito/institucional) | Não usar |
| BRATECA e outros | corpora clínicos pt (citado em busca) | NÃO VERIFICADO | Não usar |
| ENAMED (90 questões) | MCQ saúde pública BR | NÃO VERIFICADO | Só avaliação, após checar |
Regra: nenhum item acima tem licença confirmada para treino; **nenhum é recomendado para fine-tuning**. Para avaliação use dados próprios desidentificados com consentimento (base legal a validar pelo jurídico/DPO).

## 2. Shortlist para provas de conceito (status de checagem de licença)
1. **ASR: Whisper large-v3-turbo** (MIT, confirmado no card oficial via busca) + comparar com 1 fine-tune pt-BR (distil-ptbr MIT; auditar dados de treino). Parakeet-v3 só depois de resolver o conflito de licença e testar pt-BR.
2. **Diarização: pyannote community-1** (CC-BY-4.0, gated, aceitar termos; atribuição necessária).
3. **Extração: Qwen3-8B (Apache-2.0) e Gemma 4 E4B/12B (Apache-2.0)** em 4-bit; baseline de comparação Llama 3.1 8B (licença com condições). Tucano como controle nativo pt (baixo custo).
Todos: reler LICENSE no repo exato no dia do download; registrar hash e data.

## 3. Plano escalonado de substituição da API ChatGPT
Princípio: shadow mode (rodar paralelo, nada em produção), comparação com saída atual, rollback por feature flag para API atual. Dados de avaliação: conjunto de ouro próprio e desidentificado (nº sugerido 50–100 consultas; estimativa) revisado por médico.

| Ordem | Componente | Candidato | Dados necessários | Critérios | Custo (faixa, estimada) | Rollback |
|---|---|---|---|---|---|---|
| 1 | ASR | Whisper turbo local/GPU | 30–50 áudios com transcrição de referência | WER (normalizado), erros em termos médicos/doses/nomes de fármacos, latência < tempo real | Local: ~0 marginal; GPU aluguel: NÃO VERIFICADO | Flag volta ao ASR atual |
| 2 | Diarização | pyannote community-1 | mesmas gravações com rótulos de falante | DER, acertos médico/paciente | ~0 local | Fallback: heurística de canal/turno |
| 3 | Estruturação (resumo/prontuário) | Qwen3-8B / Gemma 4 12B | 50–100 transcritos + notas de referência | fidelidade (sem alucinação), cobertura de seções, validação JSON, revisão médica cega | local ~0; GPU: NÃO VERIFICADO | Flag para API |
| 4 | Extração HDA/antecedentes/medicações/alergias | mesmos, com saída JSON restrita | rótulos por campo | precisão/recall por campo; **alergias e medicações com recall mínimo exigido (alvo a definir pelo médico)**; zero invenção de dose | idem | Revisão humana obrigatória mantida; flag |
| 5 | Radar (alertas clínicos) | por último; maior risco | casos rotulados por médico | recall de alertas críticos, falsos positivos | idem | Desligar radar; manter API |
| 6 | Documentação (texto longo) | modelo médio | exemplos aprovados | aceitação sem edição pelo médico | idem | Flag |

Observações: (i) fine-tuning só com dados próprios com base legal confirmada e licença do modelo permitindo; (ii) executar localmente reduz exposição a terceiros, mas a avaliação jurídica de residência é separada (ver relatório 1); (iii) custos de GPU alugada e de ChatGPT atual não pesquisados: NÃO VERIFICADO.

## 4. Lacunas a fechar
Licença exata de Parakeet-v3/Canary-v2, pyannote 3.1, Qwen3-2507, Phi-4-mini; checkpoints wav2vec2 pt-BR; ASR médico pt-BR; licenças de todos os datasets de §1.4; benchmarks atuais de Whisper em fala clínica pt-BR; preços de GPU de aluguel.
