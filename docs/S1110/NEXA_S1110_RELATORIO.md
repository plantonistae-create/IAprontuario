# NEXA S11.10 — Radar 2.0 reconciliado, homologação e continuidade

## 1. Reconciliação da PR #204 com a main `c7bbf248`
Merge (sem rebase, histórico preservado) de `origin/main` na branch da #204. O único conflito foi o teste `nexa-s116-owner-recovery.e2e.cjs` (adicionado nas duas pontas): ficou a versão do hotfix #205, que é superconjunto (mede a criptografia efetivamente aplicada nos bytes). O passo de CI do mesmo teste, que ficaria duplicado, foi removido. `git diff origin/main -- nexa-encounter-autosave-v18.10.1.js` = 0 linhas: a correção do autosave **não** foi duplicada. Suíte unitária completa verde após o merge.

## 2. Radar 2.0 — lacunas comprovadas
Revisão item a item contra os testes reais (página real): respostas SIM/NÃO/NSA e "Não sabe" (nunca viram achado negativo), perguntas agrupadas por prioridade, febre aferida/referida/não aferida (C08), múltiplos interlocutores (C09–C11, C16–C22), pendências essenciais sem NSA, não repetir perguntas respondidas, negações (C05–C06), atualização contextual, resumo ao finalizar, desktop/mobile — todos cobertos por `nexa-s103-visual`, `nexa-s103c-*`, `nexa-s110/111/112/113` e pelos 23 cenários de homologação. Nenhuma lacuna nova comprovada; nenhuma alteração no motor ou no controlador.

## 3. Intermitências
### Modo PS (`nexa-radar-ps-mode.e2e.cjs`)
Observado: (a) CI #204 e hotfix #205 — clique em `#nexaRadarPsCoveredToggle18131` com "element is not visible" por 26 s (1440 px, primeiro fluxo); (b) laço local com 3 execuções simultâneas (carga): 2/24 falhas em `webkitSmoke` por `isVisible()` imediato após o clique; depois de trocar por espera limitada, 2/24 falhas persistentes (PsView oculta por 24 s após clicar "Modo PS" no WebKit 390 px). Padrão: **clique perdido/modo não aplicado** ou espera sem sincronização; causa-raiz **não provada**.
Ação: esperas limitadas no lugar de `isVisible()` imediato; diagnósticos autoexplicativos (cadeia de estilos do botão, marcador de substituição do botão, modo/armazenamento) emitidos no log em caso de falha. Resultado após a mudança: 60/60 execuções passaram sob a mesma carga (evidência em `S103-CLAUDE/S1110-evidence/ps-mode-loop/`). **Não declarado resolvido**: a amostra anterior à mudança (4/48 falhas) e a posterior (0/60) não provam causa; o diagnóstico fica armado.
### Captura do Radar
Sem nova ocorrência. Conclusões da S11.4 mantidas (nenhuma perda/duplicação/reordenação em 17 execuções de durabilidade; captura dormente em produção).

## 4. Preservação local — migração dos registros legados
Novo `tests/nexa-s1110-legacy-migration.e2e.cjs` (Chromium + WebKit, IndexedDB real, dados sintéticos): P1 flag desligada grava 12 consultas (A) e 3 (B) em texto aberto legado; P2 flag ligada, migração **interrompida** por falha injetada após 5 selagens — todas as 12 de A seguem legíveis e as linhas legadas intactas; P3 página encerrada e reaberta, migração retoma (idempotente, 12/12 seladas, sem marcador em texto aberto, B nunca migrado por A); P4 `purgeLegacyPlaintext` exige confirmação explícita, remove só linhas de A com cópia selada verificada, preserva as de B, conteúdo idêntico após a purga. O mecanismo (`migrateLegacy`/`purgeLegacyPlaintext`) já existia (S9.3); a novidade é a prova de interrupção/retomada. Limitações: a migração automática só roda com a cifragem aplicada; a purga é explícita e nunca chamada pelo app; perfis compartilhados continuam dependendo da purga dos legados de cada médico.

## 5. Data/Audit v3 e Codex S11.7 (`7f5e9123`)
Os arquivos `scripts/s112-capture-contract.mjs` e `scripts/s113-capture-contract-v3.mjs` da entrega do Codex são **byte a byte idênticos** a `aa0b8968` (o Codex consumiu o contrato do Claude): fonte única, sem infraestrutura duplicada. Reprodução independente em worktree isolado: contratos v2/v3 + Core shadow + exportação 52/52; PostgreSQL 16 (socket Unix, sem rede) exportação S11.7 + S10.12 18/18. Um `git merge` das linhagens divergiu (add/add em dezenas de arquivos) e foi abortado; a integração permanece no worktree do Codex (`codex-s1016-wt`, branch `codex-s117/...`), sem publicação.

## 6. NEXA Core — avaliação independente
Fixtures `labs/nexa-s1110` (24 casos, 31 estados, congeladas por SHA-256 `7fb6fdf2…` antes da primeira execução; resultado da primeira execução registrado). Core shadow: 8/31 exatos, 23 omissões (abstenção), **0 erros de polaridade**. Planner operacional do laboratório: 15/31, 1 erro (h17: "estava com chiado, agora respiro normal" → presente). O 16/16 do checkpoint S11.7 vem do conjunto de desenvolvimento e **não generaliza**: em texto novo o Core se abstém na maior parte (seguro, mas com baixa cobertura). Motor Radar do app (somente febre e diarreia comparáveis): 8/10, 0 erros. Prioridade seguinte para o Core: cobertura de negação em primeira pessoa ("não tenho X", "nego X", "sem X"), listas ("tosse sim, febre não") e temporalidade — sem promover nada, sem escrita clínica.

## 7. Não alterado
Gate C NO-GO 0/19, HTTP 423, flags, dados históricos, migrações hospedadas, piloto, enrollment, treinamento, AWS, chamadas pagas. Central de Custos (Codex) não tocada.
