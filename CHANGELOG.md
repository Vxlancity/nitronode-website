# Changelog

Alle wichtigen Änderungen an NitroNode. Die Version steht zentral in `package.json`.

## [1.2.0] – 2026-12-28

### Neu

- **Statischer Export ist die echte öffentliche Website:** `npm run export` erzeugt `dist/` und `nitronode-static.zip` aus den echten Inhalten der eingerichteten Datenbank bzw. dem versionierten Inhaltssnapshot `site-content.json` – mit echten Einstellungen, Farben, Team, Statusdiensten, Meldungen und Rechtstexten. Der Demo-Hinweisbalken entfällt auf den exportierten Seiten.
- **Inhaltssnapshot `site-content.json`:** `npm run content:export` schreibt den öffentlichen Inhalt (Einstellungen, Team, Statusdienste, veröffentlichte Meldungen) aus der lokalen Datenbank in `site-content.json` – nur öffentliche Einstellungen, ohne interne Merker (z. B. `update_last_check`), Nutzerkonten, Sitzungen oder Kontaktnachrichten. Ohne lokale Datenbank (CI, GitHub Pages, Netlify, Cloudflare, Vercel) nutzt der Export diesen Snapshot; GitHub Pages zeigt damit ebenfalls die echten Inhalte.
- **Keine Demo-Exporte mehr:** Fehlt eine eingerichtete Datenbank und ein Snapshot, bricht der Export mit klarer Meldung ab. Eine nicht eingerichtete Datenbank wird nicht exportiert.
- **Klare Paket-Aufteilung im Release:**
  - `nitronode-1.2.0.tar.gz` – vollständige Server-App (echte Website + Setup, Login, Konto, Adminbereich, Kontaktformular, Updater) inklusive `ANLEITUNG.md`; Haupt-Download und Update-Archiv für den Admin-Updater.
  - `nitronode-static-1.2.0.zip` – echte öffentliche Website als statischer Export für Netlify, Cloudflare Pages, Vercel, FTP/Webspace (ohne Server-Funktionen).
  - `checksums.txt` – SHA-256-Prüfsummen.
- **Server-Funktionen klar gekennzeichnet:** Die statische Seite `login/index.html` und die Kontaktseite erklären ohne Demo-Wortlaut, dass Anmeldung, Registrierung, Konto, Adminbereich, Setup und Kontaktformular nur auf dem NitroNode-Server laufen; die statische Kontaktseite verweist direkt per E-Mail. Im statischen Export zeigt der Header nur „Anmelden“ statt „Konto erstellen“.
- **Trennung der Pakete dokumentiert:** README und `ANLEITUNG.md` beschreiben jetzt klar, welche Datei wofür gedacht ist: Server-App = vollständige Seite zum Nutzen, statisches ZIP = öffentliche Website für reine Webhoster.

### Behoben

- **Statisches ZIP war die Demo-Seite:** Der Export erzwang bisher immer den Demo-Hinweisbalken („Demo-Vorschau … Die Inhalte sind Beispieldaten“) und nutzte ohne lokale Datenbank Demo-Daten. Das Release-Asset `nitronode-static.zip` wirkte dadurch wie eine Demo statt wie die eigene Website. Jetzt exportiert der Build ausschließlich echte, eingerichtete Inhalte; GitHub Pages und andere Git-Builds nutzen den echten Inhaltssnapshot.
- **Download-Auswahl im Release:** Das Update-/Server-Archiv heißt weiter `nitronode-<version>.tar.gz` (damit der Admin-Updater ab 1.0.0/1.1.0 weiter funktioniert) und ist als Haupt-Download beschrieben; das statische Paket heißt im Release `nitronode-static-1.2.0.zip`.
- **`upload/` neu gebaut:** enthält jetzt `site-content.json` und `scripts/export-content.js`; `npm run export` aktualisiert zuerst den Inhaltssnapshot, dann `upload/`, dann `dist/` und das ZIP.

### Tests und Dokumentation

- 55 Tests, darunter neue Prüfungen für den Inhaltssnapshot (echte Inhalte, keine sensiblen Daten), den Inhaltsexport aus der Datenbank, den Export ohne Datenbank aus dem Snapshot und die Ablehnung von Demo-Quellen.
- README, `ANLEITUNG.md` und Changelog auf Version 1.2.0 und die echte statische Website aktualisiert.
- Release `v1.1.0` als Vorabversion markiert, weil dessen statisches ZIP noch den Demo-Export enthält.

## [1.1.0] – 2026-12-28

### Neu

- **Ein Export-Befehl für alles:** `npm run export` baut zuerst den Server-Ordner `upload/` neu und danach den statischen Export `dist/` samt `nitronode-static.zip`. Website, Upload-Ordner und ZIP bleiben dadurch immer auf demselben Stand.
- **Statisches Paket als Release-Asset:** `nitronode-static.zip` (24 Dateien) liegt direkt am GitHub-Release zum Herunterladen bereit, z. B. für Netlify, Cloudflare Pages, Vercel oder FTP-Webspace.
- **Update-Archiv für den Admin-Updater:** `nitronode-1.1.0.tar.gz` und `checksums.txt` (SHA-256) liegen ebenfalls am Release. Installationen mit Version 1.0.0 finden das Update unter `/admin/updates`.

### Behoben

- **404-Seite auf Unterseiten:** Unter Pfaden wie `/foo/bar` oder `/nitronode-website/foo/bar` luden CSS, JS, Schriften und Favicon mit 404, und die Links zeigten auf den falschen Ordner. Die 404-Seite ermittelt jetzt die echte Website-Wurzel und lädt ihre Dateien relativ dazu; der passende CSP-Hash wird beim Export automatisch in `dist/_headers` eingetragen.
- **Favicon-Typ:** Der MIME-Typ des Favicons kommt jetzt aus dem gespeicherten Bildformat (PNG, JPEG, WebP, SVG) statt immer `image/png`.
- **Team-Avatare in Admin und Setup:** Mitglieder ohne Avatar lösten in `/admin/einstellungen` und im Setup-Schritt „Inhalte“ 404-Aufrufe auf `/media/team/…` aus. Ohne Avatar werden jetzt die Initialen angezeigt; `hasAvatar` bleibt auch nach einem Validierungsfehler erhalten.
- **`upload/package.json`:** Die Server-Kopie verwies mit `build:upload` auf ein fehlendes Skript und mit `test` auf fehlende Tests. Die Server-Kopie enthält jetzt nur noch Befehle, deren Dateien vorhanden sind; `npm run export` funktioniert auch dort.
- **Installation und Update:** `install.sh` und `update.sh` schließen `upload/`, `tests/`, `.github/` und `nitronode-static.zip` beim Kopieren ins Serververzeichnis aus.

### Tests und Dokumentation

- 52 Tests, darunter neue Prüfungen für die 404-Wurzelfindung, CSP-Hash, Anker, JPEG-Favicon, Avatar-Anzeige, Skripte im Upload-Ordner und Synchronität zwischen `upload/` und Build-Skript.
- README um Export-, 404- und Upload-Verhalten ergänzt.

## [1.0.0] – 2026-12-26

- Erstes Release: Setup-Assistent, Demo-Vorschau, Adminbereich, Statusseite, Kontaktformular, Kundenkonto und Admin-Updater.
- Release-Assets: `nitronode-1.0.0.tar.gz` und `checksums.txt`.
