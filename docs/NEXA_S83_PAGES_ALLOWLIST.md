# NEXA S8.3 — candidato de publicação por allowlist (laboratório; Pages real NÃO alterado)
**Aviso essencial:** restringir o que o GitHub Pages serve **não torna privados** os arquivos de um repositório **público**; docs, SQL, testes e laboratórios continuam visíveis em github.com. Esta medida só reduz a superfície servida e a descoberta/indexação pelo site.
## Artefato
`node labs/nexa-pages/build-allowlist.mjs --out <dir>` copia **66 arquivos da raiz** (fechamento do que o app referencia: `index.html` e os js/css/ícones/manifest/`sw.js` carregados, mais `nexa-hotfix.js` e suas dependências) + `PAGES-MANIFEST.json` (SHA-256 por arquivo) + `.nojekyll`. Recusa subdiretórios, `.sql/.ps1/.cmd/.cjs/.mjs`, duplicatas e qualquer arquivo fora da lista. Variante conservadora: `--allowlist labs/nexa-pages/allowlist.conservative.txt` (104 arquivos, inclui 38 arquivos legados/`package.json`/`deno.json`/`tsconfig`).
## Evidências (EMULADAS; nenhum Pages real tocado)
- **Bytes:** os 66 arquivos do artefato são **idênticos** aos bytes hoje publicados no Pages (comparação contra os hashes públicos medidos em S8.1).
- **Funcional:** os e2e existentes, executados contra uma árvore contendo **somente o artefato + `tests/`** (sem docs/labs/supabase), passaram 7/7: dez consultas consecutivas (`nexa-ten-visits.main` 1440 e 390 px), preservação de áudio com fechamento abrupto e recuperação (Chromium + WebKit), recuperação de histórico/auditoria, resiliência do cofre, responsividade da auditoria (1280/1024/390), guarda de contaminação entre consultas e `nexa-browser` (login sintético/navegação). 
- **Cobertura do pedido:** login sintético, carregamento, navegação, gravação simulada, histórico, responsividade e recuperação ✔ (todos sintéticos, microfone sintético). **Não coberto:** serviço real de `sw.js` em produção/cache de dispositivos já instalados (URLs legadas em cache de PWA antigos), Safari app, Windows.
## Riscos a decidir antes de qualquer ativação
1. Clientes com PWA antiga em cache podem pedir arquivos legados excluídos (os 38 não referenciados) → usar primeiro a lista conservadora ou monitorar 404.
2. Trocar a origem para "GitHub Actions" é mudança de configuração do repositório (autorização específica) e cria um novo caminho de deploy (o workflow candidato está **inerte** em `labs/`, fora de `.github/`).
3. Rollback: voltar origem para `main:/` (uma configuração).
