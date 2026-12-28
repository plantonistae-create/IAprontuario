#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
NODE="$(command -v node)"
# Sem Node próprio, usa o que já vem no app do ChatGPT.
CHATGPT=/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node
if [[ -z "$NODE" && -x "$CHATGPT" ]]; then
  NODE="$CHATGPT"
fi
if [[ -z "$NODE" ]]; then
  print 'Node não encontrado no Mac. O gerador precisa do Node já instalado.'
  print 'Pressione Enter para fechar.'
  read
  exit 1
fi
"$NODE" servidor.mjs --abrir "$@"
resultado=$?
if [[ $resultado -ne 0 ]]; then
  print 'O gerador não abriu. Pressione Enter para fechar.'
  read
fi
exit $resultado
