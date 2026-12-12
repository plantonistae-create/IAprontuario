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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **resfriado comum** — favorecem: coriza, congestão nasal, febre baixa ou ausente, evolução curta; desfavorecem: dispneia, febre alta persistente; limitação: história e exame físico não distinguem sempre de síndrome gripal
- **síndrome gripal/influenza/COVID-19** — favorecem: febre, mialgia, tosse, início abrupto; desfavorecem: evolução > 10 dias sem piora; limitação: diferenciação etiológica exige teste, quando pertinente
- **faringoamigdalite** — favorecem: odinofagia intensa, febre, ausência de tosse; desfavorecem: tosse e coriza proeminentes; limitação: secreção ou exsudato isolado não prova etiologia bacteriana
- **rinossinusite** — favorecem: dor/pressão facial, congestão persistente, piora após melhora inicial; desfavorecem: duração curta com melhora; limitação: secreção purulenta isolada não prova etiologia bacteriana
- **pneumonia** — favorecem: dispneia, febre, dor pleurítica, taquipneia, hipoxemia; desfavorecem: ausência de sinais respiratórios; limitação: ausculta e sinais vitais orientam; imagem pode ser necessária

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **tromboembolismo pulmonar (suspeita)** — favorecem: início súbito, fator de risco tromboembólico, dor pleurítica, edema/dor unilateral de perna; desfavorecem: febre com tosse produtiva; limitação: exige estratificação e exame complementar
- **insuficiência cardíaca** — favorecem: ortopneia, dispneia paroxística noturna, edema; desfavorecem: febre, sibilância isolada; limitação: ausência de edema não exclui
- **asma/DPOC** — favorecem: sibilância, gatilhos, antecedente; desfavorecem: início súbito sem antecedente; limitação: sobreposição frequente
- **pneumonia** — favorecem: febre, tosse com expectoração; desfavorecem: edema bilateral isolado; limitação: imagem pode ser necessária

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **gastroenterite aguda** — favorecem: início agudo, vômitos, contato com casos; desfavorecem: sangue nas fezes persistente, febre alta; limitação: etiologia raramente definida na consulta
- **diarreia invasiva (suspeita)** — favorecem: sangue, febre, dor abdominal intensa; desfavorecem: fezes aquosas sem febre; limitação: coprocultura/avaliação quando indicada
- **desidratação associada** — favorecem: baixa diurese, sede, mucosas secas; desfavorecem: boa aceitação oral; limitação: sinal de gravidade, não diagnóstico etiológico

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **apendicite (suspeita)** — favorecem: migração periumbilical → fossa ilíaca direita, anorexia, febre baixa, dor à descompressão; desfavorecem: dor difusa de longa data; limitação: apresentação atípica em crianças, idosos e gestantes
- **abdome agudo/peritonite (suspeita)** — favorecem: rigidez, descompressão dolorosa, febre, piora ao movimento; desfavorecem: abdome flácido indolor; limitação: exige avaliação cirúrgica
- **cólica renal/urinária** — favorecem: dor em flanco irradiada, hematúria; desfavorecem: peritonismo; limitação: imagem pode ser necessária
- **gastroenterite** — favorecem: diarreia, vômitos; desfavorecem: peritonismo; limitação: diagnóstico de exclusão em dor intensa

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **cefaleia primária (enxaqueca/tensional)** — favorecem: padrão recorrente, fotofobia/náusea, história prévia semelhante; desfavorecem: início súbito, déficit focal, febre com rigidez; limitação: diagnóstico de exclusão na primeira crise grave
- **hemorragia subaracnóidea (suspeita)** — favorecem: início súbito e máximo, pior dor da vida, vômitos; desfavorecem: padrão crônico estável; limitação: ausência da apresentação clássica não exclui suspeita
- **meningite (suspeita)** — favorecem: febre, rigidez de nuca, alteração de consciência, petéquias/púrpura; desfavorecem: afebril e sem sinais meníngeos; limitação: ausência da tríade clássica não exclui suspeita
- **lesão intracraniana/AVC (suspeita)** — favorecem: déficit focal, convulsão, alteração de consciência; desfavorecem: exame neurológico normal; limitação: exame complementar necessário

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **lombalgia mecânica inespecífica** — favorecem: relação com movimento/esforço, sem déficit; desfavorecem: febre, déficit progressivo, retenção; limitação: maioria dos casos; não tratar tudo como cauda equina
- **lombociatalgia/radiculopatia** — favorecem: irradiação abaixo do joelho, parestesia dermatomérica; desfavorecem: dor apenas axial; limitação: imagem só se déficit ou falha terapêutica
- **síndrome da cauda equina (suspeita)** — favorecem: anestesia em sela, retenção/incontinência, déficit bilateral; desfavorecem: dor sem alteração esfincteriana; limitação: emergência cirúrgica quando suspeita
- **causa infecciosa/oncológica (suspeita)** — favorecem: febre, perda de peso, imunossupressão, dor noturna; desfavorecem: quadro mecânico claro; limitação: exames laboratoriais/imagem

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **artrite séptica (suspeita)** — favorecem: monoarticular, calor, febre, incapacidade de mover; desfavorecem: poliarticular crônica afebril; limitação: artrocentese; urgência
- **artrite inflamatória (AR/espondiloartrite)** — favorecem: rigidez matinal prolongada, poliarticular simétrica; desfavorecem: início agudo pós-trauma; limitação: laboratório
- **gota/microcristalina** — favorecem: início agudo noturno, primeira MTF; desfavorecem: febre alta com toxemia; limitação: não excluir séptica
- **osteoartrite/mecânica** — favorecem: piora ao uso, idade; desfavorecem: calor e eritema; limitação: —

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **entorse ligamentar** — favorecem: mecanismo de torção, edema localizado; desfavorecem: deformidade, incapacidade de carga; limitação: gravidade por exame
- **fratura (suspeita)** — favorecem: dor óssea localizada, incapacidade de apoio, deformidade; desfavorecem: apoio preservado; limitação: imagem conforme critérios clínicos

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **contusão simples** — favorecem: hematoma localizado, dor proporcional; desfavorecem: dor desproporcional/tensão, déficit neurovascular; limitação: —
- **síndrome compartimental (suspeita)** — favorecem: dor desproporcional, tensão, dor à extensão passiva; desfavorecem: compartimento flácido; limitação: emergência cirúrgica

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **fratura/luxação (suspeita)** — favorecem: deformidade, dor óssea, incapacidade funcional; desfavorecem: função preservada; limitação: imagem
- **comprometimento neurovascular** — favorecem: parestesia, extremidade fria, pulso diminuído; desfavorecem: perfusão normal; limitação: emergência
- **lesão de partes moles/ferida** — favorecem: ferida aberta, sangramento; desfavorecem: pele íntegra; limitação: profilaxia do tétano conforme estado vacinal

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **cistite (suspeita)** — favorecem: disúria, polaciúria, sem febre; desfavorecem: febre e dor em flanco; limitação: gestação e homem exigem atenção específica
- **pielonefrite (suspeita)** — favorecem: febre, dor em flanco, calafrios; desfavorecem: sintomas baixos isolados; limitação: avaliar gravidade
- **cólica renal (suspeita)** — favorecem: dor em flanco em cólica, hematúria; desfavorecem: febre alta; limitação: imagem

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

**Diagnósticos diferenciais (hipóteses experimentais, sem fonte atribuída, não aprovadas):**

- **infecção viral autolimitada** — favorecem: sintomas respiratórios/gastrointestinais leves; desfavorecem: sinais de gravidade; limitação: foco nem sempre identificável
- **sepse (suspeita)** — favorecem: hipotensão, taquicardia/taquipneia, alteração de consciência; desfavorecem: estabilidade hemodinâmica; limitação: ausência de sinais não exclui
- **meningite/meningococcemia (suspeita)** — favorecem: petéquias, rigidez de nuca, cefaleia; desfavorecem: foco evidente alternativo; limitação: emergência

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

