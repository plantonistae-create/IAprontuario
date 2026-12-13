# S11.0 — Interlocutores e atribuição clínica
## Problema (C09, S10.3d)
A transcrição ao vivo de produção **não traz rótulo de locutor**. Falas de acompanhante sem rótulo ("Ela tem diabetes e pressão alta") entravam como antecedente **do próprio paciente**.

## Opções avaliadas (menor risco, custo e latência primeiro)
| Opção | Risco | Custo | Latência | Estado |
|---|---|---|---|---|
| **A. Contenção lexical no motor** (sujeito de 3ª pessoa ⇒ relato de terceiro, sujeito não confirmado) | baixo: nunca afirma; no pior caso pergunta de novo | 0 | 0 | **IMPLEMENTADA e testada** |
| B. Diarização no passe final (`gpt-4o-transcribe-diarize`, mesmo preço da transcrição final, US$ 0,006/min) | médio: modelo **deprecated** (desligamento 26/02/2027), só em arquivo (a página de Realtime é contraditória), rótulos genéricos "A/B" | ≈ 0 se substituir a final | pós-consulta | **EXPERIMENTAL / NOT_RUN** (exige chamada paga + benchmark; não altera a API operacional) |
| C. Rótulo humano por fala ("quem falou") na UI | baixo, mas custa atenção do médico | 0 | 0 | proposta, não implementada |
| D. Diarização local do Core (Codex) | alto: ASR/diarização experimentais, WER 71–86 % | CPU | alta | **EXPERIMENTAL** (não promovido) |

## O que A faz (e não faz)
- **Origem × sujeito × conteúdo**: a evidência ganha `attribution = {source: unlabeled_third_party | companion, subject: 'unconfirmed', reported_polarity: affirmative | negative}` e mantém a **citação original**.
- O fato do paciente permanece `unknown` (nunca presente/ausente); a pergunta essencial **continua pendente**; o Radar mostra **"Relato de terceiro · confirmar a quem se refere"** e marca revisão médica. Um relato negativo de terceiro ("Ele não tem alergia") **não** vira "sem alergias".
- **Nada é descartado**; **nenhum rótulo é inventado**; a transcrição original **não é reescrita** (testado byte a byte).
- Fala em primeira pessoa do paciente, antecedente familiar ("Minha mãe…"), fala rotulada do médico e a regra de "paciente rotulado falando de terceiro" mantêm a semântica anterior.
- **Confirmação**: resposta escrita do médico documenta o fato (`confirmed_by_physician`); confirmação do próprio paciente ("Tenho diabetes sim") torna o fato presente.

## Limites conhecidos (contidos, não resolvidos)
- Relato sem sujeito pronominal e sem pergunta pendente ("Tem diabetes.") só é contido quando há termo clínico ou pergunta pendente (forma "bare").
- Pediatria: todo o histórico em 3ª pessoa fica "a confirmar" — seguro, porém exige mais toques do médico. Alternativas B/C reduzem isso.
- Pronome sem referente claro ("ele" = pai?) não é resolvido: por isso o sujeito é **não confirmado**.
- Não há medição em áudio real.

## Evidências
`tests/nexa-s110-interlocutors.test.cjs` (7), conjunto sintético `tests/fixtures/s110-interlocutors.cjs` (14 casos: 14/14, 0 achados fabricados — **escrito após o desenho**, mede a classe contida, não é cego), regressões H1–H3/21 conceitos intactas, homologação C09/C16–C19 no app real.
