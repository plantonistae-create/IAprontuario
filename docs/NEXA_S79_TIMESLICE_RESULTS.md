# NEXA S7.9 — cadência de checkpoint do cofre (`vaultTimesliceMs`)
Continua `NEXA_S78_WEBKIT_TIMESLICE.md` (sonda sintética). Implementado em branch isolada; **nada publicado à assistência**.
## Implementação
`APP_CONFIG.vaultTimesliceMs` (padrão **10000** = comportamento atual) alimenta `mediaRecorder.start(nexaVaultTimeslice())` **somente com o piloto do cofre ativo**. Valor ausente, não numérico ou fora de 1000–10000 cai para 10000. Rollback: manter 10000 ou reverter o commit.
## Medição na página real (`tests/nexa-vault-timeslice.e2e.cjs`; EMULADO)
Piloto ligado só no servidor de teste, microfone sintético; grava ~17 s, a aba morre sem aviso, uma nova página do mesmo perfil exige prefixo contíguo, decifrável, do dono correto, sem sessões duplicadas e com botão de recuperação.
| Cadência | Chromium: trechos duráveis / não confirmado | WebKit: idem |
|---|---|---|
| 10 s | 1 / 7,1 s | 1 / 7,1 s |
| 5 s | 3 / 2,1 s | 3 / 2,1 s |
| 2 s | 8 / 1,1 s | 8 / 1,1 s |
| 1 s | 16 / 1,1 s | 17 / 0,1 s |
Bruto: `docs/evidence/vault-timeslice-e2e-*.json`. Custo do `append` (1 h modelada): ver `labs/nexa-s78/vault-append-bench.cjs` (branch do S7.8; ≤0,23 % de ocupação num Mac moderno).
## Regressão com o `index.html` alterado
`nexa-audio-preservation.app.e2e` (Chromium+WebKit) PASS; `nexa-audio-vault-resilience.e2e` PASS em ambos (7 checks cada); `nexa-inline-syntax` PASS.
## Não medido
Windows/Safari app, CPU e memória em máquina modesta, suspensão real do SO, dez atendimentos no app real, microfone real. Recomendação: valor 2000 só após a sessão física; até lá o padrão fica 10000.
