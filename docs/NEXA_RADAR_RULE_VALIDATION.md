# NEXA Radar — validação técnica das 176 regras (A/B/C/D)

Gerado por `scripts/radar-rule-validation.mjs` a partir do catálogo congelado da Factory (cce4088a). **Classificação técnica; não substitui validação clínica e não desbloqueia regra.**

- Total: **176** · A: **53** · B: **67** · C: **56** · D: **0**
- Bloqueadas: **77** (dentro de A: **0**)
- Testes executados: **785** (falhas: **0**)

| Trilha | A | B | C | D |
|---|---|---|---|---|
| ivas | 1 | 7 | 4 | 0 |
| dispneia | 11 | 2 | 7 | 0 |
| diarreia | 9 | 1 | 2 | 0 |
| dor_abdominal | 2 | 9 | 5 | 0 |
| cefaleia | 1 | 15 | 5 | 0 |
| lombalgia | 7 | 5 | 3 | 0 |
| artralgia | 5 | 3 | 4 | 0 |
| entorse | 1 | 5 | 5 | 0 |
| contusao | 1 | 1 | 7 | 0 |
| trauma_extremidades | 1 | 3 | 7 | 0 |
| urinario | 4 | 5 | 3 | 0 |
| sindrome_febril | 2 | 10 | 3 | 0 |
| transversal | 8 | 1 | 1 | 0 |

## Populações específicas (lacunas)

| Trilha | Pediatria | Idoso | Gestação | Imunossupressão |
|---|---|---|---|---|
| ivas | não extrapolado (sem regra) | regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| dispneia | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| diarreia | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| dor_abdominal | não extrapolado (sem regra) | regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| cefaleia | não extrapolado (sem regra) | regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| lombalgia | não extrapolado (sem regra) | regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| artralgia | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| entorse | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| contusao | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| trauma_extremidades | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| urinario | não extrapolado (sem regra) | sem regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |
| sindrome_febril | não extrapolado (sem regra) | regra específica | sem regra no catálogo (lacuna) | sem regra no catálogo (lacuna) |

## Regras bloqueadas (77) e motivo

- `sev:ivas:dyspnea` — **C** — evidência insuficiente: premissa de engenharia — ATS 2012 describes dyspnea assessment; no rule read that makes it a severity question in URTI
- `q:ivas:throatPain` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:ivas:auscultation` — **C** — evidência insuficiente: premissa de engenharia — context exam
- `q:ivas:smoking` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `alert:ivas:chest` — **B** — fonte aha-chestpain-2021 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `cut:dispneia` — **C** — evidência insuficiente: premissa de engenharia — o texto lido NÃO define agudo/crônico em dias; 7 e 30 dias são suposição
- `sev:dispneia:loc` — **C** — evidência insuficiente: premissa de engenharia — syncope as severity sign: no source text read
- `sev:dispneia:effort` — **C** — evidência insuficiente: premissa de engenharia — context sign
- `sev:dispneia:rr` — **C** — evidência insuficiente: premissa de engenharia — context measure
- `q:dispneia:auscultation` — **C** — evidência insuficiente: premissa de engenharia — context exam
- `q:dispneia:smoking` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `alert:dispneia:chest` — **B** — fonte aha-chestpain-2021 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `alert:dispneia:loc` — **C** — evidência insuficiente: premissa de engenharia — syncope as severity sign: no source text read
- `sevif:diarreia:urineOutput` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:diarreia:nocturnal` — **C** — evidência insuficiente: premissa de engenharia — nocturnal diarrhoea as organic marker: no source read
- `alert:diarreia:stoolBlood` — **B** — fonte acg-diarrhea-2016 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `cut:dor_abdominal` — **C** — evidência insuficiente: premissa de engenharia — AAFP 2023 define dor abdominal aguda como < 7 dias (texto lido: sustenta o corte de 7 dias); o limite subagudo de 90 dia
- `q:dor_abdominal:localization` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:dor_abdominal:flatus` — **C** — evidência insuficiente: premissa de engenharia — AAFP discusses bowel obstruction; item wording not verified
- `q:dor_abdominal:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `q:dor_abdominal:nocturnal` — **C** — evidência insuficiente: premissa de engenharia — nocturnal diarrhoea as organic marker: no source read
- `alert:dor_abdominal:stoolBlood` — **B** — fonte acg-diarrhea-2016 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `cut:cefaleia` — **C** — evidência insuficiente: premissa de engenharia — SNNOOP10 fala em "início recente" e "mudança de padrão", sem dias
- `q:cefaleia:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `q:cefaleia:photophobia` — **C** — evidência insuficiente: premissa de engenharia — classification aid only
- `scope:cefaleia` — **C** — evidência insuficiente: premissa de engenharia — população da fonte não verificada
- `demo:q:age:cefaleia` — **C** — evidência insuficiente: premissa de engenharia
- `cut:lombalgia` — **B** — fonte acp-lbp-2017 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `q:lombalgia:backTrauma` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:lombalgia:radicular` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:lombalgia:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `scope:lombalgia` — **B** — fonte acp-lbp-2017 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `cut:artralgia` — **C** — evidência insuficiente: premissa de engenharia — SANJO não define duração para este fluxo
- `sev:artralgia:jointRange` — **B** — fonte bsr-hotjoint-2006 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `q:artralgia:weightBearing` — **B** — fonte ottawa-ankle-1993 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `q:artralgia:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `q:artralgia:morningStiffness` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:artralgia:polyarthralgia` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `cut:entorse` — **C** — evidência insuficiente: premissa de engenharia — Ottawa não define dias; o resumo lido confirma regra validada em adultos
- `sev:entorse:deformity` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:entorse:mechanism` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:entorse:weightThen` — **B** — fonte ottawa-ankle-1993 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `q:entorse:fourSteps` — **B** — fonte ottawa-ankle-1993 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `q:entorse:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `q:entorse:weightBearing` — **B** — fonte ottawa-ankle-1993 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `q:entorse:jointRange` — **B** — fonte bsr-hotjoint-2006 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `alert:entorse:neurovascular` — **B** — fonte east-lower-arterial-2012 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `alert:entorse:deformity` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `cut:contusao` — **C** — evidência insuficiente: premissa de engenharia — nenhuma fonte lida
- `sev:contusao:compartment` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `sev:contusao:wound` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:contusao:mechanism` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:contusao:anticoagulant` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:contusao:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `alert:contusao:neurovascular` — **B** — fonte east-lower-arterial-2012 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `alert:contusao:compartment` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `cut:trauma_extremidades` — **C** — evidência insuficiente: premissa de engenharia — NG37 não define dias para este fluxo
- `sev:trauma_extremidades:deformity` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `sev:trauma_extremidades:wound` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:trauma_extremidades:mechanism` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:trauma_extremidades:compartment` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:trauma_extremidades:intensity` — **C** — evidência insuficiente: premissa de engenharia — standardised pain scale is a NEXA contract, not a clinical source
- `q:trauma_extremidades:jointRange` — **B** — fonte bsr-hotjoint-2006 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `q:trauma_extremidades:weightBearing` — **B** — fonte ottawa-ankle-1993 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `alert:trauma_extremidades:neurovascular` — **B** — fonte east-lower-arterial-2012 (not_accessed) não sustenta liberação sozinha; depende de decisão médica
- `alert:trauma_extremidades:deformity` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `cut:urinario` — **C** — evidência insuficiente: premissa de engenharia — a fonte lida (resumo) não define durações
- `sev:urinario:flank` — **B** — fonte idsa-uti-2011 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `sev:urinario:hematuria` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:urinario:dysuria` — **B** — fonte idsa-uti-2011 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `alert:urinario:flank` — **B** — fonte idsa-uti-2011 (abstract_only) não sustenta liberação sozinha; depende de decisão médica
- `demo:q:age:urinario` — **C** — evidência insuficiente: premissa de engenharia
- `sev:sindrome_febril:dyspnea` — **C** — evidência insuficiente: premissa de engenharia — ATS 2012 describes dyspnea assessment; no rule read that makes it a severity question in URTI
- `q:sindrome_febril:chills` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `q:sindrome_febril:contact` — **C** — evidência insuficiente: premissa de engenharia — no source read
- `trans:dyspnea:dispneia` — **C** — evidência insuficiente: premissa de engenharia — ATS 2012 describes dyspnea assessment; no rule read that makes it a severity question in URTI
- `trans:flank:urinario` — **B** — fonte idsa-uti-2011 (abstract_only) não sustenta liberação sozinha; depende de decisão médica

## Regras fora de A (não bloqueadas)

- `sev:ivas:chest` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:ivas:fever` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:ivas:spo2` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:ivas:weightLoss` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:ivas:hemoptysis` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `scope:ivas` — **B** — população/idade: regra demográfica; depende de decisão médica
- `demo:q:pregnancy:dispneia` — **B** — população/idade: regra demográfica; depende de decisão médica
- `sev:dor_abdominal:stoolBlood` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `sev:dor_abdominal:giVomiting` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:dor_abdominal:fever` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:dor_abdominal:weightLoss` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `scope:dor_abdominal` — **B** — população/idade: regra demográfica; depende de decisão médica
- `demo:q:pregnancy:dor_abdominal` — **B** — população/idade: regra demográfica; depende de decisão médica
- `demo:q:sex:dor_abdominal` — **B** — população/idade: regra demográfica; depende de decisão médica
- `demo:alert:abdome_gestacao` — **B** — população/idade: regra demográfica; depende de decisão médica
- `sev:cefaleia:sudden` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `sev:cefaleia:focal` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `sev:cefaleia:meningism` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `sev:cefaleia:confusion` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:cefaleia:fever` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:cefaleia:rash` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:cefaleia:patternChange` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:cefaleia:sudden` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:cefaleia:focal` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:cefaleia:meningism` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:cefaleia:confusion` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `demo:q:pregnancy:cefaleia` — **B** — população/idade: regra demográfica; depende de decisão médica
- `demo:q:immuno:cefaleia` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `demo:alert:cefaleia_gestacao` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `demo:alert:cefaleia_imuno` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:lombalgia:fever` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:lombalgia:cancerHistory` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:lombalgia:weightLoss` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `demo:alert:imuno_limites` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `demo:q:pregnancy:urinario` — **B** — população/idade: regra demográfica; depende de decisão médica
- `demo:q:sex:urinario` — **B** — população/idade: regra demográfica; depende de decisão médica
- `sev:sindrome_febril:meningism` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `sev:sindrome_febril:confusion` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `sev:sindrome_febril:rash` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:sindrome_febril:onset` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:sindrome_febril:immuno` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `q:sindrome_febril:nightSweats` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:sindrome_febril:meningism` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:sindrome_febril:confusion` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `alert:sindrome_febril:rash` — **B** — população/idade: população da fonte não verificada; depende de decisão médica
- `scope:sindrome_febril` — **B** — população/idade: regra demográfica; depende de decisão médica
