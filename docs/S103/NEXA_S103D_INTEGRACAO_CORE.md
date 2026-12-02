# S10.3d — Integração com o NEXA Core do Codex (S10.11)
**Regra seguida:** nada do Codex foi alterado. Li o bundle e a área de entrega **somente para leitura**, trabalhei em cópia (`~/Documents/NEXA/S103-CLAUDE/codex-s1011/`) e numa **worktree isolada** (`~/Documents/NEXA/nexa-s103d-core-wt`, branch local `local/nexa-s103d-core-integration`, **não publicada**).

## 1. Pacote localizado e validado
| Item | Resultado |
|---|---|
| Arquivo | `…/work/private/nexa-s1011-core.kE3sDC0F/delivery/nexa-core-s1011.bundle` (localizado por busca de SHA-256 em todos os `*.bundle` da máquina) |
| SHA-256 do bundle | `9baf188476134e7e15826ad19574ffd8e965ac5a724d7248cbae3d21374f0a18` — **confere** com o informado |
| Cabeça | `453552d07d6117e98682a21434b765d0bd80c82f` (`refs/heads/codex/core-s1011`) — **confere** |
| Pré-requisito | `87ca46dd643b…` (S10.6): bundle `nexa-core-s106.bundle` com SHA-256 `ba346123…` (**confere**); a cadeia completa foi resolvida clonando o checkout do Codex **sem modificá-lo** |
| `git fsck --full --strict` | sem erro (1 blob solto, inofensivo) |
| Linhagem | o histórico do Codex **não** descende do `main` operacional (merge-base antigo `f77d779a`; 87 arquivos "removidos" por diferença). **Não se faz merge de histórico**: importam-se só diretórios aditivos de `labs/`. |

## 2. O que foi importado (e o que não foi)
Importado na worktree (commit local `640a0454`): `labs/nexa-s107` (pontuação ASR), `s108` (planejador Radar), `s109` (Data/Audit: contrato, store, prévia de exportação, servidor de fixture), `s1011` (gates) + fecho de dependências `s83 s84 s102 s104 s105 s106`. **Não** foram importados `core/`, `experimental/`, `supabase/`, `index.html`, `sw.js` nem nenhum arquivo operacional. Nenhuma ligação ao produto.

## 3. Verificações
- Testes de laboratório do Codex na worktree, contra o **meu** código operacional: **16 aprovados, 3 ignorados, 0 falhas** (`scoring`, `planner`, `data`, `gates`). Os 3 ignorados são os de transporte (socket Unix + `NEXA_S109_HTTP=1`), que exigem a política de laboratório deles.
- **Compatibilidade de contrato Data ↔ Radar:** o Codex embutiu em `labs/nexa-s109/upstream/` cópias do **meu** `radar-event.v2.schema.json`, do exemplo sintético e de `s103-core-view.mjs`/`s103-validate-radar-event.mjs`. Os 4 SHA-256 são **idênticos** aos arquivos atuais da #204; o teste deles "the four upstream operational files match the pinned S10.3 bytes" passa.
- **Correção de "Nego febre":** o Codex isolou o defeito (`known_present` para "Paciente: Nego febre.") e propôs patch estreito (`a6dfea70`, regex só para "Paciente: (Eu) nego febre"). Eu o confirmei de forma independente no motor da #204 e apliquei uma correção **geral** (primeira pessoa "nego X"; "não/nunca nego X" **não** é negação; condicional "se/caso/talvez/quando" e fala de Médico/Acompanhante não documentam negação). Os **6 testes focais do Codex passam** contra a minha correção (executados de fora, sem copiá-los). Mais 3 testes meus (`nexa-s103d-nego.test.cjs`).
- **Limite de locutor (importante):** na transcrição ao vivo de produção **não há rótulo de locutor** (a citação da evidência sai "Nego febre", sem prefixo). Os módulos de interlocutor dependem de rótulos explícitos; o planejador do Codex trata "fala sem atribuição nunca cria achado do paciente". É lacuna conhecida e declarada pelo Codex; **não foi fechada** aqui.

## 4. Interoperabilidade e plano
| Frente (pedido) | Estado | Próximo passo (sem publicar) |
|---|---|---|
| Core Radar 3.0 (planejador off/passivo/interativo) | integrado só em laboratório; testes passam | ligar atrás de flag **desligada** num PR próprio, após decisão |
| Data 2.0 / Audit 2.0 | contrato e store do Codex consomem o evento v2 operacional (bytes fixados); ponte categórica minha (`s103c-audit-bridge`) cobre o `capture-v3` existente | fundir a ponte ao `export-preview` do Codex num contrato único; **backend hospedado NOT_RUN** |
| Exportação estruturada | prévia sintética do Codex **bloqueada até concessão independente** de direitos (correto) | nenhuma exportação real |
| Core híbrido em modo shadow | modo `passive` não altera a ordem pendente (testado pelo Codex) | só com Gate C |
| ASR experimental / holdout | **não promovido; holdout fechado** (WER 71–86 %, negações 1/3 no diagnóstico do Codex; critério S8.4 exige 90 %) | 12 escutas cegas humanas |
| S10.12–S10.16 do Codex | não existem ainda no GitHub nem na pasta de entrega; **não toquei** | reintegrar quando entregues |

## 5. Não feito (por restrição)
Sem publicar branch do Codex, sem merge de histórico, sem alterar `experimental/`, sem Gate C/HTTP 423/flags, sem chamada paga, sem migração.
