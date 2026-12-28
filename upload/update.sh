#!/usr/bin/env bash
#
# NitroNode Update-Skript (für die SSH-Installation in /opt/nitronode)
# Lädt den aktuellen Stand aus dem GitHub-Repo, sichert Datenbank und Dateien,
# installiert Abhängigkeiten, führt Migrationen aus und startet den Dienst neu.
#
# Nutzung:
#   sudo bash update.sh              (normales Update)
#   bash update.sh --dry-run         (Trockenlauf, verändert nichts)
#   sudo bash update.sh --tarball URL  (andere Update-Quelle)
#
# Alternativ: Adminbereich → Updates (prüft Releases, prüft Prüfsummen, sichert automatisch).
# Lizenz: LICENSE.md · Made By Vxlancity · github.com/Vxlancity

set -Eeuo pipefail

APP_USER="nitronode"
INSTALL_DIR="${NITRONODE_INSTALL_DIR:-/opt/nitronode}"
SERVICE_NAME="${NITRONODE_SERVICE_NAME:-nitronode}"
TARBALL_URL="${UPDATE_TARBALL_URL:-https://github.com/Vxlancity/nitronode-website/archive/refs/heads/main.tar.gz}"

DRY_RUN=0
ASSUME_YES=0
PLAIN=0
USE_COLOR=1
ANIM=1
LOG_FILE=""
TMP_DIR=""
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR=""
DB_BACKUP=""
APP_BACKUP=""
CURRENT_STEP=0
TOTAL_STEPS=7

setup_style() {
  if [[ "${NO_COLOR:-}" != "" ]] || [[ "${TERM:-dumb}" == "dumb" ]] || [[ ! -t 1 ]]; then PLAIN=1; fi
  if [[ "$PLAIN" == 1 ]]; then
    USE_COLOR=0; ANIM=0
    C_RESET="" C_BOLD="" C_DIM="" C_BLUE="" C_CYAN="" C_WHITE="" C_MUTED="" C_GREEN="" C_RED="" C_YELLOW=""
    G1="" G2="" G3="" G4="" G5="" G6=""
    SYM_OK="[ok]" SYM_ERR="[!!]" SYM_WARN="[!]" SYM_ARROW="->" SYM_BAR_FULL="#" SYM_BAR_EMPTY="-"
    return
  fi
  C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'; C_DIM=$'\033[2m'
  SYM_OK="✔"; SYM_ERR="✖"; SYM_WARN="▲"; SYM_ARROW="▸"; SYM_BAR_FULL="█"; SYM_BAR_EMPTY="░"
  if [[ "${COLORTERM:-}" == "truecolor" || "${COLORTERM:-}" == "24bit" ]]; then
    C_BLUE=$'\033[38;2;67;140;255m'; C_CYAN=$'\033[38;2;53;224;220m'
    C_WHITE=$'\033[38;2;245;248;255m'; C_MUTED=$'\033[38;2;145;160;184m'
    G1=$'\033[38;2;67;140;255m'; G2=$'\033[38;2;73;156;246m'; G3=$'\033[38;2;79;172;237m'
    G4=$'\033[38;2;85;188;228m'; G5=$'\033[38;2;91;204;219m'; G6=$'\033[38;2;97;220;210m'
  else
    C_BLUE=$'\033[38;5;69m'; C_CYAN=$'\033[38;5;80m'; C_WHITE=$'\033[38;5;231m'; C_MUTED=$'\033[38;5;109m'
    G1=$'\033[38;5;69m'; G2=$'\033[38;5;74m'; G3=$'\033[38;5;79m'; G4=$'\033[38;5;44m'; G5=$'\033[38;5;50m'; G6=$'\033[38;5;80m'
  fi
  C_GREEN=$'\033[32m'; C_RED=$'\033[31m'; C_YELLOW=$'\033[33m'
}

hr() {
  if [[ "$PLAIN" == 1 ]]; then printf '%s\n' "--------------------------------------------------------------"; else printf '%s──────────────────────────────────────────────────────────────%s\n' "$C_MUTED" "$C_RESET"; fi
}

logo_lines() {
  if [[ "$PLAIN" == 1 ]]; then
    cat <<'EOF'
  +--------------------------------------------------------------+
  |  N I T R O N O D E  ·  Update                                  |
  +--------------------------------------------------------------+
EOF
    return
  fi
  printf '%s  ▲  ▲   NitroNode Update%s\n' "$G1" "$C_RESET"
  printf '%s ██████╗  NITRONODE  ·  Update-Skript%s\n' "$G2" "$C_RESET"
  printf '%s  ▲  ▲   %sMade By Vxlancity · github.com/Vxlancity%s\n' "$G5" "$C_MUTED" "$C_RESET"
}

banner() {
  printf '\n'
  logo_lines
  hr
}

info() { printf '  %s%s%s %s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$*"; }
ok() { printf '  %s%s%s %s\n' "$C_GREEN" "$SYM_OK" "$C_RESET" "$*"; }
warn() { printf '  %s%s%s %s\n' "$C_YELLOW" "$SYM_WARN" "$C_RESET" "$*"; }
muted() { printf '  %s%s%s\n' "$C_MUTED" "$*" "$C_RESET"; }

draw_progress() {
  local done="$1" total="$2" width=24 filled empty bar="" i percent
  filled=$(( done * width / total )); empty=$(( width - filled ))
  for ((i = 0; i < filled; i++)); do bar+="$SYM_BAR_FULL"; done
  for ((i = 0; i < empty; i++)); do bar+="$SYM_BAR_EMPTY"; done
  percent=$(( done * 100 / total ))
  printf '  %s%s%s %s%3d%%%s · Schritt %d/%d\n' "$C_CYAN" "$bar" "$C_RESET" "$C_MUTED" "$percent" "$C_RESET" "$done" "$total"
}

step() {
  CURRENT_STEP=$((CURRENT_STEP + 1))
  printf '\n  %s%s%s %s[%d/%d]%s %s%s%s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$C_DIM" "$CURRENT_STEP" "$TOTAL_STEPS" "$C_RESET" "$C_BOLD" "$1" "$C_RESET"
  draw_progress "$CURRENT_STEP" "$TOTAL_STEPS"
}

box() {
  local title="$1"; shift
  local color="$1"; shift
  if [[ "$PLAIN" == 1 ]]; then
    printf '\n  +--------------------------------------------------------------+\n'
    printf '  | %-60s |\n' "$title"
    printf '  +--------------------------------------------------------------+\n'
    local item; for item in "$@"; do printf '    %s\n' "$item"; done
    printf '\n'
    return
  fi
  printf '\n  %s┌──────────────────────────────────────────────────────────────┐%s\n' "$color" "$C_RESET"
  printf '  %s│%s %s%-60s%s %s│%s\n' "$color" "$C_RESET" "$C_BOLD" "$title" "$C_RESET" "$color" "$C_RESET"
  printf '  %s├──────────────────────────────────────────────────────────────┤%s\n' "$color" "$C_RESET"
  local item; for item in "$@"; do printf '  %s│%s %s%-60s%s %s│%s\n' "$color" "$C_RESET" "$C_WHITE" "$item" "$C_RESET" "$color" "$C_RESET"; done
  printf '  %s└──────────────────────────────────────────────────────────────┘%s\n\n' "$color" "$C_RESET"
}

error_box() { local title="$1"; shift; box "$title" "$C_RED" "$@"; }

rollback_hint() {
  error_box "Update fehlgeschlagen" \
    "Der Dienst wurde nicht neu gestartet." \
    "Datenbank-Backup: ${DB_BACKUP:-nicht erstellt}" \
    "App-Backup: ${APP_BACKUP:-nicht erstellt}" \
    "Rollback: tar -xzf <App-Backup> -C $INSTALL_DIR" \
    "          Datenbank-Backup nach $INSTALL_DIR/data/nitronode.db kopieren" \
    "          systemctl restart $SERVICE_NAME"
}

on_error() {
  local line="$1" cmd="$2"
  [[ "$DRY_RUN" == 1 ]] && exit 1
  if [[ -n "$DB_BACKUP" || -n "$APP_BACKUP" ]]; then
    rollback_hint
  else
    error_box "Fehler beim Update" "Abbruch in Zeile $line." "Befehl: ${cmd:0:56}" "Protokoll: ${LOG_FILE:-nicht vorhanden}"
  fi
  exit 1
}

cleanup() {
  if [[ -n "$TMP_DIR" && -d "$TMP_DIR" ]]; then rm -rf "$TMP_DIR"; fi
}

run_cmd() {
  local label="$1"; shift
  if [[ "$DRY_RUN" == 1 ]]; then
    printf '  %s[dry-run]%s %s\n' "$C_CYAN" "$C_RESET" "$label"
    local cmdtext="$*"
    printf '            %s%s%s\n' "$C_MUTED" "${cmdtext:0:120}" "$C_RESET"
    return 0
  fi
  [[ -n "$LOG_FILE" ]] || LOG_FILE="$(mktemp -t nitronode-update-XXXXXX.log)"
  if [[ "$ANIM" == 1 ]]; then
    local -a frames=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏)
    local i=0 pid status
    "$@" >>"$LOG_FILE" 2>&1 &
    pid=$!
    while kill -0 "$pid" 2>/dev/null; do
      printf '\r\033[K  %s%s%s %s ' "$C_CYAN" "${frames[i % 10]}" "$C_RESET" "$label"
      i=$((i + 1)); sleep 0.1
    done
    if wait "$pid"; then status=0; else status=$?; fi
    printf '\r\033[K'
    if [[ $status -eq 0 ]]; then ok "$label"; else error_box "Schritt fehlgeschlagen" "$label" "Details: $LOG_FILE"; return 1; fi
  else
    printf '  %s%s%s %s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$label"
    if "$@" >>"$LOG_FILE" 2>&1; then ok "$label"; else error_box "Schritt fehlgeschlagen" "$label" "Details: $LOG_FILE"; return 1; fi
  fi
}

preflight() {
  step "System prüfen"
  if [[ "$DRY_RUN" != 1 && "$(id -u)" != "0" ]]; then
    error_box "Root-Rechte erforderlich" "Bitte mit sudo starten: sudo bash update.sh" "Oder Trockenlauf: bash update.sh --dry-run"
    exit 1
  fi
  if [[ ! -d "$INSTALL_DIR" || ! -f "$INSTALL_DIR/package.json" ]]; then
    error_box "Installation nicht gefunden" "$INSTALL_DIR/package.json fehlt." "Dieses Skript ist für die SSH-Installation unter $INSTALL_DIR gedacht."
    exit 1
  fi
  ok "Installation unter $INSTALL_DIR gefunden."
  info "Update-Quelle: $TARBALL_URL"
}

backup() {
  step "Datenbank und App-Dateien sichern"
  BACKUP_DIR="$INSTALL_DIR/data/backups"
  DB_BACKUP="$BACKUP_DIR/nitronode-$STAMP.db"
  APP_BACKUP="$BACKUP_DIR/app-$STAMP.tar.gz"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "SQLite-Backup nach $DB_BACKUP" bash -c "cd '$INSTALL_DIR' && node -e 'db.backup(...)'"
    run_cmd "App-Backup nach $APP_BACKUP" tar -czf "$APP_BACKUP" -C "$INSTALL_DIR" .
    return 0
  fi
  run_cmd "Backup-Ordner vorbereiten" bash -c "mkdir -p '$BACKUP_DIR' && chown $APP_USER:$APP_USER '$BACKUP_DIR'"
  run_cmd "SQLite-Backup nach $DB_BACKUP" bash -c "cd '$INSTALL_DIR' && runuser -u $APP_USER -- node -e \"const Database=require('better-sqlite3');const path=require('path');const fs=require('fs');const env=fs.readFileSync('.env','utf8');const m=env.match(/^DATABASE_PATH=(.+)\$/m);const dbPath=(m?m[1].trim():'data/nitronode.db');(async()=>{const db=new Database(dbPath);await db.backup(process.argv[1]);db.close();})().catch((e)=>{console.error(e);process.exit(1);});\" '$DB_BACKUP'"
  run_cmd "App-Backup nach $APP_BACKUP" bash -c "tar -czf '$APP_BACKUP' -C '$INSTALL_DIR' --exclude='./data' --exclude='./node_modules' --exclude='./.env' --exclude='./.git' ."
  ok "Backups erstellt."
}

download() {
  step "Update herunterladen und entpacken"
  TMP_DIR="$(mktemp -d -t nitronode-update-XXXXXX)"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "Archiv herunterladen: $TARBALL_URL" curl -fsSL "$TARBALL_URL" -o "$TMP_DIR/update.tar.gz"
    run_cmd "Archiv entpacken" tar -xzf "$TMP_DIR/update.tar.gz" -C "$TMP_DIR"
    return 0
  fi
  run_cmd "Archiv herunterladen: $TARBALL_URL" curl -fsSL --max-time 120 "$TARBALL_URL" -o "$TMP_DIR/update.tar.gz"
  run_cmd "Archiv entpacken" tar -xzf "$TMP_DIR/update.tar.gz" -C "$TMP_DIR"
  local src_dir
  src_dir="$(find "$TMP_DIR" -maxdepth 1 -mindepth 1 -type d | head -n 1)"
  if [[ -z "$src_dir" || ! -f "$src_dir/package.json" || ! -f "$src_dir/server.js" ]]; then
    error_box "Update-Archiv ungültig" "package.json oder server.js fehlt im Archiv." "Quelle: $TARBALL_URL"
    exit 1
  fi
  SRC_DIR="$src_dir"
  ok "Archiv entpackt."
}

apply_files() {
  step "Dateien aktualisieren"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "Neue Dateien nach $INSTALL_DIR kopieren (data/, .env, node_modules bleiben erhalten)" tar -C "$TMP_DIR" -cf - .
    return 0
  fi
  run_cmd "Neue Dateien nach $INSTALL_DIR kopieren (data/, .env, node_modules bleiben erhalten)" bash -c "tar -C '$SRC_DIR' --exclude='./node_modules' --exclude='./data' --exclude='./.git' --exclude='./.env' --exclude='./dist' --exclude='./upload' --exclude='./tests' --exclude='./.github' --exclude='./nitronode-static.zip' --exclude='./backups' --exclude='./.qa' -cf - . | tar -C '$INSTALL_DIR' -xf -"
  run_cmd "Eigentümer setzen" bash -c "chown -R $APP_USER:$APP_USER '$INSTALL_DIR' && chown root:$APP_USER '$INSTALL_DIR/.env' && chmod 640 '$INSTALL_DIR/.env'"
  ok "Dateien aktualisiert."
}

install_deps() {
  step "Abhängigkeiten installieren (npm ci --omit=dev)"
  run_cmd "npm ci --omit=dev" bash -c "cd '$INSTALL_DIR' && runuser -u $APP_USER -- npm ci --omit=dev --no-audit --no-fund"
  ok "Abhängigkeiten aktuell."
}

migrate_db() {
  step "Datenbank-Migrationen ausführen"
  run_cmd "npm run migrate" bash -c "cd '$INSTALL_DIR' && runuser -u $APP_USER -- npm run migrate"
  ok "Migrationen abgeschlossen."
}

restart_service() {
  step "Dienst neu starten und prüfen"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "systemctl restart $SERVICE_NAME" systemctl restart "$SERVICE_NAME"
    ok "[dry-run] Healthcheck auf http://127.0.0.1:3000/"
    return 0
  fi
  run_cmd "systemctl restart $SERVICE_NAME" systemctl restart "$SERVICE_NAME"
  local attempt healthy=0
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS -o /dev/null --max-time 2 http://127.0.0.1:3000/; then healthy=1; break; fi
    sleep 1
  done
  if [[ "$healthy" == 1 ]]; then
    ok "NitroNode antwortet."
  else
    rollback_hint
    exit 1
  fi
}

usage() {
  cat <<EOF
NitroNode Update-Skript

Nutzung: sudo bash update.sh [Optionen]

Optionen:
  --dry-run          Trockenlauf: zeigt alle Schritte, verändert nichts
  -y, --yes          Nicht interaktiv (Standard)
  --tarball URL      Andere Update-Quelle (Standard: GitHub-Repo, Branch main)
  --no-color         Farben und Animationen ausschalten
  -h, --help         Diese Hilfe
EOF
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      -y|--yes) ASSUME_YES=1 ;;
      --tarball) TARBALL_URL="${2:-}"; shift ;;
      --no-color) NO_COLOR=1 ;;
      -h|--help) usage; exit 0 ;;
      *) printf 'Unbekannte Option: %s\n\n' "$1" >&2; usage; exit 2 ;;
    esac
    shift
  done
}

main() {
  parse_args "$@"
  setup_style
  trap 'on_error "$LINENO" "$BASH_COMMAND"' ERR
  trap cleanup EXIT
  banner
  if [[ "$DRY_RUN" == 1 ]]; then info "Trockenlauf aktiv: Es werden keine Änderungen vorgenommen."; fi
  preflight
  backup
  download
  apply_files
  install_deps
  migrate_db
  restart_service
  printf '\n'
  hr
  printf '  %sMade By Vxlancity · github.com/Vxlancity%s\n' "$C_MUTED" "$C_RESET"
  hr
  if [[ "$DRY_RUN" == 1 ]]; then
    box "Trockenlauf abgeschlossen - nichts wurde verändert" "$C_CYAN" \
      "Installationsordner: $INSTALL_DIR" \
      "Dienst: systemctl status $SERVICE_NAME" \
      "Backups würden hier landen: $BACKUP_DIR"
  else
    box "Update abgeschlossen" "$C_GREEN" \
      "Installationsordner: $INSTALL_DIR" \
      "Datenbank-Backup: $DB_BACKUP" \
      "App-Backup: $APP_BACKUP" \
      "Status: systemctl status $SERVICE_NAME" \
      "Logs: journalctl -u $SERVICE_NAME -f"
  fi
}

main "$@"
