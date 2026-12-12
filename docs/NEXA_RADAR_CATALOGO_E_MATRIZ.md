# NEXA Radar — catálogo de patologias/síndromes e matriz de perguntas e sinais de alarme

Gerado por `scripts/radar-catalog-docs.mjs` (seed cce4088a; 12 trilhas; 176 regras; 77 bloqueadas).

> **Leitura obrigatória.** O catálogo operacional cobre **12 trilhas de queixa** — não 80 patologias. Itens da lista inicial do proprietário que não aparecem como “implementada” abaixo **não existem** no Radar nem no dataset e estão em “propostas de expansão”. Suspeita nunca é diagnóstico confirmado. Classes A/B/C/D são técnicas (ver `NEXA_RADAR_RULE_VALIDATION.md`).

## 1. Situação do catálogo

### 1.1 Implementadas (trilha com perguntas/alertas)

| Trilha | Especialidade | Sistema | Apresentação | Cobre (suspeitas) | Lacuna |
|---|---|---|---|---|---|
| Vias aéreas superiores / tosse (`ivas`) | Clínica geral / Pneumologia | Respiratório | tosse, coriza, odinofagia, congestão nasal | IVAS; resfriado comum; síndrome gripal (tosse); faringoamigdalite (parcial: dor de garganta) | sem perguntas dedicadas a rinossinusite, otite, faringoamigdalite bacteriana (ex.: critérios de Centor), influenza/COVID |
| Dispneia (`dispneia`) | Pneumologia / Cardiologia / Emergência | Respiratório / Cardiovascular | falta de ar, dor torácica associada | dispneia; suspeita de TEP (fatores de risco); dor torácica com dispneia | sem trilha própria de asma/DPOC/pneumonia/ICC/SCA |
| Diarreia (`diarreia`) | Gastroenterologia / Clínica geral | Gastrointestinal | diarreia, vômitos, hidratação | diarreia aguda e crônica; gastroenterite (sinais de desidratação) | sem hemorragia digestiva e obstrução intestinal como trilhas |
| Dor abdominal (`dor_abdominal`) | Cirurgia geral / Emergência / Gastroenterologia | Gastrointestinal | dor abdominal, peritonismo | dor abdominal; suspeita de abdome agudo (peritonismo); apendicite (via localização/migração) | sem trilhas dedicadas a apendicite, obstrução, HDA |
| Cefaleia (`cefaleia`) | Neurologia / Emergência | Neurológico | cefaleia | cefaleia; suspeita de HSA (início súbito); meningite (rigidez de nuca, febre); déficit focal | sem enxaqueca/tensional/cefaleia em salvas como diferenciais explícitos; sem AVC/crise convulsiva como trilhas |
| Dor lombar (`lombalgia`) | Ortopedia / Reumatologia / Emergência | Osteomuscular | dor lombar, irradiação | lombalgia; lombociatalgia (radicular); suspeita de síndrome da cauda equina (anestesia em sela, retenção) | sem sinais infecciosos/oncológicos como trilha própria |
| Dor articular (`artralgia`) | Reumatologia / Ortopedia | Osteomuscular | dor e edema articular | artralgia; suspeita de artrite séptica (articulação quente, febre) | sem gota/artrite reumatoide/ lúpus como diferenciais |
| Entorse (`entorse`) | Ortopedia | Osteomuscular / Trauma | torção articular | entorse; lesão ligamentar; suspeita de fratura (critérios de carga) | lateralidade/região dependem do relato; sem Ottawa completo |
| Contusão (`contusao`) | Ortopedia / Clínica | Osteomuscular / Trauma | batida, hematoma | contusão; síndrome compartimental (suspeita); uso de anticoagulante | sem lesões tendíneas e lacerações |
| Trauma de extremidade (`trauma_extremidades`) | Ortopedia / Emergência | Trauma | queda/trauma de membro | trauma de extremidade; comprometimento neurovascular; suspeita de fratura/deformidade; ferida | os casos sintéticos v1.3 dizem apenas “caí e machuquei” sem região/lateralidade (ver correção dos casos) |
| Sintomas urinários (`urinario`) | Urologia / Clínica | Geniturinário | disúria, dor em flanco, hematúria | disúria; cistite (suspeita); pielonefrite (flanco + febre); cólica renal (suspeita); hematúria | sem retenção urinária como trilha própria; gestação não tratada |
| Síndrome febril (`sindrome_febril`) | Clínica geral / Infectologia | Sistêmico | febre, calafrios | síndrome febril; suspeita de sepse (sinais de gravidade); exantema/petéquias (meningococcemia como alerta) | sem foco infeccioso específico além de transições |

### 1.2 Presentes apenas em casos sintéticos (sem trilha própria)

- tromboembolismo pulmonar (suspeita) — casos fac13-tep_* (tratada via trilha dispneia + fatores de risco VTE)
- hemorragia subaracnóidea (suspeita) — fac13-sah (via cefaleia súbita)
- meningite (suspeita) — fac13-meningitis (via cefaleia/febre)
- síndrome da cauda equina (suspeita) — fac13-cauda_equina (via lombalgia)
- artrite séptica (suspeita) — fac13-septic_arthritis (via artralgia)
- abdome agudo (suspeita) — fac13-acute_abdomen (via dor_abdominal)
- trauma com comprometimento neurovascular — fac13-trauma_neurovascular (via trauma_extremidades)

### 1.3 Propostas de expansão (NÃO implementadas)

- **Respiratórias:** faringoamigdalite, rinossinusite, otite média/externa, bronquite, pneumonia, asma, influenza/COVID-19 (síndrome gripal com diferenciação), tromboembolismo pulmonar (trilha própria)
- **Cardiovasculares:** dor torácica / síndrome coronariana aguda, insuficiência cardíaca, arritmias, síncope, emergências hipertensivas
- **Neurológicas:** enxaqueca e cefaleias primárias, meningite (trilha própria), hemorragia subaracnóidea (trilha própria), AVC, crise convulsiva, alteração do nível de consciência
- **Gastrointestinais:** gastroenterite aguda, vômitos, apendicite, abdome agudo (trilha própria), hemorragia digestiva, obstrução intestinal
- **Osteomusculares:** lombociatalgia (trilha própria), artrite séptica (trilha própria), síndrome da cauda equina (trilha própria), dor muscular, suspeita de fratura
- **Traumáticas:** traumatismo cranioencefálico, trauma cervical/coluna, trauma torácico, trauma abdominal, lesões articulares e tendíneas, feridas e lacerações
- **Geniturinárias:** cistite, pielonefrite, cólica renal, retenção urinária, hematúria
- **Demais sistemas:** sepse, dermatologia, reações alérgicas/anafilaxia, emergências metabólicas (hipoglicemia, cetoacidose), pediatria, ginecologia e obstetrícia

## 2. Fichas por trilha

Campos da ficha que o catálogo atual **não possui** (sinais vitais por trilha, achados de exame físico, fatores de risco, antecedentes pertinentes, critérios de saída/reativação) são marcados **“não catalogado”**; critérios de entrada, saída e reativação são editáveis no Radar Studio e não foram inventados aqui.

### Vias aéreas superiores / tosse (`ivas`)

- **Definição/contexto:** tosse, coriza, odinofagia, congestão nasal; Clínica geral / Pneumologia.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (nenhuma transição de entrada); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos com tosse/coriza/dor de garganta. Fonte de duração: CHEST 2018 (tosse).
- **Cortes de duração:** agudo < 21 d · subagudo ≤ 56 d (Irwin RS et al. Classification of Cough as a Symptom in Adults and Management Algorithms: CHEST Guideline and Expert Panel Report. Chest 2018;153(1):196-209 [CHEST 2018; full_text_read])
- **Limitações da avaliação:** CHEST define a duração da TOSSE; aplicar o mesmo corte a coriza/odinofagia é extrapolação. Dispneia como sinal de gravidade em IVAS não tem fonte lida.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Sente falta de ar? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Gravidade (essencial, sempre primeiro) | Sente dor no peito? | E | candidata | B | NICE CG95. Recent-onset chest pain of suspected cardiac origin (2010; updated 2016) [CG95 (2016 update); full_text_read] |
| Essencial/prioritária | Teve febre? | C | candidata | B | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Há dor de garganta? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Qual a saturação de oxigênio? | C | candidata | B | Parshall MB et al. An Official ATS Statement: Update on the Mechanisms, Assessment, and Management of Dyspnea. Am J Respir Crit Care Med 2012;185(4):435-452 [ATS 2012; full_text_read] |
| Essencial/prioritária | Como está a ausculta pulmonar? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Houve perda de peso sem explicação? | E | candidata | B | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |
| Essencial/prioritária | Fuma ou já fumou? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Houve tosse com sangue? | E | candidata | B | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) [NG158; full_text_read] |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| dor no peito | atencao → prioritario | dyspnea | **BLOQUEADO** | B | Gulati M et al. 2021 AHA/ACC/ASE/CHEST/SAEM/SCCT/SCMR Guideline for the Evaluation and Diagnosis of Chest Pain. Circulation 2021;144:e368-e454 [AHA/ACC 2021; not_accessed] |
| tosse com sangue | prioritario | — | candidato | — | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) [NG158; full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **faringoamigdalite estreptocócica** — favorecem: início súbito de odinofagia, febre, exsudato tonsilar, petéquias palatinas, linfadenite cervical anterior dolorosa, contato com caso; desfavorecem: tosse, coriza/rinorreia, rouquidão, úlceras orais, conjuntivite; limitação: a clínica isolada não separa de forma confiável faringite estreptocócica de viral; nenhum achado é específico; fonte(s): idsa-gas-2012, cdc-gas-2025
- **rinossinusite aguda viral** — favorecem: piora nos primeiros dias com melhora gradual a partir do 5º dia, obstrução e rinorreia bilaterais; desfavorecem: dupla piora, dor facial/dentária unilateral, febre após o pico esperado; limitação: sintomas >10 dias isoladamente não indicam bacteriana; quadro viral pode durar 3-4 semanas; fonte(s): br-rinossinusite-2024, cdc-adult-outpatient-2024
- **rinossinusite aguda bacteriana (suspeita)** — favorecem: dupla piora, predomínio unilateral, sintomas intensos sem melhora após 14 dias, dor facial/dentária unilateral; desfavorecem: secreção purulenta isolada, duração curta com melhora gradual; limitação: SECREÇÃO PURULENTA ISOLADA NÃO CARACTERIZA INFECÇÃO BACTERIANA; sinais orbitários ou intracranianos exigem investigação urgente; fonte(s): br-rinossinusite-2024, cdc-adult-outpatient-2024
- **bronquite aguda / tosse aguda** — favorecem: tosse como sintoma principal, sinais vitais normais, exame pulmonar sem achados focais; desfavorecem: FC ≥100, FR ≥24, T ≥38 °C, consolidação/egofonia/frêmito; limitação: pneumonia é rara em adulto saudável sem alteração de sinais vitais nem achados focais; escarro colorido não indica bacteriana; fonte(s): cdc-adult-outpatient-2024
- **pneumonia adquirida na comunidade (suspeita)** — favorecem: febre, FR elevada, achados focais ao exame pulmonar, confusão, comorbidades; desfavorecem: sinais vitais normais e exame pulmonar sem achado focal; limitação: o documento ATS/IDSA declara não tratar do diagnóstico clínico inicial e que sinais isolados são imprecisos; excluídos imunocomprometidos; fonte(s): atsidsa-cap-2019, cdc-adult-outpatient-2024

### Dispneia (`dispneia`)

- **Definição/contexto:** falta de ar, dor torácica associada; Pneumologia / Cardiologia / Emergência.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (falta de ar, dor no peito); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos com falta de ar de início recente ou crônica. ATS 2012 descreve mecanismos e avaliação, sem pontos de corte de duração.
- **Cortes de duração:** agudo < 7 d · subagudo ≤ 30 d (Parshall MB et al. An Official ATS Statement: Update on the Mechanisms, Assessment, and Management of Dyspnea. Am J Respir Crit Care Med 2012;185(4):435-452 [ATS 2012; full_text_read])
- **Limitações da avaliação:** ESC PE 2019 e AHA 2021 não puderam ser lidos (publicador bloqueou); nenhuma regra de TEP/IC foi verificada em texto.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | O início foi de repente ou foi piorando aos poucos? | E | candidata | A | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Sente dor no peito? | E | candidata | A | NICE CG95. Recent-onset chest pain of suspected cardiac origin (2010; updated 2016) [CG95 (2016 update); full_text_read] |
| Gravidade (essencial, sempre primeiro) | Teve desmaio ou perda de consciência? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Gravidade (essencial, sempre primeiro) | Há sinais de esforço para respirar (fala entrecortada, uso da musculatura do pescoço)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Gravidade (essencial, sempre primeiro) | Qual a frequência respiratória? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Gravidade (essencial, sempre primeiro) | Qual a saturação de oxigênio? | C | candidata | A | Parshall MB et al. An Official ATS Statement: Update on the Mechanisms, Assessment, and Management of Dyspnea. Am J Respir Crit Care Med 2012;185(4):435-452 [ATS 2012; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Houve tosse com sangue? | E | candidata | A | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) [NG158; full_text_read] |
| Essencial/prioritária | A falta de ar piora quando deita? | C | candidata | A | Parshall MB et al. An Official ATS Statement: Update on the Mechanisms, Assessment, and Management of Dyspnea. Am J Respir Crit Care Med 2012;185(4):435-452 [ATS 2012; full_text_read] |
| Essencial/prioritária | Acorda à noite com falta de ar? | C | candidata | A | Parshall MB et al. An Official ATS Statement: Update on the Mechanisms, Assessment, and Management of Dyspnea. Am J Respir Crit Care Med 2012;185(4):435-452 [ATS 2012; full_text_read] |
| Essencial/prioritária | Há inchaço nas pernas? | C | candidata | A | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) [NG158; full_text_read] |
| Essencial/prioritária | Houve cirurgia, imobilização, viagem longa, trombose prévia ou câncer? | E | candidata | A | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) [NG158; full_text_read] |
| Essencial/prioritária | Teve febre? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Como está a ausculta pulmonar? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Houve perda de peso sem explicação? | E | candidata | A | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |
| Essencial/prioritária | Fuma ou já fumou? | ENG | **BLOQUEADA** | C | sem fonte lida |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| dor no peito | atencao → prioritario | dyspnea | **BLOQUEADO** | B | Gulati M et al. 2021 AHA/ACC/ASE/CHEST/SAEM/SCCT/SCMR Guideline for the Evaluation and Diagnosis of Chest Pain. Circulation 2021;144:e368-e454 [AHA/ACC 2021; not_accessed] |
| desmaio/perda de consciência | prioritario | — | **BLOQUEADO** | C | sem fonte lida |
| tosse com sangue | prioritario | — | candidato | A | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) [NG158; full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **asma (exacerbação)** — favorecem: sibilância, resposta a broncodilatador, história prévia de asma; desfavorecem: ; limitação: seção de exacerbação aguda do GINA foi lida só como resumo de modelo; avaliação de gravidade usa sintomas, SpO2 e função pulmonar; fonte(s): gina-2026
- **pneumonia adquirida na comunidade (suspeita)** — favorecem: febre, tosse produtiva, FR ≥30, confusão; desfavorecem: ; limitação: ver ressalvas da trilha IVAS; fonte(s): atsidsa-cap-2019, curb65-2003
- **tromboembolismo pulmonar (suspeita)** — favorecem: dispneia ou dor pleurítica, hemoptise, síncope, sinais de TVP unilateral, taquicardia/hipoxemia; desfavorecem: ausência de todos os critérios PERC em paciente de baixa probabilidade; limitação: fonte lida é revisão narrativa (diretriz AHA/ACC 2026 NÃO lida); sem limiares numéricos; gestação sem algoritmo; fonte(s): thomas-2024-pe-review, righini-2024-ddimer
- **insuficiência cardíaca descompensada (suspeita)** — favorecem: ortopneia, dispneia paroxística noturna, edema de membros inferiores, turgência jugular, crepitações bilaterais; desfavorecem: sibilância difusa com resposta a broncodilatador (sugere asma/DPOC); limitação: fontes lidas são revisões; nenhum sintoma isolado é específico; BNP/NT-proBNP é adjunto, não exclusivo; fonte(s): alexandrino-2026-congestion, elhassan-2026-ntprobnp

### Diarreia (`diarreia`)

- **Definição/contexto:** diarreia, vômitos, hidratação; Gastroenterologia / Clínica geral.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (sangue nas fezes); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos com diarreia (IDSA 2017: diarreia infecciosa; AGA 2019: avaliação laboratorial na diarreia funcional).
- **Cortes de duração:** agudo < 14 d · subagudo ≤ 29 d (Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read])
- **Limitações da avaliação:** NG12 usa sangramento retal de forma etária (≥50 a, ou <50 com outros sintomas inexplicados); o Radar não considera idade. Hidratação em diarreia crônica: ENG.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Há sangue nas fezes? | E | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Gravidade condicional | Está conseguindo se hidratar? Sente sede intensa, boca seca ou tontura ao levantar? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Gravidade condicional | Está conseguindo beber e comer, ou vomita tudo? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Gravidade condicional | Está urinando normalmente? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Teve febre? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Teve vômitos? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Houve alimento suspeito, viagem ou outras pessoas com os mesmos sintomas? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Usou antibiótico recentemente? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Houve perda de peso sem explicação? | E | candidata | A | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |
| Essencial/prioritária | A diarreia acorda o paciente à noite? | ENG | **BLOQUEADA** | C | sem fonte lida |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| sangue nas fezes | atencao → prioritario | fever, hydration | **BLOQUEADO** | B | Riddle MS et al. ACG Clinical Guideline: Diagnosis, Treatment, and Prevention of Acute Diarrheal Infections in Adults. Am J Gastroenterol 2016;111:602-622 [ACG 2016; not_accessed] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**


### Dor abdominal (`dor_abdominal`)

- **Definição/contexto:** dor abdominal, peritonismo; Cirurgia geral / Emergência / Gastroenterologia.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (nenhuma transição de entrada); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos com dor abdominal aguda (AAFP 2023).
- **Cortes de duração:** agudo < 7 d · subagudo ≤ 90 d (Yew KS, George MK, Allred HB. Acute Abdominal Pain in Adults: Evaluation and Diagnosis. Am Fam Physician 2023 [AFP 2023; full_text_read])
- **Limitações da avaliação:** Instabilidade hemodinâmica e dor desproporcional ao exame são prioridades do AAFP e não estão modeladas.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | A barriga está dura ou dói muito ao soltar a mão após apertar? | E | candidata | A | Yew KS, George MK, Allred HB. Acute Abdominal Pain in Adults: Evaluation and Diagnosis. Am Fam Physician 2023 [AFP 2023; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há sangue nas fezes? | E | candidata | B | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Teve vômitos? | C | candidata | B | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Em que parte da barriga dói? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Teve febre? | C | candidata | B | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Está eliminando gases e fezes? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Houve perda de peso sem explicação? | E | candidata | B | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |
| Essencial/prioritária | A diarreia acorda o paciente à noite? | ENG | **BLOQUEADA** | C | sem fonte lida |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| sangue nas fezes | atencao → prioritario | fever, hydration | **BLOQUEADO** | B | Riddle MS et al. ACG Clinical Guideline: Diagnosis, Treatment, and Prevention of Acute Diarrheal Infections in Adults. Am J Gastroenterol 2016;111:602-622 [ACG 2016; not_accessed] |
| sinais peritoneais | prioritario | — | candidato | A | Yew KS, George MK, Allred HB. Acute Abdominal Pain in Adults: Evaluation and Diagnosis. Am Fam Physician 2023 [AFP 2023; full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **apendicite aguda (suspeita)** — favorecem: dor periumbilical migrando para a fossa ilíaca direita, anorexia, dor à percussão/descompressão/defesa, febre baixa e taquicardia; desfavorecem: vômito profuso precoce (sugere peritonite/perfuração, não apendicite simples); limitação: apresentação atípica (retrocecal, pélvica, extremos de idade, gestação); revisão narrativa de 2006 + consenso WSES lido parcialmente; fonte(s): humes-bmj-2006, wses-appendicitis-2020
- **diagnósticos diferenciais da dor em fossa ilíaca direita/abdome agudo** — favorecem: conforme apresentação; desfavorecem: ; limitação: lista de diferenciais retirada de revisão narrativa de 2006; fonte(s): humes-bmj-2006

### Cefaleia (`cefaleia`)

- **Definição/contexto:** cefaleia; Neurologia / Emergência.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (início súbito, déficit neurológico, rigidez de nuca); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos com cefaleia; SNNOOP10 para sinais de alarme de cefaleia secundária.
- **Cortes de duração:** agudo < 7 d · subagudo ≤ 90 d (Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read])
- **Limitações da avaliação:** Idade >50/65 e gravidez fazem parte do SNNOOP10 e não são perguntadas.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | A dor de cabeça chegou ao pico de repente, em segundos ou poucos minutos? | E | candidata | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há fraqueza, formigamento ou alteração da fala ou da visão? | E | candidata | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há rigidez ou dor na nuca? | E | candidata | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há confusão mental ou sonolência fora do normal? | E | candidata | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| Essencial/prioritária | Teve febre? | C | candidata | B | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Houve batida na cabeça recentemente? | E | candidata | A | NICE CG150. Headaches in over 12s: diagnosis and management (2012; updated) [CG150; full_text_read] |
| Essencial/prioritária | Surgiram manchas na pele? | C | candidata | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | A dor mudou de padrão em relação às anteriores, ou piora com tosse e esforço? | E | candidata | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| Essencial/prioritária | A luz incomoda? | ENG | **BLOQUEADA** | C | sem fonte lida |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| início súbito | prioritario | — | candidato | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| déficit neurológico | prioritario | — | candidato | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| rigidez de nuca | atencao → prioritario | fever | candidato | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| confusão mental | prioritario | — | candidato | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| manchas na pele | atencao → prioritario | fever | candidato | — | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **meningite (suspeita)** — favorecem: febre, cefaleia intensa, rigidez de nuca, fotofobia, náusea/vômito, confusão, manchas na pele; desfavorecem: ; limitação: material informativo do MS; definição de caso suspeito e critérios de imagem antes da punção NÃO foram lidos; NICE NG240 consta no seed como lida pela Factory em sessão anterior; fonte(s): ms-meningite-page
- **complicação intracraniana de sinusite (suspeita)** — favorecem: febre, cefaleia intensa, sinais meníngeos, déficit focal, sinais orbitários; desfavorecem: ; limitação: ponto lido apenas como resumo de modelo; fonte(s): br-rinossinusite-2024
- **AVC (reconhecimento)** — favorecem: queda facial, desvio/queda de braço, fala alterada; desfavorecem: ; limitação: evidência fraca (n=66); NÃO substitui diretriz de AVC; 11% dos AVC confirmados tinham escala zero; fonte(s): maddali-cpss-2018

### Dor lombar (`lombalgia`)

- **Definição/contexto:** dor lombar, irradiação; Ortopedia / Reumatologia / Emergência.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (anestesia em sela, alteração urinária); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos >16 anos com dor lombar (NG59/ACP 2017).
- **Cortes de duração:** agudo < 28 d · subagudo ≤ 84 d (Qaseem A et al. Noninvasive Treatments for Acute, Subacute, and Chronic Low Back Pain: ACP Guideline. Ann Intern Med 2017;166(7):514-530 [ACP 2017; abstract_only])
- **Limitações da avaliação:** A página lida do NG59 não traz o critério de cauda equina; é sinal de alarme padrão, não verificado aqui.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Há dormência na região genital ou entre as pernas? | E | candidata | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há dificuldade para urinar ou perda do controle da urina? | E | candidata | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há perda do controle das fezes? | E | candidata | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há fraqueza nas pernas? | C | candidata | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| Essencial/prioritária | Houve queda ou pancada nas costas? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Teve febre? | C | candidata | B | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | A dor desce para a perna? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Tem histórico de câncer? | C | candidata | B | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |
| Essencial/prioritária | Houve perda de peso sem explicação? | E | candidata | B | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| anestesia em sela | prioritario | — | candidato | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| alteração urinária | prioritario | — | candidato | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| fraqueza | prioritario | — | candidato | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **lombalgia mecânica inespecífica** — favorecem: ausência de red flags; desfavorecem: ; limitação: red flags isolados têm baixo poder; múltiplos red flags juntos elevam a probabilidade de fratura; fonte(s): downie-bmj-2013
- **síndrome da cauda equina (suspeita)** — favorecem: alteração nova de início/fluxo urinário, alteração de sensibilidade perianal/em sela, déficit neurológico grave ou progressivo nos dois membros, perda da sensação de plenitude retal; desfavorecem: incontinência urinária isolada sem alteração de sensação de fluxo nem anestesia em sela, disfunção sexual como único achado associado; limitação: NÃO é o diagnóstico padrão da lombalgia: o pathway manda considerar outras causas quando o quadro é isolado; nenhum sinal isolado é preciso; fonte(s): girft-ces-2023, todd-ces-2024
- **causa oncológica (suspeita)** — favorecem: história de câncer; desfavorecem: ; limitação: probabilidade pós-teste 7% na atenção primária e 33% na emergência para história de câncer; fonte(s): downie-bmj-2013

### Dor articular (`artralgia`)

- **Definição/contexto:** dor e edema articular; Reumatologia / Ortopedia.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (articulação quente); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos com articulação dolorosa/inflamada (SANJO 2023).
- **Cortes de duração:** agudo < 14 d · subagudo ≤ 42 d (Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 [SANJO 2023; full_text_read])
- **Limitações da avaliação:** Artrite séptica em prótese e pós-procedimento têm regras próprias não modeladas.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | A articulação está quente e vermelha? | E | candidata | A | Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 [SANJO 2023; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Consegue mover a articulação? Dói ao movimentá-la passivamente? | C | **BLOQUEADA** | B | Coakley G et al. BSR/BHPR guidelines for management of the hot swollen joint in adults. Rheumatology 2006;45(8):1039-1041 [BSR 2006; not_accessed] |
| Gravidade (essencial, sempre primeiro) | Teve febre? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | A articulação está inchada? | E | candidata | A | Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 [SANJO 2023; full_text_read] |
| Essencial/prioritária | Usa imunossupressor ou tem alguma imunodeficiência? | C | candidata | A | Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 [SANJO 2023; full_text_read] |
| Essencial/prioritária | Consegue apoiar o peso na perna? | C | **BLOQUEADA** | B | Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 [JAMA 1993; abstract_only] |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | A rigidez da manhã dura mais de 30 minutos? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Outras articulações também doem? | ENG | **BLOQUEADA** | C | sem fonte lida |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| articulação quente | atencao → prioritario | fever | candidato | A | Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 [SANJO 2023; full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **artrite séptica (suspeita)** — favorecem: dor à mobilização ativa e passiva, derrame articular, artropatia prévia/prótese/cirurgia, uso de drogas injetáveis, imunossupressão/diabetes/hemodiálise, procedimento intra-articular recente; desfavorecem: ; limitação: febre e sudorese são pouco sensíveis; cristais não excluem infecção; revisão narrativa lida parcialmente (exclui prótese); fonte(s): khodadadi-sa-2026

### Entorse (`entorse`)

- **Definição/contexto:** torção articular; Ortopedia.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (nenhuma transição de entrada); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Lesões agudas de tornozelo (Ottawa).
- **Cortes de duração:** agudo < 2 d · subagudo ≤ 14 d (Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 [JAMA 1993; abstract_only])
- **Limitações da avaliação:** Regra de Ottawa (4 passos, palpação óssea) NÃO foi lida; perguntas de apoio são consenso.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Há dedos pálidos, frios ou com formigamento abaixo da lesão? | E | candidata | A | NICE NG37. Fractures (complex): assessment and management (hard signs of vascular injury) [NG37; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há deformidade visível? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Como foi o trauma (queda, torção, batida)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Conseguiu apoiar o pé logo após o trauma? | C | **BLOQUEADA** | B | Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 [JAMA 1993; abstract_only] |
| Essencial/prioritária | Consegue dar quatro passos? | C | **BLOQUEADA** | B | Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 [JAMA 1993; abstract_only] |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Consegue apoiar o peso na perna? | C | **BLOQUEADA** | B | Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 [JAMA 1993; abstract_only] |
| Essencial/prioritária | Consegue mover a articulação? Dói ao movimentá-la passivamente? | C | **BLOQUEADA** | B | Coakley G et al. BSR/BHPR guidelines for management of the hot swollen joint in adults. Rheumatology 2006;45(8):1039-1041 [BSR 2006; not_accessed] |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| alteração neurovascular | prioritario | — | **BLOQUEADO** | B | Fox N et al. EAST practice management guideline: penetrating lower extremity arterial trauma. J Trauma Acute Care Surg 2012 [EAST 2012; not_accessed] |
| deformidade | atencao | — | **BLOQUEADO** | C | sem fonte lida |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **fratura de tornozelo/médio-pé (excluir)** — favorecem: incapacidade de dar 4 passos, dor à palpação de maléolos, navicular ou base do 5º metatarso; desfavorecem: ; limitação: regra de baixa especificidade; sensibilidade ~98% (LR- 0,08); regra do JOELHO não foi lida; fonte(s): bachmann-ottawa-2003

### Contusão (`contusao`)

- **Definição/contexto:** batida, hematoma; Ortopedia / Clínica.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (nenhuma transição de entrada); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Trauma fechado de partes moles.
- **Cortes de duração:** agudo < 2 d · subagudo ≤ 14 d
- **Limitações da avaliação:** Nenhuma diretriz específica foi lida para contusão; anticoagulação como risco é ENG.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | A dor é desproporcional ao trauma ou a região está tensa? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Gravidade (essencial, sempre primeiro) | Há dedos pálidos, frios ou com formigamento abaixo da lesão? | E | candidata | A | NICE NG37. Fractures (complex): assessment and management (hard signs of vascular injury) [NG37; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há ferida aberta? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Como foi o trauma (queda, torção, batida)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Usa anticoagulante? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| alteração neurovascular | prioritario | — | **BLOQUEADO** | B | Fox N et al. EAST practice management guideline: penetrating lower extremity arterial trauma. J Trauma Acute Care Surg 2012 [EAST 2012; not_accessed] |
| dor desproporcional/tensão | prioritario | — | **BLOQUEADO** | C | sem fonte lida |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **síndrome compartimental (suspeita)** — favorecem: dor desproporcional, dor à extensão passiva, agitação/ansiedade inexplicada e maior necessidade de analgésico (crianças), compartimento tenso; desfavorecem: ; limitação: fonte lida é pediátrica; extrapolação a adultos NÃO validada; fonte(s): candusso-compartment-2026

### Trauma de extremidade (`trauma_extremidades`)

- **Definição/contexto:** queda/trauma de membro; Ortopedia / Emergência.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (nenhuma transição de entrada); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Trauma de membros.
- **Cortes de duração:** agudo < 2 d · subagudo ≤ 14 d (NICE NG37. Fractures (complex): assessment and management (hard signs of vascular injury) [NG37; full_text_read])
- **Limitações da avaliação:** NG37 trata fraturas complexas; parestesia/palidez não são sinais duros.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Há dedos pálidos, frios ou com formigamento abaixo da lesão? | E | candidata | A | NICE NG37. Fractures (complex): assessment and management (hard signs of vascular injury) [NG37; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há deformidade visível? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Gravidade (essencial, sempre primeiro) | Há ferida aberta? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Como foi o trauma (queda, torção, batida)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | A dor é desproporcional ao trauma ou a região está tensa? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Qual a intensidade da dor (fraca, moderada ou forte)? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Consegue mover a articulação? Dói ao movimentá-la passivamente? | C | **BLOQUEADA** | B | Coakley G et al. BSR/BHPR guidelines for management of the hot swollen joint in adults. Rheumatology 2006;45(8):1039-1041 [BSR 2006; not_accessed] |
| Essencial/prioritária | Consegue apoiar o peso na perna? | C | **BLOQUEADA** | B | Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 [JAMA 1993; abstract_only] |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| alteração neurovascular | prioritario | — | **BLOQUEADO** | B | Fox N et al. EAST practice management guideline: penetrating lower extremity arterial trauma. J Trauma Acute Care Surg 2012 [EAST 2012; not_accessed] |
| dor desproporcional/tensão | prioritario | — | **BLOQUEADO** | — | sem fonte lida |
| deformidade | atencao | — | **BLOQUEADO** | C | sem fonte lida |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **síndrome compartimental / lesão neurovascular (suspeita)** — favorecem: dor desproporcional, déficit neurovascular, compartimento tenso; desfavorecem: ; limitação: fonte lida é pediátrica; adulto sem fonte aberta lida; fonte(s): candusso-compartment-2026

### Sintomas urinários (`urinario`)

- **Definição/contexto:** disúria, dor em flanco, hematúria; Urologia / Clínica.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (dor no flanco); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** IDSA/ESCMID 2011: mulheres adultas pré-menopáusicas, não gestantes, sem anormalidade urológica. NÃO cobre homens, idosos, gestantes ou ITU complicada.
- **Cortes de duração:** agudo < 7 d · subagudo ≤ 28 d (Gupta K et al. IDSA/ESCMID guideline: acute uncomplicated cystitis and pyelonephritis in women. Clin Infect Dis 2011;52(5):e103-e120 [IDSA/ESCMID 2011; abstract_only])
- **Limitações da avaliação:** População do Radar (sexo/idade) não é restrita; as regras valem só para o perfil da diretriz.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Há dor no flanco ou nas costas? | C | **BLOQUEADA** | B | Gupta K et al. IDSA/ESCMID guideline: acute uncomplicated cystitis and pyelonephritis in women. Clin Infect Dis 2011;52(5):e103-e120 [IDSA/ESCMID 2011; abstract_only] |
| Gravidade (essencial, sempre primeiro) | Teve febre? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há sangue na urina? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Há ardor ou dor ao urinar? | C | **BLOQUEADA** | B | Gupta K et al. IDSA/ESCMID guideline: acute uncomplicated cystitis and pyelonephritis in women. Clin Infect Dis 2011;52(5):e103-e120 [IDSA/ESCMID 2011; abstract_only] |
| Essencial/prioritária | Há dificuldade para urinar ou perda do controle da urina? | E | candidata | A | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| Essencial/prioritária | Teve vômitos? | C | candidata | A | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 [IDSA 2017; full_text_read] |
| Essencial/prioritária | Houve perda de peso sem explicação? | E | candidata | A | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| alteração urinária | atencao | — | candidato | — | NICE NG127. Suspected neurological conditions: recognition and referral (2019) [NG127; full_text_read] |
| dor no flanco | atencao → prioritario | fever | **BLOQUEADO** | B | Gupta K et al. IDSA/ESCMID guideline: acute uncomplicated cystitis and pyelonephritis in women. Clin Infect Dis 2011;52(5):e103-e120 [IDSA/ESCMID 2011; abstract_only] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **infecção urinária baixa (cistite) em mulher adulta** — favorecem: disúria, polaciúria, urgência; desfavorecem: corrimento ou irritação vaginal (sugere outra causa); limitação: população da fonte: mulheres adultas pré-menopáusicas não gestantes sem anormalidade urológica; NÃO se aplica a homens, gestantes, idosos ou cateter; fonte(s): idsa-esccmid-2011-uti, cdc-outpatient-adults-2024
- **ITU sistêmica / pielonefrite (suspeita)** — favorecem: febre ou hipotermia, calafrios, dor/sensibilidade em ângulo costovertebral, delirium, hipotensão ou taquicardia; desfavorecem: ; limitação: classificação localizada x sistêmica é de editorial do painel EAU; condutas de tratamento NÃO são usadas aqui; fonte(s): bonkat-2025-eau-class
- **apendicite com sintomas urinários (cruzamento de trilha)** — favorecem: dor abdominal baixa associada, urina alterada em apendicite pélvica/retrocecal; desfavorecem: ; limitação: único achado lido para esta trilha; NÃO há fonte lida para cistite, pielonefrite ou cólica renal; fonte(s): humes-bmj-2006

### Síndrome febril (`sindrome_febril`)

- **Definição/contexto:** febre, calafrios; Clínica geral / Infectologia.
- **Critério de entrada:** queixa principal desta trilha ou transição por achado confirmado (nenhuma transição de entrada); gatilho adicional editável no Studio.
- **Critério de saída / reativação:** não catalogado (padrão: trilha permanece ativa; editável no Studio; saída bloqueada se houver sinal de gravidade confirmado).
- **População aplicável:** Adultos febris. FUO: ≥38,3 °C por ≥3 semanas (Durack & Street, lido via revisão de 2026).
- **Cortes de duração:** agudo < 7 d · subagudo ≤ 21 d (Durack DT, Street AC. Fever of unknown origin — reexamined and redefined (1991), read as quoted in an open-access 2026 review (PMC13739789) [Durack & Street 1991 (via 2026 review); full_text_read]; Haidar G, Singh N. Fever of Unknown Origin. N Engl J Med 2022;386:463-477 [NEJM 2022; not_accessed])
- **Limitações da avaliação:** NG240 é meningite bacteriana; a temperatura mínima (38,3 °C) vale só para a definição de FUO.
- **Sinais vitais / exame físico / fatores de risco / antecedentes pertinentes:** não catalogado por trilha (HMP e sinais vitais são tratados de forma transversal pelo Radar 3.3 e pelo documento).

| Papel | Pergunta | Classe | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| Gravidade (essencial, sempre primeiro) | Há rigidez ou dor na nuca? | E | candidata | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| Gravidade (essencial, sempre primeiro) | Há confusão mental ou sonolência fora do normal? | E | candidata | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| Gravidade (essencial, sempre primeiro) | Surgiram manchas na pele? | C | candidata | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| Gravidade (essencial, sempre primeiro) | Sente falta de ar? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Qual a temperatura medida? | E | candidata | A | Durack DT, Street AC. Fever of unknown origin — reexamined and redefined (1991), read as quoted in an open-access 2026 review (PMC13739789) [Durack & Street 1991 (via 2026 review); full_text_read] |
| Essencial/prioritária | Teve calafrios? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | Houve viagem, contato com pessoas doentes ou picada de inseto? | ENG | **BLOQUEADA** | C | sem fonte lida |
| Essencial/prioritária | O início foi de repente ou foi piorando aos poucos? | E | candidata | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| Essencial/prioritária | Usa imunossupressor ou tem alguma imunodeficiência? | C | candidata | B | Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 [SANJO 2023; full_text_read] |
| Essencial/prioritária | Tem suores noturnos ou perda de peso? | C | candidata | B | NICE NG12. Suspected cancer: recognition and referral [NG12 (current update); full_text_read] |

**Sinais de alarme (alertas):**

| Alerta | Nível base → escalado | Sobe com | Prontidão | Validação | Fonte |
|---|---|---|---|---|---|
| rigidez de nuca | atencao → prioritario | fever | candidato | B | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 [SNNOOP10 2019; full_text_read] |
| confusão mental | prioritario | — | candidato | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |
| manchas na pele | atencao → prioritario | fever | candidato | B | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) [NG240 (2024); full_text_read] |

**Diagnósticos diferenciais (consultivos, com fonte efetivamente lida, pendentes de revisão do médico):**

- **dengue (suspeita) e sinais de alarme** — favorecem: febre com cefaleia, dor retro-orbitária, mialgia ou artralgia, dor abdominal intensa contínua, vômitos persistentes, sangramento de mucosa, alteração de consciência, queda da febre com piora (fase crítica); desfavorecem: coriza/congestão nasal importante (a favor de outra causa viral); limitação: apenas páginas informativas (OMS, OPAS, Ministério da Saúde) foram lidas; manual clínico e critérios de internação NÃO lidos; não usar para decidir hidratação ou internação; fonte(s): paho-dengue-topic, ms-dengue-page
- **sepse (suspeita)** — favorecem: hipotensão, FR elevada, alteração do estado mental, má perfusão; desfavorecem: ; limitação: qSOFA NÃO deve ser a única ferramenta de triagem; um terço ou mais dos casos com diagnóstico inicial de sepse tinha causa não infecciosa; população hospitalar; fonte(s): ssc-2021

## 3. Referências efetivamente registradas (lidas pela Factory)

| Id | Referência | Versão | Acesso | Link |
|---|---|---|---|---|
| chest-cough-2018 | Irwin RS et al. Classification of Cough as a Symptom in Adults and Management Algorithms: CHEST Guideline and Expert Panel Report. Chest 2018;153(1):196-209 | CHEST 2018 | full_text_read | https://pmc.ncbi.nlm.nih.gov/articles/PMC6689094/ |
| ats-dyspnea-2012 | Parshall MB et al. An Official ATS Statement: Update on the Mechanisms, Assessment, and Management of Dyspnea. Am J Respir Crit Care Med 2012;185(4):435-452 | ATS 2012 | full_text_read | https://pmc.ncbi.nlm.nih.gov/articles/PMC5448624/ |
| nice-cg95 | NICE CG95. Recent-onset chest pain of suspected cardiac origin (2010; updated 2016) | CG95 (2016 update) | full_text_read | https://www.nice.org.uk/guidance/cg95 |
| idsa-diarrhea-2017 | Shane AL et al. 2017 IDSA Clinical Practice Guidelines for Infectious Diarrhea. Clin Infect Dis 2017;65(12):e45-e80 | IDSA 2017 | full_text_read | https://pmc.ncbi.nlm.nih.gov/articles/PMC5850553/ |
| nice-ng12 | NICE NG12. Suspected cancer: recognition and referral | NG12 (current update) | full_text_read | https://www.nice.org.uk/guidance/ng12 |
| aafp-abdpain-2023 | Yew KS, George MK, Allred HB. Acute Abdominal Pain in Adults: Evaluation and Diagnosis. Am Fam Physician 2023 | AFP 2023 | full_text_read | https://www.aafp.org/afp/2023/0600/acute-abdominal-pain-adults.html |
| snnoop10-2019 | Do TP et al. Red and orange flags for secondary headaches in clinical practice: SNNOOP10 list. Neurology 2019;92(3):134-144 | SNNOOP10 2019 | full_text_read | https://pmc.ncbi.nlm.nih.gov/articles/PMC6340385/ |
| nice-ng240 | NICE NG240. Meningitis (bacterial) and meningococcal disease: recognition, diagnosis and management (2024) | NG240 (2024) | full_text_read | https://www.nice.org.uk/guidance/ng240 |
| nice-ng59 | NICE NG59. Low back pain and sciatica in over 16s: assessment and management | NG59 | full_text_read | https://www.nice.org.uk/guidance/ng59 |
| acp-lbp-2017 | Qaseem A et al. Noninvasive Treatments for Acute, Subacute, and Chronic Low Back Pain: ACP Guideline. Ann Intern Med 2017;166(7):514-530 | ACP 2017 | abstract_only | https://doi.org/10.7326/M16-2367 |
| nice-ng127 | NICE NG127. Suspected neurological conditions: recognition and referral (2019) | NG127 | full_text_read | https://www.nice.org.uk/guidance/ng127 |
| nice-ng158 | NICE NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020) | NG158 | full_text_read | https://www.nice.org.uk/guidance/ng158 |
| nice-cg150 | NICE CG150. Headaches in over 12s: diagnosis and management (2012; updated) | CG150 | full_text_read | https://www.nice.org.uk/guidance/cg150 |
| nice-ng106 | NICE NG106. Chronic heart failure in adults: diagnosis and management (2018; updated 2025) | NG106 (2025) | full_text_read | https://www.nice.org.uk/guidance/ng106 |
| nice-ng39 | NICE NG39. Major trauma: assessment and initial management (2016) | NG39 | full_text_read | https://www.nice.org.uk/guidance/ng39 |
| opas-ottawa | OPAS/PAHO. Ottawa Ankle Rules (online tool) | n/d | not_accessed | https://recursos.opas.org.br/en/tools/ottawa-ankle-rules |
| acr-lbp | ACR Appropriateness Criteria. Low Back Pain (narrative) | n/d | not_accessed | https://acsearch.acr.org/docs/69436/Narrative/ |
| cdc-uti | CDC. Urinary tract infection: clinical overview | n/d | not_accessed | https://www.cdc.gov/uti/hcp/clinical-overview/index.html |
| aha-chestpain-2021 | Gulati M et al. 2021 AHA/ACC/ASE/CHEST/SAEM/SCCT/SCMR Guideline for the Evaluation and Diagnosis of Chest Pain. Circulation 2021;144:e368-e454 | AHA/ACC 2021 | not_accessed | https://doi.org/10.1161/CIR.0000000000001029 |
| acg-diarrhea-2016 | Riddle MS et al. ACG Clinical Guideline: Diagnosis, Treatment, and Prevention of Acute Diarrheal Infections in Adults. Am J Gastroenterol 2016;111:602-622 | ACG 2016 | not_accessed | https://doi.org/10.1038/ajg.2016.126 |
| sanjo-2023 | Ravn C et al. Guideline for management of septic arthritis in native joints (SANJO). J Bone Jt Infect 2023 | SANJO 2023 | full_text_read | https://pmc.ncbi.nlm.nih.gov/articles/PMC9901514/ |
| bsr-hotjoint-2006 | Coakley G et al. BSR/BHPR guidelines for management of the hot swollen joint in adults. Rheumatology 2006;45(8):1039-1041 | BSR 2006 | not_accessed | https://doi.org/10.1093/rheumatology/kel163a |
| ottawa-ankle-1993 | Stiell IG et al. Decision rules for the use of radiography in acute ankle injuries. JAMA 1993;269(9):1127-1132 | JAMA 1993 | abstract_only | https://doi.org/10.1001/jama.269.9.1127 |
| nice-ng37-2022 | NICE NG37. Fractures (complex): assessment and management (hard signs of vascular injury) | NG37 | full_text_read | https://www.nice.org.uk/guidance/ng37 |
| east-lower-arterial-2012 | Fox N et al. EAST practice management guideline: penetrating lower extremity arterial trauma. J Trauma Acute Care Surg 2012 | EAST 2012 | not_accessed | https://doi.org/10.1097/ta.0b013e31827018e4 |
| idsa-uti-2011 | Gupta K et al. IDSA/ESCMID guideline: acute uncomplicated cystitis and pyelonephritis in women. Clin Infect Dis 2011;52(5):e103-e120 | IDSA/ESCMID 2011 | abstract_only | https://doi.org/10.1093/cid/ciq257 |
| fuo-durack-1991 | Durack DT, Street AC. Fever of unknown origin — reexamined and redefined (1991), read as quoted in an open-access 2026 review (PMC13739789) | Durack & Street 1991 (via 2026 review) | full_text_read | https://pmc.ncbi.nlm.nih.gov/articles/PMC13739789/ |
| nejm-fuo-2022 | Haidar G, Singh N. Fever of Unknown Origin. N Engl J Med 2022;386:463-477 | NEJM 2022 | not_accessed | https://doi.org/10.1056/NEJMra2111003 |

> Das referências iniciais pedidas, **NICE NG240, NG59, NG158 e CG150 estão registradas** (lidas pela Factory) e **NICE NG91 (otite média) e CDC adulto/pediátrico NÃO estão** — não há trilha de otite nem de infecção respiratória pediátrica e elas **não foram re-consultadas nesta entrega**. Apenas as 28 fontes acima, já lidas e classificadas pela Factory (17 lidas na íntegra, 3 só resumo, 8 não acessadas), são citadas. Nenhuma recomendação foi atribuída a fonte não lida.

