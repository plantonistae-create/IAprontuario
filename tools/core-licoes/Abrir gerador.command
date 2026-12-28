#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
NODE="$(command -v node)"
if [[ -z "$NODE" && -x /tmp/nbin/node ]]; then
  NODE=/tmp/nbin/node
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
