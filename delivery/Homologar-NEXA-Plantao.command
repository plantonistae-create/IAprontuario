#!/bin/bash
# NEXA — launcher portátil de homologação física (Mac). Autocontido: roda a partir da cópia do repositório que o contém.
# Seguro por construção: serve só em 127.0.0.1, serviços simulados (Supabase/IA/microfone), nenhuma chamada paga, nenhum paciente real,
# nenhum dado existente alterado (só grava resultados da homologação em ~/Documents/NEXA/S103-CLAUDE/homologacao).
EXPECTED_CODE_HEAD="e97fad8bc237ebeadb3aeba3a82fac541fbf1ada"   # último commit de CÓDIGO homologável (este arquivo e docs/ podem vir depois)
PORT_PREFERRED=54747
cd "$(dirname "$0")/.." || { echo "ERRO: não consegui entrar na pasta do repositório."; read -r -p "Enter para fechar"; exit 1; }
fail() { echo; echo "  ERRO: $1"; echo "  $2"; echo; read -r -p "  Pressione Enter para fechar."; exit 1; }
command -v git  >/dev/null 2>&1 || fail "git não encontrado." "Instale as ferramentas de linha de comando: xcode-select --install"
command -v node >/dev/null 2>&1 || fail "Node.js não encontrado." "Instale em https://nodejs.org (versão 20 ou superior) e abra este arquivo novamente."
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null)
[ "${NODE_MAJOR:-0}" -ge 20 ] || fail "Node.js $(node -v) é antigo demais." "Use a versão 20 ou superior."
git rev-parse --git-dir >/dev/null 2>&1 || fail "esta pasta não é um repositório git." "Use a cópia completa do repositório (branch codex/nexa-plantao-candidate)."
HEAD_NOW=$(git rev-parse HEAD)
if [ "$EXPECTED_CODE_HEAD" = "__EXPECTED_CODE_HEAD__" ]; then fail "launcher sem HEAD esperado." "Arquivo incompleto; peça uma nova entrega."; fi
git cat-file -e "$EXPECTED_CODE_HEAD^{commit}" 2>/dev/null || fail "o commit esperado ($EXPECTED_CODE_HEAD) não está nesta cópia." "Atualize a cópia: git fetch e git checkout codex/nexa-plantao-candidate."
git merge-base --is-ancestor "$EXPECTED_CODE_HEAD" "$HEAD_NOW" 2>/dev/null || fail "esta cópia não contém o commit esperado." "HEAD atual: $HEAD_NOW"
OUTSIDE=$(git diff --name-only "$EXPECTED_CODE_HEAD" "$HEAD_NOW" | grep -v -E '^(delivery/|docs/)' | head -3)
[ -z "$OUTSIDE" ] || fail "o código mudou depois do commit homologável." "Arquivos diferentes: $OUTSIDE — esta homologação não vale para este HEAD."
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "há alterações locais não commitadas." "Descarte-as ou use uma cópia limpa; a homologação fica ligada ao HEAD exato."
echo; echo "  NEXA · homologação física"; echo "  HEAD de código : $EXPECTED_CODE_HEAD"; echo "  HEAD da cópia  : $HEAD_NOW"; echo "  Dados sintéticos · sem pacientes reais · sem chamadas pagas"
export HML_PORT=$PORT_PREFERRED
exec node homologacao/servidor.cjs
