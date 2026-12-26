# NitroNode – fertiger Server-Ordner

Dieser Ordner enthält die komplette NitroNode-Website mit Server-Teil:
Setup-Assistent, Login und Kundenkonto, Adminbereich, Statusseite, Meldungen,
Kontaktformular und den Updater. Er ist für einen Server mit **Node.js 22**
gedacht. Datenbank, `.env` und `node_modules` kommen erst auf dem Server dazu.

## Inhalt

- `server.js`, `src/`, `views/`, `public/` – die komplette App
- `package.json`, `package-lock.json` – Abhängigkeiten (Installation mit `npm ci`)
- `.env.example` – Vorlage für die Konfiguration
- `install.sh` – Installer für Debian/Ubuntu (Node 22, systemd, nginx, Let's Encrypt)
- `update.sh`, `uninstall.sh` – Update- und Deinstallationsskript für SSH
- `scripts/`, `deploy/` – Migrationen, Seed, FTP-Upload, Pterodactyl-Egg
- `README.md` – vollständige Dokumentation
- `LICENSE.md` – **NitroNode Lizenz** (Copyright 2026 Vxlancity)

Nicht enthalten: `node_modules/`, `data/` (Datenbank und Backups), `.env`,
`.git/`, `dist/`, `nitronode-static.zip`, `.github/` und die Tests.

## So geht's

1. Diesen Ordner herunterladen (im Repository unter `upload/`; z. B. das
   Repository als ZIP herunterladen und den Ordner `upload` daraus entnehmen).
2. Den **Inhalt** des Ordners auf den Server in den Zielordner kopieren
   (z. B. `/opt/nitronode` oder einen eigenen Webspace-Ordner).
3. Entweder:
   - auf Debian/Ubuntu mit root: `sudo bash install.sh` ausführen und den
     Anweisungen folgen (richtet Node 22, `.env`, Abhängigkeiten, Datenbank,
     systemd, nginx und Let's Encrypt ein), **oder**
   - selbst starten: `.env.example` nach `.env` kopieren und in `.env` ein
     sicheres `SESSION_SECRET` setzen (z. B. `openssl rand -hex 48`), dann
     `npm ci && npm start` ausführen. Für Produktion zusätzlich `NODE_ENV=production`
     setzen.
4. `https://<domain>/setup` im Browser öffnen und das Setup abschließen
   (Admin-Konto anlegen). Danach unter `https://<domain>/login` anmelden; der
   Adminbereich liegt unter `https://<domain>/admin`.

## Updater

Adminbereich → **Updates** funktioniert auch ohne `.git`: Der Updater
vergibt die Version aus `package.json`, prüft das neueste GitHub-Release,
lädt das Release-Archiv `nitronode-<version>.tar.gz`, prüft die SHA-256-Prüfsumme
(und optional die Ed25519-Signatur), sichert Datenbank und App-Dateien, ersetzt
die App-Dateien und behält `data/`, `.env` und `node_modules/`. Ein Git-Checkout
ist nicht nötig.

## Lizenz

Es gilt die **NitroNode Lizenz** in `LICENSE.md` (Copyright 2026 Vxlancity).
Das sichtbare Wasserzeichen **„Made By Vxlancity“** mit Link auf
https://github.com/Vxlancity muss sichtbar bleiben und darf nicht entfernt
werden. Das gilt auch für diesen heruntergeladenen Ordner.
