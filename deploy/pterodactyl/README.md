# NitroNode als Pterodactyl-Egg

Mit diesem Egg läuft NitroNode vollständig im Pterodactyl-Panel – **ohne SSH-Zugriff** auf den Server.
Alle Dateien und die SQLite-Datenbank liegen im Server-Volume (`/mnt/server`), Backups erledigt das Panel bzw. Wings.

Dateien in diesem Ordner:

| Datei | Zweck |
| --- | --- |
| `egg-nitronode.json` | Egg zum Importieren (Format `PTDL_v2`) |
| `start.sh` | Optionales Startskript (setzt Standardwerte und startet `node server.js`) |
| `README.md` | Diese Anleitung |

## Voraussetzungen

- Pterodactyl Panel mit Wings (aktuelle Version)
- Ein Node.js-22-Docker-Image: `ghcr.io/parkervcp/yolks:nodejs_22` (im Egg bereits hinterlegt)
- Internetzugang des Servers für `apk`, `npm` und GitHub (Update-Prüfung)

## 1. Egg importieren

1. Im Panel als Admin: **Adminbereich → Nests → Import Egg** (bzw. „Create Nest“, falls noch kein Nest passt).
2. `egg-nitronode.json` auswählen und importieren.
3. Das Egg heißt **NitroNode** und nutzt das Docker-Image **Node.js 22**.

## 2. Server anlegen und Variablen setzen

Neuen Server mit dem Nest und dem Egg **NitroNode** erstellen. Im Reiter **Startup** diese Variablen setzen:

| Variable | Pflicht | Standard | Bedeutung |
| --- | --- | --- | --- |
| `PORT` | ja | `3000` | Port im Container. **Muss dem zugewiesenen Allokations-Port entsprechen.** |
| `SESSION_SECRET` | ja | – | Zufälliger Schlüssel, mindestens 32 Zeichen, z. B. `openssl rand -hex 48` |
| `ADMIN_EMAIL` | nein | `admin@nitronode.de` | Nur Altweg (`SEED_ADMIN=1`) und Admin-Reset per Skript; das Admin-Konto wird nach dem Start im Browser-Setup unter `/setup` angelegt |
| `ADMIN_PASSWORD` | nein | – | Nur Altweg (`SEED_ADMIN=1`) und `RESET_ADMIN_PASSWORD=1 npm run seed`, mindestens 10 Zeichen |
| `DATABASE_PATH` | ja | `data/nitronode.db` | SQLite-Datei relativ zum Server-Volume |
| `RUN_STATIC_EXPORT` | nein | `0` | `1` = bei der Installation zusätzlich `npm run export` nach `dist/` |
| `HOST` | intern | `0.0.0.0` | Bind-Adresse, für Pterodactyl erforderlich |
| `NODE_ENV` | intern | `production` | Im Produktionsmodus bricht die App bei unsicheren Werten ab |

> **Wichtig:** Im Modus `production` startet NitroNode nur mit einem `SESSION_SECRET` ab 32 Zeichen. Ein gesetztes `ADMIN_PASSWORD` muss mindestens 10 Zeichen haben und darf nicht das bekannte Entwicklungs-Passwort sein. Das Admin-Konto entsteht im Browser-Setup unter `/setup`.

## 3. Port zuweisen

1. Im Server unter **Network** eine Allokation anlegen bzw. die vorhandene notieren (z. B. `25565` auf der Host-IP).
2. Denselben Wert in der Variable **Port** (`PORT`) eintragen.
3. Die App bindet an `0.0.0.0`, damit Wings den Port erreicht.

## 4. Installation

Die Installation startet automatisch beim ersten Serverstart (bzw. über **Settings → Reinstall Server**).
Das Installationsskript erledigt:

1. `apk add nodejs npm tar curl` (Alpine, Node.js ≥ 22; das Skript prüft die Node-Version)
2. Datenordner anlegen
3. `npm ci --omit=dev`
4. `npm run seed` (legt Datenbank, Demo-Einstellungen, Demo-Team und Statusdienste an – noch **kein** Admin-Konto)
5. Optional `npm run export` (`RUN_STATIC_EXPORT=1`)

Danach startet der Server mit dem Startbefehl **`node server.js`**. Im Konsole-Log erscheint:

```
NitroNode läuft auf http://0.0.0.0:3000 (production).
Nächster Schritt: Setup im Browser öffnen unter /setup
```

**Nach der Installation:** Die Server-Adresse bzw. Domain im Browser mit `/setup` öffnen (z. B. `https://domain.tld/setup`), die Schritte durchgehen und dabei das Admin-Konto anlegen. Danach unter `/login` einloggen. Solange das Setup nicht abgeschlossen ist, zeigen die öffentlichen Seiten die Demo-Vorschau; `/` leitet auf `/setup` um. Im Adminbereich unter **Einstellungen** und **Statusdienste** lassen sich später alle Inhalte ersetzen.

Auf Wunsch kannst du als Startbefehl auch `bash deploy/pterodactyl/start.sh` verwenden; das Skript setzt Standardwerte (u. a. `PORT` aus `SERVER_PORT`) und startet die App genauso.

### Admin-Passwort später zurücksetzen (Altweg)

Admin-E-Mail und neues Passwort in den Variablen setzen, dann in der Konsole `SEED_ADMIN=1 RESET_ADMIN_PASSWORD=1 npm run seed` ausführen – oder die Server-Installation mit diesen Variablen erneut anstoßen. Ohne `SEED_ADMIN=1` legt `npm run seed` nur Demo-Daten an und lässt Konten unverändert. Regulär werden Zugangsdaten und Einstellungen im Browser-Setup bzw. unter `/admin/einstellungen` gepflegt.

## 5. Backups

- **Panel-Backups:** Im Server unter **Backups** regelmäßige Backups anlegen. Das Server-Volume enthält die Datenbank (`data/nitronode.db`) und die App-Dateien.
- **Datenbank:** Vor Updates über den Adminbereich erstellt NitroNode automatisch ein SQLite-Backup unter `data/backups/` (bzw. im Backup-Ordner der App). Vor größeren Änderungen zusätzlich ein Panel-Backup anlegen.
- **Update:** Im Adminbereich unter **Updates** (nur Rolle `admin`) prüfen und installieren. Der Prozess beendet sich nach dem Update selbst; Pterodactyl startet den Server automatisch neu.

## Hinweise

- **Kein SSH nötig:** Alle Schritte laufen über Panel, Konsole und Dateimanager. Die Konsole ersetzt den SSH-Zugang (Logs, `npm`-Befehle, Neustart).
- **HTTPS:** Das Panel selbst liefert die App über die Allokation aus. Für eine eigene Domain mit HTTPS einen Reverse Proxy (nginx/Caddy) vor die Allokation setzen und dort `TRUST_PROXY=1` als zusätzliche Variable ergänzen.
- **Updates aus dem Adminbereich:** Die Update-Prüfung nutzt die GitHub-API (Standardquelle `https://github.com/Vxlancity/nitronode-website`, per `UPDATE_SOURCE` änderbar). Pterodactyl wird automatisch erkannt; ein Neustart wird angestoßen, sofern die Konsole den Prozess neu startet (bei Pterodactyl der Fall).
- **Lizenz:** Proprietär, siehe [LICENSE.md](../../LICENSE.md). Die Wasserzeichen „Made By Vxlancity · github.com/Vxlancity“ müssen sichtbar bleiben.
