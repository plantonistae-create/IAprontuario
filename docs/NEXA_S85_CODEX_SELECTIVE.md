# NEXA S8.5 - integração seletiva dos pacotes Codex (item 06)

Branch: `local/nexa-s85-codex-selective` (base `local/nexa-s84-integration-candidate` = `0df52047c1f05d737650d1a5f730763c064117d0`). Somente local; nada enviado ao remoto; nenhuma chamada hospedada; nenhum modelo, peso ou áudio executado ou importado.

## Método

- Fontes (somente leitura): `S81/S82/S83-CODEX-PACOTES` (relatórios, BRANCH-HEADS, evidence, 14 bundles). Os bundles foram importados em um clone descartável sob a pasta de rascunho (`s85-codex-import`), nunca dentro das pastas Codex.
- Todos os ramos Codex partem de `base-s80 = ce20cf38...` (candidato S8.0 NÃO sanitizado). Nenhum ramo foi mesclado inteiro: cada commit foi inspecionado (diff completo) e os elegíveis foram aplicados com `cherry-pick -n` + commit próprio. `core/`, `labs/nexa-s73` e `scripts/` da base S8.4 eram idênticos aos de `ce20cf38` nos arquivos tocados, portanto sem conflitos.
- Após cada pick: busca pelos termos de postura de conta em nuvem, data de vencimento e região da lista de sanitização S8.4 em `docs core labs` = 0 ocorrências (a lista não é repetida aqui para não reintroduzir os termos). Nenhum commit tocou `index.html`, `nexa-*.js` servidos, `sw.js`, `.github` ou `supabase/`; portanto **não foi criada** a sub-branch `local/nexa-s85-codex-runtime` e os e2e de navegador do runtime não foram necessários (verificado por `git diff --name-only`).
- Flags/defaults: nenhum commit integrado altera flag ou padrão (`vaultTimesliceMs` e `radarChunkBackoff` intocados, pois nenhum arquivo servido mudou).

## Tabela por commit

Hashes originais abreviados (8 hex) dos bundles Codex. "Candidato" = hash na branch seletiva.

### Integrados (INTEGRATE) - 6 commits

| Grupo | Original | Candidato | Arquivos | Efeito | Testes (adicionados/necessários) | Recomendação / razão |
|---|---|---|---|---|---|---|
| A (S8.1) | 3b2955c9 perf(core): reuse normalized turns | 248be137 | core/components/v2/{extract,record,verifier}.mjs; scripts/nexa-s81-profile-core.mjs | Normaliza `prepare(turns)` e a fonte de citação uma vez por consulta (`createFactVerifier`). Funções públicas mantêm assinatura. Medido por Codex: p95 10,88 para 3,72 ms | Equivalência de saída: modo `equivalence` do script. Reexecutado aqui (base S8.4 e candidato): 747 saídas, SHA `4c984b68...f98afb6` idêntico nos dois e idêntico às evidências S8.1/S8.2/S8.3. Suíte core existente passa | INTEGRATE. Puro, determinístico, não servido, equivalência de saída provada. Medidas de latência/RSS são de Codex, não repetidas |
| A (S8.2) | 25759533 perf(core lab): bounded parallel heap pressure | ef81d249 | labs/nexa-s82/pressure.mjs | Harness de validação do ganho sob pressão de heap em workers | Sem teste automatizado próprio (harness manual); não executado aqui | INTEGRATE. Somente instrumentação, sem efeito no produto. É idêntico em `nexa-s82-performance` e `nexa-s83-performance-approved` (mesmo hash) |
| B (S8.2/S8.3) | 288e2675 test(frontend lab): persistent audio and transcript recovery after fault | 6b60ea74 | labs/nexa-s82/recovery.cjs | Lab Playwright (loopback simulado, IndexedDB nativo): exceção JS, falha de persistência, crash/fechamento de aba, reinício do navegador, recuperação de 2 trechos de áudio e transcrição por SHA, idempotência após ACK perdido. Serve o `index.html` sem modificá-lo | Reexecutado aqui com um WAV sintético de 1 s de silêncio gerado localmente: chromium PASS (audio_chunks 2, sha ok, backend_transcript_count 1) e webkit PASS. Nota: crash de renderer WebKit é NOT_RUN por Codex (aba fechada sem beforeunload) | INTEGRATE. Teste, não altera runtime. Mesmo hash nas branches `s82-recovery` e `s83-recovery` |
| C (S8.1) | 6602287e fix(windows lab): probe report directory | e22a53c7 | labs/nexa-s73/Run-NEXA-S73.ps1; labs/nexa-s73/S73-MANIFEST.json; tests/nexa-s73-powershell-static.test.mjs | Sonda de gravação do executor Windows passa a usar criação exclusiva (`CreateNew`, nome com GUID) em vez de `Set-Content` num arquivo `.w` fixo, que podia sobrescrever/apagar arquivo do usuário. Manifesto S7.3 atualizado com o novo SHA-256 do .ps1 | Novo teste estático (suíte S7.9 passa, 20/20 nos dois arquivos). **Não executado em PowerShell/Windows** (sem executor). O ZIP do pacote precisa ser reconstruído com `build-package.cjs` (não feito) | INTEGRATE. Correção de segurança pequena e verificada estaticamente. Pendência: homologação física Windows |
| D (S8.1) | 75749abb test(core): local synthetic audio scorer | ae6337e8 | core/bench/timed-transcript.mjs; scripts/nexa-s81-score-synthetic-audio.mjs; tests/core/s81-timed-transcript.test.mjs | Avaliador offline: WAV vinculado por hash/duração, WER/CER, termos críticos, DER. Não executa modelo | 4 testes novos passam (suíte total +5 com o teste Windows) | INTEGRATE. Somente instrumentação, sem pesos nem áudio |
| D (S8.3) | 149de4c7 lab(core): pin S8.3 selection criteria | ee9fedfb | labs/nexa-s83/targets.json | Manifesto JSON dos critérios pré-fixados (metas WER, negação, DER etc.) | n/a (dados) | INTEGRATE. Manifesto de critérios, escopo "pesquisa apenas" |

### Integrar após revisão (INTEGRATE-AFTER-REVIEW) - 0 commits

Nenhum commit tocou `index.html` ou `nexa-*.js` servidos, logo nenhum foi movido para `local/nexa-s85-codex-runtime`. Itens que ficaram **pendentes de revisão humana, não cherry-picked**: rebuild do ZIP Windows (ver C) e eventuais ferramentas de áudio genéricas de `labs/nexa-s83/audio.py` (hoje acopladas aos harnesses abaixo).

### Não integrar (DO-NOT-INTEGRATE) - 17 commits distintos

| Original | Descrição | Razão |
|---|---|---|
| 16ed9e84 (+ cdb384ef) | verificador HDA que exige sintoma e duração; auditoria `audit-hda.mjs` | Verificador de documentação clínica com baixa precisão: 182 alertas adicionais, precisão 0%/0%/4% na própria avaliação de Codex; muda saídas (689 para 507 ENTAILED). `cdb384ef` depende dele |
| e58357d6 | `whisper-state.cpp`/`state-bench.py` (estado Whisper com pesos compartilhados) | Reuso de estado/processo Whisper: o reuso por CLI alterou segmentos em 4/12; o caminho C API é experimental e Codex não o adotou. Exigiria compilar/rodar binário de inferência |
| 1ca01d1e | pipeline S8.2 com ASR pinado e `run-qwen.py`, `observed-assets.sha256` (534 hashes de pesos/binários privados) | Componente Qwen experimental, execução de modelos não aprovados, hashes de ativos privados |
| a721eecf, 2b9acb4d | ajustes do pipeline S8.2 | Dependem de 1ca01d1e; Radar/rascunho retido é pesquisa e poderia competir com a API assistencial atual |
| e32e51cc | `bench-warm-asr.py`, `summarize-asr.py` | Mede reuso de processo Whisper (rejeitado) |
| 7ac78661, 092c76de | corpus PT-BR (eSpeak GPL) e comparação de segmentação Whisper; `tts-control.py` (Piper) | Harness acoplado a Whisper Turbo/Large-v3 e a TTS de terceiros (GPL) não aprovados; gera áudio. Pode ser reavaliado depois com revisão de licença |
| 33428a2e | janelas ASR por troca de falante | Mesmo harness; Codex relata efeito NOT_PROVEN |
| 262c1ea3, b2975f8b, aea1e0d2 | `labs/nexa-s83/clinical.mjs` verificador de doses/polaridade | Verificador clínico novo, fora dos grupos A-D, reprovou limiares (relação 1/8, negação 4/8); poderia competir com o verificador atual. Pesquisa |
| f119a481 | `score-asr.mjs` | Depende de `clinical.mjs` |
| 62b22381 | `llm.py` (Qwen) | Qwen experimental; Gate falhou (3/3 falhas críticas) |
| 20c2a76e | `diarize.py` | Diarização não atingiu a meta (ganho 3,22 p.p. < 10); depende de corpus/áudio não importados |
| 7d475ba3 | pipeline Core V2 (`pipeline.py`, `record.mjs`, `run-mac.sh`) | Pipeline ASR+LLM experimental; poderia substituir fluxo assistencial |

Hashes duplicados entre branches (mesmo trabalho com outro hash na `s83-pipeline`): fbfd522d=262c1ea3, a0e424e4=62b22381, 75e04018=b2975f8b, d81709dc=f119a481, daf33441=20c2a76e, 2b28a51f=aea1e0d2, d18e672c=092c76de. Tratados juntos.

Não importados por política (fora dos commits e proibidos): pesos de modelos, WAV (corpus-ptbr, control-piper), ZIP Windows, `BENCHMARK-*.json`, `MANIFESTO-CORPUS.json`, `REGISTRO-*`. Esses pacotes ficam apenas nas pastas Codex.

## Reprodutibilidade e contagens (reais)

- Node `v24` (cua_node). `bash scripts/test-offline.sh` (NEXA_NODE definido): **1177 testes, 1177 pass, 0 fail, 0 cancel, 0 skip**. Base `0df52047` rodada da mesma forma num `git archive` limpo: 1172/1172. Diferença +5 = 4 (timed-transcript) + 1 (sonda Windows).
- Testes dos commits integrados rodados isoladamente: `tests/core/s81-timed-transcript.test.mjs` + `tests/nexa-s73-powershell-static.test.mjs`: 20 pass, 0 fail.
- `node tests/nexa-inline-syntax.test.mjs`: PASS.
- Recuperação (`labs/nexa-s82/recovery.cjs`): chromium PASS, webkit PASS (Playwright 1.62.x, WAV sintético de silêncio de 1 s).
- Não executados: e2e de runtime do item 06 (não aplicáveis, nenhum arquivo servido mudou); testes `*.lab.test.*` que exigem PostgreSQL isolado (excluídos pelo script, como antes); PowerShell/Windows; `pressure.mjs` (harness manual).

## Os "747 outputs"

O relatório S8.1/S8.2 afirma que o desempenho preservou o SHA integral de 747 saídas (249 registros de treino/validação x 3 condições). Reproduzido: `node scripts/nexa-s81-profile-core.mjs --mode equivalence --core <core>` resulta em `records 249, outputs 747, output_sha256 4c984b68d9653aecee0a0946504c7cac19958ee12f97ae027b3c5db68f98afb6` tanto para o `core/` da base S8.4 quanto para o `core/` com o pick 3b2955c9. Isso coincide com `equivalence-baseline.json` e `equivalence-candidate.json` de S81, S82 e S83. Não há manifesto com hashes individuais por saída, apenas o digest agregado; portanto a verificação é agregada (não saída por saída). A medição não cobre a alteração HDA (16ed9e84), que não foi integrada.

## Ressalvas

- Latência, throughput e RSS citados são medições de Codex; apenas a equivalência de saída e os testes foram reexecutados aqui.
- Gate C de Codex permanece NO-GO 0/19; nada aqui habilita modelo ou fluxo assistencial.
- Mudança no executor Windows exige reconstruir o ZIP e homologar em Windows físico antes de uso.
