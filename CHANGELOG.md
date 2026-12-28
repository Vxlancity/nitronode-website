# Changelog

Alle wichtigen Änderungen an NitroNode. Die Version steht zentral in `package.json`.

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
