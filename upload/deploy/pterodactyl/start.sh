#!/usr/bin/env bash
#
# NitroNode Startskript für Pterodactyl (optional)
# Der Egg-Startbefehl ist "node server.js". Dieses Skript ist für den Fall,
# dass du im Panel lieber "bash deploy/pterodactyl/start.sh" als Startbefehl
# nutzen möchtest: Es setzt Standardwerte und startet die App sauber.
#
# Made By Vxlancity · github.com/Vxlancity · Lizenz: LICENSE.md

set -euo pipefail

APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$APP_ROOT"

export NODE_ENV="${NODE_ENV:-production}"
export PORT="${PORT:-${SERVER_PORT:-3000}}"
export HOST="${HOST:-0.0.0.0}"
export DATABASE_PATH="${DATABASE_PATH:-data/nitronode.db}"
export TRUST_PROXY="${TRUST_PROXY:-0}"

DB_DIR="$(dirname "$DATABASE_PATH")"
if [ "$DB_DIR" != "." ] && [ "$DB_DIR" != "/" ]; then
  mkdir -p "$DB_DIR"
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "FEHLER: Node.js >= 22 erforderlich, gefunden: $(node -v 2>/dev/null || echo 'nicht installiert')." >&2
  echo "better-sqlite3 13 und helmet 9 laufen nicht zuverlässig unter Node 20. Bitte Node.js 22 LTS installieren." >&2
  exit 1
fi

echo "NitroNode startet: http://${HOST}:${PORT} (NODE_ENV=${NODE_ENV}, Datenbank=${DATABASE_PATH}, Node.js $(node -v))"
exec node server.js
