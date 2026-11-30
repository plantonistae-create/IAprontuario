# NEXA S7.8 — computadores compartilhados das unidades (análise e requisitos)
Escopo: revisão do desenho atual + requisitos objetivos. Nada aqui altera o app servido. Evidência: **análise de código e testes de laboratório**; nada físico em Windows (NOT_RUN). Gate C NO-GO 0/19.

## 1. O que o cofre local garante e o que NÃO garante
Garante (testado em Chromium/WebKit): cifra AES-GCM por proprietário, chave não extraível no IndexedDB, AAD = dono|atendimento|sessão|seq|mime, isolamento lógico entre médicos, idempotência, recuperação parcial após fechamento brusco.
**Não garante:**
1. **Continuidade entre computadores.** O áudio vive no perfil do navegador. Perfil apagado, máquina formatada ou "limpar dados ao sair" ⇒ áudio perdido enquanto a preservação remota estiver desligada.
2. **Sigilo contra quem tem o perfil aberto.** A chave é não extraível, mas qualquer script da própria origem (ou DevTools) pode **usá-la**. A proteção real contra terceiros vem de: conta do SO individual, disco cifrado, bloqueio de tela e perfil de navegador por médico — não do cofre.
3. **Limpeza no logout.** O cofre não apaga no logout (por desenho: logout ≠ exclusão de dado clínico).

## 2. Riscos × controle (R = requisito para piloto)
| Risco | Controle | Estado |
|---|---|---|
| Perfil compartilhado entre médicos | **R:** perfil de navegador/conta do SO por médico; app isola por dono, mas não é barreira de segurança | atestação manual (E11) |
| TI limpa dados ao fechar/deslogar | **R:** exceção de "limpar ao sair" para o site NEXA; verificar com o TI antes (E12). Sem isso o computador **não é apto** | atestação manual |
| Perda/formatação do computador | preservação remota (desligada, bloqueada por decisão jurídica/AWS) **ou** aceitar o risco por escrito no piloto, com plano: médico revisa/processa o áudio logo após a consulta e anota a conduta | decisão do dono |
| Troca de médico no mesmo perfil | **R:** logout só com guarda: recusar ou alertar se houver áudio local não processado/não confirmado (branches `fix/core-unprocessed-audio-exit-guard`, `fix/core-owner-switch-isolation` existem e **não são ancestrais da main** — podem ter entrado por squash; confirmar diff contra a main antes de reaproveitar) | pendente |
| Sessão abandonada | bloqueio de tela do SO ≤5 min (E14) + expiração de sessão do app (a medir) | manual |
| Terceiro com acesso ao computador | disco cifrado (E13), senha forte, sem conta compartilhada | manual |
| Dispositivo perdido | revogação de acesso no backend (desativar conta/slot) impede novo login; **não apaga** o cofre local (sem exclusão remota — por segurança de dado clínico) | existe (slots/admin) |
| Backend indisponível | gravação e cofre funcionam offline; fila de backup (desligada) e processamento esperam | testado em lab |
| Exclusão acidental | `purge` do cofre só por ação explícita e com confirmação; nunca automática no logout | desenho |
| Recuperação em outro computador | só via preservação remota (K1/E1 em sintético; produção desligada) | bloqueada |

## 3. Computador apto ao piloto (objetivo)
Aprovado só se: (a) `labs/nexa-s78/device-eligibility.html` retorna E01–E10 sem FAIL **neste** computador/perfil; (b) E11–E15 atestados por escrito (TI + médico); (c) sessão física do executor Windows PASS no Chrome ou Edge usado (microfone real, encerramento abrupto, bloqueio). Qualquer FAIL ⇒ não apto; WARN E07 aceitável (persistência pedida pelo app).

## 4. Melhorias propostas (não implementadas no app servido)
1. "Bloquear" distinto de "Sair": limpa memória/UI e exige reautenticação, **mantém** o cofre.
2. Guarda de saída/troca de conta com áudio não confirmado (usar as correções já escritas nas branches citadas, após revisão).
3. Painel de estado do cofre para o médico: itens locais não processados / não preservados remotamente.
4. Pacote de exportação cifrada local manual (opt-in) como ponte enquanto não há backup remoto — **proposta**, exige desenho e parecer de privacidade.
