'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const request = require('supertest');

const ROOT = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT, 'upload');
const ADMIN_EMAIL = 'admin@upload.test';
const ADMIN_PASSWORD = 'Admin-Upload-Passwort-2026!';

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

function tokenFrom(response) {
  const match = (response.text || '').match(/name="_csrf" value="([a-f0-9]+)"/);
  assert.ok(match, 'CSRF-Token muss im HTML vorhanden sein');
  return match[1];
}

test('Fertiger Server-Ordner upload/: vollständig, ohne Ballast, mit Lizenz und Anleitung, synchron zum Build-Skript', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-upload-build-'));
  try {
    assert.ok(fs.existsSync(UPLOAD_DIR), 'upload/ muss im Repository liegen');

    // Das Build-Skript erzeugt genau denselben Ordner (keine veralteten Dateien).
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-upload.js')], {
      cwd: ROOT,
      env: { ...process.env, UPLOAD_OUT_DIR: tmpDir },
      encoding: 'utf8',
    });
    const builtFiles = listFiles(tmpDir);
    const uploadFiles = listFiles(UPLOAD_DIR);
    assert.deepEqual(uploadFiles, builtFiles, 'upload/ muss dem Ergebnis von npm run build:upload entsprechen');
    for (const file of uploadFiles) {
      assert.ok(
        fs.readFileSync(path.join(UPLOAD_DIR, file)).equals(fs.readFileSync(path.join(tmpDir, file))),
        `upload/${file} muss mit dem Build-Ergebnis übereinstimmen`
      );
    }

    // Alles, was für Server, Setup, Login, Adminbereich und Updater nötig ist.
    for (const required of [
      'ANLEITUNG.md',
      'LICENSE.md',
      'README.md',
      'site-content.json',
      '.env.example',
      '.nvmrc',
      'package.json',
      'package-lock.json',
      'server.js',
      'install.sh',
      'update.sh',
      'uninstall.sh',
      'src/app.js',
      'src/config.js',
      'src/db.js',
      'src/featherpanel.js',
      'src/mailer.js',
      'src/email-verification.js',
      'src/site-content.js',
      'src/updater.js',
      'src/routes/setup.js',
      'src/routes/admin.js',
      'views/home.ejs',
      'views/login.ejs',
      'views/admin/updates.ejs',
      'views/admin/user-edit.ejs',
      'views/setup/welcome.ejs',
      'public/css/site.css',
      'public/css/admin.css',
      'public/css/setup.css',
      'public/js/setup.js',
      'scripts/migrate.js',
      'scripts/seed.js',
      'scripts/export-content.js',
      'scripts/export-static.js',
      'deploy/pterodactyl/egg-nitronode.json',
    ]) {
      assert.ok(uploadFiles.includes(required), `upload/${required} muss vorhanden sein`);
    }

    // Keine Abhängigkeiten, Datenbank, Geheimnisse, Git-Inhalte oder Build-Ausgaben.
    for (const file of uploadFiles) {
      assert.doesNotMatch(file, /(^|\/)(node_modules|\.git|dist|\.github|backups|\.qa|shots)(\/|$)/, `Unpassender Pfad in upload/: ${file}`);
      assert.doesNotMatch(file, /\.(db|db-wal|db-shm|sqlite|sqlite3|zip|tar\.gz|tgz|log)$/i, `Unpassende Datei in upload/: ${file}`);
      assert.notEqual(file, '.env', '.env darf nicht in upload/ sein');
      assert.notEqual(file, 'upload', 'upload/ darf sich nicht selbst enthalten');
    }
    assert.equal(fs.existsSync(path.join(UPLOAD_DIR, 'node_modules')), false);
    assert.equal(fs.existsSync(path.join(UPLOAD_DIR, '.git')), false);
    assert.equal(fs.existsSync(path.join(UPLOAD_DIR, '.env')), false);
    assert.equal(fs.existsSync(path.join(UPLOAD_DIR, 'data')), false);
    assert.equal(fs.existsSync(path.join(UPLOAD_DIR, 'dist')), false);

    // Lizenz liegt bei und ist identisch mit der Repo-Lizenz.
    const license = fs.readFileSync(path.join(UPLOAD_DIR, 'LICENSE.md'), 'utf8');
    assert.equal(license, fs.readFileSync(path.join(ROOT, 'LICENSE.md'), 'utf8'));
    assert.match(license, /# NitroNode Lizenz/);
    assert.match(license, /Copyright \(c\) 2026 Vxlancity/);
    assert.match(license, /Made By Vxlancity/);
    assert.match(license, /https:\/\/github\.com\/Vxlancity/);

    // Kurze Anleitung mit Download, Kopieren, install.sh bzw. npm ci && npm start und /setup.
    const anleitung = fs.readFileSync(path.join(UPLOAD_DIR, 'ANLEITUNG.md'), 'utf8');
    assert.match(anleitung, /herunterladen/i);
    assert.match(anleitung, /Zielordner/i);
    assert.match(anleitung, /bash install\.sh/);
    assert.match(anleitung, /npm ci && npm start/);
    assert.match(anleitung, /\/setup/);
    assert.match(anleitung, /LICENSE\.md/);
    assert.match(anleitung, /Made By Vxlancity/);
    assert.match(anleitung, /https:\/\/github\.com\/Vxlancity/);
    assert.match(anleitung, /ohne `\.git`/);
    assert.match(anleitung, /SHA-256/);

    // Screenshot-Links in der Server-Kopie zeigen auf die Dateien im GitHub-Repository.
    const uploadReadme = fs.readFileSync(path.join(UPLOAD_DIR, 'README.md'), 'utf8');
    assert.doesNotMatch(uploadReadme, /\]\(docs\/screenshots\//, 'upload/README.md darf nicht auf fehlende lokale Screenshots verweisen');

    // Node 22 und ausführbare Skripte.
    const pkg = JSON.parse(fs.readFileSync(path.join(UPLOAD_DIR, 'package.json'), 'utf8'));
    assert.equal(pkg.engines.node, '22.x');
    assert.equal(pkg.license, 'SEE LICENSE IN LICENSE.md');
    // Keine Repository-Skripte, die im Server-Ordner auf fehlende Dateien zeigen.
    assert.equal('build:upload' in pkg.scripts, false, 'build:upload darf nicht in upload/package.json stehen');
    assert.equal('test' in pkg.scripts, false, 'test darf nicht in upload/package.json stehen');
    assert.equal(pkg.scripts.export, 'node scripts/export-static.js');
    for (const [name, command] of Object.entries(pkg.scripts)) {
      const direct = command.match(/^node (?:--watch )?(\S+\.js)$/);
      if (direct) {
        assert.ok(
          fs.existsSync(path.join(UPLOAD_DIR, direct[1])),
          `upload/package.json: Skript ${name} verweist auf fehlende Datei ${direct[1]}`
        );
      }
    }
    // Lockfile und package.json müssen zusammenpassen (npm ci im Upload-Ordner).
    const uploadLock = JSON.parse(fs.readFileSync(path.join(UPLOAD_DIR, 'package-lock.json'), 'utf8'));
    assert.equal(uploadLock.name, pkg.name);
    assert.equal(uploadLock.version, pkg.version);
    assert.equal(uploadLock.packages[''].version, pkg.version);
    assert.match(
      fs.readFileSync(path.join(UPLOAD_DIR, 'README.md'), 'utf8'),
      /^> \*\*Hinweis zu diesem Ordner:\*\*/
    );
    // Der Inhaltssnapshot in upload/ ist eingerichtet und enthält keine Konten oder Geheimnisse.
    const uploadSnapshotRaw = fs.readFileSync(path.join(UPLOAD_DIR, 'site-content.json'), 'utf8');
    const uploadSnapshot = JSON.parse(uploadSnapshotRaw);
    assert.equal(uploadSnapshot.format, 1);
    assert.equal(uploadSnapshot.settings.setup_complete, '1');
    assert.ok(uploadSnapshot.team.length > 0);
    assert.ok(uploadSnapshot.services.length > 0);
    assert.doesNotMatch(uploadSnapshotRaw, /password_hash|nitronode\.sid|"users"|"sessions"|"contact_messages"/);
    assert.equal(uploadSnapshotRaw, fs.readFileSync(path.join(ROOT, 'site-content.json'), 'utf8'));
    // Der Root-Build aktualisiert erst den Inhaltssnapshot, dann upload/ und den statischen Export.
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.match(
      rootPkg.scripts.export,
      /node scripts\/export-content\.js && node scripts\/build-upload\.js && node scripts\/export-static\.js/
    );
    for (const script of ['install.sh', 'update.sh', 'uninstall.sh']) {
      assert.ok(fs.statSync(path.join(UPLOAD_DIR, script)).mode & 0o111, `${script} muss ausführbar sein`);
      execFileSync('bash', ['-n', path.join(UPLOAD_DIR, script)], { encoding: 'utf8' });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Upload-Kopie läuft ohne .git: Server startet, Setup, Login und Adminbereich funktionieren', async () => {
  const copyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-upload-run-'));
  try {
    fs.cpSync(UPLOAD_DIR, copyDir, { recursive: true });
    assert.equal(fs.existsSync(path.join(copyDir, '.git')), false, 'Die Kopie hat kein .git');
    assert.equal(fs.existsSync(path.join(copyDir, 'node_modules')), false, 'Die Kopie enthält kein node_modules');
    // Abhängigkeiten für den Test aus dem Repo bereitstellen (auf dem Server erledigt das npm ci).
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copyDir, 'node_modules'), 'dir');

    // Module bewusst aus der Kopie laden, nicht aus dem Repo.
    const copyConfig = require(path.join(copyDir, 'src', 'config.js'));
    const copyDb = require(path.join(copyDir, 'src', 'db.js'));
    const copySeed = require(path.join(copyDir, 'src', 'seed.js'));
    const copyApp = require(path.join(copyDir, 'src', 'app.js'));

    const dbPath = path.join(copyDir, 'data', 'nitronode.db');
    const config = copyConfig.loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-fuer-upload-kopie-mit-ausreichender-laenge-1234567890',
      UPDATE_SKIP_INSTALL: '1',
      UPDATE_API_BASE: 'http://127.0.0.1:9',
    });
    const db = copyDb.openDatabase(dbPath);
    try {
      copySeed.seedDefaults(db);
      const app = copyApp.createApp({ db, config });

      // Frischer Stand: Setup ist offen, geschützte Seiten leiten dorthin.
      const freshRoot = await request(app).get('/');
      assert.equal(freshRoot.status, 302);
      assert.equal(freshRoot.headers.location, '/setup');
      const welcome = await request(app).get('/setup');
      assert.equal(welcome.status, 200);
      assert.match(welcome.text, /Willkommen bei/);
      assert.match(welcome.text, /Schritt 01 \/ 07/);
      const publicPage = await request(app).get('/status');
      assert.equal(publicPage.status, 200);
      assert.match(publicPage.text, /Hosting-Plattform/);

      // Admin anlegen (entspricht dem Abschluss des Browser-Setups): Setup ist gesperrt,
      // Login und Adminbereich funktionieren.
      copySeed.ensureAdmin(db, config);
      const blocked = await request(app).get('/setup');
      assert.equal(blocked.status, 403);

      const agent = request.agent(app);
      const loginPage = await agent.get('/login');
      assert.equal(loginPage.status, 200);
      assert.match(loginPage.text, /Anmelden/);
      const login = await agent.post('/login').type('form').send({
        _csrf: tokenFrom(loginPage),
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      });
      assert.equal(login.status, 302);
      const dashboard = await agent.get('/admin');
      assert.equal(dashboard.status, 200);
      assert.match(dashboard.text, /Updates/);
      assert.match(dashboard.text, /Made By/);
      const account = await agent.get('/konto');
      assert.equal(account.status, 200);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(copyDir, { recursive: true, force: true });
  }
});
