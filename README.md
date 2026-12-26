# NitroNode – Website & Backend

Neue Website für **nitronode.de** mit eigenständigem Design, echten Nutzerkonten, Administrationsbereich, pflegbarer Statusseite und den Rechtstexten. Die öffentlichen Seiten werden zusätzlich als statische Vorschau über **GitHub Pages** veröffentlicht; die vollständige Node-App mit Login, Konto und Adminbereich läuft weiterhin auf dem eigenen Server. **Auf nitronode.de selbst wurde nichts umgestellt.**

- Repository: https://github.com/Vxlancity/nitronode-website
- Statische Vorschau (GitHub Pages): https://vxlancity.github.io/nitronode-website/
- Pages-Vorschau und Live-Server sind getrennte Betriebsarten: Pages kann nur statisch hosten, ohne Login, Adminbereich, Datenbank oder Kontaktformular.

- Stand: 26.12.2026
- Sprache: Deutsch
- Betreiber laut Impressum: Jason Hattel, Bachstraße 10, 96123 Litzendorf, Deutschland
- Projekt-Inhaber: Vxlancity

## Enthaltene Seiten und Funktionen

| Bereich | Pfad | Inhalt |
| --- | --- | --- |
| Startseite | `/` | Hero, Live-Konsole mit Dienststatus, Features, Über uns, CTAs |
| Team | `/team` | Jason, Nico, Jonas, Blockheater, redberry in den Rollen der alten Seite |
| Partner | `/partner` | Partnerschaftsmodelle und Ablauf, CTA zum Kontaktformular |
| Status | `/status` | Gesamtstatus, Statusdienste nach Kategorie, offene und kürzlich behobene Meldungen |
| Kontakt | `/kontakt` | Kontaktdaten, zentrale Kontaktstelle, Kontaktformular (speichert im Admin-Postfach); auf GitHub Pages statischer Hinweis mit `mailto:` |
| Impressum | `/impressum` | Anbieter, zentrale Kontaktstelle, Verantwortung nach § 18 Abs. 2 MStV, Hinweise |
| Datenschutz | `/datenschutz` | Vollständige, an die neue Website und Konten angepasste Fassung |
| Anmeldung / Registrierung | `/login`, `/register` | Echte Konten mit bcrypt-Hashes und serverseitigen Sitzungen; auf GitHub Pages statische Info-Seite ohne Formular |
| Mein Konto | `/konto` | Kontodaten, Rolle, aktive Sitzungen, Passwort ändern, Abmelden |
| Adminbereich | `/admin` | Übersicht, Nutzer, Statusdienste, Meldungen, Nachrichten, Einstellungen, Protokoll |

Weitere Funktionen:

- **Watermark:** Auf jeder Seite steht in der Fußzeile „Made By Vxlancity“; der Name verlinkt in einem neuen Tab auf https://github.com/Vxlancity.
- **Dezente Animationen:** sanftes Einblenden von Sektionen und Karten per IntersectionObserver, feine Hover-Übergänge, ein langsam wandernder Lichtstreifen in der Hero-Konsole, pulsierende Status-Punkte und hochzählende Zahlen. Bei `prefers-reduced-motion` ist alles sofort und ohne Bewegung sichtbar.
- Hinweisbalken, Support-E-Mail-Adresse und Registrierung (offen/geschlossen) lassen sich im Adminbereich setzen.
- Kontaktanfragen landen im Admin-Postfach und können als erledigt markiert, wieder geöffnet oder gelöscht werden. Es wird **keine E-Mail versendet** (kein SMTP angebunden).
- Statusdienste und Meldungen (Wartung/Vorfall, Entwurf oder veröffentlicht, behoben) werden im Adminbereich gepflegt und sind sofort auf `/status` sichtbar.
- Alle schreibenden Aktionen werden im Protokoll (`/admin/protokoll`, letzte 200 Einträge) festgehalten.

## Technik

- **Node.js** (>= 20, entwickelt und getestet mit 24.22.1), **Express 5**, **EJS**
- **SQLite** über `better-sqlite3`, inklusive eigenem Session-Store in derselben Datenbank
- **bcryptjs** (Standard: 12 Runden), `express-session`, `helmet`, `compression`, `express-rate-limit`, `dotenv`
- Tests: `node:test` und `supertest`
- Schriften: **Archivo** und **JetBrains Mono** lokal unter `public/fonts/` (SIL Open Font License), keine externen Anfragen
- Icons und Illustrationen: eigene SVGs, keine Icon-Bibliothek, keine externen Requests

### Projektstruktur

```text
server.js                 Startpunkt (lädt .env, öffnet DB, startet App)
scripts/seed.js           Seed-Skript (Dienste, Einstellungen, Admin-Konto)
scripts/export-static.js  Statischer Export der öffentlichen Seiten nach dist/
src/
  app.js                  Express-App, Sicherheitsheader, Sessions, CSRF, Rate-Limits
  config.js               Konfiguration und Produktionsprüfungen
  db.js                   SQLite-Verbindung und Schema
  seed.js                 Standarddaten und Admin-Konto
  session-store.js        SQLite-Session-Store
  middleware.js           Rollen, CSRF, Flash, optionale Admin-IP-Freigabe
  routes/                 public.js, auth.js, account.js, admin.js
  content.js              Team, Features, Partnertexte, Status- und Rollenbezeichnungen
  validation.js           Eingabeprüfung
  data.js, helpers.js     Datenzugriff und Formatierung
views/                    EJS-Seiten (öffentlich und admin/)
public/                   CSS, JS, Fonts, Favicon, robots.txt
tests/app.test.js         Integrationstests
tests/static-export.test.js  Test für den statischen Export
deploy/CNAME.example     Vorlage für die Custom Domain nitronode.de
.github/workflows/pages.yml  GitHub-Actions-Workflow für GitHub Pages
data/                     SQLite-Datei (gitignored)
dist/                     Build-Ausgabe des Exports (gitignored)
```

## Lokaler Start

Voraussetzungen: Node.js >= 20 und npm.

```bash
npm install
cp .env.example .env    # optional, aber empfohlen
npm run seed
npm start
```

Danach läuft die Seite unter `http://localhost:3000`.

- `npm run dev` startet mit `node --watch`.
- `npm run seed` legt `data/nitronode.db` an, erstellt die drei Standard-Statusdienste und das Admin-Konto. Ein vorhandenes Admin-Konto wird nicht überschrieben.
- `npm run export` baut den statischen Export für GitHub Pages nach `dist/` (siehe unten).
- Wird lokal kein `ADMIN_PASSWORD` gesetzt, verwendet das Seed-Skript das unten dokumentierte Entwicklungs-Standardpasswort.

### Admin-Zugang (nur lokale Entwicklung)

| | |
| --- | --- |
| URL | `http://localhost:3000/login` (danach `/admin`) |
| E-Mail | `admin@nitronode.de` |
| Passwort | `NitroNode-Admin-2026!` |

**Dieses Passwort ist nur für die lokale Entwicklung gedacht und darf in Produktion nicht verwendet werden.** In Produktion ist `ADMIN_PASSWORD` Pflicht (siehe unten).

Admin-Passwort zurücksetzen (beendet alle Sitzungen dieses Kontos):

```bash
RESET_ADMIN_PASSWORD=1 npm run seed
```

Dabei wird `ADMIN_PASSWORD` aus der `.env` verwendet (lokal ersatzweise das Standardpasswort). Das Konto wird entsperrt und die Admin-Rolle bestätigt.

## Tests

```bash
npm test
```

Die 14 Tests laufen mit In-Memory-SQLite, `NODE_ENV=test`, bcrypt-Kosten 4 und deaktivierten Rate-Limits; sie berühren keine produktiven Daten. Der Exporttest schreibt in ein temporäres Verzeichnis. Abgedeckt sind:

- Konfigurationsprüfung für Produktion, Seed-Schutz ohne `ADMIN_PASSWORD`, Passwort-Reset mit Sitzungsende
- öffentliche Seiten, Rechtstexte, Sicherheitsheader und 404
- Adminbereich für Gäste nicht erreichbar, CSRF-Schutz
- Registrierung mit Validierung, bcrypt-Hash, Session-Cookie, Honeypot und Duplikatprüfung
- Anmeldung, Fehlversuche, Logout und Passwortwechsel (inklusive Abmeldung anderer Sitzungen)
- Rollen und Rechte für `user`, `moderator`, `admin`
- Sperren, Entsperren, Löschen, Suchen/Filtern, Schutz des eigenen Kontos
- Statusdienste anlegen/bearbeiten/löschen und sofortige Wirkung auf `/status`
- Meldungen als Entwurf/veröffentlicht, bearbeiten, behoben, wieder öffnen, löschen
- Kontaktformular, Admin-Postfach, Erledigt-Status und Escaping von HTML in Nachrichten
- Einstellungen: Hinweisbalken, Support-Adresse, Registrierung schließen/öffnen
- Protokoll und optionale `ADMIN_ALLOWED_IPS`-Freigabe
- Watermark-Link „Made By Vxlancity“ auf öffentlichen Seiten, Auth-Seiten und im Adminbereich
- statischer Export: alle Seiten vorhanden, keine Formulare, keine Root-URLs, alle internen Links und Assets auflösbar, relative Font-Pfade, `.nojekyll`, kein `CNAME`, keine Datenbank/Secrets

Zusätzlich wurden die zentralen öffentlichen Seiten und Adminansichten im Browser in 390 px, 1024 px und 1440 px geprüft und auf horizontales Überlaufen kontrolliert. Der statische Export wurde unter einem Unterpfad wie `/nitronode-website/` in Desktop- und Mobilbreite geprüft.

## GitHub Pages – statische Vorschau

Der Workflow `.github/workflows/pages.yml` baut die Seite bei jedem Push auf `main` (und manuell per *Actions → Deploy GitHub Pages → Run workflow*):

1. `npm ci`
2. `npm test` (schließt den Exporttest ein)
3. `npm run export`
4. Upload von `dist/` als Pages-Artefakt und Deployment über `actions/deploy-pages`

Der Export `scripts/export-static.js` startet die Express-App mit `staticExport: true` und einer frischen In-Memory-Datenbank (Standarddienste und -einstellungen, keine echten Nutzer- oder Kontaktdaten), ruft die öffentlichen Seiten ab und schreibt sie nach `dist/`:

| Seite | Datei |
| --- | --- |
| Startseite | `index.html` |
| Team, Partner, Status, Kontakt, Impressum, Datenschutz | `<seite>/index.html` |
| Anmeldung / Konto | `login/index.html` (statische Info-Seite) |

Dabei passiert Folgendes:

- Root-relative URLs (`/team`, `/css/site.css`, `/fonts/…`) werden in relative Pfade umgeschrieben (`./team/`, `../css/site.css`), damit der Export unter `/nitronode-website/` und unter einer eigenen Domain funktioniert.
- `/login`, `/register`, `/konto` und `/admin` zeigen auf die statische Info-Seite `login/` (Registrierung zusätzlich auf `login/#konto`). Dort steht klar, dass Anmeldung, Registrierung und Adminbereich nur auf dem Node-Server verfügbar sind. Es gibt auf den statischen Seiten **kein** `<form>`-Element.
- Auf `/kontakt` ersetzt ein Hinweispanel das Formular; als Ausweg bleibt ein `mailto:`-Link zur Support-Adresse.
- `public/` wird mitkopiert (CSS, JS, Fonts, Favicon, `robots.txt`); die CSS-Schriften werden relativ über `../fonts/…` geladen. `.nojekyll` wird angelegt.
- `dist/` wird nicht committet. Ein vorhandenes `public/CNAME` würde mitkopiert; im Repo liegt bewusst keines, damit die Custom Domain nicht hart erzwungen wird.

Lokale Vorschau des Exports unter demselben Unterpfad wie auf GitHub Pages:

```bash
npm run export
mkdir -p /tmp/nitronode-pages/nitronode-website
cp -r dist/. /tmp/nitronode-pages/nitronode-website/
python3 -m http.server 8080 --directory /tmp/nitronode-pages
# öffnen: http://localhost:8080/nitronode-website/
```

Ein Server direkt auf der Wurzel von `dist/` funktioniert ebenfalls, weil alle Links relativ sind.

### Custom Domain `nitronode.de` vorbereiten

Die Domain ist bewusst **nicht** aktiviert. Um die GitHub-Pages-Vorschau später unter `nitronode.de` zu zeigen:

1. Im Repository unter *Settings → Pages → Custom domain* `nitronode.de` eintragen (oder `deploy/CNAME.example` nach `public/CNAME` kopieren und committen).
2. Beim DNS-Anbieter für die Apex-Domain `nitronode.de` A-Records auf `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` setzen (alternativ per ALIAS/ANAME auf `vxlancity.github.io`) und für `www` einen CNAME auf `vxlancity.github.io`.
3. In den Pages-Einstellungen *Enforce HTTPS* aktivieren und warten, bis das TLS-Zertifikat ausgestellt ist.

**Wichtig:** GitHub Pages liefert nur die statische Vorschau. Login, Konto, Adminbereich und Kontaktformular benötigen die Node-App. Wer `nitronode.de` auf den Node-Server zeigen lässt, sollte die Pages-Vorschau unter `vxlancity.github.io/nitronode-website/` lassen und dort keine Custom Domain setzen – sonst zeigt die Apex-Domain auf die statische Vorschau statt auf das Backend.

## Rollen und Rechte

| Funktion | `user` | `moderator` | `admin` |
| --- | --- | --- | --- |
| Eigenes Konto (`/konto`), Passwort ändern | ja | ja | ja |
| Admin-Übersicht | – | ja | ja |
| Statusdienste, Meldungen, Nachrichten | – | ja | ja |
| Nutzerverwaltung (`/admin/nutzer`) | – | – | ja |
| Einstellungen (`/admin/einstellungen`) | – | – | ja |
| Protokoll (`/admin/protokoll`) | – | – | ja |

- Nicht angemeldete Besucher werden von `/admin` und `/konto` auf `/login?next=…` umgeleitet.
- Angemeldete Nutzer ohne passende Rolle erhalten `403 – Kein Zugriff`.
- Jede schreibende Anfrage benötigt ein gültiges CSRF-Token der Sitzung.
- Optional kann der gesamte Adminbereich zusätzlich auf bestimmte IP-Adressen begrenzt werden (`ADMIN_ALLOWED_IPS`); andere Adressen erhalten `404`.

### Nutzerverwaltung

- Suche nach Name/E-Mail, Filter nach Rolle und Status (aktiv/gesperrt), Pagination
- Rolle ändern (`Mitglied`, `Moderator`, `Administrator`)
- Sperren und Entsperren; beim Sperren werden alle Sitzungen der Person sofort gelöscht
- Dauerhaft löschen; auch dabei werden alle Sitzungen gelöscht
- Schutzregeln: Das eigene Konto kann nicht gesperrt, gelöscht oder in der Rolle geändert werden. Der letzte aktive Administrator kann nicht gesperrt, gelöscht oder herabgestuft werden.

## Sicherheit

- Passwörter werden ausschließlich als bcrypt-Hash gespeichert (Standard 12 Runden, maximal 72 Byte).
- Sitzungen liegen serverseitig in SQLite; das Cookie heißt `nitronode.sid`, ist `HttpOnly`, `SameSite=Lax`, in Produktion `Secure`, und läuft nach 7 Tagen ab.
- Neue Sitzungskennung bei Registrierung, Anmeldung und Passwortwechsel; Passwortwechsel und Passwort-Reset beenden andere Sitzungen.
- Nach 10 fehlgeschlagenen Anmeldeversuchen ist das Konto 15 Minuten gesperrt. Die Anmeldung gibt keine Auskunft darüber, ob die E-Mail-Adresse existiert.
- CSRF-Schutz über ein Token pro Sitzung; HTML-Ausgabe wird von EJS escaped.
- Rate-Limits: Anmeldung 30/15 Min., Registrierung 10/Std., Kontaktformular 5/15 Min. (pro Prozess im Speicher).
- Sicherheitsheader über helmet: Content Security Policy nur eigene Quellen, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy; interne Seiten mit `Cache-Control: no-store` und `X-Robots-Tag: noindex, nofollow`.
- Honeypot-Felder in Registrierung und Kontaktformular; Request-Body-Limit 24 KB.
- Keine externen Schriften, Skripte, Tracker oder Karten; `upgrade-insecure-requests` und HSTS in Produktion.

## Konfiguration (`.env`)

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` aktiviert Produktionsprüfungen, sichere Cookies, HSTS und erzwingt `SESSION_SECRET` |
| `PORT` | `3000` | Port der Anwendung |
| `HOST` | `0.0.0.0` | Bind-Adresse; hinter Reverse Proxy z. B. `127.0.0.1` |
| `DATABASE_PATH` | `./data/nitronode.db` | Pfad zur SQLite-Datei; Verzeichnis wird automatisch erstellt |
| `SESSION_SECRET` | nur Entwicklungs-Fallback | In Produktion Pflicht, mindestens 32 Zeichen; erzeugen mit `openssl rand -hex 48` |
| `ADMIN_EMAIL` | `admin@nitronode.de` | E-Mail des beim Seed anzulegenden Admin-Kontos |
| `ADMIN_PASSWORD` | lokal Standardpasswort | In Produktion Pflicht (mindestens 10, höchstens 72 Byte); nur für Seed/Reset nötig |
| `BCRYPT_ROUNDS` | `12` | bcrypt-Kosten zwischen 4 und 15 |
| `TRUST_PROXY` | `false` | Hinter nginx/Caddy auf `1` setzen (oder Anzahl vertrauenswürdiger Proxys); wichtig für korrekte Client-IP |
| `COOKIE_SECURE` | in Produktion `true` | Erzwingt bzw. deaktiviert das `Secure`-Cookie; sollte in Produktion aktiv bleiben |
| `ADMIN_ALLOWED_IPS` | leer | Optional: kommagetrennte IPs, für die `/admin` erreichbar ist; alle anderen erhalten 404 |

## Deployment in Produktion

Die App braucht einen Server mit **Node.js >= 20**, dauerhaft beschreibbarem Speicher für die SQLite-Datei und einen Reverse Proxy für HTTPS. Klassisches PHP-only-Shared-Hosting ohne Node-Unterstützung reicht nicht aus; geeignet sind z. B. ein Linux-VPS/Server oder Managed-Node-Hosting mit persistentem Dateisystem.

### 1. Domain und Server

1. Server mit Standort in der EU wählen und dort **Auftragsverarbeitungsvertrag (AVV)** abschließen.
2. DNS: A/AAAA-Eintrag für `nitronode.de` (und optional `www`) auf den Server richten.
3. Firewall: nur 80/443 öffentlich, Port 3000 nur lokal.

### 2. Anwendung einrichten

```bash
sudo useradd --system --create-home --home-dir /var/lib/nitronode --shell /usr/sbin/nologin nitronode
sudo mkdir -p /opt/nitronode /var/lib/nitronode
# Projekt nach /opt/nitronode kopieren (z. B. per git clone oder rsync)
cd /opt/nitronode
npm ci --omit=dev
sudo chown -R nitronode:nitronode /opt/nitronode /var/lib/nitronode
```

Falls kein passendes Prebuilt-Binary für `better-sqlite3` vorhanden ist, werden Build-Werkzeuge (`python3`, `make`, `g++`) benötigt.

`.env` in `/opt/nitronode/.env` anlegen (Rechte `chmod 600`, Eigentümer `nitronode`):

```env
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
DATABASE_PATH=/var/lib/nitronode/nitronode.db

# Erzeugen mit: openssl rand -hex 48
SESSION_SECRET=<mindestens 32 zufällige Zeichen>

ADMIN_EMAIL=admin@nitronode.de
ADMIN_PASSWORD=<starkes, einmaliges Passwort, mindestens 10 Zeichen>

BCRYPT_ROUNDS=12
TRUST_PROXY=1
# COOKIE_SECURE=true
# Optional, z. B. nur für feste Büro-/VPN-IPs:
# ADMIN_ALLOWED_IPS=203.0.113.10
```

Wichtig: Ohne `SESSION_SECRET` (>= 32 Zeichen) startet die App in Produktion nicht. Ohne `ADMIN_PASSWORD` kann das erste Admin-Konto nicht angelegt werden. `HOST=127.0.0.1` setzt einen Reverse Proxy voraus.

### 3. Datenbank und Admin anlegen

```bash
cd /opt/nitronode
sudo -u nitronode npm run seed
```

Das Skript liest die `.env`, legt die Datenbank an, erstellt die Standarddienste und das Admin-Konto mit `ADMIN_PASSWORD`. Das Passwort wird nicht protokolliert. Ein späterer Passwort-Reset erfolgt mit `RESET_ADMIN_PASSWORD=1 npm run seed` (setzt `ADMIN_PASSWORD` in der `.env` voraus) und beendet alle Sitzungen des Admin-Kontos.

### 4. Dienst mit systemd starten

Beispiel `/etc/systemd/system/nitronode.service`:

```ini
[Unit]
Description=NitroNode Website
After=network.target

[Service]
Type=simple
User=nitronode
Group=nitronode
WorkingDirectory=/opt/nitronode
EnvironmentFile=/opt/nitronode/.env
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/nitronode

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now nitronode
sudo systemctl status nitronode
```

Node-Pfad ggf. mit `which node` prüfen und `ExecStart` anpassen.

### 5. Reverse Proxy und HTTPS (nginx-Beispiel)

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name nitronode.de;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name nitronode.de;

    ssl_certificate     /etc/letsencrypt/live/nitronode.de/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/nitronode.de/privkey.pem;

    client_max_body_size 64k;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

- Zertifikat mit Let's Encrypt (z. B. `certbot`) ausstellen; die Konfiguration ggf. mit `certbot --nginx` ergänzen.
- Optional `www.nitronode.de` per eigenem Server-Block dauerhaft auf `https://nitronode.de` umleiten.
- `TRUST_PROXY=1` nur setzen, wenn tatsächlich ein vertrauenswürdiger Reverse Proxy davorsteht. `ADMIN_ALLOWED_IPS` arbeitet mit `req.ip` und funktioniert nur mit korrekt konfiguriertem Proxy.
- Danach `curl -I https://nitronode.de/` prüfen und im Browser `/admin` öffnen.

### 6. Backups

Die Datenbank läuft im WAL-Modus (`nitronode.db` plus `-wal`/`-shm`). Für ein konsistentes Backup im laufenden Betrieb:

```bash
sqlite3 /var/lib/nitronode/nitronode.db ".backup '/var/backups/nitronode-$(date +%F-%H%M).db'"
```

Alternativ den Dienst kurz stoppen und `nitronode.db`, `nitronode.db-wal` und `nitronode.db-shm` gemeinsam kopieren. Backups regelmäßig aufbewahren und gelegentlich eine Wiederherstellung testen. Die SQLite-Datei nicht in ein nicht persistentes Container-Dateisystem legen.

### 7. Updates

```bash
# vorher Backup anlegen
cd /opt/nitronode
git pull                # bzw. neuen Stand einspielen
npm ci --omit=dev
sudo systemctl restart nitronode
```

Das Schema wird beim Start mit `CREATE TABLE IF NOT EXISTS` ergänzt; es gibt derzeit keine separaten Migrationen. Vor Updates mit geänderten Tabellen ein Backup einspielen können.

## Vor dem Livegang – was Vxlancity braucht

1. **Hosting-Anbieter festlegen** (EU-Server, Node >= 20, persistentes Dateisystem, AVV). Der Datenschutztext nennt derzeit allgemein „einen Anbieter … auf Servern innerhalb der Europäischen Union“ und geht von einem geschlossenen AVV aus. Vor Veröffentlichung den echten Anbieter und die AVV dort eintragen und die Abschnitte „Hosting“ und „Server-Logfiles“ prüfen.
2. **Domain `nitronode.de`** auf den neuen Server zeigen lassen (DNS), HTTPS einrichten und entscheiden, ob `www.` auf die Hauptdomain umleitet. Die GitHub-Pages-Vorschau bleibt bis dahin unter https://vxlancity.github.io/nitronode-website/ erreichbar; die DNS-Einträge für eine Pages-Custom-Domain (siehe Abschnitt GitHub Pages) stehen in Konkurrenz zur Apex-Domain des Node-Servers. GitHub Pages im Repo unter *Settings → Pages* auf *Source: GitHub Actions* prüfen. Der `gh`-CLI-Login auf dem Entwicklungsrechner ist nicht nötig, solange Pushes über die verbundene GitHub-App oder einen eigenen Git-Login erfolgen.
3. **Echte Zugangsdaten setzen:** `SESSION_SECRET` (`openssl rand -hex 48`), starkes `ADMIN_PASSWORD`, `NODE_ENV=production`, `DATABASE_PATH` außerhalb des Projektordners, `TRUST_PROXY=1` hinter dem Proxy. Das lokale Standardpasswort `NitroNode-Admin-2026!` darf live nicht gelten.
4. **Postfach `support@nitronode.de`** sicherstellen und festlegen, wer Kontaktanfragen aus `/admin/nachrichten` bearbeitet. Es gibt keinen automatischen E-Mail-Versand; gewünschte SMTP-Benachrichtigungen wären eine Erweiterung.
5. **Rechtstexte rechtlich prüfen lassen.** Impressum und Datenschutz wurden vollständig aus den alten Seiten übernommen und an die neue Website angepasst (Stand 26.12.2026; alter Stand 10.12.2026), ersetzen aber keine Rechtsberatung. Besonders prüfen: Hosting-Anbieter/AVV, tatsächliche Server-Logfiles und Aufbewahrungsfristen, Kontaktformular-Speicherung, Konto- und Sessiondaten, Widerrufs-/Widerspruchsangaben. Nicht mehr genutzte Dienste (Google Fonts, MyFonts, Google Translate, PayPal, Cookie-Consent-Tool) wurden aus der Erklärung entfernt.
6. **Partner und Team bestätigen.** Für die Partner-Seite lagen keine echten Partnernamen oder Logos vor; sie beschreibt deshalb Partnerschaftsmodelle und den Ablauf, ohne Namen zu erfinden. Bestätigte Partner können später ergänzt werden. Teamangaben und Rollen stammen aus der alten Seite und sollten vor Livegang bestätigt werden.
7. **Betrieb klären:** regelmäßige Backups, Monitoring/Logrotate, wer den Status pflegt und wie das Admin-Konto abgesichert wird (starkes Passwort, optional `ADMIN_ALLOWED_IPS`). Die Statusanzeige ist manuell; automatische Prüfungen der Dienste sind nicht eingebaut.

## Bekannte Grenzen

- **Kontaktformular:** speichert nur in der Datenbank und zeigt Anfragen im Adminbereich; kein SMTP-Versand, keine E-Mail-Benachrichtigung. Das Kontaktformular schützt sich gegen Spam durch Honeypot und Rate-Limit; ein externer Captcha-Dienst ist bewusst nicht eingebunden.
- **SQLite:** gut geeignet für eine einzelne Serverinstanz. Mehrere App-Prozesse oder horizontale Skalierung mit geteiltem Speicher sind nicht ausgelegt; Backups im laufenden Betrieb per `.backup` erstellen.
- **Passwort vergessen:** Es gibt keinen Selbstbedienungs-Reset per E-Mail. Angemeldete Nutzer ändern ihr Passwort unter `/konto`; ein vergessenes Passwort wird über den Support bzw. Admin-Reset (`RESET_ADMIN_PASSWORD=1`) behandelt.
- **Startseite:** Die Live-Konsole zeigt die ersten Dienste und den Gesamtstatus aus der Datenbank; es werden keine externen Monitoring-Dienste abgefragt.
- **Gespeicherte Sitzungen:** Angemeldete Sitzungen bleiben bis zum Ablauf (7 Tage) oder bis zum Abmelden gültig; Sperren, Löschen, Passwortwechsel und Admin-Passwort-Reset beenden die betroffenen Sitzungen.
