# NEXA — checklist definitivo do piloto assistencial individual DESKTOP (um médico, uma unidade)
Estado hoje: **NO-GO** (Gate C 0/19). S7.5: M1–M4 (inclui M4 Active Admin) aplicadas no Supabase e confirmadas pelo ChatGPT; nenhuma flag clínica ligada. Cada item exige evidência arquivada; “NOT_RUN”, parcial ou verbal = não cumprido. Nenhum item abaixo é autorizado por este documento: ele só define o que precisa existir antes de o dono decidir.

Legenda de estado em 2026-11-27: ✅ cumprido e evidenciado · 🟡 parcial · ⬜ não cumprido · 🚫 depende de decisão/terceiro.

## A. Software e evidência técnica
| # | Critério objetivo | Evidência exigida | Estado |
|---|---|---|---|
| A1 | Suíte unitária completa verde no commit candidato | saída `npm test` (hoje 592/0 em local/nexa-s73) | ✅ (commit local, não publicado) |
| A2 | E2E de vault/preservação/retenção/multidispositivo em Chromium **e** WebKit, Playwright atual | logs (hoje PASS: vault 14 checks, preservação-app, retenção 10, multidispositivo, Playwright 1.62.1) | ✅ emulado |
| A3 | Executor Windows rodado em **Edge e Chrome reais da unidade**: A01–A09 sem FAIL | JSON `S73-RESULT-*.json` | ⬜ NOT_RUN |
| A4 | Encerramento abrupto real (processo morto pelo executor): trechos confirmados recuperados íntegros, sessão parcial | `reports.kill-resume` M04 PASS em Edge e Chrome | ⬜ (provado em Chromium e Chrome macOS; Windows NOT_RUN) |
| A5 | Microfone real: M01 PASS (sinal) **e** M01H PASS (escuta humana) | JSON + nome do operador | ⬜ |
| A6 | Bloqueio de tela: `lockEvaluation` = “CONTINUOU” (ou interrupção documentada e aceita pelo dono) | JSON | ⬜ |
| A7 | Segunda consulta seguida e isolamento A/B no navegador da unidade | A05/A04 PASS no JSON | ⬜ (✅ em Mac) |
| A8 | Safari real do Mac (S7.2) — só se Safari for usado | relatório Codex 9/9 (parcial: sem audibilidade/bloqueio) | 🟡 não exigido para Windows |
| A9 | Hashes servidos conferidos pós-publicação (index/sw/ui/vault) e E1 52/52 | saída do verificador | 🟡 (E1 52/52 ok em 2026-11-27; reconferir após qualquer publicação) |

## B. Computador e navegador da unidade
| # | Critério | Evidência | Estado |
|---|---|---|---|
| B1 | Windows com Edge **ou** Chrome atual, sem política restritiva: `ClearBrowsingDataOnExit`, `DefaultCookiesSetting=2`, bloqueio de microfone/IndexedDB, InPrivate forçado | `policies` do JSON vazio dessas chaves | ⬜ |
| B2 | Cota ≥ 1 GB e disco livre ≥ 10 GB | `storageQuotaMB`, `systemDriveFreeGB` | ⬜ |
| B3 | Perfil Windows e perfil de navegador **individual** do médico (sem compartilhamento com outros usuários); bloqueio de tela automático | declaração do responsável de TI + captura de configuração | ⬜ |
| B4 | Microfone padrão correto, sem redirecionamento RDP/VDI não testado | M01 no ambiente real | ⬜ |
| B5 | Extensões/antivírus: repetir A01–A09 **no perfil real** do médico (o executor usa perfil limpo) | segunda execução manual da página `?auto=1` no perfil real | ⬜ |
| B6 | Plano de energia: suspensão não ocorre durante consulta; teste de 30 min de gravação contínua | M02 + gravação longa | ⬜ |

## C. Dados, retenção e jurídico
| # | Critério | Estado |
|---|---|---|
| C1 | Decisão do dono sobre retenção local (sem purga automática sem backup verificado) e sobre bitrate (128 kbps ≈ 57 MB/h, mantido) | 🚫 |
| C2 | Parecer jurídico/DPO sobre áudio em computador da unidade, consentimento, local de armazenamento e, se houver backup remoto, transferência para região EUA (**não assumido**) | 🚫 |
| C3 | Termo de consentimento real aprovado (texto, gravação do aceite) — hoje fixture sintética | ⬜ |
| C4 | Política de perda/roubo do aparelho (apagar origem, chave local no mesmo perfil) | ⬜ |
| C5 | Backup remoto: **fora do piloto** salvo decisão própria (M4 + conta AWS própria/plano pago + parecer); sem ele, perda do perfil = perda do áudio local | 🚫 |

## D. Produção e operação
| # | Critério | Estado |
|---|---|---|
| D1 | Gate C resolvido item a item (19 itens) com evidência independente | ⬜ 0/19 |
| D2 | Flags do piloto (`vaultPilot`) ligadas só para **um** `ownerId` (hash) por PR revisado, com rollback = reverter PR | ⬜ |
| D3 | Responsável nomeado e canal de suporte; janela de observação; critério de parada (qualquer perda de trecho confirmado, vazamento entre contas, falha de integridade) | ⬜ |
| D4 | Nenhuma IA paga fora do escopo aprovado; custo máximo definido | ⬜ |
| D5 | Relatório diário do piloto: nº de consultas, sessões parciais, recuperações, erros; sem conteúdo clínico | ⬜ |

## E. Rollback e parada
Parar = reverter o PR de flags (vault local permanece no aparelho; nada é apagado). Reativar backup remoto nunca é parte da parada. Incidente de integridade → STOP, preservar o perfil do navegador intacto para perícia, avisar o dono.

**Próxima autorização estritamente necessária:** rodar o executor em um Windows real da unidade (A3–A6, B1–B2) e devolver o JSON.
