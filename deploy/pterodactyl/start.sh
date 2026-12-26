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

echo "NitroNode startet: http://${HOST}:${PORT} (NODE_ENV=${NODE_ENV}, Datenbank=${DATABASE_PATH})"
exec node server.js
