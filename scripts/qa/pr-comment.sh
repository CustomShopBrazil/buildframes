#!/usr/bin/env bash
# Cria ou atualiza um comentário no PR com os relatórios gerados pelos scripts de qualidade.
# Cada <id> tem um único comentário, que é editado a cada execução (não duplica).
#
# Uso: pr-comment.sh <id> <título> <relatorio.md>...
# Requer: gh, GH_TOKEN, PR_NUMBER, GITHUB_REPOSITORY (+ HEAD_SHA, GITHUB_RUN_ID opcionais)
set -euo pipefail

id=$1 heading=$2
shift 2
: "${PR_NUMBER:?PR_NUMBER não definido}" "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY não definido}"

marker="<!-- buildsframe-qa:${id} -->"
run_url="${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID:-}"

body="${marker}
## ${heading}
"
for file in "$@"; do
  if [[ -s "$file" ]]; then
    body+="
$(cat "$file")
"
  else
    body+="
> ⚠️ Uma etapa não gerou relatório (\`$(basename "$file")\`). Veja os logs da execução.
"
  fi
done

# limite de tamanho de comentário do GitHub: 65536 caracteres
if ((${#body} > 60000)); then
  body="${body:0:60000}

> ✂️ Relatório cortado por tamanho. Veja o restante nos logs da execução."
fi
body+="
---
<sub>Commit ${HEAD_SHA:0:7} · [ver execução](${run_url}) · atualizado a cada push</sub>"

existing=$(gh api "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments" --paginate \
  --jq ".[] | select(.body | startswith(\"${marker}\")) | .id" | head -n1)

if [[ -n "$existing" ]]; then
  gh api -X PATCH "repos/${GITHUB_REPOSITORY}/issues/comments/${existing}" -f body="$body" >/dev/null
  echo "Comentário atualizado: ${existing}"
else
  gh api -X POST "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments" -f body="$body" >/dev/null
  echo "Comentário criado"
fi
