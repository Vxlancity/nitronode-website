#!/usr/bin/env bash
#
# NitroNode Deinstallations-Skript (für die SSH-Installation in /opt/nitronode)
#
# Standard: Dienst stoppen/entfernen, nginx-Konfiguration entfernen.
#           Installationsordner und Datenbank bleiben erhalten.
# --purge:   Zusätzlich Installationsordner (inkl. Datenbank), Systembenutzer
#            und Let's-Encrypt-Zertifikat entfernen.
#
# Nutzung:
#   sudo bash uninstall.sh              (Dienst und nginx entfernen, Daten bleiben)
#   sudo bash uninstall.sh --purge      (alles entfernen, fragt nach)
#   bash uninstall.sh --dry-run         (Trockenlauf)
#
# Lizenz: LICENSE.md · Made By Vxlancity · github.com/Vxlancity

set -Eeuo pipefail

APP_USER="nitronode"
INSTALL_DIR="${NITRONODE_INSTALL_DIR:-/opt/nitronode}"
SERVICE_NAME="${NITRONODE_SERVICE_NAME:-nitronode}"

DRY_RUN=0
PURGE=0
ASSUME_YES=0
PLAIN=0
USE_COLOR=1
CURRENT_STEP=0
TOTAL_STEPS=6

C_RESET="" C_BOLD="" C_BLUE="" C_CYAN="" C_WHITE="" C_MUTED="" C_GREEN="" C_RED="" C_YELLOW=""
SYM_OK="[ok]" SYM_WARN="[!]" SYM_ARROW="->"

setup_style() {
  if [[ "${NO_COLOR:-}" != "" ]] || [[ "${TERM:-dumb}" == "dumb" ]] || [[ ! -t 1 ]]; then PLAIN=1; fi
  [[ "$PLAIN" == 1 ]] && return
  C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'
  C_GREEN=$'\033[32m'; C_RED=$'\033[31m'; C_YELLOW=$'\033[33m'
  SYM_OK="✔" SYM_WARN="▲" SYM_ARROW="▸"
  if [[ "${COLORTERM:-}" == "truecolor" || "${COLORTERM:-}" == "24bit" ]]; then
    C_BLUE=$'\033[38;2;67;140;255m'; C_CYAN=$'\033[38;2;53;224;220m'; C_WHITE=$'\033[38;2;245;248;255m'; C_MUTED=$'\033[38;2;145;160;184m'
  else
    C_BLUE=$'\033[38;5;69m'; C_CYAN=$'\033[38;5;80m'; C_WHITE=$'\033[38;5;231m'; C_MUTED=$'\033[38;5;109m'
  fi
}

info() { printf '  %s%s%s %s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$*"; }
ok() { printf '  %s%s%s %s\n' "$C_GREEN" "$SYM_OK" "$C_RESET" "$*"; }
warn() { printf '  %s%s%s %s\n' "$C_YELLOW" "$SYM_WARN" "$C_RESET" "$*"; }

step() {
  CURRENT_STEP=$((CURRENT_STEP + 1))
  printf '\n  %s%s%s %s[%d/%d]%s %s%s%s\n' "$C_BLUE" "$SYM_ARROW" "$C_RESET" "$C_MUTED" "$CURRENT_STEP" "$TOTAL_STEPS" "$C_RESET" "$C_BOLD" "$1" "$C_RESET"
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

run_cmd() {
  local label="$1"; shift
  if [[ "$DRY_RUN" == 1 ]]; then
    printf '  %s[dry-run]%s %s\n' "$C_CYAN" "$C_RESET" "$label"
    return 0
  fi
  if "$@" >/dev/null 2>&1; then
    ok "$label"
  else
    warn "$label (übersprungen oder fehlgeschlagen)"
  fi
}

on_error() {
  local line="$1"
  [[ "$DRY_RUN" == 1 ]] && exit 1
  error_box "Fehler beim Deinstallieren" "Abbruch in Zeile $line." "Bitte Dienst und Dateien manuell prüfen."
  exit 1
}

banner() {
  printf '\n'
  if [[ "$PLAIN" == 1 ]]; then
    printf '  +--------------------------------------------------------------+\n'
    printf '  |  N I T R O N O D E  ·  Deinstallation                          |\n'
    printf '  +--------------------------------------------------------------+\n'
  else
    printf '  %sNITRONODE · Deinstallation%s\n' "$C_CYAN" "$C_RESET"
    printf '  %sMade By Vxlancity · github.com/Vxlancity%s\n' "$C_MUTED" "$C_RESET"
  fi
}

confirm_purge() {
  [[ "$PURGE" == 1 ]] || return 0
  [[ "$ASSUME_YES" == 1 || ! -t 0 ]] && return 0
  local answer=""
  read -r -p "  Wirklich ALLES entfernen (Dienst, nginx, $INSTALL_DIR inkl. Datenbank, Benutzer)? (ja/nein): " answer || true
  if [[ "$answer" != "ja" && "$answer" != "j" ]]; then info "Abgebrochen."; exit 0; fi
}

preflight() {
  step "System prüfen"
  if [[ "$DRY_RUN" != 1 && "$(id -u)" != "0" ]]; then
    error_box "Root-Rechte erforderlich" "Bitte mit sudo starten: sudo bash uninstall.sh" "Oder Trockenlauf: bash uninstall.sh --dry-run"
    exit 1
  fi
  ok "Bereit."
  confirm_purge
}

remove_service() {
  step "systemd-Dienst entfernen"
  run_cmd "Dienst stoppen und deaktivieren" systemctl disable --now "$SERVICE_NAME"
  run_cmd "Unit-Datei /etc/systemd/system/$SERVICE_NAME.service entfernen" rm -f "/etc/systemd/system/$SERVICE_NAME.service"
  run_cmd "systemd neu laden" systemctl daemon-reload
}

remove_nginx() {
  step "nginx-Konfiguration entfernen"
  run_cmd "nginx-Konfiguration deaktivieren" bash -c "rm -f /etc/nginx/sites-enabled/$SERVICE_NAME /etc/nginx/sites-available/$SERVICE_NAME"
  if [[ "$DRY_RUN" != 1 ]] && command -v nginx >/dev/null 2>&1; then
    if nginx -t >/dev/null 2>&1; then
      run_cmd "nginx neu laden" systemctl reload nginx
    else
      warn "nginx-Konfiguration ist nicht gültig – bitte manuell prüfen."
    fi
  else
    run_cmd "nginx neu laden" systemctl reload nginx
  fi
}

remove_cert() {
  step "Let's-Encrypt-Zertifikat entfernen"
  if [[ "$PURGE" != 1 ]]; then
    info "Zertifikat bleibt erhalten (nur mit --purge entfernen)."
    return 0
  fi
  local domain=""
  if [[ -f "/etc/nginx/sites-available/$SERVICE_NAME" ]]; then
    domain="$(grep -E '^\s*server_name\s+' "/etc/nginx/sites-available/$SERVICE_NAME" 2>/dev/null | head -n 1 | awk '{print $2}' | tr -d ';' || true)"
  fi
  if [[ -n "$domain" && "$domain" != "_" ]] && command -v certbot >/dev/null 2>&1; then
    run_cmd "Zertifikat für $domain löschen" certbot delete --cert-name "$domain" --non-interactive
  else
    info "Kein Zertifikat gefunden oder certbot nicht installiert."
  fi
}

remove_files() {
  step "Dateien und Benutzer entfernen"
  if [[ "$PURGE" != 1 ]]; then
    warn "Installationsordner $INSTALL_DIR bleibt mit Datenbank erhalten."
    info "Zum vollständigen Entfernen: sudo bash uninstall.sh --purge"
    return 0
  fi
  run_cmd "Installationsordner $INSTALL_DIR entfernen" rm -rf "$INSTALL_DIR"
  run_cmd "Systembenutzer $APP_USER entfernen" userdel "$APP_USER"
}

print_summary() {
  local items=("Dienst $SERVICE_NAME entfernt." "nginx-Konfiguration entfernt.")
  if [[ "$PURGE" == 1 ]]; then
    items+=("Installationsordner und Benutzer entfernt.")
  else
    items+=("Daten bleiben erhalten: $INSTALL_DIR")
    items+=("Alle Schritte inkl. Daten: sudo bash uninstall.sh --purge")
  fi
  if [[ "$DRY_RUN" == 1 ]]; then
    box "Trockenlauf abgeschlossen - nichts wurde verändert" "$C_CYAN" "${items[@]}"
  else
    box "Deinstallation abgeschlossen" "$C_GREEN" "${items[@]}"
  fi
}

usage() {
  cat <<EOF
NitroNode Deinstallations-Skript

Nutzung: sudo bash uninstall.sh [Optionen]

Optionen:
  --purge        Auch Installationsordner, Datenbank, Benutzer und Zertifikat entfernen
  -y, --yes      Rückfragen überspringen
  --dry-run      Trockenlauf: zeigt alle Schritte, verändert nichts
  --no-color     Farben ausschalten
  -h, --help     Diese Hilfe
EOF
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      --purge) PURGE=1 ;;
      -y|--yes) ASSUME_YES=1 ;;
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
  trap 'on_error "$LINENO"' ERR
  banner
  if [[ "$DRY_RUN" == 1 ]]; then info "Trockenlauf aktiv: Es werden keine Änderungen vorgenommen."; fi
  preflight
  remove_service
  remove_nginx
  remove_cert
  remove_files
  step "Zusammenfassung"
  print_summary
  printf '  Made By Vxlancity · github.com/Vxlancity\n\n'
}

main "$@"
