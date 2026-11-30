# NEXA S8.0 — adjudicação do resultado 972/973 do candidato S7.9
- 973 testes = **939** gerais offline (`scripts/test-offline.sh`, **939/939 PASS**) + **34** em três arquivos `*.lab.test.*` (S6.3 canonical export, S6.4 audio policy, S6.4 release family).
- Esses 34 rodados *soltos* (`node --test`): 33 PASS, **1 FAIL** — "acquisition and verification run in different processes and reject each other's SCRAM credential": exige o cluster PostgreSQL descartável e o socket privado criados pelo runner isolado. Não é regressão.
- Pelos runners isolados (`scripts/test-pg-lab.sh`): S6.3 **12/12**, S6.4 **9/9**, 0 falhas.
- Nada foi removido, pulado ou editado para obter 100 %. O arquivo de lab continua no repositório; apenas deixou de entrar no `test:offline` e passou a ter script próprio (`npm run test:pg-lab`).
- E2E de navegador (Playwright 1.62.1, EMULADO): `nexa-audio-preservation.app.e2e` PASS em Chromium **e WebKit** (resultado final recuperado); `nexa-inline-syntax` PASS.
