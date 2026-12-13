# NEXA S10.3c — relatório (homologação técnica, rascunhos, benchmark preparado)
Candidato: PR #204 (Draft). Base `main` = `509b7a88` (#203). Tudo abaixo é **sintético**; nada foi publicado, migrado, ativado, inscrito ou gasto.

## 1. Contaminação de rascunhos entre consultas (Prioridade 1) — CORRIGIDO e TESTADO
- **Reprodução:** `drafts` (Map por id da pergunta) sobrevivia ao reset; o campo já renderizado também. Com o módulo anterior, o e2e falha nos 4 cenários (controle negativo).
- **Correção** (`nexa-radar-quick-answers-s103.js`): os rascunhos pertencem à consulta. Escopo = `nexaRadar.state.encounter` (UUID novo a cada `reset`, inclusive troca de médico/logout-login); mudança de escopo ou evento `nexa:consultation-reset` apaga os rascunhos **e** a faixa já renderizada, de forma síncrona.
- **Prova** (`tests/nexa-s103c-drafts.e2e.cjs`): (1) complemento preservado nas re-renderizações da MESMA consulta; (2) consulta B com a mesma pergunta nasce vazia; (3) logout/login; (4) troca de médico; (5) prefixo de temperatura e (6) foco não vazam. **Chromium e WebKit, desktop e mobile: PASS.** CI roda a versão Chromium.

## 2. Avaliação independente do motor (Prioridade 2) — resultados honestos
| Conjunto | Papel | Primeira execução | Depois das correções* |
|---|---|---|---|
| S10.3 (21 conceitos) | usado para ajustar | 16/21 → 21/21 | 21/21 |
| **H1** (13) | descoberta | 11/13 (1 falso positivo) | 13/13 |
| **H2** (12) | selado, pré-registrado (SHA-256 `15d0470f…`) | **9/12, 1 falso positivo**, 2 redundantes | 11/12 |
| **H3** (16) | selado, escrito após corrigir H2 (SHA-256 `d79db699…`) | **10/16, 0 achados fabricados**, 6 redundantes | 12/16 |
\* "depois" **não é independente** (corrigido olhando o conjunto); a coluna válida de generalização é a primeira execução.
- **Defeitos reais achados e corrigidos:** (a) regressão da S10.3b — a regra de "interjeição neutra" engolia respostas com nome de fármaco desconhecido (risco de um "Não" posterior parear com a pergunta errada) → trocada por **lista positiva fechada**; (b) "febre semana passada, hoje não" saía como achado atual → temporalidade; (c) "parei de tomar X" contava como medicação contínua; (d) "nada de falta de ar" saía como sintoma **presente** (falso positivo grave); (e) "não tomo nenhum", "que eu saiba, não", "alergia nenhuma", "pressão alta".
- **Invariante de segurança:** 0 falsos negativos e 0 falsos positivos em H1–H3 e nos 21 conceitos **após** as correções (testado em `nexa-s103c-heldout.test.cjs`, com hash dos conjuntos selados).
- **Limitações que NÃO corrigi (inseguro inferir):** fármaco com nome fora da lista como resposta sem dose ("Atenolol e sinvastatina."), "Tomo, o da tireoide." → o motor pergunta de novo (redundância, nunca achado falso). Generalização medida: primeira execução 9/12 e 10/16 — **cobertura de português coloquial ainda incompleta**.
- **Interlocutores:** resposta do acompanhante não documenta achado do paciente (decisão conservadora, testada).
- **Consultas consecutivas/troca de médico** (`nexa-s103c-consecutive.test.cjs`, controlador real): respostas, perguntas e requisição de IA em voo de A não chegam a B; 10 consultas seguidas sem vazamento.

## 3. Homologação clínica independente — **BLOQUEIO (não simulado)**
Não há médico revisor independente neste ambiente e eu não posso nem devo simular a aprovação. Pela sua regra, **a #204 permanece em Draft e NÃO foi mesclada nem implantada.** Para fechar: um médico responsável percorre a UI nova (galeria em `~/Documents/NEXA/S103-CLAUDE/galeria/`) e registra o aceite; com o aceite e o CI verde no HEAD exato, o merge protegido pode ser feito sem nova autorização.

## 4. Benchmark T0 × T5 (Prioridade 3) — kit pronto, **NÃO executado** (bloqueio: credencial)
- Não há `OPENAI_API_KEY` nesta máquina. **Não usei nem extraí a chave de produção do Supabase** (gastaria o orçamento de produção, fora do isolamento e do teto). Gasto efetivo: **US$ 0,00**.
- Kit (`benchmark/s103c/`): 40 roteiros sintéticos (≥ 160 tokens por categoria: medicamento 200, dose 160, negação 180, número 220, exame 160, exame físico 160, temporalidade 220), gabarito independente, runner com **ledger de teto rígido** (padrão dry-run; recusa sem `NEXA_BENCH_CAP_USD ≤ 5` e chave; reserva o pior caso ANTES de cada chamada; retomável; só `api.openai.com`; nunca registra a chave), gate com tolerância zero + piso absoluto, 9 testes offline com API simulada (incl. parada por teto e vazamento de chave).
- **Orçamento completo** (preços oficiais × duração estimada de 47,9 min): TTS ≈ US$ 0,58 (`tts-1`) a 0,72 (`gpt-4o-mini-tts`, estimativa); T0 US$ 0,29; T5 US$ 0,35; T2 (live mini) US$ 0,14 → **nominal ≈ US$ 1,49; pior caso ≈ US$ 2,29** (teto operacional 4,50; absoluto 5,00). Ambos os modelos de TTS constam como *deprecated* nas páginas oficiais: o runner verifica a disponibilidade antes de gastar.
- **Para executar:** criar chave dedicada com limite de projeto US$ 5 e rodar os 3 comandos de `benchmark/s103c/README.md`. A transcrição duplicada **não** foi removida e **não** será com amostra insuficiente.

## 5. Radar operacional / Data / Audit (Prioridades 3–4)
- Redundâncias remanescentes: ver §2 (limitações). Cadência adaptativa segue **desligada**; latência/atualização contextual já medidas na S10.3 (máx. espera simulada 9,5 s).
- **Core Radar 3.0, Data 2.0 e Audit 2.0 não existem na `main`** (nem branch com esses nomes): compatibilidade **não verificável**; verifiquei contra o que existe (`nexa-radar-capture-v3`, `labels-v3`, `question-audit-v4`, `audit-learning-v2`). Ponte independente `scripts/s103c-audit-bridge.mjs` + 4 testes (só categórico, sem rótulos). Lacunas de retenção/recuperação/governança em `docs/S103/NEXA_S103C_DATA_AUDIT_COMPAT.md`.

## 6. Evidências
HEAD publicado: ver PR #204. CI do HEAD anterior (6ef43875): run 46877266539 **success**. Suíte `npm test`: EXIT 0. E2E: `nexa-s103-visual`, `nexa-s914-individual-lab`, `nexa-radar-capture` (Chromium), `nexa-s103c-drafts` (Chromium+WebKit) **PASS**.
