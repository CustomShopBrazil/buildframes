#!/usr/bin/env bash
# Roda NO SERVIDOR, na pasta do projeto (copiado pelo workflow de deploy).
#
#   WEB_PORT=<porta> PUBLIC_URL=https://<domínio> ./deploy.sh <back> <data> <web>   sobe as três imagens
#   ./deploy.sh --rollback                             volta para as imagens anteriores
#
# .deploy_history guarda as imagens que subiram com sucesso (a versão atual é a última linha).
# Se as novas não responderem, volta sozinho para as que estavam rodando.
set -euo pipefail
cd "$(dirname "$0")"

# -p fixo: um COMPOSE_PROJECT_NAME no ambiente venceria o "name" do arquivo, e o
# --remove-orphans apagaria os containers de outro projeto.
COMPOSE="docker compose -p tennopath -f docker-compose.prod.yml"
HISTORY=.deploy_history
KEEP_LOCAL_VERSIONS=5

# Credenciais do GHCR só deste projeto (o workflow faz o login nesta pasta).
export DOCKER_CONFIG="$PWD/.docker"

valor() { grep "^$1=" .env | cut -d= -f2- || true; }
grava() { sed -i "/^$1=/d" .env; printf '%s=%s\n' "$1" "$2" >> .env; }

if [ ! -f .env ]; then
  echo "Criando .env com senhas aleatórias..."
  (umask 077 && printf 'POSTGRES_PASSWORD=%s\nDATA_WF_ADMIN_TOKEN=%s\n' \
    "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env)
fi
touch "$HISTORY"
# sem e-mail configurado o site sobe igual: só o pedido de link falha
[ -f .env.smtp ] || (umask 077 && touch .env.smtp)
[ -z "${WEB_PORT:-}" ] || grava WEB_PORT "$WEB_PORT"
[ -z "${PUBLIC_URL:-}" ] || grava PUBLIC_URL "$PUBLIC_URL"
WEB_PORT="$(valor WEB_PORT)"
: "${WEB_PORT:?defina WEB_PORT}"

imagem_do() {
  local id
  id="$($COMPOSE ps -q "$1" 2>/dev/null || true)"
  [ -n "$id" ] && docker inspect -f '{{.Config.Image}}' "$id" 2>/dev/null
}

# Saudável = os containers rodam as imagens pedidas, o site e /api/health respondem ATRAVÉS do
# web, e o data-warframe (que não tem porta) responde pela rede interna.
healthy() {
  echo "Aguardando os serviços responderem..."
  for _ in $(seq 1 45); do
    if [ "$(imagem_do back)" = "$1" ] && [ "$(imagem_do data-warframe)" = "$2" ] \
      && [ "$(imagem_do web)" = "$3" ] \
      && curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$WEB_PORT/" 2>/dev/null \
      && curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$WEB_PORT/api/health" 2>/dev/null \
      && $COMPOSE exec -T web wget -q -T 5 -O /dev/null http://data-warframe:8081/health 2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

baixar() { docker image inspect "$1" >/dev/null 2>&1 || docker pull -q "$1" >/dev/null; }

# Cada passo checa o próprio erro: dentro de `if start ...` o bash ignora o set -e.
start() {
  local img
  for img in "$1" "$2" "$3"; do baixar "$img" || return 1; done
  grava BACK_IMAGE "$1"; grava DATA_IMAGE "$2"; grava WEB_IMAGE "$3"
  $COMPOSE up -d --remove-orphans || return 1
  healthy "$1" "$2" "$3"
}

# Remove só imagens antigas deste projeto, mantendo as das últimas versões (rollback rápido).
cleanup_images() {
  docker images --format '{{.Repository}}:{{.Tag}}' \
    | grep -E '/tennopath-(back|data|web):' \
    | grep -vxF -f <(tail -n "$KEEP_LOCAL_VERSIONS" "$HISTORY" | tr ' ' '\n') \
    | xargs -r docker rmi >/dev/null 2>&1 || true
}

RUNNING="$(valor BACK_IMAGE) $(valor DATA_IMAGE) $(valor WEB_IMAGE)"

if [ "${1:-}" = "--rollback" ]; then
  mapfile -t history < "$HISTORY"
  if [ "${#history[@]}" -lt 2 ]; then
    echo "Não há versão anterior no histórico para voltar."
    exit 1
  fi
  TARGET="${history[-2]}"
else
  [ "$#" -eq 3 ] || { echo "uso: ./deploy.sh <back> <data> <web> | ./deploy.sh --rollback"; exit 2; }
  TARGET="$1 $2 $3"
fi

read -r T_BACK T_DATA T_WEB <<< "$TARGET"
if start "$T_BACK" "$T_DATA" "$T_WEB"; then
  if [ "${1:-}" = "--rollback" ]; then
    sed -i '$d' "$HISTORY"
  elif [ "$(tail -n 1 "$HISTORY")" != "$TARGET" ]; then
    echo "$TARGET" >> "$HISTORY"
    tail -n 20 "$HISTORY" > "$HISTORY.tmp" && mv "$HISTORY.tmp" "$HISTORY"
  fi
  cleanup_images
  echo "Deploy OK: $TARGET"
  exit 0
fi

# Sem os logs do web: o log do Actions é público, e eles têm o IP dos visitantes.
echo "As imagens novas não responderam. Logs:"
$COMPOSE logs --no-color --tail 50 back data-warframe || true
if [ "$RUNNING" != "  " ] && [ "$RUNNING" != "$TARGET" ]; then
  echo "Voltando para a versão que estava rodando..."
  read -r R_BACK R_DATA R_WEB <<< "$RUNNING"
  start "$R_BACK" "$R_DATA" "$R_WEB" || echo "ATENÇÃO: a versão anterior também não respondeu."
fi
exit 1
