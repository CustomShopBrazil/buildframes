#!/usr/bin/env bash
# Sobe a infra no Docker (em segundo plano), roda back (cargo) e front (npm)
# localmente com a saída prefixada e, no Ctrl+C, encerra tudo e derruba a infra.
set -uo pipefail
cd "$(dirname "$0")/.."

pids=()

cleanup() {
  trap - EXIT
  trap '' INT TERM # um segundo Ctrl+C não interrompe o encerramento
  echo
  echo "==> Encerrando back e front..."
  for pid in "${pids[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null # mata o grupo inteiro (watchexec, cargo, vite...)
  done
  wait 2>/dev/null
  echo "==> Derrubando a infra..."
  docker compose down
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# start <nome> <cor ANSI> <pasta> <comando>
# Cada processo roda no próprio grupo (setsid) para ser encerrado por inteiro.
start() {
  local name=$1 color=$2 dir=$3 cmd=$4
  setsid bash -c "cd '$dir' && { $cmd; } 2>&1 | sed -u 's/^/\x1b[${color}m[${name}]\x1b[0m /'" &
  pids+=("$!")
}

echo "==> Subindo a infra (Postgres, Mailpit)..."
docker compose up -d --wait || exit 1

export CARGO_TERM_COLOR=always FORCE_COLOR=1

start back 33 api/back "watchexec -r -w src -w Cargo.toml -- cargo run"
start data 35 api/data_warframe "watchexec -r -w src -w migrations -w Cargo.toml -- cargo run"
start web  36 app/web  "npm install --no-audit --no-fund && npm run dev"

cat <<MSG

==> Rodando (Ctrl+C para encerrar tudo)
    Front:    http://localhost:5173
    API:      http://localhost:${API_PORT:-8080}/api/health
    Dados DE: http://localhost:${DATA_WF_PORT:-8081}/health  (mods: /mods, status: /sync/status)
    Mailpit:  http://localhost:8025
    Postgres: ${DATABASE_URL:-localhost:5432}

MSG

# Se back ou front morrerem sozinhos, encerra o resto também
wait -n
