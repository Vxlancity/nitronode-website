> **Hinweis zu diesem Ordner:** Dies ist die vollständige Server-Kopie (echte NitroNode-App mit Website, Setup, Login, Konto, Adminbereich und Updater) aus `upload/`.
> Repository-Befehle wie `npm test` oder `npm run build:upload` sowie
> `.github/` und `tests/` stehen nur in der vollständigen Projektablage zur
> Verfügung. Für den Server reichen `npm ci`, `npm start`, `npm run seed`,
> `npm run migrate`, `npm run content:export`, `npm run export`, `install.sh`, `update.sh` und
> `uninstall.sh`. Der statische Export (`dist/`, `nitronode-static.zip`) enthält nur die öffentlichen Seiten ohne Server-Funktionen.

# NitroNode – Website & Backend

```text
 ███╗   ██╗██╗████████╗██████╗  ██████╗ ███╗   ██╗ ██████╗ ██████╗ ███████╗
 ████╗  ██║██║╚══██╔══╝██╔══██╗██╔═══██╗████╗  ██║██╔═══██╗██╔══██╗██╔════╝
 ██╔██╗ ██║██║   ██║   ██████╔╝██║   ██║██╔██╗ ██║██║   ██║██║  ██║█████╗
 ██║╚██╗██║██║   ██║   ██╔══██╗██║   ██║██║╚██╗██║██║   ██║██║  ██║██╔══╝
 ██║ ╚████║██║   ██║   ██║  ██║╚██████╔╝██║ ╚████║╚██████╔╝██████╔╝███████╗
 ╚═╝  ╚═══╝╚═╝   ╚═╝   ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝ ╚═════╝ ╚═════╝ ╚══════╝
```

**Website, Kundenkonto und Admin-Center für NitroNode (nitronode.de)** – eine vollständige Node.js-Anwendung mit eigenständigem Design, Browser-Setup-Assistent, Demo-Vorschau (nur solange das Setup nicht abgeschlossen ist), echten Nutzerkonten, Administrationsbereich, pflegbarer Statusseite, Kontaktformular, Update-Verwaltung und den Rechtstexten. Die öffentlichen Seiten werden zusätzlich als **echte statische Website** über **GitHub Pages** veröffentlicht und lassen sich als reiner Datei-Export auch auf **Netlify, Cloudflare Pages, Vercel, klassischem Webspace (FTP/SFTP) und anderen Upload-Hostern** veröffentlichen – mit den echten Inhalten aus Datenbank bzw. Inhaltssnapshot, ohne Demo-Hinweis.

[![Deploy GitHub Pages](https://github.com/Vxlancity/nitronode-website/actions/workflows/pages.yml/badge.svg)](https://github.com/Vxlancity/nitronode-website/actions/workflows/pages.yml)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2022-438cff)](package.json)
[![Lizenz: proprietär](https://img.shields.io/badge/Lizenz-propriet%C3%A4r%20%C2%B7%20Vxlancity-35e0dc)](LICENSE.md)

- **Repository:** https://github.com/Vxlancity/nitronode-website
- **Statische Website (GitHub Pages):** https://vxlancity.github.io/nitronode-website/ – echte öffentliche Seiten aus `site-content.json`
- **Sprache:** Deutsch · **Stand:** 29.12.2026 · **Version:** 1.5.0 (zentral in `package.json`; Änderungen in `CHANGELOG.md`)
- **Betreiber laut Impressum:** Jason Hattel, Bachstraße 10, 96123 Litzendorf, Deutschland
- **Projekt-Inhaber:** Vxlancity · **Lizenz:** proprietär, siehe [LICENSE.md](LICENSE.md)

> **Hinweis:** Auf nitronode.de selbst wurde nichts umgestellt. Statisches Hosting (GitHub Pages, Netlify, Cloudflare Pages, Vercel, FTP-Webspace) und der Node-Server sind getrennte Betriebsarten: Ein statischer Host liefert die echte öffentliche Website mit den Inhalten aus Datenbank bzw. `site-content.json` aus – ohne Setup, Login, Konto, Adminbereich, Datenbank und Kontaktformular. Die vollständige App mit allen Funktionen läuft auf einem eigenen Server oder in Pterodactyl (`nitronode-<version>.tar.gz`, Haupt-Download).

---

## Ansichten

Alle öffentlichen Seiten nutzen das gleiche Designsystem: dunkler Hintergrund (`#060914`), Panels (`#0c1425`), Blau (`#438cff`) und Cyan (`#35e0dc`) als Akzente, helle Schrift (`#f5f8ff`), gedämpfte Nebentexte (`#91a0b8`), lokale Schriften (Archivo, JetBrains Mono) und dezente Animationen. Die Live-Ansicht der öffentlichen Seiten gibt es unter https://vxlancity.github.io/nitronode-website/.

| Ansicht | Pfad | Beschreibung |
| --- | --- | --- |
| **Startseite** | `/` | Hero mit Claim und Handlungsaufforderungen, animierte Live-Konsole mit den ersten Statusdiensten und dem Gesamtstatus aus der Datenbank, Feature-Karten, Über-uns-Bereich, Statistiken und Kontakt-CTA |
| **Team** | `/team` | Vorstellung des Teams aus der Datenbank bzw. dem Inhaltssnapshot (Jason, Nico, Jonas, Blockheater, redberry) mit Rollen, optionalen Avataren und eigenen SVG-Illustrationen |
| **Partner** | `/partner` | Partnerschaftsmodelle, Ablauf und Vorteile, CTA zum Kontaktformular |
| **Status** | `/status` | Gesamtstatus, Statusdienste nach Kategorie, offene und kürzlich behobene Meldungen (Wartung/Vorfall) – alles im Adminbereich pflegbar |
| **Kontakt** | `/kontakt` | Kontaktdaten, zentrale Kontaktstelle und Kontaktformular mit Honeypot (speichert im Admin-Postfach, kein SMTP-Versand); im statischen Export mit `mailto:`-Hinweis statt Formular |
| **Impressum** | `/impressum` | Anbieter, zentrale Kontaktstelle, Verantwortung nach § 18 Abs. 2 MStV, Hinweise |
| **Datenschutz** | `/datenschutz` | Datenschutzerklärung, an die Website, Konten und Sitzungen angepasst |
| **Anmeldung / Registrierung** | `/login`, `/register` | Echte Konten mit bcrypt-Hashes und serverseitigen Sitzungen; optionaler 6-stelliger Bestätigungscode per E-Mail (Schalter im Adminbereich, Standard aus); bei eingerichteter FeatherPanel-Anbindung wird automatisch ein Panel-Konto mit einmaligem Passwort angelegt (bei eingeschalteter Bestätigung erst nach der Code-Eingabe); im statischen Export reine Info-Seiten ohne Formular |
| **E-Mail-Bestätigung** | `/register/bestaetigen` | Eingabe von E-Mail-Adresse und 6-stelligem Code (15 Minuten gültig, adressgebunden, höchstens 5 Versuche) sowie „Neuen Code anfordern“; erscheint nur bei eingeschalteter E-Mail-Bestätigung |
| **Mein Konto** | `/konto` | Kontodaten, Rolle, aktive Sitzungen, Passwort ändern (beendet andere Sitzungen), Abmelden; FeatherPanel-Einmalpasswort (genau einmal sichtbar) und dauerhafter Hinweis bei vergessenem Panel-Passwort (Entwickler Vxlancity) |
| **Adminbereich** | `/admin` | Dunkles Seitenleisten-Layout mit Übersicht, Nutzern, Statusdiensten, Meldungen, Nachrichten, Einstellungen (inklusive FeatherPanel-Adresse/API-Key sowie SMTP-Mailversand, Testmail und E-Mail-Bestätigung), Protokoll und Updates |
| **Setup-Assistent** | `/setup` | Nur solange nicht eingerichtet: Willkommen, Systemprüfung, Datenbank, Admin-Konto, Website (optional inklusive FeatherPanel-Anbindung), Inhalte, Abschluss; danach gesperrt |

### Screenshots

| Startseite (Desktop) | Startseite (Mobil) |
| --- | --- |
| ![Startseite Desktop](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/start-desktop.png) | ![Startseite Mobil](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/start-mobil.png) |

| Team | Status |
| --- | --- |
| ![Team](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/team.png) | ![Status](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/status.png) |

| Anmeldung | Admin: Nutzerverwaltung |
| --- | --- |
| ![Anmeldung](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/login.png) | ![Admin Nutzerverwaltung](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/admin-nutzer.png) |

| Admin: Übersicht | Admin: Nutzer anlegen |
| --- | --- |
| ![Admin Übersicht](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/admin-uebersicht.png) | ![Admin Nutzer anlegen](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/admin-nutzer-neu.png) |

Die Screenshots zeigen die echte App mit den echten Inhalten (Desktop 1440 × 900, Mobil 390 × 844); die Admin-Ansichten sind mit dem lokalen Admin-Konto aufgenommen. Die Bilder liegen unter [`docs/screenshots/`](https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/).

Auf jeder Seite steht in der Fußzeile das sichtbare Wasserzeichen **„Made By Vxlancity“** mit Link auf https://github.com/Vxlancity (öffnet in neuem Tab) – auch auf den Setup-Seiten und Fehlerseiten. Die öffentliche Fußzeile und die Fehlerseiten verlinken zusätzlich **„Lizenz“** auf `/LICENSE.md` (im statischen Export auf die mitgelieferte `LICENSE.md`). In den Installations- und Update-Skripten erscheint **„Made By Vxlancity · github.com/Vxlancity“** im Header und in der Zusammenfassung.

---

## Funktionen

- **Öffentliche Website** mit Startseite, Team, Partner, Status, Kontakt, Impressum und Datenschutz; vollständig responsiv, ohne externe Schriften, Skripte, Tracker oder Karten.
- **Statusseite & Meldungen:** Statusdienste (online, Wartung, gestört, offline) und Meldungen (Wartung/Vorfall) mit Entwurf/Veröffentlicht/Behoben, sofort wirksam auf `/status`.
- **Konten:** Registrierung (offen/geschlossen im Admin steuerbar), optionale E-Mail-Bestätigung mit 6-stelligem Code (Admin-Schalter, Standard aus), Anmeldung, Kontoübersicht, Passwortwechsel mit Sitzungsende für andere Geräte, serverseitiger Logout.
- **FeatherPanel-Anbindung:** Optionaler FeatherPanel-API-Key (Admin → Einstellungen → FeatherPanel-Anbindung oder Setup-Schritt Website). Mit gesetztem Key legt jede Registrierung automatisch einen FeatherPanel-Benutzer über die Admin-API an (PUT `/api/admin/users`, Bearer-Key) und erzeugt ein zufälliges, starkes Passwort. Das Passwort wird dem Nutzer auf `/konto` genau einmal angezeigt und danach aus der Sitzung gelöscht; es wird nicht gespeichert und ist auch für Admins nicht wiederherstellbar. Wer es vergisst, wendet sich an den Entwickler Vxlancity. Ohne Key funktioniert die Registrierung wie bisher; Dashboard und Einstellungen warnen dann sichtbar, dass die FeatherPanel-Anbindung fehlt.
- **E-Mail-Versand und E-Mail-Bestätigung:** Im Adminbereich unter **Einstellungen → E-Mail & Bestätigung** lassen sich SMTP-Host, Port, Verschlüsselung (STARTTLS oder SSL/TLS), Benutzername, Passwort, Absenderadresse und Absendername einstellen und mit „Testmail senden“ prüfen. Der Schalter „E-Mail-Bestätigung bei Registrierung“ ist standardmäßig aus; eingeschaltet erhält jede neue Registrierung einen 6-stelligen Code per Mail (15 Minuten gültig, an die E-Mail-Adresse gebunden, höchstens 5 Fehlversuche). Das Konto ist erst nach der Code-Eingabe aktiv; mit FeatherPanel entsteht das Panel-Konto erst nach der Bestätigung. Ohne vollständige SMTP-Daten lässt sich der Schalter nicht einschalten, und bei fehlendem Versand entsteht kein hängendes Konto.
- **Rollen:** `user` (Mitglied), `moderator` (Moderator) und `admin` (Administrator) mit klarer Rechteprüfung auf jeder Route – auch bei direkten POST-Aufrufen.
- **Adminbereich:** Übersicht, Nutzerverwaltung (Nutzer anlegen, Nutzer bearbeiten mit Name/E-Mail/Rolle/optionalem Passwort-Reset, Suche, Filter, Rollen, Sperren/Entsperren, Löschen), Statusdienste, Meldungen, Kontaktpostfach (erledigt/offen/löschen), Einstellungen (Website, Farben, Logo, Team, Rechtstexte, Hinweisbalken, Support-Adresse, Registrierung, FeatherPanel-Adresse und API-Key, SMTP-Mailversand mit Testmail, E-Mail-Bestätigung), Protokoll (letzte 200 Einträge), Updates.
- **Kontaktformular:** speichert Anfragen in der SQLite-Datenbank und zeigt sie im Admin-Postfach. Zu Kontaktanfragen wird **keine E-Mail-Benachrichtigung** versendet; der optionale SMTP-Versand wird nur für die E-Mail-Bestätigung bei der Registrierung und für Testmails genutzt.
- **Admin-Updater „Updates“:** zeigt die installierte Version, prüft eine konfigurierbare Update-Quelle (Standard: dieses GitHub-Repository), zeigt die Änderungen und installiert ein Update mit Datenbank-Backup, Prüfsummen-/Signaturprüfung, Migrationen, Neustart und Protokolleintrag (Details unten).
- **Drei Installationswege:** Server-Installation per `upload/` bzw. Tar-Archiv und `install.sh` (interaktives SSH-Skript mit FeatherPanel-artiger Terminal-Oberfläche), Pterodactyl-Egg ohne SSH-Zugriff (Container-Betrieb, kein eigenes Dockerfile) und statisches Upload-Paket (ZIP bzw. `dist/`) für Netlify, Cloudflare Pages, Vercel, FTP oder ZIP-Hosting.
- **Statischer Export (echte öffentliche Website)** für GitHub Pages, Netlify, Cloudflare Pages, Vercel und klassischen Webspace: echte Einstellungen, Farben, Team, Statusdienste, Meldungen und Rechtstexte aus der eingerichteten Datenbank bzw. dem versionierten Inhaltssnapshot `site-content.json`; mit relativen Links, 404-Seite (funktioniert auch auf verschachtelten Pfaden), ohne Demo-Hinweis, ohne Formulare, ohne Server-Code, ohne Setup und ohne Zugangsdaten; zusätzlich als `nitronode-static.zip` (Release-Asset `nitronode-static-1.5.0.zip`) für Drag-and-Drop- und ZIP-Uploads.
- **Sicherheit:** CSRF-Schutz, sichere Header (CSP, HSTS, X-Frame-Options …), Rate-Limits, Brute-Force-Sperre, strikte Produktionsprüfungen.

---

## Technik

| Bereich | Verwendet |
| --- | --- |
| Laufzeit | Node.js 22 LTS (`engines.node: 22.x`, `.nvmrc` mit `22`; mit Node 22 und 24 getestet), npm |
| Web | Express 5, EJS-Templates (serverseitig gerendert) |
| Datenbank | SQLite über `better-sqlite3`, eigener Session-Store in derselben Datenbank, Schema-Version & Migrationen |
| Sicherheit | `helmet`, `express-session`, `express-rate-limit`, `bcryptjs`, CSRF-Token pro Sitzung |
| Sonstiges | `compression`, `dotenv` |
| Tests | `node:test` (Test-Runner von Node), `supertest` |
| Schriften | Archivo und JetBrains Mono lokal unter `public/fonts/` (SIL Open Font License), keine externen Anfragen |
| Icons/Illustrationen | eigene SVGs und CSS, keine Icon-Bibliothek, keine externen Requests |
| Deployment | systemd + nginx + Let's Encrypt (SSH) oder Pterodactyl-Egg für die vollständige App; GitHub Pages, Netlify, Cloudflare Pages, Vercel oder FTP-Webspace für die statische öffentliche Website |

### Voraussetzungen

- **Lokal:** Node.js ≥ 22 und npm
- **Produktion (SSH):** Debian/Ubuntu-Server mit root-Zugang, systemd, Domain mit DNS-Eintrag auf den Server, offene Ports 22/80/443
- **Pterodactyl:** Panel mit Wings, ein Server mit Node.js-22-Image (`ghcr.io/parkervcp/yolks:nodejs_22`)
- **Raspberry Pi / ARM64:** 64-Bit-Raspberry-Pi-OS (aarch64) und Node.js ≥ 22 nötig; 32-Bit-Systeme (armv7l) werden von `better-sqlite3` nicht unterstützt
- **GitHub Pages:** nichts weiter – der Workflow `.github/workflows/pages.yml` baut und veröffentlicht automatisch
- **Netlify, Cloudflare Pages, Vercel & klassischer Webspace:** Node.js 22 und npm für den lokalen Build (`npm run export`); kein Server, keine Datenbank nötig. Konfigurationen `netlify.toml`, `wrangler.toml`, `vercel.json`, `.nvmrc` und `scripts/deploy-ftp.sh` liegen im Repo, siehe Abschnitt „Statisches Hosting – Übersicht“

---

## Schnellstart lokal

```bash
npm install
cp .env.example .env    # optional, aber empfohlen
npm run seed
npm start
```

Danach läuft die Seite unter `http://localhost:3000`. Beim ersten Start ist noch nichts eingerichtet:

- `/` leitet auf **`http://localhost:3000/setup`** um (Setup-Assistent).
- Die öffentlichen Seiten (`/team`, `/status`, `/partner`, `/kontakt`, `/impressum`, `/datenschutz`) sind als **Demo-Vorschau** mit dem Hinweisbalken „Demo-Vorschau – noch nicht eingerichtet“ sichtbar; die Inhalte stammen aus dem Demo-Datensatz in der Datenbank.
- Der Assistent führt in sieben Schritten durch Systemprüfung, Datenbank, Admin-Konto, Website (Name, Beschreibung, Logo/Favicon, Farben, Kontakt, GitHub), Inhalte (Team, Statusdienste, Hinweisbalken, Impressum-/Datenschutz-Angaben) und Abschluss. Danach ist `/setup` gesperrt und alles ist unter `/admin/einstellungen` bzw. `/admin/status` änderbar.

- `npm run dev` startet mit `node --watch`.
- `npm run seed` legt `data/nitronode.db` mit Demo-Daten an (Einstellungen, Team, Statusdienste) – **kein Admin-Konto**; das entsteht im Browser-Setup.
- `npm run migrate` prüft/aktualisiert das Datenbankschema (`settings.schema_version`, aktuell 4, inklusive `services.url`, Tabelle `team_members`, FeatherPanel-Verknüpfung in `users` (`panel_username`, `panel_user_id`, `panel_user_uuid`, `panel_created_at`) sowie E-Mail-Bestätigung (`users.email_verified_at`, Tabelle `email_verifications`)) und ist auch Teil des Updaters.
- `npm run content:export` schreibt den öffentlichen Website-Inhalt (nur öffentliche Einstellungen, Team, Statusdienste und veröffentlichte Meldungen – ohne interne Merker, Nutzerkonten, Sitzungen oder Kontaktnachrichten) aus der eingerichteten lokalen Datenbank `data/nitronode.db` in den versionierten Snapshot `site-content.json`.
- `npm run export` aktualisiert zuerst `site-content.json` (wie `npm run content:export`), erzeugt dann den Server-Ordner `upload/` neu (wie `npm run build:upload`) und baut danach den statischen Export nach `dist/` samt `nitronode-static.zip` (Projektwurzel, gitignored). Als Datenquelle dient die eingerichtete lokale Datenbank (`data/nitronode.db` bzw. `DATABASE_PATH`), sonst der Snapshot `site-content.json`. Demo-Daten werden nie exportiert: Fehlt eine eingerichtete Quelle, bricht der Export mit klarer Meldung ab. So bleiben Website, Server-Ordner und ZIP immer auf demselben Stand.
- Fortsetzen: Der Setup-Fortschritt liegt in der Sitzung. `/setup` bietet den zuletzt erreichten Schritt an, solange das Setup nicht abgeschlossen ist.

### FeatherPanel-Anbindung

NitroNode kann bei jeder Registrierung automatisch einen Benutzer im FeatherPanel anlegen. Dafür gibt es zwei Felder: **FeatherPanel-Adresse** (z. B. `https://panel.nitronode.de`) und **FeatherPanel-API-Key**. Beide stehen im Adminbereich unter **Einstellungen → FeatherPanel-Anbindung** und optional im Setup-Assistenten im Schritt **Website**. Der API-Key wird aus dem FeatherPanel kopiert (Account → API keys, privater Key); er braucht die Berechtigung `admin.users.create`.

Ist zusätzlich die **E-Mail-Bestätigung** eingeschaltet, wird das FeatherPanel-Konto erst nach der Bestätigung des 6-stelligen Codes angelegt (siehe Abschnitt „E-Mail-Versand und E-Mail-Bestätigung“).

**Ablauf bei der Registrierung (ohne E-Mail-Bestätigung):**

1. NitroNode prüft die Eingaben und legt das lokale Konto mit dem selbst gewählten Passwort an.
2. Ist die Anbindung eingerichtet, ruft NitroNode die FeatherPanel-Admin-API auf: `PUT {FeatherPanel-Adresse}/api/admin/users` mit `Authorization: Bearer <API-Key>` und einem automatisch erzeugten Benutzernamen (`name_xxxx`) sowie einem zufälligen, 20 Zeichen langen Passwort (Groß-/Kleinbuchstaben, Ziffern, Sonderzeichen).
3. Nach der Registrierung zeigt `/konto` das FeatherPanel-Passwort **genau einmal** an – mit dem deutlichen Hinweis, es sofort zu kopieren oder zu speichern. Beim ersten Anzeigen wird es aus der Sitzung gelöscht; es wird nicht in der Datenbank gespeichert und erscheint weder im Protokoll noch in Admin-Ansichten. Danach ist es nicht mehr abrufbar, auch nicht für Administratoren.
4. Im Konto bleibt dauerhaft ein Hinweis: Wer das FeatherPanel-Passwort vergisst, kann es nicht wiederherstellen lassen und meldet sich beim Entwickler **Vxlancity** (GitHub: https://github.com/Vxlancity) oder über die Support-Adresse.

**Mit eingeschalteter E-Mail-Bestätigung:** Zuerst entsteht nur das lokale, unbestätigte Konto (`email_verified_at = NULL`) und der Bestätigungscode wird per Mail verschickt – ohne FeatherPanel-Aufruf und ohne Sitzung. Erst eine korrekte Code-Eingabe legt das FeatherPanel-Konto über `PUT /api/admin/users` an, verknüpft es, loggt ein und zeigt das Einmal-Passwort auf `/konto`. Schlägt die Panel-Anlage bei der Bestätigung fehl, wird das lokale unbestätigte Konto entfernt; der Nutzer sieht die verständliche Fehlermeldung mit Vxlancity-Hinweis und kann es erneut versuchen.

**Ohne API-Key:** Die Registrierung funktioniert wie bisher nur mit NitroNode-Konto. Das Admin-Dashboard und die Einstellungen zeigen dann den klaren Hinweis „FeatherPanel-Anbindung fehlt“; Moderatoren sehen den Hinweis ohne Link auf die Einstellungen.

**Fehlerfälle:** Falscher oder zu schwacher API-Key (401), fehlende Berechtigung (403), nicht erreichbares Panel, Zeitüberschreitung (10 Sekunden), bereits vorhandene E-Mail-Adresse oder vergebener Benutzername im Panel (409) sowie Panel-Fehler (5xx) werden abgefangen. Der Nutzer sieht eine verständliche deutsche Meldung mit dem Hinweis, dass kein Konto angelegt wurde, und die Bitte, sich an den Entwickler Vxlancity zu wenden. Das lokale Konto wird dabei sofort wieder gelöscht (auch bei einem Panel-Fehler während der E-Mail-Bestätigung); eine Anmeldung oder Sitzung entsteht nicht. Schlägt nur das Speichern der Verknüpfung fehl, wird zusätzlich das eben angelegte Panel-Konto best-effort über `DELETE /api/admin/users/{uuid}` entfernt.

**Sicherheit:** Adresse und API-Key liegen nur in der lokalen SQLite-Datenbank (`settings.featherpanel_url`, `settings.featherpanel_api_key`). Der Key wird im Adminformular nie angezeigt (leer lassen = behalten, Checkbox = entfernen), nie im Protokoll gespeichert und nie an Gäste, öffentliche Seiten, den Inhaltssnapshot `site-content.json` oder den statischen Export ausgeliefert. Gespeichert werden nur Panel-Benutzername, Panel-Benutzer-ID, UUID und Zeitpunkt der Verknüpfung (`users.panel_*`) – nicht das Panel-Passwort. Die Anbindung nutzt die **FeatherPanel-Admin-API** (`PUT /api/admin/users`); die Pterodactyl-kompatible Route `/api/application/users` (Plugin `PterodactylPanelApi`) wird nicht verwendet.

### E-Mail-Versand und E-Mail-Bestätigung

Admins richten den Mailversand unter **Admin → Einstellungen → E-Mail & Bestätigung** ein (Rolle `admin`; Moderatoren und Gäste erhalten `403`). Dort stehen **SMTP-Host**, **Port** (STARTTLS meist `587`, SSL/TLS meist `465`), **Verschlüsselung** (`STARTTLS` oder `SSL/TLS`), **SMTP-Benutzername** (optional), **SMTP-Passwort** (optional, nur mit Benutzername), **Absenderadresse**, **Absendername** (optional, sonst Seitenname) sowie der Schalter **„E-Mail-Bestätigung bei Registrierung“** (Standard: aus). Der Versand nutzt eine eigene schlanke SMTP-Implementierung mit den Node-Bordmitteln `net` und `tls` – ohne neue Abhängigkeit. Es werden ausschließlich STARTTLS und implizites TLS/SSL unterstützt; die Zertifikatsprüfung ist aktiv und es gibt kein unverschlüsseltes `none` in der Oberfläche.

**Passwort wie der FeatherPanel-Key:** Das SMTP-Passwort wird nur in der lokalen SQLite-Datenbank gespeichert, im Adminformular nie angezeigt (leer lassen behält es, Checkbox entfernt es – der Benutzername muss dann ebenfalls geleert werden), nie geloggt und nicht in Gäste-Seiten, Fehlermeldungen, Sitzungen, `site-content.json`, `dist/` oder `nitronode-static.zip` übernommen. Auch die übrigen SMTP- und Absenderdaten bleiben aus Snapshot und statischem Export heraus.

**Testmail:** Das Feld „Testmail senden“ im Abschnitt E-Mail & Bestätigung sendet eine Testmail mit den gespeicherten SMTP-Daten an die eingegebene Adresse und meldet verständlich Erfolg oder Fehler (z. B. „Die Anmeldung am Mailserver ist fehlgeschlagen“, „Der Empfänger wurde abgelehnt“, „Der Mailserver ist nicht erreichbar“); die Einstellungen vorher speichern. Testmails sind auf 10 pro 15 Minuten begrenzt.

**Ablauf der E-Mail-Bestätigung (Schalter an):**

1. Das Registrierungsformular weist auf die Bestätigung hin. Nach dem Absenden legt NitroNode das lokale Konto unbestätigt an (`email_verified_at = NULL`), erzeugt einen zufälligen 6-stelligen Code und sendet ihn per Mail. Es entstehen noch keine Sitzung und – mit FeatherPanel – noch kein Panel-Konto.
2. Der Nutzer gibt unter `/register/bestaetigen` E-Mail-Adresse und Code ein. Der Code ist **15 Minuten** gültig, an die E-Mail-Adresse gebunden und höchstens **5-mal** falsch eingebbar; danach ist ein neuer Code nötig. Gespeichert wird nur ein HMAC-SHA256-Hash mit `SESSION_SECRET`, nie der Code im Klartext.
3. „Neuen Code anfordern“ (`POST /register/bestaetigen/neu`) erzeugt einen neuen Code und antwortet generisch („Falls für diese Adresse ein unbestätigtes Konto existiert …“), damit keine Konten aufgezählt werden können. Fehlversuche und Neuanforderungen sind auf 20 pro 15 Minuten begrenzt.
4. Nach korrektem Code wird das Konto bestätigt, offene Codes werden gelöscht, eine Sitzung wird angelegt und – falls eingerichtet – das FeatherPanel-Konto erstellt. Das Einmal-Passwort erscheint danach genau einmal auf `/konto`. Unbestätigte Konten werden bei der Anmeldung mit `403` abgewiesen und auf die Bestätigungsseite verwiesen.

**Schalter aus (Standard):** Registrierungen laufen wie bisher ohne Mail; Konten gelten sofort als bestätigt, unbestätigte Konten werden bei der Anmeldung automatisch freigeschaltet. Beim Ausschalten im Adminbereich werden alle offenen unbestätigten Konten freigeschaltet und offene Codes entfernt, damit niemand ausgesperrt bleibt. Ein unbestätigtes Konto mit vorhandenem Code kann auch nach dem Ausschalten noch über `/register/bestaetigen` bestätigt werden.

**Wenn SMTP fehlt oder der Versand scheitert:** Der Schalter lässt sich nur mit vollständigen SMTP-Daten einschalten (sonst `422` mit Feldmeldung und Hinweis). Ist die Bestätigung trotzdem eingeschaltet und SMTP fehlt (z. B. nach manuellen Datenbankänderungen), zeigen Admin-Dashboard und Einstellungen einen Warnhinweis, `/register` zeigt eine klare Meldung statt des Formulars und `POST /register` antwortet mit `503`, ohne ein Konto anzulegen. Scheitert der Versand, wird das eben angelegte lokale Konto sofort wieder gelöscht (`502`, keine Sitzung, kein FeatherPanel-Aufruf, kein Protokolleintrag). Schlägt nur das Anfordern eines neuen Codes fehl, bleibt der bisherige Code bestehen.

### Admin-Konto im Setup

Das erste Admin-Konto wird im Schritt **Admin-Konto** des Assistenten angelegt (Name, E-Mail, Passwort mit Stärkeanzeige und Bestätigung, mindestens 10 Zeichen, Entwicklungs-Passwort verboten). Vorhandene Entwicklungs-Zugänge oder per Umgebung angelegte Konten werden dabei nicht übernommen. Nach dem Abschluss meldest du dich unter `/login` an; der Adminbereich liegt unter `/admin`.

**Altweg/Reset per Umgebung (nur bei Bedarf):** `SEED_ADMIN=1` zusammen mit `ADMIN_EMAIL` und `ADMIN_PASSWORD` legt den Admin per Skript an bzw. setzt ihn zurück (`RESET_ADMIN_PASSWORD=1 SEED_ADMIN=1 npm run seed`, beendet alle Sitzungen und setzt `setup_complete=1`). In Produktion (`NODE_ENV=production`) gilt das bekannte Entwicklungs-Passwort `NitroNode-Admin-2026!` nicht; ein zu schwaches `SESSION_SECRET` verhindert den Start.

---

## Download-Pakete im GitHub-Release

Jedes Release enthält zwei Pakete mit klar getrennten Aufgaben:

| Datei | Inhalt | Wofür |
| --- | --- | --- |
| **`nitronode-1.5.0.tar.gz`** | Vollständige NitroNode-App für Node.js 22: echte Website, Setup-Assistent, Login, Kundenkonto, Adminbereich, Statusseite, Meldungen, Kontaktformular, Updater; enthält `ANLEITUNG.md`, `LICENSE.md`, `README.md`, `install.sh`, `update.sh`, `.env.example` | **Haupt-Download – die richtige Seite zum Nutzen.** Auf einem eigenen Server (SSH oder Pterodactyl) entpacken und installieren. Dient zugleich als Update-Archiv für `/admin/updates`. |
| **`nitronode-static-1.5.0.zip`** | Echte öffentliche Website als statischer Export: Startseite, Team, Partner, Status, Kontakt, Impressum, Datenschutz, Login-Hinweis, 404-Seite, CSS/JS/Schriften, `LICENSE.md` | Für **reine Webhoster ohne Node.js** (Netlify, Cloudflare Pages, Vercel, FTP/Webspace): Inhalt in den Webroot entpacken. Enthält keine Anmeldung, kein Konto, keinen Adminbereich, kein Setup, kein Kontaktformular und keinen Updater – diese Funktionen laufen nur in der Server-App. |
| **`checksums.txt`** | SHA-256-Prüfsummen der Archive | Integrität prüfen; der Admin-Updater liest die Prüfsumme für `nitronode-1.5.0.tar.gz` daraus. |

---

## Fertiger Server-Ordner (`upload/`)

Für einen schnellen Upload ohne Git-Kenntnisse liegt im Repository der fertige Ordner [`upload/`](upload/) – dieselbe vollständige Server-App wie im Release-Archiv `nitronode-<version>.tar.gz`. Er enthält die komplette, echte, lauffähige NitroNode-Website samt Server-Teil – also alles für Setup, Login, Konto, Adminbereich, Kontaktformular und Updater – und kann direkt heruntergeladen und auf einen Server mit Node.js 22 kopiert werden:

1. Das Server-Paket herunterladen und entpacken: `nitronode-<version>.tar.gz` aus dem GitHub-Release (enthält den Ordner `nitronode-<version>/`) oder im Repository den Ordner `upload/` (z. B. *Code → Download ZIP* und daraus den Ordner `upload/` entnehmen).
2. Den **Inhalt** des Ordners auf dem Server in den Zielordner kopieren (z. B. `/opt/nitronode`).
3. `sudo bash install.sh` ausführen (Debian/Ubuntu: richtet Node 22, `.env`, Abhängigkeiten, Datenbank, systemd, nginx und Let's Encrypt ein) **oder** ohne Installer: `.env.example` nach `.env` kopieren, ein sicheres `SESSION_SECRET` setzen und `npm ci && npm start` ausführen.
4. `https://<domain>/setup` öffnen und das Setup abschließen; danach unter `https://<domain>/login` anmelden und den Adminbereich unter `https://<domain>/admin` nutzen.

**Im Ordner:** `ANLEITUNG.md` (Kurzanleitung), `LICENSE.md`, `README.md`, `site-content.json` (öffentlicher Inhaltssnapshot für den statischen Export), `.env.example`, `.nvmrc`, `server.js`, `package.json`, `package-lock.json`, `install.sh`, `update.sh`, `uninstall.sh`, `src/`, `views/`, `public/`, `scripts/` und `deploy/`.
**Nicht im Ordner:** `node_modules/`, `data/` (Datenbank und Backups), `.env`, `.git/`, `dist/`, `nitronode-static.zip`, `.github/` und die Tests. Datenbank und `.env` entstehen erst auf dem Server: `install.sh` legt beides an, bei `npm ci && npm start` ohne Installer erzeugt die App die Datenbank im Ordner `data/`.

Der Ordner wird mit `npm run build:upload` (bzw. `npm run export`) aus dem Projekt erzeugt und ist im Repo eingecheckt; die Tests prüfen, dass er vollständig, frei von Geheimnissen/Datenbank ist und mit dem Build-Skript übereinstimmt. **Der Ordner ist nicht Teil des statischen Exports:** Er liegt nicht in `dist/`, wird nicht im GitHub-Pages-Workflow hochgeladen, ist von keiner Seite der statischen Website verlinkt und unter der Pages-URL nicht erreichbar.

**Lizenz und Updater in dieser Kopie:** `LICENSE.md` (NitroNode Lizenz, Copyright 2026 Vxlancity) liegt zusätzlich im Ordner und im statischen Export (`dist/` und `nitronode-static.zip` bzw. Release-Asset `nitronode-static-1.5.0.zip`). Die Watermark „Made By Vxlancity“ mit Link auf https://github.com/Vxlancity bleibt unverändert. Der Admin-Updater „Updates“ braucht **kein Git**: Er vergleicht die Version aus `package.json` mit dem neuesten GitHub-Release, lädt das Release-Archiv `nitronode-<version>.tar.gz`, prüft die SHA-256-Prüfsumme (optional Ed25519-Signatur), ersetzt die App-Dateien und behält `data/`, `.env` und `node_modules/`. Ein lokaler Fake-Release-Test prüft den Ablauf in genau dieser `upload/`-Kopie ohne `.git`.

---

## Installation per SSH (Debian/Ubuntu)

Für einen frischen Linux-Server liegen drei Skripte im Repo-Wurzelverzeichnis:

| Skript | Aufgabe |
| --- | --- |
| `install.sh` | Richtet alles ein: Node.js ≥ 22, Benutzer `nitronode`, Dateien nach `/opt/nitronode`, `.env` (interaktiv oder nicht interaktiv), `npm ci --omit=dev`, `npm run seed` (Demo-Daten), systemd-Dienst, nginx-Reverse-Proxy, Let's Encrypt, Firewall-Hinweis – am Ende mit dem Link `https://<domain>/setup` |
| `update.sh` | Sichert Datenbank und App-Dateien, lädt den aktuellen Stand aus dem GitHub-Repo, installiert Abhängigkeiten, führt Migrationen aus, startet den Dienst neu und prüft die Antwort |
| `uninstall.sh` | Entfernt Dienst und nginx-Konfiguration; mit `--purge` zusätzlich Installationsordner, Datenbank, Benutzer und Zertifikat |

### Voraussetzungen

- Debian oder Ubuntu mit root-Zugang (`sudo`), systemd und Internetzugang
- Domain, deren A/AAAA-Eintrag auf den Server zeigt (für HTTPS per Let's Encrypt), Ports 80/443 erreichbar
- Der Projektordner liegt auf dem Server (z. B. per `git clone https://github.com/Vxlancity/nitronode-website.git`)
- **Raspberry Pi / ARM64:** 64-Bit-Raspberry-Pi-OS (z. B. Debian 13, aarch64) verwenden; 32-Bit-Raspberry-Pi-OS wird von `better-sqlite3` nicht unterstützt. Der Installer bricht auf 32-Bit-ARM (armv6l/armv7l) mit einem Hinweis ab

### Installation

```bash
sudo bash install.sh
```

Der Installer fragt interaktiv nach **Domain** und **E-Mail für Let's Encrypt**; das `SESSION_SECRET` erzeugt er automatisch mit 48 Byte Zufall. Das Admin-Konto und Passwort werden **nicht** mehr im Skript vergeben, sondern nach der Installation im Browser-Setup angelegt. Alternativ nicht interaktiv:

```bash
sudo bash install.sh --yes --domain nitronode.de --admin-email admin@nitronode.de
```

**Nach der Installation:** Der Installer gibt am Ende genau den Setup-Link aus (z. B. `https://nitronode.de/setup`). Diesen im Browser öffnen, die Schritte durchgehen (Admin-Konto anlegen), danach unter `https://nitronode.de/login` einloggen. Bis zum Abschluss des Setups zeigen die öffentlichen Seiten die Demo-Vorschau; `/` leitet auf `/setup` um.

**Trockenlauf (verändert nichts, ideal zum Prüfen):**

```bash
bash install.sh --dry-run
```

Ablauf in 13 Schritten mit großem ASCII-Logo, Farbverlauf in den NitroNode-Farben, Spinner/Häkchen, Fortschrittsbalken, Fehlerboxen und Abschluss-Zusammenfassung (Setup-Link `https://<domain>/setup`, URLs, Pfade, Befehle). Wasserzeichen „Made By Vxlancity · github.com/Vxlancity“ im Header und am Ende.

| Option | Wirkung |
| --- | --- |
| `--dry-run` | Trockenlauf: zeigt alle Schritte, verändert nichts |
| `-y`, `--yes` | Nicht interaktiv (Werte aus Umgebung oder Standard) |
| `--domain NAME` | Domain setzen (sonst `NITRONODE_DOMAIN` oder Abfrage) |
| `--admin-email MAIL` | E-Mail für Let's Encrypt setzen (sonst `NITRONODE_ADMIN_EMAIL` oder Abfrage); das Admin-Konto wird im Browser-Setup angelegt |
| `--skip-tls` | Kein Let's-Encrypt-Zertifikat anfordern |
| `--configure-firewall` | `ufw`-Regeln für OpenSSH und Nginx setzen, falls `ufw` vorhanden ist |
| `--no-color` | Farben und Animationen ausschalten |
| `-h`, `--help` | Hilfe |

**Darstellung:** Reine Bash-Mittel (ANSI-Farben, Unicode-Rahmen und -Symbole, Spinner, Fortschrittsbalken; 24-Bit-Farben wenn `COLORTERM=truecolor`, sonst 256-Farben). Ist die Ausgabe kein TTY oder ist `NO_COLOR` gesetzt, erscheint automatisch ein einfacher Textmodus mit ASCII-Symbolen und `[dry-run]`-Zeilen.

Was der Installer einrichtet:

1. **Node.js ≥ 22:** vorhandene Version wird geprüft; fehlt sie oder ist sie älter als 22, wird Node 22 LTS über NodeSource installiert. Vor `npm ci` prüft der Installer die Version erneut und bricht mit einer klaren Fehlerbox samt Installationshinweis ab, falls Node < 22 ist.
2. **Systembenutzer** `nitronode` (ohne Login-Shell).
3. **Dateien** nach `/opt/nitronode` (ohne `node_modules`, `data`, `.git`, `.env`, `dist`, `backups`).
4. **`.env`** in `/opt/nitronode/.env` mit `NODE_ENV=production`, `HOST=127.0.0.1`, `DATABASE_PATH=/opt/nitronode/data/nitronode.db`, zufälligem `SESSION_SECRET`, `BCRYPT_ROUNDS=12`, `TRUST_PROXY=1`, `UPDATE_SOURCE`; Rechte `640`, Eigentümer `root:nitronode`.
5. **`npm ci --omit=dev`** und **`npm run seed`** (Demo-Daten, noch kein Admin) als Benutzer `nitronode`.
6. **systemd-Dienst** `nitronode.service` (`/etc/systemd/system/nitronode.service`, `Restart=always`, `NoNewPrivileges`, `PrivateTmp`, `ProtectSystem=full`, `ProtectHome`), aktiviert und gestartet.
7. **nginx-Reverse-Proxy** auf `127.0.0.1:3000` (`/etc/nginx/sites-available/nitronode`), Konfigurationstest und Reload.
8. **Let's Encrypt** per `certbot --nginx --redirect`; schlägt die Ausstellung fehl (z. B. weil DNS noch nicht zeigt), läuft die Seite per HTTP weiter und der Installer nennt den Befehl für einen späteren Versuch.
9. **Healthcheck** auf `http://127.0.0.1:3000/` und **Firewall-Hinweis** (`ufw allow OpenSSH`, `ufw allow 'Nginx Full'`).
10. **Zusammenfassung** mit dem Setup-Link `https://<domain>/setup` (bzw. `http://…` ohne TLS), Hinweis zum Ablauf (Browser öffnen → Schritte durchgehen → unter `/login` einloggen), Website-/Admin-URL, Pfaden und Betriebsbefehlen.

Pfade nach der Installation: App `/opt/nitronode`, Datenbank `/opt/nitronode/data/nitronode.db`, Backups `/opt/nitronode/data/backups`, Konfiguration `/opt/nitronode/.env`.

### Update per SSH

```bash
sudo bash /opt/nitronode/update.sh
bash /opt/nitronode/update.sh --dry-run     # Trockenlauf
sudo bash /opt/nitronode/update.sh --tarball https://example.org/update.tar.gz
```

Der Ablauf: Backups (SQLite-Backup per Online-Backup-API nach `data/backups/nitronode-<zeitstempel>.db`, App-Backup `data/backups/app-<zeitstempel>.tar.gz`) → Archiv von `https://github.com/Vxlancity/nitronode-website/archive/refs/heads/main.tar.gz` (per `--tarball` oder `UPDATE_TARBALL_URL` änderbar) laden und entpacken → Dateien übernehmen (`data/`, `.env`, `node_modules` bleiben erhalten) → `npm ci --omit=dev` → `npm run migrate` → `systemctl restart nitronode` → Healthcheck. Bei einem Fehler nennt das Skript die Backup-Pfade und den Rollback-Befehl.

> Für geprüfte **Releases** mit Prüfsumme/Signatur und automatischem Datenbank-Backup ist der Updater im Adminbereich gedacht (siehe unten). `update.sh` ist der unkomplizierte Weg für den jeweils aktuellen `main`-Stand.

### Deinstallation

```bash
sudo bash /opt/nitronode/uninstall.sh           # Dienst + nginx entfernen, Daten bleiben in /opt/nitronode
sudo bash uninstall.sh --purge                  # zusätzlich Installationsordner, Datenbank, Benutzer, Zertifikat
bash uninstall.sh --dry-run
```

---

## Installation per Pterodactyl

Im Ordner [`deploy/pterodactyl/`](deploy/pterodactyl/README.md) liegen ein fertiges Egg, ein optionales Startskript und eine ausführliche Anleitung:

| Datei | Zweck |
| --- | --- |
| [`deploy/pterodactyl/egg-nitronode.json`](deploy/pterodactyl/egg-nitronode.json) | Egg im Format `PTDL_v2` zum Importieren (Name **NitroNode**, Docker-Image `ghcr.io/parkervcp/yolks:nodejs_22`) |
| [`deploy/pterodactyl/start.sh`](deploy/pterodactyl/start.sh) | Optionales Startskript (setzt Standardwerte und startet `node server.js`) |
| [`deploy/pterodactyl/README.md`](deploy/pterodactyl/README.md) | Anleitung: Egg importieren, Variablen setzen, Port zuweisen, Backups |

Kurzfassung:

1. **Egg importieren:** Panel → Adminbereich → Nests → **Import Egg** → `egg-nitronode.json`.
2. **Server anlegen** und Variablen setzen: `PORT` (muss dem Allokations-Port entsprechen), `SESSION_SECRET` (Pflicht, ≥ 32 Zeichen), `DATABASE_PATH` (Standard `data/nitronode.db`), optional `RUN_STATIC_EXPORT=1` für `npm run export` bei der Installation. `ADMIN_EMAIL`/`ADMIN_PASSWORD` sind nur noch optional (Altweg `SEED_ADMIN=1`); das Admin-Konto wird nach dem Start im Browser unter `/setup` angelegt.
3. **Port zuweisen:** Network-Allokation anlegen und denselben Wert in `PORT` eintragen.
4. **Installation:** startet automatisch; das Installationsskript installiert `nodejs`, `npm`, `tar`, `curl` (Alpine), führt `npm ci --omit=dev`, `npm run seed` und optional `npm run export` aus.
5. **Start:** Startbefehl `node server.js`; alle Daten liegen im Server-Volume (`/mnt/server`). **Kein SSH-Zugriff nötig** – Konsole, Dateimanager und Backups laufen über das Panel.

Nach der Installation im Browser `https://<server-adresse>/setup` öffnen und den Assistenten abschließen; danach unter `/login` einloggen. Die vollständigen Hinweise zu Variablen, Admin-Passwort-Reset, Backups und HTTPS stehen in [`deploy/pterodactyl/README.md`](deploy/pterodactyl/README.md).

---

## Konfiguration (`.env`)

Vorlage: [`.env.example`](.env.example). Die `.env` gehört nicht ins Git (steht in `.gitignore`).

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` aktiviert Produktionsprüfungen, sichere Cookies, HSTS und erzwingt starke Werte für `SESSION_SECRET` (und ein gesetztes `ADMIN_PASSWORD`) |
| `PORT` | `3000` | Port der Anwendung (in Pterodactyl: Allokations-Port) |
| `HOST` | `0.0.0.0` | Bind-Adresse; hinter nginx `127.0.0.1` (Installationsskript setzt das automatisch) |
| `DATABASE_PATH` | `./data/nitronode.db` | Pfad zur SQLite-Datei; Verzeichnis wird automatisch angelegt; Backups landen im Unterordner `backups/` daneben |
| `SESSION_SECRET` | nur Entwicklungs-Fallback | **In Produktion Pflicht:** mindestens 32 Zeichen, mindestens 10 verschiedene Zeichen, nicht der bekannte Entwicklungswert. Erzeugen mit `openssl rand -hex 48` |
| `ADMIN_EMAIL` | `admin@nitronode.de` | Nur für den Altweg `SEED_ADMIN=1` und Admin-Reset per Skript; das Admin-Konto im Browser-Setup wird unabhängig davon angelegt |
| `ADMIN_PASSWORD` | leer | Nur für den Altweg `SEED_ADMIN=1` bzw. `RESET_ADMIN_PASSWORD=1 SEED_ADMIN=1 npm run seed`: 10–72 Byte, in Produktion nicht das Entwicklungs-Passwort |
| `BCRYPT_ROUNDS` | `12` | bcrypt-Kosten zwischen 4 und 15 |
| `TRUST_PROXY` | `false` | Hinter nginx/Caddy/Proxy auf `1` setzen (oder Anzahl vertrauenswürdiger Proxys); wichtig für Client-IP, sichere Cookies und Rate-Limits. Ohne Wert warnt die App in Produktion |
| `COOKIE_SECURE` | in Produktion `true` | Erzwingt (`true`/`1`) oder deaktiviert (`false`/`0`) das `Secure`-Cookie; in Produktion aktiv lassen |
| `ADMIN_ALLOWED_IPS` | leer | Optional: kommagetrennte IPs, für die `/admin` erreichbar ist; alle anderen erhalten `404` |
| `UPDATE_SOURCE` | `https://github.com/Vxlancity/nitronode-website` | Update-Quelle für den Adminbereich „Updates“ (GitHub-Repository mit Releases) |
| `UPDATE_SIGNING_PUBLIC_KEY` | leer | Optionaler Ed25519-Public-Key (Hex, Base64 oder PEM) für Signaturen der Update-Datei (`<archiv>.sig`) |
| `UPDATE_ALLOW_UNVERIFIED` | `0` | Nur im Notfall: `1` erlaubt Updates, für die keine Prüfsumme/Signatur vorliegt (Standard: Abbruch) |
| `UPDATE_SKIP_INSTALL` | `0` | Nur für Tests/Entwicklung: überspringt `npm ci` nach dem Dateitausch |
| `RESET_ADMIN_PASSWORD` | leer | Nur für `npm run seed`: `1` setzt das Admin-Passwort auf `ADMIN_PASSWORD` zurück, entsperrt das Konto und beendet dessen Sitzungen |

Nur für Tests/Entwicklung (nicht in `.env.example`): `UPDATE_API_BASE` (abweichende GitHub-API-Basis für den Updater-Test) und `UPDATE_APP_ROOT` (abweichendes App-Verzeichnis für den Updater-Test).

---

## Adminbereich

Der Adminbereich ist für Gäste nicht erreichbar (Umleitung auf `/login?next=…`), angemeldete Nutzer ohne passende Rolle erhalten `403`. Jede schreibende Anfrage benötigt ein gültiges CSRF-Token der Sitzung.

| Seite | Pfad | Rolle | Inhalt |
| --- | --- | --- | --- |
| Übersicht | `/admin` | Moderator, Admin | Kennzahlen, letzte Meldungen und Nachrichten |
| Nutzer | `/admin/nutzer` | Admin | Suche/Filter, Nutzer anlegen (`/admin/nutzer/neu`), Nutzer bearbeiten (`/admin/nutzer/:id/bearbeiten`: Name, E-Mail, Rolle, optional neues Passwort), Rolle ändern, sperren/entsperren, löschen; Schutz des eigenen Kontos und des letzten aktiven Admins; ein Passwort-Reset beendet die Sitzungen des Kontos |
| Statusdienste | `/admin/status` | Moderator, Admin | Dienste anlegen/bearbeiten/löschen, Status, Kategorie, Beschreibung und optionalen Link (URL) pflegen |
| Meldungen | `/admin/meldungen` | Moderator, Admin | Wartung/Vorfall als Entwurf oder veröffentlicht, bearbeiten, behoben, wieder öffnen, löschen |
| Nachrichten | `/admin/nachrichten` | Moderator, Admin | Kontaktanfragen aus dem Formular: erledigt/offen, löschen |
| Einstellungen | `/admin/einstellungen` | Admin | Dieselben Felder wie im Setup: Seitenname, Kurzbeschreibung, Kontaktadresse, Social-/GitHub-Link, Logo/Favicon, Farben, **FeatherPanel-Adresse und API-Key** (Statusanzeige „eingerichtet“ bzw. „FeatherPanel-Anbindung fehlt“, Key nie sichtbar, leer lassen = behalten, entfernen per Checkbox), **E-Mail & Bestätigung** (SMTP-Host, Port, STARTTLS/SSL, Benutzername, Passwort nie sichtbar, Absenderadresse, Absendername, Statusanzeige, Schalter „E-Mail-Bestätigung bei Registrierung“ sowie separates Formular „Testmail senden“), Hinweisbalken, Registrierung, Team (Name, Rolle, Aufgabe, Avatar) sowie Impressum-/Datenschutz-Angaben (Firma, Adresse, Kontakt, Hosting-Anbieter) |
| Protokoll | `/admin/protokoll` | Admin | Letzte 200 Protokolleinträge (wer hat wann was geändert) |
| **Updates** | `/admin/updates` | Admin | Installierte Version, Update-Prüfung, Änderungen, Update installieren |

Beim Sperren oder Löschen eines Kontos sowie beim Passwortwechsel und Admin-Passwort-Reset werden die betroffenen Sitzungen sofort gelöscht.

### Admin-Updater „Updates“

Die Seite `/admin/updates` ist ausschließlich für die Rolle `admin` zugänglich (inklusive der POST-Endpunkte `/admin/updates/check` und `/admin/updates/install`, jeweils mit CSRF-Token). Die installierte Version kommt zentral aus `package.json` (`version`, aktuell `1.5.0`) und wird auf der Updates-Seite angezeigt.

Angezeigt werden: installierte Version, Update-Quelle, erkannte Betriebsart (systemd, PM2, Pterodactyl oder direkter Start), Art der Prüfung (SHA-256 bzw. SHA-256 + Signatur) und das Ergebnis der letzten Prüfung (wird 10 Minuten zwischengespeichert). „Jetzt prüfen“ ruft die Update-Quelle ab; gibt es ein neueres Release, erscheinen Version, Veröffentlichungsdatum, Link, die Änderungen (als Text, HTML-escaped) und – falls vorhanden – das Update-Archiv.

Der Updater arbeitet direkt über das GitHub-Release-Archiv und braucht **kein Git-Repository**: Auch eine heruntergeladene und ohne `.git` hochgeladene Kopie (z. B. `upload/`) aktualisiert sich selbst, solange der App-Benutzer Schreibrechte auf das App-Verzeichnis hat und `npm` im `PATH` liegt.

Ein Update läuft so ab:

1. **Prüfung:** Das Release muss eine höhere Version als die installierte haben und ein Archiv `nitronode-<version>.tar.gz` enthalten (GitHub-Release-Asset). Ohne Archiv ist kein Update möglich.
2. **Download & Verifikation:** Das Archiv wird heruntergeladen (maximal 50 MB). Geprüft wird der **SHA-256-Hash** – aus dem GitHub-Release-Digest oder aus `checksums.txt`/`SHA256SUMS`/`checksum.sha256` im Release. Ist `UPDATE_SIGNING_PUBLIC_KEY` gesetzt, wird zusätzlich die **Ed25519-Signatur** verlangt: Asset `<archiv>.sig` (Base64) über die Archivdatei. Fehlt jede Prüfmöglichkeit, bricht der Updater ab, außer `UPDATE_ALLOW_UNVERIFIED=1` ist ausdrücklich gesetzt.
3. **Backup:** Die SQLite-Datenbank wird über die Online-Backup-API nach `<Datenbankordner>/backups/nitronode-<zeitstempel>.db` gesichert; die bisherigen App-Dateien werden nach `<Datenbankordner>/backups/app-<zeitstempel>/` kopiert.
4. **Dateien:** Das Archiv wird sicher entpackt (keine Pfade außerhalb des Zielordners, keine Symlinks) und über die App-Dateien kopiert. Geschützt bleiben `data/`, `node_modules/`, `.git/`, `dist/`, `backups/`, `.qa/`, `shots/` sowie `.env*`.
5. **Abhängigkeiten & Migrationen:** `npm ci --omit=dev` (außer `UPDATE_SKIP_INSTALL=1`) und danach `npm run migrate` in einem eigenen Node-Prozess (`scripts/migrate.js`).
6. **Neustart:** Die App erkennt ihre Betriebsart automatisch:
   - **systemd** (`INVOCATION_ID`, `JOURNAL_STREAM`, `SYSTEMD_EXEC_PID`): Prozess beendet sich sauber, systemd startet neu.
   - **PM2** (`pm_id`, `PM2_HOME`, `pm_exec_path`): PM2 startet den Prozess neu.
   - **Pterodactyl/Wings** (`P_SERVER_UUID`, `P_SERVER_LOCATION`, `PTERODACTYL`): Der Server-Prozess wird neu gestartet; falls nicht, im Panel auf „Start“ klicken.
   - **Direkter Start:** Die Seite nennt den passenden Hinweis, dass der Prozess von Hand neu gestartet werden muss.
7. **Protokoll & Meldung:** Erfolg oder Fehler landen im Protokoll (`admin.update.install` / `admin.update.failed`) und im letzten Ergebnis auf der Updates-Seite. Schlägt ein Schritt nach dem Dateitausch fehl (z. B. `npm ci` oder Migration), werden die vorherigen App-Dateien **automatisch wiederhergestellt**; das Datenbank-Backup bleibt erhalten und die Fehlermeldung nennt den Rollback-Hinweis samt Backup-Pfaden.

**Kein paralleles Update:** Während einer laufenden Installation ist ein zweiter Update-Vorgang gesperrt (Lock im Prozess, Schaltfläche deaktiviert, Hinweis auf der Seite).

**Voraussetzungen für ein Update-Release im GitHub-Repo:**

- Release mit Tag `v<version>` (z. B. `v1.5.0`) und passender Version in `package.json` des Archivs; das erste Release ist [`v1.0.0`](https://github.com/Vxlancity/nitronode-website/releases/tag/v1.0.0), aktuell ist [`v1.5.0`](https://github.com/Vxlancity/nitronode-website/releases/tag/v1.5.0) mit `nitronode-1.5.0.tar.gz` (vollständige Server-App), `nitronode-static-1.5.0.zip` (echte öffentliche Website) und `checksums.txt`
- Asset `nitronode-<version>.tar.gz` mit einem Wurzelordner, der `package.json`, `server.js`, `scripts/migrate.js`, `src/`, `views/`, `public/` usw. enthält
- Prüfsumme: GitHub-Release-Digest oder Asset `checksums.txt`/`SHA256SUMS` mit `<sha256>  nitronode-<version>.tar.gz`
- Optional Signatur: Asset `nitronode-<version>.tar.gz.sig` (Ed25519-Signatur über die Archivdatei, Base64) und `UPDATE_SIGNING_PUBLIC_KEY` in der `.env`

**Grenzen:** Die GitHub-API wird ohne Token abgefragt (60 Anfragen pro Stunde und IP). Der Updater benötigt Schreibrechte des App-Benutzers auf das App-Verzeichnis sowie `npm` im `PATH` (bei systemd-Installation über `/usr/bin/npm`, siehe `install.sh`). Läuft die App in einem schreibgeschützten Dateisystem, schlägt das Update mit klarer Meldung fehl; dann `update.sh` bzw. das Panel-Backup nutzen.

---

## Sicherheit

- **SQL-Injection:** Alle Abfragen nutzen Prepared Statements mit Platzhaltern; dynamische `WHERE`-Teile bestehen nur aus festen Textbausteinen. IDs werden strikt als Ziffernfolge (`/^\d{1,10}$/`) geprüft.
- **XSS:** EJS escaped alle Ausgaben (`<%=`), auch in Admin-Listen, Meldungen, Kontaktnachrichten, Status-Einträgen und Update-Änderungen; keine Inline-Skripte/-Styles, CSP nur eigene Quellen.
- **CSRF:** Token pro Sitzung, global vor allen schreibenden Routen (inklusive Logout, Konto, Admin und Updates).
- **Sessions:** serverseitig in SQLite, Cookie `nitronode.sid` mit `HttpOnly`, `SameSite=Lax`, in Produktion `Secure`, 7 Tage Laufzeit; neue Sitzungskennung bei Registrierung, Anmeldung und Passwortwechsel; Logout zerstört die Sitzung serverseitig.
- **Brute-Force & Rate-Limits:** Konto nach 10 Fehlversuchen 15 Minuten gesperrt; Limits für Anmeldung (30/15 Min.), Registrierung (10/Std.), Kontaktformular (5/15 Min.) und Passwortwechsel (15/15 Min.).
- **Passwortregeln:** mindestens 10 Zeichen bei Registrierung/Wechsel, bcrypt mit 12 Runden, maximal 72 Byte; Admin-Passwort in Produktion mindestens 10 Zeichen, nicht das Entwicklungs-Passwort.
- **Rechte & IDOR:** Rollenprüfung pro Route und Methode; Nutzeraktionen prüfen die Zugehörigkeit zur eigenen Sitzung bzw. ID; Moderator-Routen sind für `user` gesperrt, Admin-Routen zusätzlich für `moderator`; optional `ADMIN_ALLOWED_IPS`.
- **Header:** Content Security Policy, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, HSTS in Produktion; interne Seiten mit `Cache-Control: no-store` und `X-Robots-Tag: noindex, nofollow`.
- **Body-Limits:** 24 KB im Standard; nur `/setup*` und `/admin/einstellungen` dürfen wegen Bild-Uploads bis 4 MB annehmen. Kaputte oder zu große Anfragen beantwortet die App mit `400`/`413` statt `500`.
- **Setup-Assistent:** Jede `/setup`-Route prüft serverseitig das Flag `setup_complete` in der Tabelle `settings` (nicht in einer Datei); nach Abschluss antworten alle Setup-Routen mit `403`. CSRF-Schutz global, eigenes Rate-Limit (60 Anfragen/15 Min.), Passwortregeln inkl. Verbot des Entwicklungs-Passworts, keine Secrets im HTML, Uploads nur PNG/JPG/WebP mit Größenlimit (Logo 400 KB, Favicon 150 KB, Avatar 200 KB; kein SVG), Admin-Konto wird nur einmal im Setup-Schritt angelegt.
- **Fehlerbehandlung:** generische Fehlerseiten ohne Stacktraces oder interne Pfade; Details nur im Server-Log.
- **Sichere Defaults:** In Produktion bricht die App bei fehlendem/kurzem/schwachem `SESSION_SECRET`, beim bekannten Entwicklungs-Secret, beim Entwicklungs-Admin-Passwort oder ungültiger `ADMIN_EMAIL` mit klarer Meldung ab. Das Seed-Skript legt in Produktion kein Admin-Konto ohne `ADMIN_PASSWORD` an.
- **Export-Pfade:** `npm run export` verweigert gefährliche `EXPORT_OUT_DIR`-Werte (Dateisystemwurzel, Projektordner, Quellordner außer `dist/`, `public/`) und ein `EXPORT_ZIP_PATH` innerhalb des Exportordners, bevor etwas gelöscht wird.
- **Updater:** nur Admin + CSRF, Prüfsumme/Signatur, sichere Archivextraktion, Backups, automatischer Rollback der App-Dateien, Lock gegen parallele Updates.
- **FeatherPanel-API-Key:** nur für Administratoren sichtbar/änderbar (Einstellungen, Setup), wird nie im HTML ausgegeben, nie geloggt und nicht in `site-content.json` oder `dist/` exportiert. Der Aufruf an das Panel läuft mit 10-Sekunden-Zeitlimit; Fehler hinterlassen kein lokales Konto und keine Sitzung. Das Einmalpasswort für das Panel wird nur in der Sitzung bis zur ersten Anzeige auf `/konto` gehalten, danach gelöscht und nie in der Datenbank gespeichert.
- **SMTP und E-Mail-Bestätigung:** SMTP-Host, Port, Benutzername, Passwort und Absenderdaten liegen nur in der lokalen SQLite-Datenbank und werden nie an Gäste ausgeliefert oder exportiert; das SMTP-Passwort wird nie im HTML, Protokoll oder in Fehlermeldungen ausgegeben. Der SMTP-Client erzwingt STARTTLS bzw. SSL/TLS mit Zertifikatsprüfung (`rejectUnauthorized: true`), bricht bei fehlendem STARTTLS vor dem Senden von Zugangsdaten ab und hat ein 15-Sekunden-Zeitlimit. Bestätigungscodes werden nur als HMAC-SHA256-Hash gespeichert, sind 15 Minuten gültig, adressgebunden und auf 5 Fehlversuche begrenzt; Code-Prüfung/Neuanforderung (20/15 Min.) und Testmail (10/15 Min.) haben eigene Rate-Limits. Unbestätigte Konten erhalten keine Sitzung und kein FeatherPanel-Konto.

---

## Tests

```bash
npm test
```

71 Tests in acht Dateien (Stand 29.12.2026) laufen mit `node --test`, In-Memory- bzw. temporärer SQLite-Datenbank, `NODE_ENV=test`, bcrypt-Kosten 4 und deaktivierten Rate-Limits; sie berühren keine produktiven Daten. Der Exporttest schreibt in ein temporäres Verzeichnis.

| Datei | Inhalt |
| --- | --- |
| `tests/app.test.js` | Integration: Konfigurations- und Seed-Schutz, öffentliche Seiten und Rechtstexte (inkl. Lizenzlink und `/LICENSE.md`), Auth, Rollen, Nutzerverwaltung (Nutzer anlegen und bearbeiten, Login mit neuem Konto, Validierung, doppelte E-Mail, Passwort-Reset mit Sitzungsende, Schutzregeln, Moderator `403`, CSRF), Statusdienste, Meldungen, Kontakt, Einstellungen, Protokoll |
| `tests/security.test.js` | Produktions-Defaults, Header/HSTS/Body-Limit, Session-Rotation/Logout/Sperre, CSRF, XSS, SQLi und strikte IDs, Rechte bei direkten POSTs, Lockout, Passwortregeln, Rate-Limits, Export-Pfadschutz |
| `tests/static-export.test.js` | Statischer Export: echte Seiten ohne Demo-Hinweis, Wasserzeichen, Lizenzlink auf jeder Seite, keine Formulare, relative Links inkl. Ankerprüfung, Assets, `_headers` inkl. CSP-Hash für das 404-Wurzel-Skript, `.nojekyll`, `LICENSE.md` (identisch mit Repo-Lizenz), genaue Dateiliste, `nitronode-static.zip` mit identischem Inhalt, keine Datenbank/Secrets/Server- oder Setup-Dateien, keine `_redirects`, kein `upload/` im Export und unter der Website-URL (404-Selbsttest), Pages-Workflow deployt nur `dist/`; 404-Wurzel-Skript für verschachtelte Pfade (Simulation); Inhalte aus lokaler Datenbank (Einstellungen, Farben, Logo, JPEG-Favicon mit korrektem MIME-Typ, Team-Avatar, Statusdienst), FeatherPanel-API-Key und -Adresse sowie SMTP-Zugangsdaten und E-Mail-Einstellungen landen nie in `dist/`; Inhaltssnapshot `site-content.json` (echte Inhalte, keine sensiblen Daten, keine FeatherPanel-/SMTP-/Mail-Einstellungen), Inhaltsexport aus der Datenbank, Export ohne Datenbank aus dem Snapshot, Ablehnung von Demo-Quellen; Hosting-Konfigurationen (`vercel.json`, `wrangler.toml`, `.nvmrc`, `engines.node: 22.x`, `_headers`-Format) und `scripts/deploy-ftp.sh` (Syntax, `--dry-run`, Passwort nur per Umgebung, Fehlerfälle) |
| `tests/updater.test.js` | Updater: Versionsvergleich, Quellen, Laufzeit-Erkennung, Admin-Seite (XSS-sicher, nur Admin), Installation mit Backup/Migration/Protokoll/Neustart, Prüfsumme, `checksums.txt`, Ed25519, Rollback bei Migrationsfehler, Parallel-Lock, echtes `scripts/migrate.js`, Admin-Updates in der Upload-Kopie ohne `.git` mit lokalem Fake-Release (Archiv laden, SHA-256 prüfen, `data/` und `.env` behalten) |
| `tests/upload-folder.test.js` | Fertiger Server-Ordner `upload/`: Pflichtdateien inkl. `site-content.json`, `src/mailer.js` und `src/email-verification.js`, `views/admin/user-edit.ejs` und Inhaltsexport, keine `node_modules`/Datenbank/`.env`/`.git`/`dist`, Lizenz identisch mit Repo, Anleitung, absolute Screenshot-Links im Upload-README, Sync mit `scripts/build-upload.js`, ausführbare Skripte, alle `package.json`-Skripte zeigen auf vorhandene Dateien, Lockfile passt, Root-Export aktualisiert Snapshot, `upload/` und `dist/`; Upload-Kopie startet ohne `.git` mit Setup, Login und Adminbereich |
| `tests/setup.test.js` | Setup-Assistent: frischer Start leitet auf `/setup`, Demo-Seiten mit Hinweisbalken und Wasserzeichen (auch im Setup-Footer), CSRF-Schutz auf allen Setup-Routen, ungültige Eingaben (Admin, Website, Bilder, Inhalte, FeatherPanel-Adresse/API-Key), kompletter Durchlauf inklusive Abbruch/Fortsetzen, optionale FeatherPanel-Anbindung (Key wird gespeichert, aber nicht in der Zusammenfassung oder Abschlussseite angezeigt), Sperre danach (`403`), Admin-Login direkt nach Setup, Admin-Einstellungen ändern Website/Team/Rechtstexte |
| `tests/email.test.js` | SMTP und E-Mail-Bestätigung: Validierung von SMTP-Host/Port/Verschlüsselung/Benutzer/Passwort/Absender und Passwort behalten/entfernen; SMTP-Client gegen lokale Mock-Server (AUTH PLAIN/LOGIN, echtes TLS mit Testzertifikat, STARTTLS-Zwang ohne Zugangsdaten-Leak, Auth-/Empfänger-/Verbindungsfehler, `not_configured`); Admin-Einstellungen inklusive Testmail-Erfolg/-Fehler, Passwort nie im HTML/Protokoll/Snapshot/Export, Moderator- und Gast-Sperre; Bestätigung aus (keine Mail, Konto sofort aktiv) und an (6-stelliger Code per Mail, kein FeatherPanel-Aufruf vor der Bestätigung, falscher/richtiger Code, E-Mail-Bindung, Anmeldung vor Bestätigung blockiert, Einmal-Passwort auf `/konto` bleibt, Code/Passwort nicht im Klartext in der Datenbank); Ablauf nach 15 Minuten, 5-Fehlversuche-Limit, neuer Code per Mail, generische Antwort für unbekannte Adressen; Bestätigung an ohne SMTP (Warnungen in Admin/Dashboard/Registrierung, `503` ohne Konto); Versandfehler mit Konto-Aufräumen und Freischalten offener Konten beim Ausschalten; FeatherPanel-Fehler bei der Bestätigung mit Aufräumen; Datenbankmigration auf Schema 4 |
| `tests/featherpanel.test.js` | FeatherPanel: Adresse/API-Key-Validierung, Zufallspasswort und Benutzername; Admin-Einstellungen (Key speichern, nie im HTML/Protokoll/Snapshot/Export anzeigen, leer lassen = behalten, entfernen); Registrierung gegen gemocktes FeatherPanel (PUT `/api/admin/users` mit Bearer-Key, Konto-Verknüpfung, Einmal-Passwort nur bei der ersten Kontoseite, aus Sitzung entfernt, nicht in der Datenbank, auch für Admins nicht sichtbar, dauerhafter Vxlancity-Hinweis); Registrierung ohne Key wie bisher; Fehlerfälle (401, 403, 409 Benutzername/E-Mail, 500, Panel nicht erreichbar) ohne halbes Konto und ohne Sitzung; erneute Registrierung nach behobenem Fehler |

Weitere Prüfungen:

```bash
npm run export                 # site-content.json + upload/ + dist/ + nitronode-static.zip neu erzeugen
npm run content:export         # nur den Inhaltssnapshot site-content.json aus der Datenbank aktualisieren
npm run build:upload           # nur den fertigen Server-Ordner upload/ erzeugen
bash -n install.sh update.sh uninstall.sh scripts/deploy-ftp.sh
bash install.sh --dry-run      # Trockenlauf Installer
bash scripts/deploy-ftp.sh --dry-run   # zeigt Dateien und lftp-Ziel, verbindet nicht
python3 -c "import tomllib; tomllib.load(open('netlify.toml','rb')); tomllib.load(open('wrangler.toml','rb'))"
node -e "JSON.parse(require('fs').readFileSync('vercel.json','utf8'))"
bash update.sh --dry-run       # Trockenlauf Update (im Projektordner oder mit NITRONODE_INSTALL_DIR)
bash uninstall.sh --dry-run
node -e "JSON.parse(require('fs').readFileSync('deploy/pterodactyl/egg-nitronode.json','utf8'))"
```

---

## Projektstruktur

```text
server.js                    Startpunkt (lädt .env, öffnet DB, startet App, sauberer Shutdown)
install.sh                   SSH-Installer (Debian/Ubuntu, TUI, systemd, nginx, Let's Encrypt)
update.sh                    SSH-Update (Backups, GitHub-Stand, npm ci, Migrationen, Neustart)
uninstall.sh                 Deinstallation (optional --purge)
upload/                      Fertiger Server-Ordner zum Herunterladen (ohne node_modules, DB, .env, .git; per npm run build:upload)
site-content.json            Öffentlicher Website-Inhalt für den statischen Export (ohne Konten/Sitzungen/Nachrichten; per npm run content:export)
LICENSE.md                   Proprietäre Lizenz (Copyright 2026 Vxlancity; auch in upload/ und dist/, auf der Website unter /LICENSE.md verlinkt)
docs/screenshots/            Echte Screenshots der App für die README (Desktop, Mobil, Team, Status, Anmeldung, Admin)
scripts/
  seed.js                    Seed: Demo-Daten (Einstellungen, Team, Statusdienste); Admin nur mit SEED_ADMIN=1
  migrate.js                 Schema-Version/Migrationen (auch vom Updater genutzt)
  export-content.js          Schreibt site-content.json aus der eingerichteten Datenbank (npm run content:export)
  export-static.js           Statischer Export nach dist/ (echte Inhalte aus DB oder site-content.json, 404.html, Branding, LICENSE.md) + nitronode-static.zip
  build-upload.js            Baut den fertigen Server-Ordner upload/ (npm run build:upload)
  deploy-ftp.sh              Upload von dist/ per FTP/FTPS/SFTP (lftp, --dry-run, Zugangsdaten per ENV/Abfrage)
src/
  app.js                     Express-App, Sicherheitsheader, Sessions, CSRF, Rate-Limits
  config.js                  Konfiguration und Produktionsprüfungen
  db.js                      SQLite-Verbindung, Schema, Migrationen
  seed.js                    Demo-Daten, Team- und Service-Seed, Legacy-Admin (ensureAdmin)
  site-content.js            Öffentlicher Inhaltssnapshot: sammeln, prüfen, in die Export-Datenbank schreiben
  site-settings.js           Website-/Inhalts-/Recht-Validierung, Anwenden auf die DB, Theme-CSS, Bildprüfung
  session-store.js           SQLite-Session-Store
  mailer.js                  SMTP-Client (net/tls, STARTTLS/SSL, AUTH PLAIN/LOGIN), Validierung, Test- und Bestätigungsmails
  email-verification.js      6-stellige Codes: Erzeugung, HMAC-Speicherung, 15-Minuten-Ablauf, 5-Versuche-Limit
  middleware.js              Rollen, CSRF, Flash, optionale Admin-IP-Freigabe
  updater.js                 Update-Prüfung, Download, Prüfsumme/Signatur, Backup, Rollback, Laufzeit-Erkennung
  routes/                    public.js, auth.js, account.js, admin.js, setup.js (Browser-Setup-Assistent)
  content.js                 Demo-Team, Features, Partnertexte, Status- und Rollenbezeichnungen, Audit-Aktionen
  validation.js              Eingabeprüfung
  data.js, helpers.js        Datenzugriff und Formatierung
views/                       EJS-Seiten (öffentlich, setup/, admin/ inkl. admin/updates.ejs)
public/                      CSS, JS, Fonts, Favicon, robots.txt, _headers (Sicherheits-/Cache-Header für Netlify und Cloudflare Pages)
netlify.toml                 Netlify: Build (npm run export), Publish dist/, Node 22, 404-Fallback, Cache-Header
wrangler.toml                Cloudflare Pages: name, pages_build_output_dir = "./dist", compatibility_date
vercel.json                  Vercel: Build (npm run export), Output dist/, Framework Other, 404-Route
.nvmrc                       Node 22 (Cloudflare Pages, Netlify, lokale nvm-Nutzung)
tests/                       app.test.js, security.test.js, static-export.test.js, updater.test.js, setup.test.js, upload-folder.test.js, featherpanel.test.js, email.test.js
deploy/
  CNAME.example              Vorlage für die Custom Domain nitronode.de
  pterodactyl/               egg-nitronode.json, start.sh, README.md
.github/workflows/pages.yml  GitHub-Actions-Workflow für GitHub Pages
data/                        SQLite-Datei und Backups (gitignored)
dist/                        Build-Ausgabe des Exports (gitignored)
nitronode-static.zip         Upload-Archiv mit dem Inhalt von dist/ (gitignored, nur Build-Ergebnis)
```

---

## Statisches Hosting – Übersicht

Die öffentliche Website lässt sich als echte statische Website auf jedem Webhost veröffentlichen, auf dem man Dateien ablegt oder ein Repository verbindet (Netlify, Cloudflare Pages, Vercel, GitHub Pages und klassischer Webspace per FTP/SFTP oder Dateimanager). Der Upload-Ordner `dist/` enthält **nur** die Website: die statischen Seiten, CSS/JS, Schriften, Favicon, `robots.txt`, `404.html`, `_headers`, `LICENSE.md` und die Branding-Dateien aus der Datenbank bzw. dem Inhaltssnapshot. Weder Server-Code (`server.js`, `views/`, `src/`, `scripts/`) noch der Server-Ordner `upload/`, Setup (`/setup`, `setup.css`, `setup.js`), Datenbank, `.env` oder Zugangsdaten liegen darin.

**Wichtig:** Auf einem statischen Host gibt es **kein Setup, kein Login, keinen Adminbereich, keine Registrierung, kein Kontaktformular und keinen Updater**. Die öffentlichen Seiten sind trotzdem echt: Sie zeigen die Inhalte aus der eingerichteten Datenbank bzw. dem versionierten Inhaltssnapshot `site-content.json` (Einstellungen, Farben, Team, Statusdienste, Meldungen, Rechtstexte) – ohne Demo-Hinweisbalken. Anmeldung/Konto und Kontakt erklären klar, dass diese Funktionen nur auf dem NitroNode-Server laufen. Wer die vollständige Seite mit Setup, Login, Adminbereich, Kontaktformular und Updater braucht, nimmt das Server-Paket (`nitronode-<version>.tar.gz`, Haupt-Download) per SSH oder Pterodactyl.

### Hoster im Überblick

| Hoster | Was man braucht | Befehl / Datei | Besonderheiten |
| --- | --- | --- | --- |
| **Netlify (Git)** | Netlify-Konto, Repository verbunden | `netlify.toml` (Build `npm run export`, Publish `dist`, Node 22) | 404-Fallback und Cache-Header in `netlify.toml`; Sicherheitsheader + weitere Caches in `public/_headers` (wird `dist/_headers`); automatischer Build bei Push |
| **Netlify (Drop/CLI)** | Fertiger Export oder Netlify CLI | `dist/` oder `nitronode-static.zip`; `npx netlify deploy --dir=dist` | `_headers` und `404.html` liegen im Upload und werden von Netlify ausgewertet; kein Git nötig |
| **Cloudflare Pages (Git)** | Cloudflare-Konto, Repository verbunden | `npm run export`, Ausgabe `dist`; `wrangler.toml`, `.nvmrc` (22) | `_headers` wird unterstützt; `404.html` im Wurzelverzeichnis wird automatisch als Fehlerseite geliefert; keine `_redirects` nötig |
| **Cloudflare Pages (Direct Upload)** | Cloudflare-Konto, Node 22 lokal oder Wrangler | `npx wrangler pages deploy dist --project-name=nitronode-website`; alternativ Dashboard-Upload von `dist/` bzw. `nitronode-static.zip` | `wrangler.toml` setzt `pages_build_output_dir = "./dist"`; `_headers` wird aus `dist/` gelesen; `404.html` automatisch |
| **Vercel (Git/CLI)** | Vercel-Konto, Repository oder Vercel CLI | `vercel.json` (`buildCommand`, `outputDirectory: dist`, 404-Route); `package.json` `engines.node: 22.x` | Vercel hat kein Node-Feld in `vercel.json` (Node 22 kommt aus `engines.node` bzw. Projekteinstellungen); `404.html` wird als 404-Seite ausgeliefert; `_headers` wird nicht ausgewertet und stört nicht |
| **GitHub Pages** | Repository auf GitHub | `.github/workflows/pages.yml` (baut und deployt `dist/`) | Keine Host-Konfiguration nötig; `.nojekyll` aus dem Export; Unterpfad `/<repo>/` funktioniert durch relative Links; `_headers` wird ignoriert |
| **Klassischer Webhoster (IONOS, Strato, All-Inkl, Hetzner Webhosting & ähnliche)** | Webspace mit FTP/FTPS/SFTP oder Dateimanager | `npm run export`, dann Inhalt von `dist/` hochladen; `scripts/deploy-ftp.sh` (lftp) oder `rsync` | Kein Build und kein Node auf dem Hoster; Webroot je Anbieter (z. B. `public_html`, `htdocs`, `www`); `404.html` ggf. als Fehlerseite einstellen; `_headers` wird normalerweise nicht ausgewertet und stört nicht |
| **Anderer Upload-Host / ZIP** | Beliebiger Hoster, der Dateien oder ZIPs annimmt | `dist/` oder `nitronode-static.zip` hochladen | `nitronode-static.zip` funktioniert überall, wo man Dateien hochladen kann; Inhalt identisch mit `dist/` |

`nitronode-static.zip` funktioniert überall, wo man Dateien hochladen kann (Drag-and-Drop, ZIP-Upload, Dateimanager). Es liegt nach `npm run export` im Projektwurzelverzeichnis (gitignored) und enthält genau den Inhalt von `dist/`; im GitHub-Release heißt dasselbe Archiv `nitronode-static-1.5.0.zip`.

### Netlify

1. **Mit Git:** Repository in Netlify verbinden (*Add new site → Import an existing project*). Netlify liest [`netlify.toml`](netlify.toml) mit Build `npm run export`, Publish-Ordner `dist` und `NODE_VERSION="22"`.
2. Die 404-Route (`/*` → `/404.html`, Status 404) und Cache-Header für `/css/*`, `/js/*`, `/fonts/*` stehen in `netlify.toml`; Sicherheitsheader und weitere Cache-Regeln für `/branding/*`, `/media/*` stehen in `public/_headers` (wird als `_headers` nach `dist/` kopiert).
3. Jeder Push baut neu; im Git-Build gibt es keine lokale Datenbank, daher wird der versionierte Inhaltssnapshot `site-content.json` exportiert (echte Website-Inhalte, kein Demo). Nach Inhaltsänderungen lokal `npm run export` ausführen und `site-content.json` mit committen.
4. **Drag-and-Drop/CLI:** `npm run export` ausführen und `dist/` oder `nitronode-static.zip` auf https://app.netlify.com/drop ziehen – oder `npx netlify deploy --dir=dist` (Test-URL) bzw. `npx netlify deploy --prod --dir=dist` nutzen. `_headers` und `404.html` liegen im Upload und werden von Netlify ausgewertet.

### Cloudflare Pages

1. **Mit Git:** Im Cloudflare-Dashboard über *Workers & Pages → Create → Pages* das Repository verbinden; Production Branch `main`, Build-Befehl `npm run export`, Build-Ausgabe `dist`.
2. Node 22: `.nvmrc` enthält `22` (Cloudflare Pages liest `.nvmrc`/`.node-version`); alternativ im Projekt unter *Settings → Environment variables* `NODE_VERSION=22` setzen. Laut Cloudflare-Doku ist Node 22 im Build-Image ohnehin der Standard.
3. [`wrangler.toml`](wrangler.toml) enthält `name = "nitronode-website"`, `pages_build_output_dir = "./dist"` und `compatibility_date`; die Datei wird von Cloudflare Pages und Wrangler gelesen.
4. `_headers` im Wurzelverzeichnis von `dist/` wird von Cloudflare Pages ausgewertet (gleiches Format wie bei Netlify: Regeln mit Einrückung, maximal 100 Regeln, 2000 Zeichen pro Zeile). `404.html` im Wurzelverzeichnis liefert Cloudflare Pages automatisch für nicht gefundene Pfade.
5. Eine `_redirects` wird **nicht** mitgeliefert: Cloudflare Pages unterstützt dort keine 404-Rewrites (`/* /404.html 404` ist laut Doku nicht erlaubt); für die 404-Seite genügt `404.html`.
6. **Direct Upload:** `npm run export`, dann `npx wrangler login` und `npx wrangler pages deploy dist --project-name=nitronode-website` (für CI: `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` als Umgebungsvariablen). Alternativ im Dashboard ein Direct-Upload-Projekt anlegen und `dist/` oder `nitronode-static.zip` hochladen.

### Vercel

1. Repository in Vercel importieren oder lokal `npx vercel` (Test-URL) bzw. `npx vercel --prod` im Projektordner ausführen; Vercel liest [`vercel.json`](vercel.json).
2. `vercel.json` setzt `"framework": null` (Other), `"buildCommand": "npm run export"`, `"outputDirectory": "dist"` und die Routen `handle: filesystem` plus `/*` → `/404.html` mit Status 404. Vercel nutzt `404.html` im Output-Wurzelverzeichnis ohnehin automatisch als 404-Seite; die Route macht den Fallback explizit.
3. Node 22: `vercel.json` hat kein Node-Version-Feld. Vercel liest `engines.node` aus `package.json`; dort steht `22.x` (ergibt laut Vercel-Doku die neueste Node-22-Version) und überschreibt die Projekteinstellung. Alternativ lässt sich die Version im Dashboard unter *Settings → Build and Deployment → Node.js Version* auf `22.x` stellen (ohne `engines.node`). `.nvmrc` mit `22` hilft lokal sowie bei Netlify und Cloudflare Pages; maßgeblich für Vercel ist `engines.node` in `package.json`.
4. `_headers` kennt Vercel nicht: Die Datei bleibt als unverlinkte Textdatei im Export und stört nicht. Header für Vercel werden in `vercel.json` gepflegt (im aktuellen Stand nur Build, Output und 404-Route).
5. Ohne lokale Datenbank im Git-Build verwendet der Export den versionierten Inhaltssnapshot `site-content.json` – also die echten Website-Inhalte.

### GitHub Pages

1. Der Workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) baut bei jedem Push auf `main` (und manuell per *Actions → Deploy GitHub Pages → Run workflow*): `npm ci`, `npm test`, `npm run export`, dann Deploy von `dist/`.
2. Es ist keine weitere Host-Konfiguration nötig; `.nojekyll` legt der Export an, und die relativen Links funktionieren auch im Unterpfad `/<repo>/`.
3. `_headers` wird von GitHub Pages nicht ausgewertet (nur eine unverlinkte Datei, kein Fehler). `404.html` im Wurzelverzeichnis zeigt GitHub Pages bei unbekannten Pfaden.
4. Ohne lokale Datenbank im Workflow wird der Snapshot `site-content.json` exportiert – die echten Website-Inhalte. Custom Domain siehe Abschnitt „GitHub Pages – statische Website“.

### Klassischer Webhoster (FTP/SFTP oder Dateimanager)

Für IONOS, Strato, All-Inkl, Hetzner Webhosting und ähnliche Angebote ist auf dem Hoster **kein Node und kein Build** nötig – nur Webspace zum Hochladen der fertigen Dateien.

1. Lokal mit Node 22 `npm ci` und `npm run export` ausführen; es entstehen `dist/` und `nitronode-static.zip`.
2. Den Inhalt von `dist/` in den Webroot hochladen – per Dateimanager des Hosters oder als ZIP hochladen und dort entpacken. Wie der Webroot heißt, steht in den Angaben des Hosters (üblich sind z. B. `public_html`, `htdocs` oder `www`); vorher prüfen, dass dort nicht noch eine alte Website liegt.
3. Per FTP/FTPS/SFTP mit lftp: Zuerst `bash scripts/deploy-ftp.sh --dry-run` ausführen – das zeigt Dateiliste, Zielordner und den lftp-Befehl, ohne sich zu verbinden. Für den echten Upload `NITRONODE_DEPLOY_HOST`, `NITRONODE_DEPLOY_USER` und `NITRONODE_DEPLOY_PASSWORD` setzen (oder das Skript fragt Host, Benutzer und Passwort verdeckt ab); Protokoll über `NITRONODE_DEPLOY_PROTOCOL=ftp|ftps|sftp` (`ftps` ist explizites FTPS/FTPES auf Port 21), Zielordner über `NITRONODE_DEPLOY_REMOTE_DIR` (Standard `public_html`), Port über `NITRONODE_DEPLOY_PORT`. Kein Passwort steht im Skript.
4. Das Skript spiegelt `dist/` in den Zielordner und löscht dort standardmäßig Dateien, die in `dist/` fehlen (`--no-delete` schaltet das ab). Voraussetzung für den Upload ist `lftp` (z. B. `sudo apt-get install lftp`).
5. Alternative über SSH mit rsync: `rsync -avz --delete -e ssh dist/ user@host:public_html/` (Pfad und Zugang an den Hoster anpassen).
6. `404.html` liegt im Wurzelverzeichnis: Hoster mit eigener Fehlerseiten-Verwaltung dort auf `404.html` einstellen; ohne Einstellung bleibt die Datei direkt unter `/404.html` erreichbar. `_headers` und `_redirects` werden von klassischem Webspace normalerweise nicht ausgewertet; `_headers` ist nur eine unverlinkte Textdatei und kann bei Bedarf weggelassen werden.

### Anderer Upload-Host / ZIP

1. `npm run export` ausführen.
2. `dist/` oder `nitronode-static.zip` beim Anbieter hochladen (bei ZIP-Upload den Inhalt von `dist/` ins Wurzelverzeichnis entpacken lassen, falls der Anbieter das so erwartet).
3. `nitronode-static.zip` funktioniert überall, wo man Dateien hochladen kann; der Inhalt ist identisch mit `dist/`.
4. Keine hosterspezifische Anpassung nötig: alle Links sind relativ, `404.html` ist direkt aufrufbar, und `_headers` stört Hoster nicht, die die Datei nicht kennen.

### Richtiger Server per SSH oder Pterodactyl

Nur dieser Weg liefert die vollständige App mit **Setup unter `/setup`, Login, Kundenkonto, Adminbereich, Kontaktformular, Datenbank und Updater** – als Server-Paket `nitronode-<version>.tar.gz` (Haupt-Download) bzw. Ordner `upload/`. Die Installation läuft über `install.sh` (Abschnitt „Installation per SSH“) oder das Pterodactyl-Egg (Abschnitt „Pterodactyl“). Der statische Export ist die echte öffentliche Website, ersetzt aber keinen Server.

### Universeller Export

- **Relative Links:** Alle internen Links und Assets sind relativ (`./`, `../`); es gibt keine Root-URLs. `dist/` funktioniert im Webroot und in jedem Unterordner.
- **404-Seite:** `404.html` liegt im Wurzelverzeichnis, ist direkt unter `/404.html` erreichbar (Status 200 als Datei) und wird von Netlify, Vercel, Cloudflare Pages und GitHub Pages als Fehlerseite genutzt bzw. über `netlify.toml`/`vercel.json` eingebunden. Bei Hostern ohne automatischen Fallback `404.html` in der Fehlerseiten-Verwaltung eintragen (oder Besucher direkt darauf verweisen). Die 404-Seite findet ihre Website-Wurzel selbst (auch im GitHub-Pages-Unterpfad) und lädt CSS/JS/Schriften sowie Favicon danach dynamisch; der dafür nötige Inline-Skript-Hash steht in `dist/_headers` in der CSP (`script-src 'self' 'sha256-…'`).
- **`_headers`:** Konfigurationsdatei für Netlify und Cloudflare Pages; auf anderen Hostern ist sie eine unverlinkte Textdatei ohne Wirkung. Sie enthält keine Secrets.
- **Keine `_redirects`:** Wird bewusst nicht mitgeliefert, weil Cloudflare Pages darin keine 404-Rewrites unterstützt und alle genannten Hoster mit `404.html` auskommen.
- **`_headers`/`.nojekyll`/`robots.txt`:** `.nojekyll` braucht nur GitHub Pages und stört andere Hoster nicht; `robots.txt` ist Standard. Es gibt keine `.htaccess`, keine PHP-Datei, keinen Server-Code, kein Setup, keine Datenbank und keine Secrets in `dist/`.

### Anpassungen für den statischen Export (Website, Farben, Team, Status)

Der Export liest die öffentlichen Inhalte aus der eingerichteten lokalen SQLite-Datenbank (`DATABASE_PATH` aus der Umgebung oder `data/nitronode.db`). Gibt es keine lokale Datenbank (z. B. in CI oder bei Git-Builds der Hoster), wird der versionierte Inhaltssnapshot `site-content.json` geladen. Demo-Daten werden nie exportiert: Fehlt beides oder ist die Website nicht eingerichtet, bricht `npm run export` mit klarer Meldung ab. So wandern eigene Anpassungen in die statische Website:

1. **Lokal einrichten:** `npm ci`, optional `cp .env.example .env`, dann `npm start` und im Browser `http://localhost:3000/setup` durchgehen. Im Setup bzw. unter `/admin/einstellungen` und `/admin/status` landen Website-Name, Beschreibung, Kontakt- und GitHub-Angaben, Farben, Logo/Favicon, Team mit Avataren, Statusdienste mit URLs, Hinweisbalken, Meldungen sowie Impressum-/Datenschutz-Angaben in `data/nitronode.db`.
2. **Export neu bauen:** `npm run export` ausführen. Zuerst schreibt `npm run content:export` den öffentlichen Inhalt nach `site-content.json` (ohne Nutzerkonten, Sitzungen und Kontaktnachrichten), dann wird `upload/` neu gebaut und der Export erzeugt `dist/` samt `nitronode-static.zip`. Der Export übernimmt die Einstellungen, das Team, die Statusdienste und veröffentlichten Meldungen in die HTML-Seiten. Farben landen in `branding/theme.css`; Logo, Favicon und Team-Avatare werden als `branding/logo.<ext>`, `branding/favicon.<ext>` und `media/team/<id>.<ext>` mitgeschrieben. Nutzerkonten, Sitzungen und Kontaktnachrichten werden **nicht** exportiert.
3. **Hochladen:** `dist/` bzw. `nitronode-static.zip` erneut hochladen (Netlify Drop/CLI, Cloudflare Direct Upload/Wrangler, Vercel CLI, FTP-Skript oder anderer Hoster – siehe Übersicht oben). Die öffentlichen Seiten zeigen die echten Inhalte; Anmeldung/Konto und Kontakt erklären, dass diese Funktionen nur auf dem NitroNode-Server laufen.
4. **GitHub Pages und Git-Builds:** Der Pages-Workflow und andere Hoster-Builds ohne lokale Datenbank exportieren den committeten Snapshot `site-content.json` – also dieselben echten Inhalte. Nach jeder Inhaltsänderung lokal `npm run export` (oder nur `npm run content:export`) ausführen und `site-content.json` mit committen und pushen; der Pages-Workflow baut die Seite dann neu.

---

## GitHub Pages – statische Website

Der Workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) baut die Seite bei jedem Push auf `main` (und manuell per *Actions → Deploy GitHub Pages → Run workflow*):

1. `npm ci`
2. `npm test` (schließt den Exporttest ein)
3. `npm run export`
4. Upload von `dist/` als Pages-Artefakt und Deployment über `actions/deploy-pages`

Der Export `scripts/export-static.js` startet die Express-App mit `staticExport: true`, ruft die öffentlichen Seiten ab und schreibt sie nach `dist/`. Als Datenquelle dient die eingerichtete lokale Datenbank (`DATABASE_PATH` bzw. `data/nitronode.db`), falls vorhanden; ohne lokale Datenbank (so im Pages-Workflow) wird der versionierte Inhaltssnapshot `site-content.json` geladen (Einstellungen, Team, Statusdienste, veröffentlichte Meldungen – keine Nutzerkonten, Sitzungen oder Kontaktnachrichten). Demo-Daten werden nie exportiert.

| Seite | Datei |
| --- | --- |
| Startseite | `index.html` |
| Team, Partner, Status, Kontakt, Impressum, Datenschutz | `<seite>/index.html` |
| Anmeldung / Konto | `login/index.html` (statische Info-Seite, Registrierung zusätzlich auf `login/#konto`) |
| Nicht gefunden (404) | `404.html` (ohne Demo-Hinweis, mit Wasserzeichen und relativen Links; lädt CSS/JS/Schriften auch unter verschachtelten Pfaden wie `/foo/bar` korrekt nach) |

Dabei passiert Folgendes:

- Root-relative URLs (`/team`, `/css/site.css`, `/fonts/…`) werden in relative Pfade umgeschrieben (`./team/`, `../css/site.css`), damit der Export unter `/nitronode-website/`, in einem Unterordner und auf der Wurzel eines Upload-Ordners funktioniert.
- Jede exportierte Seite (auch `404.html`) zeigt die echten Inhalte, die Watermark „Made By Vxlancity“ mit Link auf https://github.com/Vxlancity und nur relative interne Links – einen Demo-Hinweisbalken gibt es nicht.
- `/login`, `/register`, `/konto` und `/admin` zeigen auf die statische Seite `login/`. Dort steht klar, dass Anmeldung, Registrierung, Adminbereich und Setup nur auf dem NitroNode-Server (Node.js + Datenbank) verfügbar sind; die Seite verlinkt auf das Server-Paket im GitHub-Release. Im statischen Export zeigt der Header nur „Anmelden“ statt „Konto erstellen“. Es gibt auf den statischen Seiten **kein** `<form>`-Element.
- Auf `/kontakt` ersetzt ein Hinweis das Formular („läuft nur auf dem NitroNode-Server“); als Weg bleibt ein `mailto:`-Link zur Support-Adresse.
- `public/` wird mitkopiert (CSS/JS der Website, Fonts, Favicon, `robots.txt`, `_headers`), außerdem `LICENSE.md` (NitroNode Lizenz) und `.nojekyll`; die Assets für Admin und Setup (`css/admin.css`, `css/setup.css`, `js/setup.js`) werden bewusst **nicht** exportiert. Die CSS-Schriften werden relativ über `../fonts/…` geladen.
- `dist/` und `nitronode-static.zip` werden nicht committet (gitignored) – beide sind reine Build-Ergebnisse. Der öffentliche Inhaltssnapshot `site-content.json` wird dagegen committet, damit Git-Builds ohne Datenbank die echten Inhalte exportieren.
- `EXPORT_OUT_DIR` und `EXPORT_ZIP_PATH` können für Tests überschrieben werden; gefährliche Ziele werden abgelehnt. Ein vorhandenes `public/CNAME` würde mitkopiert; im Repo liegt bewusst keines, damit die Custom Domain nicht hart erzwungen wird.

Lokale Prüfung des Exports unter demselben Unterpfad wie auf GitHub Pages:

```bash
npm run export
mkdir -p /tmp/nitronode-pages/nitronode-website
cp -r dist/. /tmp/nitronode-pages/nitronode-website/
python3 -m http.server 8080 --directory /tmp/nitronode-pages
# öffnen: http://localhost:8080/nitronode-website/
```

Ein Server direkt auf der Wurzel von `dist/` funktioniert ebenfalls, weil alle Links relativ sind.

### Custom Domain `nitronode.de` vorbereiten

Die Domain ist bewusst **nicht** aktiviert. Um die GitHub-Pages-Website später unter `nitronode.de` zu zeigen:

1. Im Repository unter *Settings → Pages → Custom domain* `nitronode.de` eintragen (oder `deploy/CNAME.example` nach `public/CNAME` kopieren und committen).
2. Beim DNS-Anbieter für die Apex-Domain `nitronode.de` A-Records auf `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` setzen (alternativ per ALIAS/ANAME auf `vxlancity.github.io`) und für `www` einen CNAME auf `vxlancity.github.io`.
3. In den Pages-Einstellungen *Enforce HTTPS* aktivieren und warten, bis das TLS-Zertifikat ausgestellt ist.

**Wichtig:** GitHub Pages liefert nur die öffentliche Website (statisch). Login, Konto, Adminbereich und Kontaktformular benötigen die Server-App. Wer `nitronode.de` auf den Node-Server zeigen lässt, sollte die Pages-Seite unter `vxlancity.github.io/nitronode-website/` lassen und dort keine Custom Domain setzen – sonst zeigt die Apex-Domain auf die statische Website statt auf das Backend. Die DNS-Einträge für eine Pages-Custom-Domain stehen in Konkurrenz zur Apex-Domain des Node-Servers.

---

## Vor dem Livegang – was Vxlancity noch tun muss

1. **Hosting festlegen:** EU-Server mit Node ≥ 22, persistentem Dateisystem und AVV (oder Pterodactyl-Server). Der Hosting-Anbieter wird im Setup bzw. unter „Einstellungen“ eingetragen und direkt in die Datenschutzerklärung eingesetzt; die Abschnitte „Hosting“ und „Server-Logfiles“ vor Veröffentlichung prüfen.
2. **Domain & HTTPS:** `nitronode.de` per DNS auf den Node-Server zeigen lassen (nicht auf GitHub Pages), `install.sh` ausführen oder den Pterodactyl-Server einrichten und HTTPS aktivieren.
3. **Zugangsdaten & Setup:** `SESSION_SECRET` (`openssl rand -hex 48`), `NODE_ENV=production`, `TRUST_PROXY=1` hinter dem Proxy; danach das Browser-Setup unter `https://<domain>/setup` abschließen und dort ein starkes Admin-Passwort setzen. Das lokale Standardpasswort `NitroNode-Admin-2026!` gilt in Produktion nicht.
4. **Update-Release:** Das aktuelle Release [`v1.5.0`](https://github.com/Vxlancity/nitronode-website/releases/tag/v1.5.0) mit `nitronode-1.5.0.tar.gz` (vollständige Server-App, Haupt-Download), `nitronode-static-1.5.0.zip` (echte öffentliche Website) und `checksums.txt` ist angelegt; die Updates-Seite findet es und bietet es nur an, wenn die installierte Version älter ist. Für künftige Updates ein Release mit höherer Version und passendem Archiv veröffentlichen (optional mit `.sig` und `UPDATE_SIGNING_PUBLIC_KEY`).
5. **Postfach `support@nitronode.de`** sicherstellen und festlegen, wer Kontaktanfragen unter `/admin/nachrichten` bearbeitet. Kontaktanfragen werden weiterhin nicht per E-Mail benachrichtigt. Für optionale E-Mail-Bestätigung bei der Registrierung und Testmails im Adminbereich unter **Einstellungen → E-Mail & Bestätigung** SMTP-Daten hinterlegen und den Schalter nur bei Bedarf einschalten.
6. **Rechtstexte rechtlich prüfen lassen.** Impressum und Datenschutz wurden aus den alten Seiten übernommen und an die neue Website angepasst (Stand 26.12.2026; alter Stand 10.12.2026), ersetzen aber keine Rechtsberatung. Besonders prüfen: Hosting-Anbieter/AVV, tatsächliche Server-Logfiles und Aufbewahrungsfristen, Kontaktformular-Speicherung, Konto- und Sessiondaten, Widerrufs-/Widerspruchsangaben.
7. **Partner und Team bestätigen.** Für die Partner-Seite lagen keine echten Partnernamen oder Logos vor; sie beschreibt deshalb Partnerschaftsmodelle und den Ablauf. Teamangaben und Rollen stammen aus der alten Seite und sollten vor Livegang bestätigt werden.
8. **Betrieb klären:** regelmäßige Backups (Panel oder `data/backups/`), Monitoring/Logrotate, wer den Status pflegt, und wie das Admin-Konto abgesichert wird (starkes Passwort, optional `ADMIN_ALLOWED_IPS`).

---

## Bekannte Grenzen

- **Statischer Export:** enthält nur die öffentlichen Seiten mit echten Inhalten. Anmeldung, Konto, Adminbereich, Setup und Kontaktformular gibt es nur in der Server-App (`nitronode-<version>.tar.gz`, Haupt-Download).
- **Kontaktformular:** speichert nur in der Datenbank und zeigt Anfragen im Adminbereich; zu Kontaktanfragen wird keine E-Mail-Benachrichtigung versendet. Schutz gegen Spam durch Honeypot und Rate-Limit; ein externer Captcha-Dienst ist bewusst nicht eingebunden.
- **SMTP und E-Mail-Bestätigung:** Der Mailversand unterstützt nur STARTTLS und SSL/TLS mit Benutzername/Passwort (kein unverschlüsseltes SMTP, kein OAuth2/Provider-API). Der Bestätigungscode ist 15 Minuten gültig und auf 5 Fehlversuche begrenzt; für einen neuen Code muss er erneut angefordert werden. E-Mail-Bestätigung ersetzt keinen Passwort-vergessen-Reset.
- **Kein eigenes Dockerfile:** Für Container-Betrieb gibt es das Pterodactyl-Egg (`deploy/pterodactyl/egg-nitronode.json`, Node-22-Container); ein eigenständiges Docker-Image ist nicht enthalten.
- **SQLite:** gut geeignet für eine einzelne Serverinstanz. Mehrere App-Prozesse oder horizontale Skalierung mit geteiltem Speicher sind nicht ausgelegt; Backups im laufenden Betrieb per Online-Backup-API (Updater) oder `.backup`.
- **Passwort vergessen:** Es gibt keinen Selbstbedienungs-Reset per E-Mail (auch nicht mit eingerichtetem SMTP). Angemeldete Nutzer ändern ihr Passwort unter `/konto`; ein vergessenes Passwort wird über den Support bzw. `RESET_ADMIN_PASSWORD=1` behandelt.
- **FeatherPanel-Passwort vergessen:** Das zufällige FeatherPanel-Passwort wird nur einmal angezeigt und nirgends gespeichert. Es gibt keine Wiederherstellung und keinen Selbstbedienungs-Reset in NitroNode; wer es vergisst, meldet sich beim Entwickler Vxlancity. Ein Admin kann das FeatherPanel-Passwort auch nicht einsehen.
- **FeatherPanel-API:** NitroNode nutzt die FeatherPanel-Admin-API (`PUT /api/admin/users` mit Bearer-API-Key). Die Pterodactyl-kompatible Route `/api/application/users` (Plugin `PterodactylPanelApi`) und Pterodactyl-Panel-API-Keys werden nicht unterstützt. Bei Fehlern oder fehlender Anbindung bleibt die normale NitroNode-Registrierung ohne Panel-Konto möglich.
- **Statusanzeige:** Die Statusdienste und die Live-Konsole auf der Startseite zeigen gepflegte Daten aus der Datenbank; automatische Prüfungen externer Dienste sind nicht eingebaut.
- **Gespeicherte Sitzungen:** Angemeldete Sitzungen bleiben bis zum Ablauf (7 Tage) oder bis zum Abmelden gültig; Sperren, Löschen, Passwortwechsel und Admin-Passwort-Reset beenden die betroffenen Sitzungen.
- **Updater:** Nutzt die GitHub-API ohne Token (60 Anfragen/Stunde und IP) und braucht Schreibrechte auf das App-Verzeichnis sowie `npm` im `PATH`. Automatischer Neustart funktioniert nur unter einer Prozessverwaltung (systemd, PM2, Pterodactyl); beim direkten Start (`node server.js`) muss der Prozess von Hand neu gestartet werden.

---

## Rechtliche Hinweise

- **Impressum:** `/impressum` – Anbieter Jason Hattel, Bachstraße 10, 96123 Litzendorf, Deutschland; zentrale Kontaktstelle und Verantwortung nach § 18 Abs. 2 MStV.
- **Datenschutz:** `/datenschutz` – beschreibt Website, Konten und Sitzungen, die lokale Speicherung von Schriften und die Kontaktformular-Speicherung. Es werden keine externen Schriften, Skripte, Tracker oder Karten geladen.
- **Wasserzeichen:** Das sichtbare Wasserzeichen „Made By Vxlancity“ (Fußzeile, mit Link auf https://github.com/Vxlancity) sowie „Made By Vxlancity · github.com/Vxlancity“ in Installer/Updater und in der Dokumentation müssen sichtbar bleiben und dürfen nicht entfernt oder unkenntlich gemacht werden.
- **Keine Rechtsberatung:** Die Rechtstexte ersetzen keine anwaltliche Prüfung.

---

## Lizenz

Dieses Projekt ist **proprietär**. Es gilt die Lizenz in [LICENSE.md](LICENSE.md):

- **Copyright 2026 Vxlancity. Alle Rechte vorbehalten.**
- Nutzung, Kopieren, Bearbeiten und Weitergabe sind nur mit vorheriger ausdrücklicher Zustimmung von Vxlancity erlaubt.
- Die Wasserzeichen („Made By Vxlancity“ / „Made By Vxlancity · github.com/Vxlancity“) müssen sichtbar bleiben und dürfen nicht entfernt werden.
- Bei einem Verstoß behält sich Vxlancity alle Rechte vor.

In `package.json` ist die Lizenz als `"SEE LICENSE IN LICENSE.md"` eingetragen. Maßgeblich ist ausschließlich der vollständige Text in [LICENSE.md](LICENSE.md). Die Website verlinkt die Lizenz in der Fußzeile unter **„Lizenz“** auf `/LICENSE.md`; im Serverbetrieb liefert die Route `/LICENSE.md` dieselbe Datei mit `text/markdown` aus, im statischen Export zeigt der relative Link auf die mitgelieferte `LICENSE.md`. Die Lizenz liegt zusätzlich im herunterladbaren Server-Ordner `upload/` und im statischen Export (`dist/` sowie `nitronode-static.zip`) und gilt damit auch für heruntergeladene bzw. hochgeladene Kopien.

---

<p align="center"><sub>Made By Vxlancity · <a href="https://github.com/Vxlancity">github.com/Vxlancity</a></sub></p>
