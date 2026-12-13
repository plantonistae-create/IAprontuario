#!/bin/zsh
# Radar local. Nenhum microfone físico é solicitado.
set -eu
repo=${NEXA_R3_REPO:-${0:A:h:h:h}}
node_bin=$(command -v node || :)
if [[ ! -x $node_bin ]]; then
  node_bin=/Applications/ChatGPT.app/Contents/Resources/node
fi
[[ -x $node_bin && -f "$repo/tools/radar3-preview/serve.cjs" ]] || {
  print -u2 'Node ou a cópia local do Radar indisponível.'
  exit 1
}
log=$(mktemp /private/tmp/nexa-r31-launch.XXXXXXXX)
"$node_bin" "$repo/tools/radar3-preview/serve.cjs" "${NEXA_PREVIEW_PORT:-0}" >"$log" 2>&1 &
own=$!
cleanup() {
  if kill -0 "$own" 2>/dev/null; then kill "$own" 2>/dev/null || true; fi
  rm -f -- "$log"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
url=''
for ((i=0;i<40;i++)); do
  url=$(/usr/bin/sed -n 's,^NEXA Radar 3.0 preview: \(http://127\.0\.0\.1:[0-9]*/\)$,\1,p' "$log")
  [[ -n $url ]] && break
  kill -0 "$own" 2>/dev/null || { cat "$log" >&2; exit 1; }
  /bin/sleep 0.15
done
[[ -n $url ]] || { cat "$log" >&2; exit 1; }
target="${url}${NEXA_PREVIEW_ROUTE:-\#state=new_on}"
headers=$(/usr/bin/curl --noproxy '*' -fsS -D - -o /dev/null --max-time 4 "$target")
[[ $headers == *'microphone=(), camera=()'* ]] || exit 1
print "Radar 3.2.2 · $(git -C "$repo" rev-parse --short HEAD) · $target"
if [[ ${1:-} == --test ]]; then exit 0; fi
/usr/bin/open "$target"
print 'Feche esta janela do Terminal para encerrar o simulador.'
wait "$own"
