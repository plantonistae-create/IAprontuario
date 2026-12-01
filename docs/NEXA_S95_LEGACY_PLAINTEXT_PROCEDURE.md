# NEXA S9.5 — tratamento seguro dos registros legados em texto simples

Ferramenta: `nexa-legacy-plaintext-s95.js` (não carregada pelo app, fora de qualquer allowlist; injetada de propósito). Teste: `tests/nexa-s95-legacy-plaintext.e2e.cjs` (no CI offline).
1. Só atua para o médico logado e só com selagem em repouso ativa (piloto). Sem isso recusa (`AT_REST_SEALING_NOT_ACTIVE`): nada selado = nada verificável = nada apagável.
2. `run()` = DRY RUN: copia (migração só por cópia de cada módulo, com cifra→decifra→comparação) e relata contagens/nomes de loja; **nada é apagado**; sem texto clínico no relatório.
3. `run({confirm:true, acknowledge:'APAGAR-LEGADO-EM-CLARO'})`: cada módulo apaga somente as linhas legadas cuja cópia selada **re-verifica naquele instante** (autosave+arquivo de conflito, outbox, fila de captura, histórico/fila em localStorage). A ferramenta nunca apaga por conta própria.
4. Pré-requisito operacional recomendado: exportação local verificada (`nexa-local-export-s90.js` + `scripts/nexa-export-tool.mjs verify`) ANTES do passo 3; execução somente por autorização explícita do proprietário/médico, dispositivo a dispositivo.
5. Fora do alcance: cópias fora do navegador (backups do SO, perfis de outros navegadores).
