#!/bin/zsh
# Funciona dentro do repositório ou como cópia em Documentos.
PASTA="${NEXA_OFFLINE_DIR:-${0:A:h}}"
if [[ ! -f "$PASTA/servidor.mjs" || ! -f "$PASTA/pcm.js" ]]; then
  PASTA="$HOME/Documents/NEXA/nexa-offline-wt/tools/core-offline/tela"
fi
if [[ ! -f "$PASTA/servidor.mjs" ]]; then
  print 'Tela não encontrada. Confira a pasta do NEXA (NEXA_OFFLINE_DIR).'
  read
  exit 1
fi
if [[ -z "$NEXA_PATHS" ]]; then
  for ARQUIVO in "${0:A:h}/paths-offline.txt" "$HOME/Documents/NEXA/paths-offline.txt" "$PASTA/../paths-offline.txt"; do
    if [[ -f "$ARQUIVO" ]]; then
      export NEXA_PATHS="$ARQUIVO"
      break
    fi
  done
fi
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
NODE=/tmp/nbin/node
if [[ ! -x "$NODE" ]]; then NODE="$(command -v node)"; fi
if [[ -z "$NODE" ]]; then NODE=/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node; fi
if [[ ! -x "$NODE" ]]; then
  print 'Node não encontrado no Mac. Use o Node já instalado.'
  read
  exit 1
fi
cd -- "$PASTA" || exit 1
"$NODE" servidor.mjs --abrir
