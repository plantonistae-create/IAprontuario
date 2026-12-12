# Homologação física no Mac — NEXA Plantão (Radar Studio 1.2)

**Comando exato** (cole no Terminal; ou dê dois cliques em `Homologar-NEXA-Plantao.command`, botão direito › Abrir na primeira vez):

```bash
cd ~/Documents/NEXA/IAprontuario && git fetch https://github.com/plantonistae-create/IAprontuario.git codex/nexa-plantao-candidate && git checkout -q FETCH_HEAD && bash delivery/Homologar-NEXA-Plantao.command
```

O launcher confere o commit esperado, serve o candidato em `http://127.0.0.1:54747/` (se a porta estiver ocupada usa a próxima livre e avisa) e abre o navegador em duas abas:
1. `/` — roteiro dos cenários clínicos sintéticos (a decisão é sempre sua; nada é aprovado em seu nome);
2. `/studio` — acesso direto ao Radar Studio (administrador sintético; sincronização em modo laboratório, remoto simulado no navegador).

Garantias: só `127.0.0.1`; serviços simulados (Supabase, IA, microfone); nenhuma chamada paga; nenhum paciente real; nenhum dado existente alterado — os resultados vão para `~/Documents/NEXA/S103-CLAUDE/homologacao/`. Gate C continua NO-GO 0/19 (HTTP 423) e regras bloqueadas continuam bloqueadas.

Erros (git/node ausentes, HEAD diferente, alterações locais) são explicados na janela antes de qualquer coisa ser servida.
