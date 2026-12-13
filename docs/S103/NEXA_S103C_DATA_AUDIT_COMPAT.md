# S10.3c — Compatibilidade Data / Audit / Core Radar (operacional ↔ Core)
**Escopo:** só leitura dos módulos já publicados na `main`; nada do Codex foi tocado. Dados 100% sintéticos. **Limite honesto:** "Data 2.0", "Audit 2.0" e "Radar 3.0" do Codex **não existem na `main` nem em branch remota com esses nomes**; não pude verificar compatibilidade com eles. O que existe e foi verificado: `nexa-radar-capture-v3`, `nexa-core-radar-labels-v3`, `nexa-core-radar-question-audit-v4`, `nexa-core-audit-learning-v2` e o contrato Core v1 (`nexa.core.views.v1`, `nexa.radar.event.v2`).

## 1. Mapa de campos
| Contrato operacional (S10.3, `nexa.radar.event.v2`) | Entrada Audit/Data existente | Tratamento |
|---|---|---|
| `suggestion_displayed` (`suggestion_id`, `concept`, `priority`, `list`) | `nexa-radar-capture-v3.items[]` (`id`,`concept`,`priority`,`status`,`red_flag`) | status inicial `to_ask`; `list=alerts` ⇒ `red_flag` |
| `physician_response.answer_class` yes/no/free_text/other | `status=answered` | sem texto |
| `not_applicable`, `dismissed`, `evaluated_elsewhere` | `status=covered` | nunca "negativo clínico" |
| `does_not_know` | `status=asked` (não resolvido) | não vira achado |
| `physician_response_undone` | volta a `asked` | |
| `suggestion_removed` (`answered_by_physician`/`clarified_by_evidence`/`no_longer_indicated`) | `answered` / `covered` / `covered` | remoção ≠ "incorreta" |
| versões (engine/provider/model/prompt/evidence/frontend) | metadados `*_version` (regex `[A-Za-z0-9._:-]{1,80}`) | vêm da proveniência, não do evento |
| texto livre (`question`, `reason`, `value`, `evidence`, citações) | **nunca** exportado | removido na ponte |
Ponte implementada: `scripts/s103c-audit-bridge.mjs` (pura, offline) + `tests/nexa-s103c-audit-bridge.test.mjs` (4 testes, incl. controle negativo: a ponte **não produz rótulos**; rótulos só existem após revisão humana independente — `compileRadarDatasetLabels` devolve `reviewed:false` sem ela).

## 2. Propriedades preservadas
Autoria autenticada e vínculo dono/consulta/revisão **na publicação** (captura S10.3) → cadeia M2 verificável (`nexa_capture_verify_chain`); proveniência em campos versionados; `ai_output_is_clinical_truth=false`; `training_eligible=false`; sem rótulo e sem adjudicação automáticos.

## 3. Lacunas identificadas (não fechadas aqui)
1. **Eventos sem `concept` para itens gerados por IA** fora do vocabulário (`conflict:*`): a ponte os descarta (sem adivinhar) — precisam de um identificador categórico estável no produtor.
2. **`capture-v3` limita 150 itens e não tem `session_close`/contagens**: o resumo de encerramento fica só no evento v2 (decidir se o Audit precisa).
3. **Retenção e eliminação**: eventos do Radar são registros M2 *append-only*; a eliminação por solicitação de titular conflita com a imutabilidade (opção A/B do SOP S10.1 segue **sem decisão do DPO/jurídico**).
4. **Recuperação**: prova de recuperação existe em laboratório (fila cifrada → M2 → verificação), **não** em hospedado; RPO/RTO não definidos.
5. **Governança**: definição de "revisor independente", rotação de `service_role` pós-piloto, MFA/membros/cotas — pendentes (painel).
6. **Compatibilidade com Data 2.0 / Audit 2.0 / Radar 3.0 do Codex**: não verificável sem os contratos; recomenda-se o Codex publicar o schema (arquivo) para a ponte ser estendida e testada sem tocar nas áreas dele.
