# Contrato de dados NEXA Core v1 (Radar Data) — para consumo futuro pelo pipeline do Codex
**Não é dataset de treinamento.** `trainingAuthorized=false`. Nenhuma linha gerada por este contrato é elegível a treino, rotulada ou adjudicada. Exemplos sintéticos apenas; nenhum dado real foi compartilhado.
## Camadas de origem (nunca misturadas)
`original_source_machine_asr` · `ai_generated` / `ai_generated_local_rule` · (informação relatada: dentro do texto/evidência, com origem Paciente/Acompanhante/desconhecido) · `physician_response` · `physician_correction` · `explicit_review` (revisão explícita do médico / encerramento) · `derived_signal` (sinais de qualidade) · `label`/`adjudication` = **null** · elegibilidade = **false** com bloqueios (`training_not_authorized`, `no_attested_human_review`, `no_rights_tuple`).
## Eventos Radar v2 (`contracts/nexa-core/radar-event.v2.schema.json`)
`suggestion_displayed`, `suggestion_changed`, `suggestion_removed`(removal_reason: answered_by_physician|clarified_by_evidence|no_longer_indicated), `physician_response`(answer_class: yes|no|free_text|not_applicable|does_not_know|dismissed|evaluated_elsewhere|other; **clinical_negative só é true para "Não" explícito**), `physician_response_undone`, `alert_status`, `session_close`.
Regras do esquema (testadas com controles negativos): `ai_output_is_clinical_truth` é sempre `false`; `ignored_is_not_incorrect` sempre `true`; NSA/Não sabe/Dispensar/Avaliado nunca têm `clinical_negative=true`.
Campos: schema, transcript_revision, generated_by, prioridade, motivo, categoria, tipo de resposta, fonte, versão do estado/radar_meta (modelo/provedor), versão da biblioteca de evidências, evidências (≤4, citação ≤240 caracteres), horários.
## Vinculação e integridade
Cada evento nasce ligado a (proprietário, consulta, revisão da transcrição) **no ato da publicação**; o registro M2 acrescenta owner, encounter, seq, digest do payload, digest do pai e do registro (cadeia). A chave de dedupe local **não** é prova de integridade; a prova é `nexa_capture_verify_chain` (servidor). Eventos de contexto trocado são descartados e **contados** (`stats().dropped_context_changed`).
## Views Core (`scripts/s103-core-view.mjs`, `nexa.core.views.v1`)
| View | Fontes M2 | Conteúdo |
|---|---|---|
| CORE ASR | transcript_provisional / final / corrected | texto original da máquina e correções do médico em linhas **separadas**, digest do texto, proveniência |
| CORE RADAR | radar v2 | linha do tempo: gerada → exibida → alterada/removida → resposta/correção/undo → encerramento |
| CORE CLINICAL | clinical_fields / physician_edit | campos estruturados (IA) × correção do médico × revisão explícita; digests antes/depois; negações preservadas no texto |
| CORE QUALITY | derivado do radar | **sinais** (correção de resposta anterior, retratação, não-exibida-mais, não-sabe, NSA, revisão de alerta com justificativa); `implies_incorrect=false`; nunca rótulo |
Minimização: pseudônimo de consulta = sha256(salt do chamador|encounter) (sem id real, sem owner); `include` seleciona as views; payload sem identificadores pessoais. Recusa: cadeia sem verificação (`serverVerified` ou `digest()`), lacuna de seq, pai divergente, salt < 16, payload legado (reportado em `rejected`).
## O que falta para virar dado de treino (fora deste escopo)
Atestação humana nomeando o digest exato; direito por tupla (proprietário, consulta, finalidade, modalidade) escopado/não expirado/não revogado; desidentificação verificada; divisão treino/avaliação por grupo protegido; parecer jurídico/DPO; `trainingAuthorized` — tudo decisão posterior.
## Prova
`tests/nexa-s103-core-contract.test.mjs` (5) + laboratório PostgreSQL real: 19 eventos Radar v2 viajaram fila cifrada → M2 → `verify_chain` válido → views (asr 3, radar 19, clinical 6, quality 4), 0 linhas elegíveis, isolamento por owner.
