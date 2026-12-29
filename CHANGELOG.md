# Changelog

Alle wichtigen Änderungen an NitroNode. Die Version steht zentral in `package.json`.

## [1.5.0] – 2026-12-29

### Neu

- **SMTP-Mailversand im Adminbereich:** Unter **Admin → Einstellungen → E-Mail & Bestätigung** stellen Administratoren SMTP-Host, Port, Verschlüsselung (STARTTLS oder SSL/TLS), Benutzername, Passwort, Absenderadresse und Absendername ein. Der Mailversand nutzt ausschließlich Node-Bordmittel (`net`, `tls`) mit eigener schlanker SMTP-Implementierung (EHLO, STARTTLS, implizites TLS, AUTH PLAIN/LOGIN, MAIL/RCPT/DATA/QUIT, 15-Sekunden-Zeitlimit, Zertifikatsprüfung aktiv) – keine neue Abhängigkeit.
- **SMTP-Passwort wie der FeatherPanel-Key:** Das Passwort wird nur in der lokalen SQLite-Datenbank gespeichert, im Adminformular nie angezeigt (leer lassen behält es, Checkbox entfernt es zusammen mit dem Benutzernamen) und erscheint nie in Gäste-Seiten, Protokollen, Fehlermeldungen, Sitzungen, `site-content.json`, `dist/` oder `nitronode-static.zip`. Auch die übrigen SMTP- und Absenderdaten bleiben aus Snapshot und statischem Export heraus.
- **Testmail-Funktion:** „Testmail senden“ an eine eingegebene Adresse nutzt die gespeicherten SMTP-Daten und meldet verständlich Erfolg oder Fehler (z. B. Anmeldung fehlgeschlagen, Empfänger abgelehnt, Server nicht erreichbar). Nur Administratoren; Moderatoren und Gäste erhalten `403`.
- **Optionale E-Mail-Bestätigung bei Registrierung:** Der Schalter ist standardmäßig aus; Registrierungen laufen dann wie bisher ohne Mail. Eingeschaltet sendet NitroNode nach der Registrierung einen 6-stelligen Code per E-Mail an die angegebene Adresse. Das Konto bleibt bis zur Code-Eingabe unter `/register/bestaetigen` unbestätigt; der Code ist 15 Minuten gültig, an die E-Mail-Adresse gebunden, höchstens 5-mal falsch eingebbar und wird nur als HMAC-SHA256-Hash gespeichert. „Neuen Code anfordern“ (`/register/bestaetigen/neu`) erzeugt einen neuen Code und antwortet generisch; unbestätigte Konten werden bei der Anmeldung abgewiesen und auf die Bestätigungsseite verwiesen.
- **FeatherPanel sauber integriert:** Bei eingeschalteter E-Mail-Bestätigung entsteht das lokale Konto zunächst unbestätigt; ein FeatherPanel-Konto wird erst nach erfolgreicher Code-Bestätigung angelegt. Schlägt die Panel-Anlage bei der Bestätigung fehl, wird das lokale unbestätigte Konto entfernt und die verständliche Panel-Fehlermeldung mit Vxlancity-Hinweis angezeigt; das Einmal-Passwort bleibt auf `/konto` genau einmal sichtbar. Ohne Bestätigung bleibt der bisherige Ablauf mit Panel-Anlage direkt bei der Registrierung erhalten.
- **Schutz vor hängenden Konten und Aussperren:** Lässt sich der Schalter ohne vollständige SMTP-Daten nicht einschalten (Admin-Speichern antwortet `422`); ist die Bestätigung in der Datenbank eingeschaltet, aber SMTP fehlt, zeigt das Admin-Dashboard und das Registrierungsformular eine klare Warnung, und `POST /register` legt mit `503` kein Konto an. Scheitert der Mailversand, wird das eben angelegte lokale Konto sofort gelöscht (`502`, kein FeatherPanel-Aufruf, keine Sitzung, kein Protokolleintrag). Beim Ausschalten der Bestätigung werden alle unbestätigten Konten freigeschaltet und offene Codes entfernt.
- **Datenbankschema 4:** `users` erhält `email_verified_at`; bestehende Konten bekommen bei der Migration automatisch `created_at` als Bestätigungszeitpunkt, offene unbestätigte Konten bleiben `NULL`. Neue Tabelle `email_verifications` (per Fremdschlüssel mit `ON DELETE CASCADE` an `users` gebunden, Index auf `user_id`).
- **Release-Assets:** `nitronode-1.5.0.tar.gz` (vollständige Server-App), `nitronode-static-1.5.0.zip` (echte öffentliche Website) und `checksums.txt`.

### Sicherheit

- SMTP-Passwort und Zugangsdaten liegen ausschließlich in der lokalen SQLite-Datenbank; das Passwort wird nie im Klartext an Gäste oder ins Protokoll gegeben und in keiner Ansicht, Fehlermeldung oder Exportdatei ausgegeben. Der SMTP-Client bricht bei STARTTLS-Zwang ab, bevor Zugangsdaten gesendet werden, wenn der Server kein STARTTLS anbietet, und prüft TLS-Zertifikate (`rejectUnauthorized: true`).
- Bestätigungscodes werden nur als HMAC-SHA256 (`SESSION_SECRET` + E-Mail + Code) gespeichert; Fehlermeldungen und Weiterleitungen enthalten niemals den Code oder das Passwort. Zusätzliche Rate-Limits für Code-Prüfung/Neuanforderung (20 pro 15 Minuten) und Testmail (10 pro 15 Minuten). Unbestätigte Konten erhalten keine Sitzung und keinen FeatherPanel-Zugang.

### Tests und Dokumentation

- Neue Testdatei `tests/email.test.js` (10 Tests): E-Mail-Validierung und Passwort-Handling, SMTP-Client gegen lokale Mock-Server (AUTH PLAIN/LOGIN, echtes TLS mit Testzertifikat, STARTTLS-Zwang ohne Zugangsdaten-Leak, Auth-/Empfänger-/Verbindungsfehler), Admin-Einstellungen inklusive Testmail, Passwort nie im HTML/Protokoll/Snapshot/Export, Moderator-Sperre; Bestätigung aus/an; kompletter Bestätigungsablauf mit Fehlern, Ablauf, 5-Versuche-Limit, neuem Code und E-Mail-Bindung; SMTP fehlt; Versandfehler mit Aufräumen und Freischalten beim Ausschalten; FeatherPanel-Fehler bei der Bestätigung; Datenbankmigration.
- Setup-, Updater-, Static-Export- und Upload-Tests angepasst (Schema-Version 4, keine SMTP-/Mail-Einstellungen im Snapshot oder statischen Export, `src/mailer.js` und `src/email-verification.js` im Upload-Ordner). Insgesamt 71 Tests in acht Dateien.
- README, Changelog, ANLEITUNG im Upload-Ordner und Version auf 1.5.0 aktualisiert.

## [1.4.0] – 2026-12-29

### Neu

- **FeatherPanel-Anbindung im Adminbereich und Setup:** Unter **Admin → Einstellungen → FeatherPanel-Anbindung** (optional auch im Setup-Schritt „Website“) werden die FeatherPanel-Adresse und ein FeatherPanel-API-Key gespeichert. Der Key wird im Formular nie angezeigt: leer lassen behält ihn, eine Checkbox entfernt ihn. Eine Statusanzeige meldet „FeatherPanel ist eingerichtet“ oder deutlich „FeatherPanel-Anbindung fehlt“; dasselbe Warndashboard erscheint auf der Admin-Übersicht, solange die Anbindung fehlt. Die Einstellungen werden nur im Adminbereich (Rolle Administrator) bearbeitet.
- **Automatische FeatherPanel-Konten bei der Registrierung:** Ist die Anbindung eingerichtet, legt jede Registrierung zusätzlich einen Benutzer im FeatherPanel über die Admin-API an (`PUT /api/admin/users`, `Authorization: Bearer <API-Key>`, 10-Sekunden-Zeitlimit). Der Benutzername wird aus Name/E-Mail erzeugt (`name_xxxx`), das Passwort ist ein zufälliges, 20 Zeichen langes Passwort mit Groß-/Kleinbuchstaben, Ziffern und Sonderzeichen. Das lokale NitroNode-Konto behält das selbst gewählte Passwort.
- **Einmal-Passwort und Hinweis auf Vxlancity:** Nach der Registrierung zeigt `/konto` das FeatherPanel-Passwort genau einmal an („nur einmal sichtbar“) mit der Bitte, es sofort zu kopieren oder zu speichern. Beim ersten Anzeigen wird es aus der Sitzung gelöscht, nicht in der Datenbank gespeichert und erscheint weder im Protokoll noch in Admin-Ansichten. Wer es vergisst, kann es nicht wiederherstellen lassen und wird überall auf den Entwickler **Vxlancity** (GitHub: https://github.com/Vxlancity) und die Support-Adresse verwiesen; der Hinweis bleibt dauerhaft im Konto sichtbar.
- **Fehlerfälle ohne halben Account:** Falscher Key (401), fehlende Berechtigung (403), nicht erreichbares Panel/Zeitüberschreitung, vergebener Benutzername oder bereits vorhandene E-Mail im Panel (409) sowie Panel-Fehler (5xx) werden abgefangen. Der Nutzer sieht eine verständliche Meldung, dass kein Konto angelegt wurde, und den Hinweis auf Vxlancity; das lokale Konto wird sofort wieder gelöscht, es entsteht keine Sitzung. Ohne API-Key funktioniert die Registrierung unverändert.
- **Datenbankschema 3:** `users` erhält `panel_username`, `panel_user_id`, `panel_user_uuid` und `panel_created_at` (Verknüpfung zum FeatherPanel-Konto, ohne Passwort). Bestehende Datenbanken bekommen die Spalten automatisch per Migration.
- **Release-Assets:** `nitronode-1.4.0.tar.gz` (vollständige Server-App), `nitronode-static-1.4.0.zip` (echte öffentliche Website) und `checksums.txt`.

### Sicherheit

- FeatherPanel-Adresse und API-Key liegen ausschließlich in der lokalen SQLite-Datenbank (`settings`). Sie werden nie an Gäste oder öffentliche Seiten ausgeliefert, nie im Protokoll gespeichert und nicht in `site-content.json`, `dist/` oder `nitronode-static.zip` exportiert; der Inhaltssnapshot enthält keine FeatherPanel-Einstellungen. Der Key wird im Adminformular nicht zurückgegeben und kann nur von Administratoren gesetzt, ersetzt oder entfernt werden. Das Einmalpasswort wird nur bis zur ersten Anzeige in der serverseitigen Sitzung gehalten.

### Tests und Dokumentation

- Neue Testdatei `tests/featherpanel.test.js` (5 Tests): Validierung von Adresse/Key, Zufallspasswort und Benutzername; Admin-Einstellungen (Key speichern, nie im HTML/Protokoll/Snapshot/Export, behalten/entfernen); Registrierung gegen ein gemocktes FeatherPanel (Bearer-Key, Anfrageformat, Kontoverknüpfung, Einmal-Passwort genau einmal und danach aus Sitzung/Datenbank verschwunden, auch für Admins nicht sichtbar, dauerhafter Vxlancity-Hinweis); Registrierung ohne Key; Fehlerfälle (401, 403, 409 Benutzername/E-Mail, 500, Panel nicht erreichbar) ohne halbes Konto und ohne Sitzung.
- Setup-, Statischer-Export-, Updater- und Upload-Tests angepasst (Setup-Felder für die optionale Anbindung inklusive Key-Prüfung in Zusammenfassung/Abschluss, kein FeatherPanel-Key im statischen Export oder Snapshot, Schema-Version 3, `src/featherpanel.js` im Upload-Ordner). Insgesamt 61 Tests in sieben Dateien.
- README, Changelog und Version auf 1.4.0 aktualisiert.

## [1.3.0] – 2026-12-28

### Neu

- **Nutzerverwaltung im Adminbereich vollständig:** Administratoren legen unter `/admin/nutzer/neu` neue Konten an (Name, E-Mail-Adresse, Rolle, Passwort) und bearbeiten bestehende Konten unter `/admin/nutzer/:id/bearbeiten` (Name, E-Mail-Adresse, Rolle, optional neues Passwort). Mit E-Mail-Eindeutigkeit, Passwortregeln, Verbot des Entwicklungs-Passworts, Schutz der eigenen Rolle und des letzten aktiven Admins; ein Passwort-Reset beendet die Sitzungen des Kontos. Protokolleinträge `admin.user.create` und `admin.user.update`; Moderatoren erhalten auf allen Nutzer-Routen `403`.
- **Lizenz auf der Website verlinkt:** Die Fußzeile der öffentlichen Seiten und die Fehlerseiten zeigen **„Lizenz“** mit Link auf `/LICENSE.md`. Die Server-Route liefert `LICENSE.md` als `text/markdown`, der statische Export verlinkt relativ auf die mitgelieferte `LICENSE.md`.
- **Wasserzeichen im Setup-Assistenten:** Auch die Setup-Seiten zeigen **„Made By Vxlancity“** mit Link auf https://github.com/Vxlancity.
- **README mit Screenshots:** Echte Aufnahmen unter `docs/screenshots/` (Startseite Desktop und Mobil, Team, Status, Anmeldung, Admin-Übersicht, Nutzerverwaltung, Nutzer anlegen), eingebettet in die README. In `upload/README.md` zeigen die Bildlinks auf die Dateien im GitHub-Repository.
- **Release-Assets:** `nitronode-1.3.0.tar.gz` (vollständige Server-App), `nitronode-static-1.3.0.zip` (echte öffentliche Website) und `checksums.txt`.

### Tests und Dokumentation

- Neue Tests für Nutzer anlegen und bearbeiten (Login mit neuem Konto, Validierung, doppelte E-Mail, Passwort-Reset mit Sitzungsende, Schutzregeln, Moderator `403`, CSRF-Pflicht), Lizenzlink in App und statischem Export, Wasserzeichen auf Setup-Seiten und Screenshot-Links im Upload-README.
- README, Changelog und Version auf 1.3.0 aktualisiert.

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
