# NEXA Radar 3.3 — Roteiros clínicos + base de dados do Core
Base: `39c3550b` (Radar 3.2.2 aprovado), branch independente `local/nexa-radar33`. Local, sem merge/deploy/flags/chamadas pagas/dados reais. Gate C NO-GO 0/19, HTTP 423.

## O que mudou
- **Biblioteca de roteiros** `nexa-radar-pathways.js` (v1.0.0, ids estáveis `pw.*`): cefaleia, lombalgia, cervicalgia, artralgia, mialgia, entorse, contusão, trauma de extremidades + respiratório e GI reutilizados. Cada roteiro: ativação, perguntas por prioridade e tipo de resposta, dependências, lembretes de exame, sinais de alerta, referências (citações registradas, **não reverificadas online neste lote**), versão. Cervicalgia, mialgia e contusão são materializadas no motor a partir da biblioteca; os demais reutilizam os pacotes já validados. IA é complementar: não cria pergunta fora de roteiro ativo. Limite de 3 perguntas prioritárias preservado. Corrigido: "torcicolo" não ativa mais trauma/entorse.
- **Intensidade da dor** padronizada em todo contexto doloroso: [FRACA][MODERADA][FORTE] + 0–10 opcional + complemento; qualitativa e numérica gravadas **separadas**, com origem e horário, sem conversão (0 = sem dor, nunca inferido).
- **Registro do Radar** (`core/schemas/radar-record.mjs`, `core/radar/record.mjs`): consulta opaca, profissional autorizado, contextos, roteiros+versões, perguntas (origem biblioteca/regra/IA, ordem, prioridade), respostas reconhecidas (nunca validadas) × manuais (validadas), dor, adiadas, contradições/correções, alertas/revisões, cobertura, versões do motor/modelo, log de mudanças encadeado e à prova de adulteração; respostas revisadas preservam as anteriores. Viaja no tipo `radar` da cadeia Data/Audit existente (sem infraestrutura paralela). Controlador passa a registrar origem/roteiro/ordem/horário, adiamentos e versão do motor; captura V5.24 ganhou campos aditivos (origem, roteiro, dor, validação).
- **Classes A/B/C/D** (`core/radar/export.mjs`): cuidado autorizado / auditoria / avaliação / treinamento; C e D nunca presumidos (exigem concessão), treinamento desligado, ids protegidos pseudonimizados, texto da transcrição só se autorizado; manifesto de exportação verificável **apenas sintético** (`REAL_EXPORT_ENABLED=false`).
- **Regra permanente** do Core registrada em `CLAUDE.md` (novo, na raiz).
- Radar segue consultivo: nenhuma escrita no prontuário (testado).

## Testes (focais)
`tests/nexa-radar33.test.cjs` 12/12 · `tests/core/radar-record.test.mjs` 8/8 + suíte `core` 163/163 (inclui static-safety) · captura 4/4 · e2e `nexa-radar33.e2e.cjs` Chromium+WebKit desktop/mobile · regressão 3.2.1/3.2.2/3.2 e2e (Chromium) · 258 testes unitários Radar/S10–S11. Corrigidos 3 testes que já falhavam em 3.2.2 (contrato consultivo `s113`, pins de cache, laço MSK do e2e 3.2). Não executado: suíte completa, 23 cenários, homologação médica, teclado virtual físico.

## Matriz de prontidão para coleta prospectiva
| Informação | Persistência atual | Lacuna | Correção necessária | Teste | Estado |
|---|---|---|---|---|---|
| Transcrição original / revisões | Rascunho local (autosave, selado se flag) + cadeia `transcript_*` (captura dormente em produção) | Sem destino hospedado autorizado; sem retenção/política definidas | Publicação + autorização + política de retenção | `nexa-transcript-capture.e2e`, `nexa-s94-*` | Depende de publicação/autorização |
| Perguntas apresentadas, origem, roteiro/versão, ordem | Captura V5.24 (+3.3: origem/roteiro) e `questionTrace` no snapshot/autosave | Captura dormente; "apresentada" = gerada, não "visível" na tela | Evento de exibição real (≤3 visíveis) | `radar-capture.test`, `radar33.test` | Pronto local; não publicado |
| Respostas manuais, complementos, correções | Ledger + captura (`physician_response`, +origem/validação/revisões) | — | Publicação | `radar33.test`, `radar-capture.test` | Pronto local |
| Respostas verbais reconhecidas | Só no estado (`clarified`) e no builder do registro; captura registra apenas `suggestion_removed: clarified_by_evidence` | Sem hook em produção que gere/persista o registro completo | Ligar `buildRadarRecord` ao fim da consulta (atrás de flag) — depende de decisão | `core/radar-record.test` | **Lacuna** |
| Dor qualitativa/numérica | Ledger + captura + registro | Reconhecimento verbal só no registro (`pain_recognized`) | Idem linha anterior | `radar33.test`, `radar-record.test` | Pronto local; lacuna de persistência de reconhecidas |
| Perguntas adiadas | `clinicalAudit` (`deferred`, 3.3) e registro | Captura V5.24 não possui evento de adiamento | Novo evento `question_deferred` | `radar33.test` | **Lacuna** (captura) |
| Alertas e revisões | Journal + captura `alert_status` | Justificativa só com autorização no registro | — | `radar-record.test` | Pronto local |
| Cobertura / indicadores | Calculados na UI; no registro | Não persistidos em produção | Hook acima | `radar-record.test` | **Lacuna** |
| Versão do motor/modelo | `radarMeta` na captura; `engine`/`library` no snapshot | Modelo remoto só quando IA é usada | — | `radar33.test` | Pronto local |
| Elegibilidade avaliação/treinamento | Esquema de concessão + registro (default falso) | Sem fluxo de consentimento/concessão no produto; exige autorização específica | Decisão do proprietário/jurídico; fluxo de concessão | `radar-record.test` | **Não autorizado** (por desenho) |
| Exportação verificável | Manifesto sintético + envelope assinado (lab) | Integração S11.7 do Codex não publicada; exportação real desativada | Publicação + autorização + Gate C | `radar-record.test`, `core/export.test` | Lab apenas |
| Recuperação após interrupção | Snapshot no autosave; restore preserva origem/roteiro/dor/adiamento | Perda de reconhecidas se não persistidas | Hook acima | `radar33.test` (restore) | Pronto local |
**Não existe base completa de coleta/treinamento**: há lacunas comprovadas (linhas "Lacuna"), nada foi publicado e Gate C permanece NO-GO.

## Lacunas para publicação
1) Hook de persistência do registro final (flag, aprovação). 2) Evento `question_deferred` e evento de exibição real na captura. 3) Fluxo de consentimento/concessão e política de retenção. 4) Publicação da integração Data/Audit v3 + exportação PostgreSQL (hoje no worktree do Codex). 5) Reverificar as referências dos roteiros e submetê-los à revisão médica antes de uso clínico.
