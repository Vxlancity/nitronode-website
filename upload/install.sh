#!/usr/bin/env bash
#
# NitroNode Installer (Debian/Ubuntu)
# Richtet Node.js, Systembenutzer, /opt/nitronode, .env, npm ci, Seed, systemd,
# nginx-Reverse-Proxy und Let's Encrypt ein.
#
# Nutzung:
#   sudo bash install.sh                 (interaktiv)
#   sudo bash install.sh --yes           (nicht interaktiv, Werte aus ENV/Standard)
#   bash install.sh --dry-run            (Trockenlauf: zeigt nur, was passieren würde)
#
# ENV (optional, für nicht interaktive Läufe):
#   NITRONODE_DOMAIN, NITRONODE_ADMIN_EMAIL (nur für Let's Encrypt)
#
# Lizenz: LICENSE.md · Made By Vxlancity · github.com/Vxlancity

set -Eeuo pipefail

APP_NAME="NitroNode"
INSTALLER_VERSION="1.0.0"
APP_USER="nitronode"
INSTALL_DIR="/opt/nitronode"
SERVICE_NAME="nitronode"
REPO_URL="https://github.com/Vxlancity/nitronode-website"
NODE_MAJOR="22"
TOTAL_STEPS=13

DRY_RUN=0
ASSUME_YES=0
SKIP_TLS=0
CONFIGURE_FIREWALL=0
USE_COLOR=1
ANIM=1
PLAIN=0
LOG_FILE=""
DOMAIN=""
ADMIN_EMAIL=""
ADMIN_PASSWORD_VALUE=""
PASSWORD_GENERATED=0
SESSION_SECRET_VALUE=""
CURRENT_STEP=0

# ---------------------------------------------------------------------------
# Darstellung: Farben, Rahmen, Logo
# ---------------------------------------------------------------------------
setup_style() {
  if [[ "${NO_COLOR:-}" != "" ]] || [[ "${TERM:-dumb}" == "dumb" ]]; then
    PLAIN=1
  fi
  if [[ ! -t 1 ]]; then
    PLAIN=1
  fi
  if [[ "$PLAIN" == 1 ]]; then
    USE_COLOR=0
    ANIM=0
    C_RESET="" C_BOLD="" C_DIM="" C_BLUE="" C_CYAN="" C_WHITE="" C_MUTED="" C_GREEN="" C_RED="" C_YELLOW=""
    G1="" G2="" G3="" G4="" G5="" G6=""
    SYM_OK="[ok]" SYM_ERR="[!!]" SYM_WARN="[!]" SYM_ARROW="->" SYM_BAR_FULL="#" SYM_BAR_EMPTY="-"
    return
  fi
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_RED=$'\033[31m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  SYM_OK="✔" SYM_ERR="✖" SYM_WARN="▲" SYM_ARROW="▸" SYM_BAR_FULL="█" SYM_BAR_EMPTY="░"
  if [[ "${COLORTERM:-}" == "truecolor" || "${COLORTERM:-}" == "24bit" ]]; then
    # NitroNode-Farben: Blau #438cff, Cyan #35e0dc, Weiß #f5f8ff, Muted #91a0b8
    C_BLUE=$'\033[38;2;67;140;255m'
    C_CYAN=$'\033[38;2;53;224;220m'
    C_WHITE=$'\033[38;2;245;248;255m'
    C_MUTED=$'\033[38;2;145;160;184m'
    G1=$'\033[38;2;67;140;255m'
    G2=$'\033[38;2;73;156;246m'
    G3=$'\033[38;2;79;172;237m'
    G4=$'\033[38;2;85;188;228m'
    G5=$'\033[38;2;91;204;219m'
    G6=$'\033[38;2;97;220;210m'
  else
    C_BLUE=$'\033[38;5;69m'
    C_CYAN=$'\033[38;5;80m'
    C_WHITE=$'\033[38;5;231m'
    C_MUTED=$'\033[38;5;109m'
    G1=$'\033[38;5;69m'
    G2=$'\033[38;5;74m'
    G3=$'\033[38;5;79m'
    G4=$'\033[38;5;44m'
    G5=$'\033[38;5;50m'
    G6=$'\033[38;5;80m'
  fi
  C_GREEN=$'\033[32m'
  C_RED=$'\033[31m'
  C_YELLOW=$'\033[33m'
}

logo_lines() {
  if [[ "$PLAIN" == 1 ]]; then
    cat <<'EOF'
  +--------------------------------------------------------------+
  |  N I T R O N O D E  ·  Hosting, das Klarheit schafft.         |
  +--------------------------------------------------------------+
EOF
    return
  fi
  printf '%s ███╗   ██╗██╗████████╗██████╗  ██████╗ ███╗   ██╗ ██████╗ ██████╗ ███████╗%s\n' "$G1" "$C_RESET"
  printf '%s ████╗  ██║██║╚══██╔══╝██╔══██╗██╔═══██╗████╗  ██║██╔═══██╗██╔══██╗██╔════╝%s\n' "$G2" "$C_RESET"
  printf '%s ██╔██╗ ██║██║   ██║   ██████╔╝██║   ██║██╔██╗ ██║██║   ██║██║  ██║█████╗  %s\n' "$G3" "$C_RESET"
  printf '%s ██║╚██╗██║██║   ██║   ██╔══██╗██║   ██║██║╚██╗██║██║   ██║██║  ██║██╔══╝  %s\n' "$G4" "$C_RESET"
  printf '%s ██║ ╚████║██║   ██║   ██║  ██║╚██████╔╝██║ ╚████║╚██████╔╝██████╔╝███████╗%s\n' "$G5" "$C_RESET"
  printf '%s ╚═╝  ╚═══╝╚═╝   ╚═╝   ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝ ╚═════╝ ╚═════╝ ╚══════╝%s\n' "$G6" "$C_RESET"
}

hr() {
  if [[ "$PLAIN" == 1 ]]; then
    printf '%s\n' "--------------------------------------------------------------"
  else
    printf '%s──────────────────────────────────────────────────────────────%s\n' "$C_MUTED" "$C_RESET"
  fi
}

banner() {
  printf '\n'
  logo_lines
  printf '\n'
  printf '  %s%s%s %s·%s %sInstaller v%s%s %s·%s %sDebian / Ubuntu%s\n' \
    "$C_BOLD" "$APP_NAME" "$C_RESET" "$C_MUTED" "$C_RESET" "$C_WHITE" "$INSTALLER_VERSION" "$C_RESET" "$C_MUTED" "$C_RESET" "$C_MUTED" "$C_RESET"
  printf '  %sMade By Vxlancity · github.com/Vxlancity%s\n' "$C_MUTED" "$C_RESET"
  hr
}

info() { printf '  %s%s%s %s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$*"; }
ok() { printf '  %s%s%s %s\n' "$C_GREEN" "$SYM_OK" "$C_RESET" "$*"; }
warn() { printf '  %s%s%s %s\n' "$C_YELLOW" "$SYM_WARN" "$C_RESET" "$*"; }
muted() { printf '  %s%s%s\n' "$C_MUTED" "$*" "$C_RESET"; }

draw_progress() {
  local done="$1" total="$2" width=24 filled empty bar="" i percent
  filled=$(( done * width / total ))
  empty=$(( width - filled ))
  for ((i = 0; i < filled; i++)); do bar+="$SYM_BAR_FULL"; done
  for ((i = 0; i < empty; i++)); do bar+="$SYM_BAR_EMPTY"; done
  percent=$(( done * 100 / total ))
  printf '  %s%s%s %s%3d%%%s · Schritt %d/%d\n' "$C_CYAN" "$bar" "$C_RESET" "$C_MUTED" "$percent" "$C_RESET" "$done" "$total"
}

step() {
  CURRENT_STEP=$((CURRENT_STEP + 1))
  printf '\n'
  printf '  %s%s%s %s[%d/%d]%s %s%s%s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$C_DIM" "$CURRENT_STEP" "$TOTAL_STEPS" "$C_RESET" "$C_BOLD" "$1" "$C_RESET"
  draw_progress "$CURRENT_STEP" "$TOTAL_STEPS"
}

box() {
  local title="$1"; shift
  local color="$1"; shift
  local line width=62
  if [[ "$PLAIN" == 1 ]]; then
    printf '\n  +--------------------------------------------------------------+\n'
    printf '  | %-60s |\n' "$title"
    printf '  +--------------------------------------------------------------+\n'
    local item
    for item in "$@"; do printf '    %s\n' "$item"; done
    printf '\n'
    return
  fi
  printf '\n  %s┌──────────────────────────────────────────────────────────────┐%s\n' "$color" "$C_RESET"
  printf '  %s│%s %s%-60s%s %s│%s\n' "$color" "$C_RESET" "$C_BOLD" "$title" "$C_RESET" "$color" "$C_RESET"
  printf '  %s├──────────────────────────────────────────────────────────────┤%s\n' "$color" "$C_RESET"
  local item
  for item in "$@"; do
    printf '  %s│%s %s%-60s%s %s│%s\n' "$color" "$C_RESET" "$C_WHITE" "$item" "$C_RESET" "$color" "$C_RESET"
  done
  printf '  %s└──────────────────────────────────────────────────────────────┘%s\n\n' "$color" "$C_RESET"
}

error_box() {
  local title="$1"; shift
  box "$title" "$C_RED" "$@"
}

on_error() {
  local line="$1" cmd="$2"
  if [[ "$DRY_RUN" == 1 ]]; then
    exit 1
  fi
  printf '\n'
  error_box "Fehler beim Installieren" \
    "Abbruch in Zeile $line." \
    "Befehl: ${cmd:0:56}" \
    "Protokoll: ${LOG_FILE:-nicht vorhanden}" \
    "Nichts wurde automatisch zurückgerollt." \
    "Hilfe: bash uninstall.sh --dry-run zeigt die Aufräumschritte."
  exit 1
}

# Führt einen Befehl aus, mit Spinner und Häkchen (im Trockenlauf nur Ausgabe).
run_cmd() {
  local label="$1"; shift
  if [[ "$DRY_RUN" == 1 ]]; then
    printf '  %s[dry-run]%s %s\n' "$C_CYAN" "$C_RESET" "$label"
    local cmdtext="$*"
    printf '            %s%s%s\n' "$C_MUTED" "${cmdtext:0:120}" "$C_RESET"
    return 0
  fi
  [[ -n "$LOG_FILE" ]] || LOG_FILE="$(mktemp -t nitronode-install-XXXXXX.log)"
  if [[ "$ANIM" == 1 ]]; then
    local -a frames=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏)
    local i=0 pid status
    "$@" >>"$LOG_FILE" 2>&1 &
    pid=$!
    while kill -0 "$pid" 2>/dev/null; do
      printf '\r\033[K  %s%s%s %s ' "$C_CYAN" "${frames[i % 10]}" "$C_RESET" "$label"
      i=$((i + 1))
      sleep 0.1
    done
    if wait "$pid"; then status=0; else status=$?; fi
    printf '\r\033[K'
    if [[ $status -eq 0 ]]; then
      ok "$label"
    else
      error_box "Schritt fehlgeschlagen" "$label" "Details im Protokoll: $LOG_FILE" "Bitte Fehler beheben und install.sh erneut starten."
      return 1
    fi
  else
    printf '  %s%s%s %s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$label"
    if "$@" >>"$LOG_FILE" 2>&1; then
      ok "$label"
    else
      error_box "Schritt fehlgeschlagen" "$label" "Details im Protokoll: $LOG_FILE" "Bitte Fehler beheben und install.sh erneut starten."
      return 1
    fi
  fi
}

# ---------------------------------------------------------------------------
# Eingaben
# ---------------------------------------------------------------------------
is_valid_email() {
  [[ "$1" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$ ]]
}

generate_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 48
  else
    head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

generate_password() {
  local raw
  raw="$(generate_secret | cut -c1-24)"
  printf 'Nn-%s-2026!' "$raw"
}

ask() {
  local prompt="$1" default_value="$2" varname="$3"
  local input=""
  if [[ "$ASSUME_YES" == 1 ]] || [[ ! -t 0 ]]; then
    printf -v "$varname" '%s' "$default_value"
    return 0
  fi
  if [[ -n "$default_value" ]]; then
    read -r -p "  $prompt [$default_value]: " input || true
    printf -v "$varname" '%s' "${input:-$default_value}"
  else
    read -r -p "  $prompt: " input || true
    printf -v "$varname" '%s' "$input"
  fi
}

ask_secret_password() {
  local prompt="$1" varname="$2"
  local first="" second=""
  if [[ "$ASSUME_YES" == 1 ]] || [[ ! -t 0 ]]; then
    printf -v "$varname" '%s' ""
    return 0
  fi
  while true; do
    read -r -s -p "  $prompt (Eingabe sichtbar? nein – mind. 10 Zeichen): " first || true
    printf '\n'
    read -r -s -p "  Passwort wiederholen: " second || true
    printf '\n'
    if [[ "$first" != "$second" ]]; then
      warn "Die Passwörter stimmen nicht überein. Bitte erneut."
      continue
    fi
    if [[ ${#first} -lt 10 ]]; then
      warn "Das Passwort muss mindestens 10 Zeichen lang sein."
      continue
    fi
    if [[ "$first" == "NitroNode-Admin-2026!" ]]; then
      warn "Das bekannte Entwicklungs-Passwort ist in Produktion nicht erlaubt."
      continue
    fi
    printf -v "$varname" '%s' "$first"
    return 0
  done
}

collect_inputs() {
  local default_domain="${NITRONODE_DOMAIN:-nitronode.de}"
  local default_email="${NITRONODE_ADMIN_EMAIL:-}"
  DOMAIN="$default_domain"
  if [[ "$DRY_RUN" != 1 && "$ASSUME_YES" != 1 && -t 0 ]]; then
    printf '\n'
    printf '  %sKonfiguration%s\n' "$C_BOLD" "$C_RESET"
    muted "Leer lassen übernimmt den Standardwert."
    ask "Domain der Website" "$default_domain" DOMAIN
    [[ -n "$DOMAIN" ]] || DOMAIN="$default_domain"
  fi
  if [[ -z "$default_email" ]]; then
    if [[ "$DOMAIN" == "nitronode.de" || -z "$DOMAIN" ]]; then
      default_email="admin@nitronode.de"
    else
      default_email="admin@${DOMAIN}"
    fi
  fi
  ADMIN_EMAIL="$default_email"
  if [[ "$DRY_RUN" != 1 && "$ASSUME_YES" != 1 && -t 0 ]]; then
    ask "E-Mail-Adresse für Let's Encrypt" "$default_email" ADMIN_EMAIL
    while ! is_valid_email "$ADMIN_EMAIL"; do
      warn "Bitte eine gültige E-Mail-Adresse eingeben."
      ask "E-Mail-Adresse für Let's Encrypt" "$default_email" ADMIN_EMAIL
    done
  fi
  if ! is_valid_email "$ADMIN_EMAIL"; then
    ADMIN_EMAIL="admin@nitronode.de"
  fi
  # Admin-Konto und Passwort werden nicht mehr per Skript angelegt, sondern im
  # Browser-Setup unter /setup. Vorhandene Dev-Zugänge werden nicht übernommen.
  ADMIN_PASSWORD_VALUE=""
  PASSWORD_GENERATED=0
  SESSION_SECRET_VALUE="$(generate_secret)"
}

# ---------------------------------------------------------------------------
# Schritte
# ---------------------------------------------------------------------------
preflight() {
  step "System prüfen"
  if [[ "$DRY_RUN" != 1 && "$(id -u)" != "0" ]]; then
    error_box "Root-Rechte erforderlich" "Bitte mit sudo oder als root starten: sudo bash install.sh" "Oder Trockenlauf: bash install.sh --dry-run"
    exit 1
  fi
  local os_name="unbekannt"
  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    os_name="${PRETTY_NAME:-${ID:-unbekannt}}"
  fi
  info "System: $os_name"
  local arch
  arch="$(uname -m 2>/dev/null || echo unbekannt)"
  case "$arch" in
    armv6l|armv7l|armv8l)
      error_box "32-Bit-ARM wird nicht unterstützt" \
        "Erkannte Architektur: $arch (32-Bit)." \
        "better-sqlite3 benötigt 64-Bit (aarch64)." \
        "Bitte 64-Bit-Raspberry-Pi-OS installieren und install.sh erneut starten."
      exit 1
      ;;
    aarch64|arm64)
      ok "Architektur: $arch (64-Bit-ARM)."
      ;;
  esac
  if [[ -r /etc/os-release ]]; then
    case " ${ID:-} ${ID_LIKE:-} " in
      *debian*|*ubuntu*) ok "Debian/Ubuntu erkannt." ;;
      *)
        warn "Dieses Skript ist für Debian/Ubuntu gedacht. Andere Systeme können abweichen."
        if [[ "$DRY_RUN" != 1 && "$ASSUME_YES" != 1 && -t 0 ]]; then
          local go=""
          ask "Trotzdem fortfahren? (ja/nein)" "nein" go
          [[ "$go" == "ja" || "$go" == "j" ]] || { info "Abgebrochen."; exit 0; }
        fi
        ;;
    esac
  fi
  if command -v systemctl >/dev/null 2>&1 || [[ "$DRY_RUN" == 1 ]]; then
    ok "systemd verfügbar."
  else
    error_box "systemd fehlt" "Ohne systemd kann der Dienst nicht eingerichtet werden."
    exit 1
  fi
  if [[ "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)" == "$INSTALL_DIR" ]]; then
    info "Skript liegt bereits im Installationsordner $INSTALL_DIR."
  fi
}

# Prüft Node.js vor npm ci. Bricht mit klarer Fehlerbox ab, falls Node < 22.
require_node22() {
  local major=0
  if command -v node >/dev/null 2>&1; then
    major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  fi
  if [[ "$major" -ge "$NODE_MAJOR" ]]; then
    return 0
  fi
  local found="nicht installiert"
  if command -v node >/dev/null 2>&1; then
    found="$(node -v)"
  fi
  if [[ "$DRY_RUN" == 1 ]]; then
    warn "Node.js ${found} gefunden – benötigt wird Node.js ≥ ${NODE_MAJOR}. Im echten Lauf wird Node ${NODE_MAJOR} LTS über NodeSource installiert."
    return 0
  fi
  error_box "Node.js ≥ ${NODE_MAJOR} erforderlich" \
    "Gefunden: Node.js ${found}; benötigt wird Node.js ≥ ${NODE_MAJOR}." \
    "better-sqlite3 13 und helmet 9 brauchen Node.js ≥ ${NODE_MAJOR}." \
    "Unter Node 20 droht ein Segmentation fault." \
    "Node ${NODE_MAJOR} LTS installieren (NodeSource):" \
    "curl -fsSL https://deb.nodesource.com/setup_${NODE_MAJOR}.x | sudo -E bash -" \
    "sudo apt-get install -y nodejs" \
    "Danach install.sh erneut starten."
  exit 1
}

ensure_node() {
  step "Node.js ≥ ${NODE_MAJOR} prüfen und bei Bedarf installieren"
  local current_major=0
  if command -v node >/dev/null 2>&1; then
    current_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  fi
  if [[ "$current_major" -ge "$NODE_MAJOR" ]]; then
    ok "Node.js $(node -v) wird verwendet (benötigt: Node.js ≥ ${NODE_MAJOR})."
    return 0
  fi
  local current_label="nicht installiert"
  if command -v node >/dev/null 2>&1; then
    current_label="$(node -v)"
  fi
  info "Node.js ${current_label} ist älter als ${NODE_MAJOR} – Node ${NODE_MAJOR} LTS wird über NodeSource installiert."
  run_cmd "Paketquellen aktualisieren" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update -y'
  run_cmd "Benötigte Werkzeuge installieren (curl, ca-certificates)" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get install -y curl ca-certificates'
  run_cmd "Node.js-Repository (NodeSource ${NODE_MAJOR}.x) einrichten" bash -c "export DEBIAN_FRONTEND=noninteractive; curl -fsSL https://deb.nodesource.com/setup_${NODE_MAJOR}.x -o /tmp/nodesource_setup.sh && bash /tmp/nodesource_setup.sh"
  run_cmd "Node.js ${NODE_MAJOR} LTS installieren" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get install -y nodejs'
  if [[ "$DRY_RUN" != 1 ]]; then
    hash -r
    require_node22
  fi
  ok "Node.js bereit."
}

ensure_requirements() {
  step "Benötigte Werkzeuge installieren (curl, tar, ca-certificates)"
  run_cmd "Pakete prüfen/installieren" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get install -y curl tar ca-certificates'
  ok "Werkzeuge vorhanden."
}

create_user() {
  step "Systembenutzer „$APP_USER“ anlegen"
  if id -u "$APP_USER" >/dev/null 2>&1; then
    ok "Benutzer $APP_USER existiert bereits."
  else
    run_cmd "Benutzer $APP_USER anlegen" useradd --system --home-dir "$INSTALL_DIR" --shell /usr/sbin/nologin "$APP_USER"
  fi
}

copy_files() {
  step "Dateien nach $INSTALL_DIR kopieren"
  local src_dir
  src_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  run_cmd "Installationsordner vorbereiten" mkdir -p "$INSTALL_DIR"
  if [[ "$src_dir" == "$INSTALL_DIR" ]]; then
    ok "Dateien liegen bereits in $INSTALL_DIR."
    return 0
  fi
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "Projektdateien nach $INSTALL_DIR kopieren (ohne node_modules, data, .git, .env)" tar -C "$src_dir" -cf - .
  else
    run_cmd "Projektdateien nach $INSTALL_DIR kopieren (ohne node_modules, data, .git, .env)" bash -c "tar -C '$src_dir' --exclude='./node_modules' --exclude='./data' --exclude='./.git' --exclude='./.env' --exclude='./dist' --exclude='./upload' --exclude='./tests' --exclude='./.github' --exclude='./nitronode-static.zip' --exclude='./backups' --exclude='./.qa' --exclude='./shots' --exclude='*.log' -cf - . | tar -C '$INSTALL_DIR' -xf -"
  fi
  run_cmd "Datenordner anlegen" mkdir -p "$INSTALL_DIR/data"
  ok "Dateien kopiert."
}

write_env() {
  step ".env schreiben (SESSION_SECRET automatisch erzeugt)"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd ".env in $INSTALL_DIR/.env schreiben (chmod 640)" bash -c "printf 'NODE_ENV=production\nPORT=3000\nHOST=127.0.0.1\nDATABASE_PATH=$INSTALL_DIR/data/nitronode.db\nSESSION_SECRET=...\nTRUST_PROXY=1\n' > '$INSTALL_DIR/.env'"
    return 0
  fi
  local env_file="$INSTALL_DIR/.env"
  umask 077
  cat >"$env_file" <<EOF
# Von install.sh erzeugt am $(date -u +%Y-%m-%dT%H:%M:%SZ)
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
DATABASE_PATH=$INSTALL_DIR/data/nitronode.db
SESSION_SECRET=$SESSION_SECRET_VALUE
BCRYPT_ROUNDS=12
TRUST_PROXY=1
UPDATE_SOURCE=$REPO_URL
EOF
  umask 022
  run_cmd "Berechtigungen der .env setzen" bash -c "chown root:$APP_USER '$env_file' && chmod 640 '$env_file'"
  ok ".env geschrieben (640, root:$APP_USER)."
}

install_deps() {
  step "Abhängigkeiten installieren (npm ci --omit=dev)"
  require_node22
  run_cmd "Eigentümer von $INSTALL_DIR setzen" bash -c "chown -R $APP_USER:$APP_USER '$INSTALL_DIR' && chown root:$APP_USER '$INSTALL_DIR/.env' && chmod 640 '$INSTALL_DIR/.env'"
  run_cmd "npm ci --omit=dev" bash -c "cd '$INSTALL_DIR' && runuser -u $APP_USER -- npm ci --omit=dev --no-audit --no-fund"
  ok "Abhängigkeiten installiert."
}

seed_database() {
  step "Datenbank initialisieren (Demo-Daten, npm run seed)"
  run_cmd "Datenbank mit Demo-Inhalten anlegen (Admin-Konto entsteht im Browser-Setup)" bash -c "cd '$INSTALL_DIR' && runuser -u $APP_USER -- env NODE_ENV=production node scripts/seed.js"
  ok "Datenbank bereit – Admin-Konto und Einstellungen werden unter /setup eingerichtet."
}

write_service() {
  step "systemd-Service einrichten"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "systemd-Unit /etc/systemd/system/$SERVICE_NAME.service schreiben" bash -c "cat > /etc/systemd/system/$SERVICE_NAME.service <<'UNIT' ... UNIT"
    run_cmd "systemd-Dienst aktivieren und starten" systemctl enable --now "$SERVICE_NAME"
    return 0
  fi
  local unit="/etc/systemd/system/$SERVICE_NAME.service"
  cat >"$unit" <<EOF
[Unit]
Description=NitroNode Website und Backend
Documentation=$REPO_URL
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$INSTALL_DIR
EnvironmentFile=$INSTALL_DIR/.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF
  run_cmd "systemd-Unit schreiben" chmod 644 "$unit"
  run_cmd "systemd neu laden" systemctl daemon-reload
  run_cmd "Dienst $SERVICE_NAME aktivieren und starten" systemctl enable --now "$SERVICE_NAME"
  ok "systemd-Service läuft."
}

configure_nginx() {
  step "nginx-Reverse-Proxy einrichten"
  run_cmd "nginx und certbot installieren" bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get install -y nginx certbot python3-certbot-nginx'
  local server_name="$DOMAIN"
  [[ -n "$server_name" ]] || server_name="_"
  local conf="/etc/nginx/sites-available/$SERVICE_NAME"
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "nginx-Konfiguration $conf schreiben (Proxy auf 127.0.0.1:3000, server_name $server_name)" bash -c "cat > '$conf' <<'NGINX' ... NGINX"
  else
    cat >"$conf" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $server_name;

    client_max_body_size 5m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 60s;
    }
}
EOF
  fi
  run_cmd "nginx-Konfiguration aktivieren" bash -c "ln -sf '$conf' /etc/nginx/sites-enabled/$SERVICE_NAME && rm -f /etc/nginx/sites-enabled/default"
  run_cmd "nginx-Konfiguration testen" nginx -t
  run_cmd "nginx starten/neu laden" bash -c 'systemctl enable nginx && systemctl reload-or-restart nginx'
  ok "nginx konfiguriert."
}

configure_tls() {
  step "Let's Encrypt (HTTPS) einrichten"
  local tls_domain="$DOMAIN"
  if [[ -z "$tls_domain" || "$tls_domain" == "_" || "$tls_domain" == "localhost" ]]; then
    warn "Keine Domain gesetzt – HTTPS wird übersprungen."
    return 0
  fi
  if [[ "$SKIP_TLS" == 1 ]]; then
    info "HTTPS per --skip-tls übersprungen. Später: certbot --nginx -d $tls_domain"
    return 0
  fi
  if [[ "$DRY_RUN" == 1 ]]; then
    run_cmd "Let's-Encrypt-Zertifikat für $tls_domain anfordern und HTTP auf HTTPS umleiten" certbot --nginx -d "$tls_domain" --non-interactive --agree-tos -m "$ADMIN_EMAIL" --redirect
    return 0
  fi
  if certbot --nginx -d "$tls_domain" --non-interactive --agree-tos -m "$ADMIN_EMAIL" --redirect >>"$LOG_FILE" 2>&1; then
    ok "HTTPS-Zertifikat ausgestellt für $tls_domain."
  else
    warn "Let's Encrypt fehlgeschlagen (DNS zeigt evtl. noch nicht auf diesen Server)."
    warn "Die Seite läuft per HTTP. Später erneut: certbot --nginx -d $tls_domain --redirect"
  fi
}

start_and_check() {
  step "Dienst starten und prüfen"
  if [[ "$DRY_RUN" == 1 ]]; then
    ok "[dry-run] Healthcheck auf http://127.0.0.1:3000/"
    return 0
  fi
  run_cmd "Dienst $SERVICE_NAME neu starten" systemctl restart "$SERVICE_NAME"
  local attempt=0 healthy=0
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS -o /dev/null --max-time 2 http://127.0.0.1:3000/; then healthy=1; break; fi
    sleep 1
  done
  if [[ "$healthy" == 1 ]]; then
    ok "NitroNode antwortet auf http://127.0.0.1:3000/."
  else
    error_box "Dienst antwortet nicht" "Bitte prüfen: journalctl -u $SERVICE_NAME -n 50" "Häufigste Ursache: .env unvollständig oder Port 3000 belegt."
    exit 1
  fi
}

firewall_hint() {
  step "Firewall-Hinweis"
  if [[ "$CONFIGURE_FIREWALL" == 1 && "$DRY_RUN" != 1 ]] && command -v ufw >/dev/null 2>&1; then
    run_cmd "ufw: OpenSSH und Nginx erlauben" bash -c 'ufw allow OpenSSH && ufw allow "Nginx Full"'
    ok "ufw-Regeln gesetzt (ufw selbst wird nicht automatisch aktiviert)."
  else
    warn "Firewall: Falls ufw aktiv ist, nur 22, 80 und 443 erlauben."
    muted "sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full'"
  fi
}

print_summary() {
  local scheme="https"
  local url admin_url
  if [[ "$SKIP_TLS" == 1 || -z "$DOMAIN" || "$DOMAIN" == "_" || "$DOMAIN" == "localhost" ]]; then
    scheme="http"
  fi
  url="${scheme}://${DOMAIN:-<server-ip>}"
  admin_url="$url/admin"
  local setup_url="$url/setup"
  local items=(
    "Setup öffnen: $setup_url"
    "Ablauf: $setup_url im Browser öffnen, Schritte durchgehen, Admin-Konto anlegen – danach unter $admin_url einloggen."
    "Website:  $url"
    "Admin:    $admin_url (nach dem Setup)"
    "Installationsordner: $INSTALL_DIR"
    "Datenbank: $INSTALL_DIR/data/nitronode.db"
    "Konfiguration: $INSTALL_DIR/.env"
    "Dienst: systemctl status $SERVICE_NAME"
    "Logs: journalctl -u $SERVICE_NAME -f"
    "Update: bash $INSTALL_DIR/update.sh"
    "Entfernen: bash $INSTALL_DIR/uninstall.sh"
  )
  if [[ "$DRY_RUN" == 1 ]]; then
    box "Trockenlauf abgeschlossen - nichts wurde verändert" "$C_CYAN" "${items[@]}"
  else
    box "Installation abgeschlossen" "$C_GREEN" "${items[@]}"
  fi
}

usage() {
  cat <<EOF
NitroNode Installer v$INSTALLER_VERSION

Nutzung: sudo bash install.sh [Optionen]

Optionen:
  --dry-run              Trockenlauf: zeigt alle Schritte, verändert nichts
  -y, --yes              Nicht interaktiv (Werte aus Umgebung oder Standard)
  --domain NAME          Domain setzen (sonst NITRONODE_DOMAIN oder Abfrage)
  --admin-email MAIL     E-Mail für Let's Encrypt (das Admin-Konto wird im Browser-Setup angelegt)
  --skip-tls             Kein Let's-Encrypt-Zertifikat anfordern
  --configure-firewall   ufw-Regeln für OpenSSH und Nginx setzen (wenn ufw vorhanden)
  --no-color             Farben und Animationen ausschalten
  -h, --help             Diese Hilfe
EOF
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      -y|--yes) ASSUME_YES=1 ;;
      --skip-tls) SKIP_TLS=1 ;;
      --configure-firewall) CONFIGURE_FIREWALL=1 ;;
      --domain) DOMAIN="${2:-}"; export NITRONODE_DOMAIN="$DOMAIN"; shift ;;
      --admin-email) ADMIN_EMAIL="${2:-}"; export NITRONODE_ADMIN_EMAIL="$ADMIN_EMAIL"; shift ;;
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
  banner
  if [[ "$DRY_RUN" == 1 ]]; then
    info "Trockenlauf aktiv: Es werden keine Änderungen am System vorgenommen."
    [[ "$USE_COLOR" == 1 ]] || muted "Einfacher Textmodus (kein TTY oder NO_COLOR gesetzt)."
  fi
  collect_inputs
  preflight
  ensure_node
  ensure_requirements
  create_user
  copy_files
  write_env
  install_deps
  seed_database
  write_service
  configure_nginx
  configure_tls
  start_and_check
  firewall_hint
  printf '\n'
  hr
  printf '  %sMade By Vxlancity · github.com/Vxlancity%s\n' "$C_MUTED" "$C_RESET"
  hr
  print_summary
}

main "$@"
