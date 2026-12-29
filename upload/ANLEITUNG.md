# NitroNode – vollständige Server-App (echte Website)

Dieser Ordner enthält die komplette, echte NitroNode-Website mit Server-Teil:
Setup-Assistent, Login und Kundenkonto, Adminbereich, Statusseite, Meldungen,
Kontaktformular und den Updater. Das ist der Haupt-Download für die richtige
Seite zum Nutzen – mit eigenen Inhalten aus der Datenbank. Er ist für einen
Server mit **Node.js 22** gedacht. Datenbank, `.env` und `node_modules` kommen
erst auf dem Server dazu.

> **Abgrenzung zum statischen Export:** `npm run export` erzeugt aus der
> Datenbank (bzw. `site-content.json`) die öffentlichen Seiten als statischen
> Export (`dist/` und `nitronode-static.zip`) für reine Webhoster ohne Node.js.
> Dieser statische Export zeigt die echten öffentlichen Inhalte, hat aber
> **kein Setup, kein Login, kein Konto, keinen Adminbereich, kein
> Kontaktformular und keinen Updater** – diese Funktionen laufen nur in dieser
> Server-App.

## Inhalt

- `server.js`, `src/`, `views/`, `public/` – die komplette App
- `site-content.json` – öffentlicher Inhaltssnapshot für den statischen Export (ohne Nutzerkonten, Sitzungen und Kontaktnachrichten)
- `package.json`, `package-lock.json` – Abhängigkeiten (Installation mit `npm ci`)
- `.env.example` – Vorlage für die Konfiguration
- `install.sh` – Installer für Debian/Ubuntu (Node 22, systemd, nginx, Let's Encrypt)
- `update.sh`, `uninstall.sh` – Update- und Deinstallationsskript für SSH
- `scripts/`, `deploy/` – Migrationen, Seed, Inhaltsexport, statischer Export, FTP-Upload, Pterodactyl-Egg
- `README.md` – vollständige Dokumentation
- `LICENSE.md` – **NitroNode Lizenz** (Copyright 2026 Vxlancity)

Nicht enthalten: `node_modules/`, `data/` (Datenbank und Backups), `.env`,
`.git/`, `dist/`, `nitronode-static.zip`, `.github/` und die Tests.

## So geht's

1. Dieses Server-Paket herunterladen und entpacken: im GitHub-Release
   `nitronode-<version>.tar.gz` (enthält den Ordner `nitronode-<version>/`)
   oder im Repository den Ordner `upload/` (z. B. *Code → Download ZIP*).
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
   (Admin-Konto und Website-Inhalte anlegen). Danach unter `https://<domain>/login`
   anmelden; der Adminbereich liegt unter `https://<domain>/admin`.
5. Optional: Inhalte unter **Adminbereich → Einstellungen / Status** pflegen und
   danach mit `npm run content:export` den Snapshot `site-content.json`
   aktualisieren, wenn die öffentlichen Seiten ohne Datenbank gebaut werden
   sollen (z. B. auf GitHub Pages).
6. Optional: **FeatherPanel-Anbindung** unter **Adminbereich → Einstellungen →
   FeatherPanel-Anbindung** (oder im Setup-Schritt „Website“) mit FeatherPanel-
   Adresse und API-Key einrichten. Dann legt jede Registrierung automatisch ein
   FeatherPanel-Konto mit einem zufälligen Passwort an, das der Nutzer genau
   einmal auf `/konto` sieht. Ohne API-Key bleibt die Registrierung wie bisher.
   Der Key wird nie öffentlich angezeigt und nicht in den statischen Export
   übernommen.
7. Optional: **E-Mail-Versand und E-Mail-Bestätigung** unter **Adminbereich →
   Einstellungen → E-Mail & Bestätigung** einrichten: SMTP-Host, Port,
   Verschlüsselung (STARTTLS oder SSL/TLS), Benutzername, Passwort,
   Absenderadresse und Absendername. Mit „Testmail senden“ den Versand an eine
   eigene Adresse prüfen. Der Schalter „E-Mail-Bestätigung bei Registrierung“
   ist standardmäßig aus; eingeschaltet erhält jede neue Registrierung einen
   6-stelligen Code per Mail (15 Minuten gültig, höchstens 5 Versuche) und das
   Konto wird erst nach der Eingabe unter `/register/bestaetigen` aktiv. Mit
   FeatherPanel entsteht das Panel-Konto erst nach der Bestätigung. Ohne
   vollständige SMTP-Daten lässt sich der Schalter nicht einschalten; das
   SMTP-Passwort wird nie angezeigt, nie geloggt und nicht exportiert.

## Updater

Adminbereich → **Updates** funktioniert auch ohne `.git`: Der Updater
liest die Version aus `package.json`, prüft das neueste GitHub-Release,
lädt das Release-Archiv `nitronode-<version>.tar.gz`, prüft die SHA-256-Prüfsumme
(und optional die Ed25519-Signatur), sichert Datenbank und App-Dateien, ersetzt
die App-Dateien und behält `data/`, `.env` und `node_modules/`. Ein Git-Checkout
ist nicht nötig.

## Lizenz

Es gilt die **NitroNode Lizenz** in `LICENSE.md` (Copyright 2026 Vxlancity).
Das sichtbare Wasserzeichen **„Made By Vxlancity“** mit Link auf
https://github.com/Vxlancity muss sichtbar bleiben und darf nicht entfernt
werden. Das gilt auch für diesen heruntergeladenen Ordner.
