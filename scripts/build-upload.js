'use strict';

/**
 * Baut den fertigen Server-Ordner `upload/`: die komplette NitroNode-App
 * (Website, Server, Setup, Login, Konto, Adminbereich und Updater) ohne
 * node_modules, Datenbank, .env, .git oder Build-Ausgaben. Der Ordner liegt
 * im Repository und kann direkt heruntergeladen und auf einen Server kopiert
 * werden.
 *
 * Aufruf: npm run build:upload (oder node scripts/build-upload.js)
 * UPLOAD_OUT_DIR überschreibt das Ziel (nur für Tests).
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.resolve(process.env.UPLOAD_OUT_DIR || path.join(ROOT, 'upload'));

// Alles, was auf einem Server zum Laufen gebraucht wird – nichts, was nicht
// hineingehört (keine Abhängigkeiten, keine Datenbank, keine Geheimnisse, kein Git).
const ROOT_FILES = [
  '.env.example',
  '.nvmrc',
  'ANLEITUNG.md',
  'LICENSE.md',
  'README.md',
  'site-content.json',
  'install.sh',
  'package-lock.json',
  'package.json',
  'server.js',
  'uninstall.sh',
  'update.sh',
];

const DIRECTORIES = ['src', 'views', 'public', 'scripts', 'deploy'];
const EXCLUDED_FILES = new Set(['scripts/build-upload.js']);
const EXCLUDED_NAMES = new Set(['.DS_Store', 'Thumbs.db', '.env']);

const ANLEITUNG = `# NitroNode – vollständige Server-App (echte Website)

Dieser Ordner enthält die komplette, echte NitroNode-Website mit Server-Teil:
Setup-Assistent, Login und Kundenkonto, Adminbereich, Statusseite, Meldungen,
Kontaktformular und den Updater. Das ist der Haupt-Download für die richtige
Seite zum Nutzen – mit eigenen Inhalten aus der Datenbank. Er ist für einen
Server mit **Node.js 22** gedacht. Datenbank, \`.env\` und \`node_modules\` kommen
erst auf dem Server dazu.

> **Abgrenzung zum statischen Export:** \`npm run export\` erzeugt aus der
> Datenbank (bzw. \`site-content.json\`) die öffentlichen Seiten als statischen
> Export (\`dist/\` und \`nitronode-static.zip\`) für reine Webhoster ohne Node.js.
> Dieser statische Export zeigt die echten öffentlichen Inhalte, hat aber
> **kein Setup, kein Login, kein Konto, keinen Adminbereich, kein
> Kontaktformular und keinen Updater** – diese Funktionen laufen nur in dieser
> Server-App.

## Inhalt

- \`server.js\`, \`src/\`, \`views/\`, \`public/\` – die komplette App
- \`site-content.json\` – öffentlicher Inhaltssnapshot für den statischen Export (ohne Nutzerkonten, Sitzungen und Kontaktnachrichten)
- \`package.json\`, \`package-lock.json\` – Abhängigkeiten (Installation mit \`npm ci\`)
- \`.env.example\` – Vorlage für die Konfiguration
- \`install.sh\` – Installer für Debian/Ubuntu (Node 22, systemd, nginx, Let's Encrypt)
- \`update.sh\`, \`uninstall.sh\` – Update- und Deinstallationsskript für SSH
- \`scripts/\`, \`deploy/\` – Migrationen, Seed, Inhaltsexport, statischer Export, FTP-Upload, Pterodactyl-Egg
- \`README.md\` – vollständige Dokumentation
- \`LICENSE.md\` – **NitroNode Lizenz** (Copyright 2026 Vxlancity)

Nicht enthalten: \`node_modules/\`, \`data/\` (Datenbank und Backups), \`.env\`,
\`.git/\`, \`dist/\`, \`nitronode-static.zip\`, \`.github/\` und die Tests.

## So geht's

1. Dieses Server-Paket herunterladen und entpacken: im GitHub-Release
   \`nitronode-<version>.tar.gz\` (enthält den Ordner \`nitronode-<version>/\`)
   oder im Repository den Ordner \`upload/\` (z. B. *Code → Download ZIP*).
2. Den **Inhalt** des Ordners auf den Server in den Zielordner kopieren
   (z. B. \`/opt/nitronode\` oder einen eigenen Webspace-Ordner).
3. Entweder:
   - auf Debian/Ubuntu mit root: \`sudo bash install.sh\` ausführen und den
     Anweisungen folgen (richtet Node 22, \`.env\`, Abhängigkeiten, Datenbank,
     systemd, nginx und Let's Encrypt ein), **oder**
   - selbst starten: \`.env.example\` nach \`.env\` kopieren und in \`.env\` ein
     sicheres \`SESSION_SECRET\` setzen (z. B. \`openssl rand -hex 48\`), dann
     \`npm ci && npm start\` ausführen. Für Produktion zusätzlich \`NODE_ENV=production\`
     setzen.
4. \`https://<domain>/setup\` im Browser öffnen und das Setup abschließen
   (Admin-Konto und Website-Inhalte anlegen). Danach unter \`https://<domain>/login\`
   anmelden; der Adminbereich liegt unter \`https://<domain>/admin\`.
5. Optional: Inhalte unter **Adminbereich → Einstellungen / Status** pflegen und
   danach mit \`npm run content:export\` den Snapshot \`site-content.json\`
   aktualisieren, wenn die öffentlichen Seiten ohne Datenbank gebaut werden
   sollen (z. B. auf GitHub Pages).
6. Optional: **FeatherPanel-Anbindung** unter **Adminbereich → Einstellungen →
   FeatherPanel-Anbindung** (oder im Setup-Schritt „Website“) mit FeatherPanel-
   Adresse und API-Key einrichten. Dann legt jede Registrierung automatisch ein
   FeatherPanel-Konto mit einem zufälligen Passwort an, das der Nutzer genau
   einmal auf \`/konto\` sieht. Ohne API-Key bleibt die Registrierung wie bisher.
   Der Key wird nie öffentlich angezeigt und nicht in den statischen Export
   übernommen.
7. Optional: **E-Mail-Versand und E-Mail-Bestätigung** unter **Adminbereich →
   Einstellungen → E-Mail & Bestätigung** einrichten: SMTP-Host, Port,
   Verschlüsselung (STARTTLS oder SSL/TLS), Benutzername, Passwort,
   Absenderadresse und Absendername. Mit „Testmail senden“ den Versand an eine
   eigene Adresse prüfen. Der Schalter „E-Mail-Bestätigung bei Registrierung“
   ist standardmäßig aus; eingeschaltet erhält jede neue Registrierung einen
   6-stelligen Code per Mail (15 Minuten gültig, höchstens 5 Versuche) und das
   Konto wird erst nach der Eingabe unter \`/register/bestaetigen\` aktiv. Mit
   FeatherPanel entsteht das Panel-Konto erst nach der Bestätigung. Ohne
   vollständige SMTP-Daten lässt sich der Schalter nicht einschalten; das
   SMTP-Passwort wird nie angezeigt, nie geloggt und nicht exportiert.

## Updater

Adminbereich → **Updates** funktioniert auch ohne \`.git\`: Der Updater
liest die Version aus \`package.json\`, prüft das neueste GitHub-Release,
lädt das Release-Archiv \`nitronode-<version>.tar.gz\`, prüft die SHA-256-Prüfsumme
(und optional die Ed25519-Signatur), sichert Datenbank und App-Dateien, ersetzt
die App-Dateien und behält \`data/\`, \`.env\` und \`node_modules/\`. Ein Git-Checkout
ist nicht nötig.

## Lizenz

Es gilt die **NitroNode Lizenz** in \`LICENSE.md\` (Copyright 2026 Vxlancity).
Das sichtbare Wasserzeichen **„Made By Vxlancity“** mit Link auf
https://github.com/Vxlancity muss sichtbar bleiben und darf nicht entfernt
werden. Das gilt auch für diesen heruntergeladenen Ordner.
`;

function assertSafeOutDir(outDir) {
  const rawResolved = path.resolve(outDir);
  const resolved = fs.existsSync(rawResolved) ? fs.realpathSync(rawResolved) : rawResolved;
  const rootReal = fs.realpathSync(ROOT);
  const defaultUpload = path.join(rootReal, 'upload');

  if (resolved === path.parse(resolved).root) {
    throw new Error('UPLOAD_OUT_DIR darf nicht das Wurzelverzeichnis sein.');
  }
  if (resolved === rootReal) {
    throw new Error('UPLOAD_OUT_DIR darf nicht das Projektverzeichnis selbst sein.');
  }
  const rootInsideOut = path.relative(resolved, rootReal);
  if (rootInsideOut === '' || (!rootInsideOut.startsWith('..') && !path.isAbsolute(rootInsideOut))) {
    throw new Error('UPLOAD_OUT_DIR darf kein übergeordnetes Verzeichnis des Projekts sein.');
  }
  if (resolved === defaultUpload) return;
  const relToRoot = path.relative(rootReal, resolved);
  if (!relToRoot.startsWith('..') && !path.isAbsolute(relToRoot)) {
    throw new Error('UPLOAD_OUT_DIR darf innerhalb des Projekts nur der Ordner upload/ sein.');
  }
}

// Im Server-Ordner gibt es weder Repository-Tests noch das Build-Skript. Die
// package.json wird deshalb angepasst, damit kein Skript auf fehlende Dateien zeigt.
function uploadPackageJson(source) {
  const pkg = JSON.parse(fs.readFileSync(source, 'utf8'));
  pkg.scripts.export = 'node scripts/export-static.js';
  delete pkg.scripts['build:upload'];
  delete pkg.scripts.test;
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

const README_SCREENSHOT_BASE = 'https://raw.githubusercontent.com/Vxlancity/nitronode-website/main/docs/screenshots/';

const UPLOAD_README_NOTE = `> **Hinweis zu diesem Ordner:** Dies ist die vollständige Server-Kopie (echte NitroNode-App mit Website, Setup, Login, Konto, Adminbereich und Updater) aus \`upload/\`.\n> Repository-Befehle wie \`npm test\` oder \`npm run build:upload\` sowie\n> \`.github/\` und \`tests/\` stehen nur in der vollständigen Projektablage zur\n> Verfügung. Für den Server reichen \`npm ci\`, \`npm start\`, \`npm run seed\`,\n> \`npm run migrate\`, \`npm run content:export\`, \`npm run export\`, \`install.sh\`, \`update.sh\` und\n> \`uninstall.sh\`. Der statische Export (\`dist/\`, \`nitronode-static.zip\`) enthält nur die öffentlichen Seiten ohne Server-Funktionen.\n\n`;

function copyDir(sourceDir, destDir, relativeBase) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) continue;
    const sourcePath = path.join(sourceDir, entry.name);
    const relative = `${relativeBase}/${entry.name}`;
    if (EXCLUDED_FILES.has(relative)) continue;
    const destPath = path.join(destDir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      copyDir(sourcePath, destPath, relative);
    } else if (entry.isFile()) {
      fs.copyFileSync(sourcePath, destPath);
      fs.chmodSync(destPath, fs.statSync(sourcePath).mode & 0o777);
    }
  }
}

function listFiles(dir) {
  const files = [];
  (function walk(current, relative) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) files.push(rel);
    }
  })(dir, '');
  return files;
}

function buildUpload() {
  assertSafeOutDir(OUT_DIR);
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const file of ROOT_FILES) {
    if (file === 'ANLEITUNG.md') {
      fs.writeFileSync(path.join(OUT_DIR, 'ANLEITUNG.md'), ANLEITUNG, 'utf8');
      continue;
    }
    const source = path.join(ROOT, file);
    if (!fs.existsSync(source)) {
      throw new Error(`Datei fehlt für den Upload-Ordner: ${file}`);
    }
    const dest = path.join(OUT_DIR, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (file === 'package.json') {
      fs.writeFileSync(dest, uploadPackageJson(source), 'utf8');
    } else if (file === 'README.md') {
      // Screenshots liegen im Repository unter docs/screenshots/; im Server-Ordner
      // zeigen die Bildlinks direkt auf die Dateien im GitHub-Repository.
      const readme = fs.readFileSync(source, 'utf8').replace(/\]\(docs\/screenshots\//g, `](${README_SCREENSHOT_BASE}`);
      fs.writeFileSync(dest, `${UPLOAD_README_NOTE}${readme}`, 'utf8');
    } else {
      fs.copyFileSync(source, dest);
      fs.chmodSync(dest, fs.statSync(source).mode & 0o777);
    }
  }

  for (const dir of DIRECTORIES) {
    const source = path.join(ROOT, dir);
    if (!fs.existsSync(source)) {
      throw new Error(`Ordner fehlt für den Upload-Ordner: ${dir}`);
    }
    copyDir(source, path.join(OUT_DIR, dir), dir);
  }

  return { outDir: OUT_DIR, files: listFiles(OUT_DIR) };
}

function main() {
  try {
    const { outDir, files } = buildUpload();
    console.log(`Server-Ordner gebaut: ${path.relative(ROOT, outDir) || outDir} (${files.length} Dateien)`);
  } catch (error) {
    console.error('Server-Ordner fehlgeschlagen:', error.message);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { buildUpload, OUT_DIR, ROOT_FILES, DIRECTORIES, ANLEITUNG };
