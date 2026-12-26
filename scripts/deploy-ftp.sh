#!/usr/bin/env bash
#
# NitroNode: dist/ per FTP, FTPS oder SFTP auf einen klassischen Webhoster hochladen.
# Spiegelt den Inhalt von dist/ in den Zielordner (Standard: Löschen entfernter Dateien
# im Zielordner, mit --no-delete abschaltbar). Zugangsdaten stehen nie im Skript:
# entweder per Umgebungsvariable oder interaktiver Abfrage.
#
# Nutzung:
#   bash scripts/deploy-ftp.sh --dry-run
#   NITRONODE_DEPLOY_HOST=ftp.example.de NITRONODE_DEPLOY_USER=user \
#     NITRONODE_DEPLOY_PASSWORD=... bash scripts/deploy-ftp.sh --remote-dir public_html
#   bash scripts/deploy-ftp.sh --protocol sftp --host example.de --user user --remote-dir public_html
#
# Umgebungsvariablen:
#   NITRONODE_DEPLOY_HOST         FTP-/SFTP-Server
#   NITRONODE_DEPLOY_USER         Benutzername
#   NITRONODE_DEPLOY_PASSWORD     Passwort (wird nicht angezeigt; bei Bedarf Abfrage)
#   NITRONODE_DEPLOY_PROTOCOL     ftp | ftps (explizites FTPS/FTPES, Port 21) | sftp (Standard: ftp)
#   NITRONODE_DEPLOY_PORT         Port (Standard: ftp 21, ftps 21, sftp 22)
#   NITRONODE_DEPLOY_REMOTE_DIR   Zielordner/Webroot (Standard: public_html)
#   NITRONODE_DEPLOY_DIST         Quellordner (Standard: dist im Projekt)
#
# Voraussetzung für den echten Upload: lftp (z. B. sudo apt-get install lftp).
# Für SSH-Hoster mit rsync geht alternativ:
#   rsync -avz --delete -e ssh dist/ user@host:public_html/
#
# Made By Vxlancity · github.com/Vxlancity · Lizenz: LICENSE.md

set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="${NITRONODE_DEPLOY_DIST:-$ROOT/dist}"
PROTOCOL="${NITRONODE_DEPLOY_PROTOCOL:-ftp}"
HOST="${NITRONODE_DEPLOY_HOST:-}"
USER_NAME="${NITRONODE_DEPLOY_USER:-}"
PASSWORD="${NITRONODE_DEPLOY_PASSWORD:-}"
REMOTE_DIR="${NITRONODE_DEPLOY_REMOTE_DIR:-public_html}"
PORT="${NITRONODE_DEPLOY_PORT:-}"
DELETE=1
DRY_RUN=0

usage() {
  cat <<'EOF'
NitroNode Deploy per FTP/FTPS/SFTP

Nutzung: bash scripts/deploy-ftp.sh [Optionen]

Optionen:
  --dry-run            Nur zeigen, was hochgeladen würde (keine Verbindung, keine Änderung)
  --protocol NAME      ftp | ftps (explizites FTPS/FTPES, Port 21) | sftp (Standard: ftp bzw. NITRONODE_DEPLOY_PROTOCOL)
  --host HOST          Server (sonst NITRONODE_DEPLOY_HOST oder Abfrage)
  --user USER          Benutzername (sonst NITRONODE_DEPLOY_USER oder Abfrage)
  --remote-dir PFAD    Zielordner/Webroot (Standard: public_html bzw. NITRONODE_DEPLOY_REMOTE_DIR)
  --port PORT          Port (Standard: ftp/ftps 21, sftp 22)
  --no-delete          Keine Dateien im Zielordner löschen, die in dist/ fehlen
  -h, --help           Diese Hilfe

Passwort: nur per NITRONODE_DEPLOY_PASSWORD oder verdeckter Abfrage (nie als Argument).
Vorher: npm run export (erzeugt dist/ und nitronode-static.zip).
Hinweis: Der Upload spiegelt dist/ exakt; bei Standardverhalten werden Dateien im
Zielordner gelöscht, die nicht in dist/ stehen. Zielordner vorher prüfen (--dry-run).
EOF
}

fail() {
  printf 'Fehler: %s\n' "$*" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --protocol) PROTOCOL="${2:-}"; shift ;;
    --host) HOST="${2:-}"; shift ;;
    --user) USER_NAME="${2:-}"; shift ;;
    --remote-dir) REMOTE_DIR="${2:-}"; shift ;;
    --port) PORT="${2:-}"; shift ;;
    --no-delete) DELETE=0 ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'Unbekannte Option: %s\n\n' "$1" >&2; usage; exit 2 ;;
  esac
  shift
done

PROTOCOL="$(printf '%s' "$PROTOCOL" | tr '[:upper:]' '[:lower:]')"
case "$PROTOCOL" in
  ftp) DEFAULT_PORT=21; URL_SCHEME="ftp"; LFTP_SSL="set ssl:verify-certificate yes;" ;;
  # ftps = explizites FTPS (FTPES) auf Port 21; lftp nutzt dafür ftp:// plus ssl-force.
  ftps) DEFAULT_PORT=21; URL_SCHEME="ftp"; LFTP_SSL="set ftp:ssl-force true; set ftp:ssl-protect-data true; set ssl:verify-certificate yes;" ;;
  sftp) DEFAULT_PORT=22; URL_SCHEME="sftp"; LFTP_SSL="set sftp:auto-confirm yes;" ;;
  *) fail "Unbekanntes Protokoll: $PROTOCOL (erlaubt: ftp, ftps, sftp)" ;;
esac
[[ -n "$PORT" ]] || PORT="$DEFAULT_PORT"
if ! [[ "$PORT" =~ ^[0-9]{1,5}$ ]] || (( PORT < 1 || PORT > 65535 )); then
  fail "Ungültiger Port: $PORT"
fi
if [[ ! "$REMOTE_DIR" =~ ^[A-Za-z0-9._/-]+$ ]] || [[ "$REMOTE_DIR" == *'"'* ]] || [[ "$REMOTE_DIR" == *$'\n'* ]]; then
  fail "Ungültiger Zielordner: $REMOTE_DIR (nur Buchstaben, Ziffern, . _ - / erlaubt)"
fi

# Quellordner prüfen: Der Upload ist nur für einen fertigen Export gedacht.
if [[ ! -d "$DIST_DIR" || ! -f "$DIST_DIR/index.html" || ! -f "$DIST_DIR/404.html" ]]; then
  fail "Kein fertiger Export in $DIST_DIR gefunden. Bitte zuerst \"npm run export\" ausführen."
fi

display_host="$HOST"
display_user="$USER_NAME"
if [[ "$DRY_RUN" == 1 ]]; then
  [[ -n "$display_host" ]] || display_host="<host>"
  [[ -n "$display_user" ]] || display_user="<user>"
else
  if [[ -z "$HOST" ]]; then
    if [[ -t 0 ]]; then
      read -r -p "Host (z. B. ftp.example.de): " HOST
    fi
    [[ -n "$HOST" ]] || fail "Host fehlt. Bitte --host, NITRONODE_DEPLOY_HOST setzen oder interaktiv eingeben."
  fi
  if [[ -z "$USER_NAME" ]]; then
    if [[ -t 0 ]]; then
      read -r -p "Benutzername: " USER_NAME
    fi
    [[ -n "$USER_NAME" ]] || fail "Benutzername fehlt. Bitte --user, NITRONODE_DEPLOY_USER setzen oder interaktiv eingeben."
  fi
  if [[ -z "$PASSWORD" ]]; then
    if [[ -t 0 ]]; then
      read -r -s -p "Passwort: " PASSWORD
      printf '\n'
    fi
    [[ -n "$PASSWORD" ]] || fail "Passwort fehlt. Bitte NITRONODE_DEPLOY_PASSWORD setzen oder interaktiv eingeben."
  fi
  if [[ ! "$HOST" =~ ^[A-Za-z0-9._:-]+$ ]]; then
    fail "Ungültiger Host: $HOST"
  fi
  if [[ "$USER_NAME" == *'"'* || "$USER_NAME" == *$'\n'* ]]; then
    fail "Ungültiger Benutzername."
  fi
fi

URL="${URL_SCHEME}://${display_host}:${PORT}"
DELETE_FLAG=""
[[ "$DELETE" == 1 ]] && DELETE_FLAG=" --delete"

FILE_COUNT="$(find "$DIST_DIR" -type f | wc -l | tr -d ' ')"
printf '\nNitroNode FTP-Deploy\n'
printf '  Quelle:       %s (%s Dateien)\n' "$DIST_DIR" "$FILE_COUNT"
printf '  Ziel:         %s://%s@%s:%s/%s\n' "$PROTOCOL" "$display_user" "$display_host" "$PORT" "${REMOTE_DIR#/}"
printf '  Modus:        %s\n' "$([[ "$DELETE" == 1 ]] && printf 'Spiegeln (entfernte Dateien im Zielordner löschen)' || printf 'Hochladen ohne Löschen (--no-delete)')"

if [[ "$DRY_RUN" == 1 ]]; then
  printf '\n[dry-run] Keine Verbindung, keine Änderungen. Dateien aus dist/:\n'
  (cd "$DIST_DIR" && find . -type f | sed 's|^\./||' | sort | sed 's/^/  /')
  printf '\n[dry-run] lftp-Befehl (Passwort wird über LFTP_PASSWORD übergeben):\n'
  printf '  LFTP_PASSWORD=<Passwort> lftp -c "set net:timeout 20; set net:max-retries 2; %s open -u \\"%s\\" --env-password \\"%s\\"; mirror --reverse%s --verbose=1 --parallel=4 \\"%s\\" \\"%s\\""\n' \
    "$LFTP_SSL" "$display_user" "$URL" "$DELETE_FLAG" "$DIST_DIR" "$REMOTE_DIR"
  printf '\n[dry-run] Für den echten Upload fehlende Werte als Umgebungsvariable oder Option setzen.\n'
  exit 0
fi

if ! command -v lftp >/dev/null 2>&1; then
  fail "lftp ist nicht installiert. Bitte installieren (z. B. sudo apt-get install lftp) oder rsync/SSH nutzen."
fi

LFTP_CMD="set net:timeout 20; set net:max-retries 2; ${LFTP_SSL} open -u \"${USER_NAME}\" --env-password \"${URL}\"; mirror --reverse${DELETE_FLAG} --verbose=1 --parallel=4 \"${DIST_DIR}\" \"${REMOTE_DIR}\""

if LFTP_PASSWORD="$PASSWORD" lftp -c "$LFTP_CMD"; then
  printf '\nUpload abgeschlossen: %s -> %s://%s:%s/%s\n' "$DIST_DIR" "$PROTOCOL" "$display_host" "$PORT" "${REMOTE_DIR#/}"
else
  fail "Upload fehlgeschlagen. Host, Port, Zugangsdaten, Protokoll und Zielordner prüfen."
fi
