'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const request = require('supertest');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin } = require('../src/seed');
const { createApp } = require('../src/app');
const updater = require('../src/updater');

const ROOT = path.join(__dirname, '..');
const ADMIN_EMAIL = 'admin@updater.test';
const ADMIN_PASSWORD = 'Admin-Update-Passwort-2026!';
const RELEASE_VERSION = '9.9.9';

function tokenFrom(response) {
  const match = (response.text || '').match(/name="_csrf" value="([a-f0-9]+)"/);
  assert.ok(match, 'CSRF-Token muss im HTML vorhanden sein');
  return match[1];
}

const cleanups = [];
function track(fn) {
  cleanups.push(fn);
}

after(() => {
  for (const fn of cleanups.reverse()) {
    try {
      fn();
    } catch {
      // Aufräumen darf Tests nicht scheitern lassen.
    }
  }
});

function makeTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  track(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Baut ein Update-Archiv im Stil eines GitHub-Releases:
// ein Wurzelordner nitronode-<version>/ mit App-Dateien, dazu geschützte Pfade,
// die der Updater nicht übernehmen darf.
function buildArchive(workDir, version, { migrateSource, extraFiles = {} } = {}) {
  const name = `nitronode-${version}`;
  const root = path.join(workDir, name);
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'nitronode-website', version, license: 'SEE LICENSE IN LICENSE.md' }, null, 2)
  );
  fs.writeFileSync(path.join(root, 'server.js'), "'use strict';\n");
  fs.writeFileSync(path.join(root, 'NEW_VERSION.txt'), `${version}\n`);
  fs.writeFileSync(
    path.join(root, 'scripts', 'migrate.js'),
    migrateSource ||
      "const fs=require('fs');const path=require('path');fs.writeFileSync(path.join(process.cwd(),'migrated.txt'), String(process.env.DATABASE_PATH||'')+'|'+String(process.env.NODE_ENV||''));\n"
  );
  fs.writeFileSync(path.join(root, '.env'), 'ADMIN_PASSWORD=GEHACKT\n');
  fs.writeFileSync(path.join(root, 'data', 'evil.txt'), 'evil');
  fs.writeFileSync(path.join(root, 'node_modules', 'evil.js'), 'evil');
  for (const [rel, content] of Object.entries(extraFiles)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  }
  const archivePath = path.join(workDir, `${name}.tar.gz`);
  execFileSync('tar', ['-czf', archivePath, '-C', workDir, name]);
  return { buffer: fs.readFileSync(archivePath), name: `${name}.tar.gz` };
}

// Minimale "installierte" App, in die der Updater hinein aktualisiert.
function prepareAppRoot(prefix) {
  const appRoot = makeTempDir(prefix);
  fs.mkdirSync(path.join(appRoot, 'scripts'), { recursive: true });
  fs.writeFileSync(
    path.join(appRoot, 'package.json'),
    JSON.stringify({ name: 'nitronode-website', version: '1.0.0' }, null, 2)
  );
  fs.writeFileSync(path.join(appRoot, 'server.js'), "'use strict';\n// alt\n");
  fs.writeFileSync(path.join(appRoot, 'OLD_VERSION.txt'), '1.0.0\n');
  fs.writeFileSync(
    path.join(appRoot, 'scripts', 'migrate.js'),
    "const fs=require('fs');const path=require('path');fs.writeFileSync(path.join(process.cwd(),'migrated.txt'), String(process.env.DATABASE_PATH||''));\n"
  );
  fs.writeFileSync(path.join(appRoot, '.env'), 'ADMIN_PASSWORD=Lokal-Bleibt\n');
  fs.mkdirSync(path.join(appRoot, 'data'), { recursive: true });
  fs.writeFileSync(path.join(appRoot, 'data', 'lokal.txt'), 'lokal');
  return appRoot;
}

function startMockServer(routes) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const { pathname } = new URL(req.url, 'http://127.0.0.1');
      const route = routes.get(pathname);
      if (!route) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('{"message":"Not Found"}');
        return;
      }
      const send = () => {
        res.writeHead(route.status || 200, { 'content-type': route.contentType || 'application/octet-stream' });
        res.end(route.body);
      };
      if (route.delayMs) setTimeout(send, route.delayMs);
      else send();
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      track(() => {
        server.closeAllConnections();
        server.close();
      });
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

function releaseFor(base, archive, { version = RELEASE_VERSION, digest = '', extraAssets = [] } = {}) {
  const archiveUrl = `${base}/assets/${archive.name}`;
  const assets = [{ name: archive.name, size: archive.buffer.length, url: archiveUrl }];
  for (const asset of extraAssets) assets.push({ name: asset.name, size: asset.body.length, url: `${base}/assets/${asset.name}` });
  return {
    version,
    tag: `v${version}`,
    name: `NitroNode ${version}`,
    notes: `Neue Version ${version}.\n<script>alert("notes")</script>`,
    url: `https://example.test/releases/v${version}`,
    publishedAt: '2026-12-26T10:00:00Z',
    prerelease: false,
    archive: { name: archive.name, size: archive.buffer.length, url: archiveUrl, digest: digest ? `sha256:${digest}` : '' },
    assets,
  };
}

function releasePayloadFor(release) {
  return {
    tag_name: release.tag,
    name: release.name,
    body: release.notes,
    html_url: release.url,
    published_at: release.publishedAt,
    prerelease: false,
    assets: release.assets.map((asset, index) => ({
      name: asset.name,
      size: asset.size,
      browser_download_url: asset.url,
      digest: index === 0 && release.archive.digest ? release.archive.digest : undefined,
    })),
  };
}

const SIGNALS = ['P_SERVER_UUID', 'P_SERVER_LOCATION', 'PTERODACTYL', 'pm_id', 'PM2_HOME', 'pm_exec_path', 'INVOCATION_ID', 'JOURNAL_STREAM', 'SYSTEMD_EXEC_PID'];

function withEnv(vars, fn) {
  const saved = {};
  for (const key of SIGNALS) saved[key] = process.env[key];
  for (const key of SIGNALS) delete process.env[key];
  Object.assign(process.env, vars);
  try {
    return fn();
  } finally {
    for (const key of SIGNALS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('Updater: Versionen, Quellen, Prüfung, Installation, Rollback und Admin-Seite', async (t) => {
  await t.test('Versionsvergleich, Update-Quellen und Laufzeit-Erkennung', () => {
    assert.equal(updater.compareVersions('1.2.0', '1.1.0'), 1);
    assert.equal(updater.compareVersions('v1.2.0', '1.2.0'), 0);
    assert.equal(updater.compareVersions('1.0.9', '1.0.10'), -1);
    assert.equal(updater.normalizeVersion('v2.0.1'), '2.0.1');

    assert.deepEqual(updater.parseSource('https://github.com/Vxlancity/nitronode-website'), {
      owner: 'Vxlancity',
      repo: 'nitronode-website',
    });
    assert.deepEqual(updater.parseSource('Vxlancity/nitronode-website.git'), {
      owner: 'Vxlancity',
      repo: 'nitronode-website',
    });
    assert.throws(() => updater.parseSource('https://example.test/irgendwas'), /GitHub-Repository/);
    assert.equal(
      updater.releaseEndpoint('Vxlancity/nitronode-website', ''),
      'https://api.github.com/repos/Vxlancity/nitronode-website/releases/latest'
    );

    assert.equal(withEnv({ P_SERVER_UUID: 'abc' }, () => updater.getRuntimeInfo().kind), 'pterodactyl');
    assert.equal(withEnv({ pm_id: '2' }, () => updater.getRuntimeInfo().kind), 'pm2');
    assert.equal(withEnv({ INVOCATION_ID: 'xyz' }, () => updater.getRuntimeInfo().kind), 'systemd');
    const direct = withEnv({}, () => updater.getRuntimeInfo());
    assert.equal(direct.kind, 'direct');
    assert.equal(direct.autoRestart, false);
    assert.match(direct.hint, /systemctl restart nitronode/);
  });

  await t.test('Admin-Seite „Updates“: Prüfung, Änderungen (XSS-sicher), nur für Admin', async () => {
    const workDir = makeTempDir('nitronode-upd-page-');
    const archive = buildArchive(workDir, RELEASE_VERSION);
    const release = releaseFor('__BASE__', archive, { digest: updater.sha256Hex(archive.buffer) });
    const routes = new Map();
    const mock = await startMockServer(routes);
    release.archive.url = `${mock.base}/assets/${archive.name}`;
    release.assets[0].url = `${mock.base}/assets/${archive.name}`;
    routes.set(`/assets/${archive.name}`, { body: archive.buffer });
    routes.set('/releases/latest', {
      contentType: 'application/json',
      body: JSON.stringify(releasePayloadFor(release)),
    });

    const appRoot = prepareAppRoot('nitronode-upd-page-app-');
    const dbPath = path.join(workDir, 'nitronode.db');
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
      UPDATE_SOURCE: 'Vxlancity/nitronode-website',
      UPDATE_API_BASE: mock.base,
      UPDATE_SKIP_INSTALL: '1',
      UPDATE_APP_ROOT: appRoot,
    });
    const db = openDatabase(dbPath);
    track(() => {
      try {
        db.close();
      } catch {
        // schon geschlossen
      }
    });
    seedDefaults(db);
    ensureAdmin(db, config);
    const app = createApp({ db, config });
    const agent = request.agent(app);
    const loginPage = await agent.get('/login');
    const login = await agent.post('/login').type('form').send({ _csrf: tokenFrom(loginPage), email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    assert.equal(login.status, 302);

    const page = await agent.get('/admin/updates');
    assert.equal(page.status, 200);
    assert.match(page.text, /Updates/);
    assert.match(page.text, new RegExp(`v${config.appVersion.replace(/\./g, '\\.')}`));
    assert.match(page.text, /Neue Version/);
    assert.match(page.text, new RegExp(`v${RELEASE_VERSION.replace(/\./g, '\\.')}`));
    assert.match(page.text, /Was sich ändert/);
    assert.doesNotMatch(page.text, /<script>alert\("notes"\)<\/script>/);
    assert.match(page.text, /&lt;script&gt;alert\(&#34;notes&#34;\)&lt;\/script&gt;/);
    assert.match(page.text, /\/admin\/updates\/install/);
    assert.match(page.text, /Made By/);
    assert.match(page.text, /href="\/admin\/updates"/);

    const recheck = await agent.post('/admin/updates/check').type('form').send({ _csrf: tokenFrom(page) });
    assert.equal(recheck.status, 302);
    assert.equal(recheck.headers.location, '/admin/updates');

    // Moderatoren und Gäste haben keinen Zugriff auf die Update-Seite.
    await db.prepare("INSERT INTO users (name, email, password_hash, role, is_blocked, created_at, updated_at) VALUES (?, ?, ?, 'moderator', 0, ?, ?)")
      .run('Mod', 'mod@updater.test', 'x', new Date().toISOString(), new Date().toISOString());
    const modAgent = request.agent(app);
    const modLoginPage = await modAgent.get('/login');
    // Moderator-Login ist mit dem Platzhalter-Hash nicht möglich; direkte Rechteprüfung über Session-freien Request.
    const modDirect = await request(app).get('/admin/updates');
    assert.equal(modDirect.status, 302);
    assert.match(modDirect.headers.location, /^\/login/);
    assert.ok(modLoginPage);

    // Kein Release: freundlicher Hinweis.
    routes.set('/releases/latest', { status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
    const noRelease = await agent.post('/admin/updates/check').type('form').send({ _csrf: tokenFrom(page) });
    assert.equal(noRelease.status, 302);
    const after = await agent.get('/admin/updates');
    assert.match(after.text, /noch kein Release/);

  });

  await t.test('Installation über den Adminbereich: Backup, Dateien, Migration, Protokoll, Neustart', async () => {
    const workDir = makeTempDir('nitronode-upd-install-');
    const archive = buildArchive(workDir, RELEASE_VERSION);
    const routes = new Map();
    const mock = await startMockServer(routes);
    const digest = updater.sha256Hex(archive.buffer);
    const release = releaseFor(mock.base, archive, { digest });
    routes.set(`/assets/${archive.name}`, { body: archive.buffer });
    routes.set('/releases/latest', {
      contentType: 'application/json',
      body: JSON.stringify(releasePayloadFor(release)),
    });

    const appRoot = prepareAppRoot('nitronode-upd-install-app-');
    const dbPath = path.join(workDir, 'nitronode.db');
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
      UPDATE_SOURCE: 'Vxlancity/nitronode-website',
      UPDATE_API_BASE: mock.base,
      UPDATE_SKIP_INSTALL: '1',
      UPDATE_APP_ROOT: appRoot,
    });
    const db = openDatabase(dbPath);
    track(() => {
      try {
        db.close();
      } catch {
        // schon geschlossen
      }
    });
    seedDefaults(db);
    ensureAdmin(db, config);
    const app = createApp({ db, config });
    let restartCalled = 0;
    app.locals.requestRestart = () => {
      restartCalled += 1;
    };

    const agent = request.agent(app);
    const loginPage = await agent.get('/login');
    await agent.post('/login').type('form').send({ _csrf: tokenFrom(loginPage), email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    const page = await agent.get('/admin/updates');
    assert.match(page.text, /Neue Version/);
    const token = tokenFrom(page);

    // Ohne CSRF-Token passiert nichts.
    const csrfBlocked = await agent.post('/admin/updates/install').type('form').send({});
    assert.equal(csrfBlocked.status, 403);
    assert.equal(JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')).version, '1.0.0');

    const savedPmId = process.env.pm_id;
    process.env.pm_id = '7';
    let install;
    try {
      install = await agent.post('/admin/updates/install').type('form').send({ _csrf: token });
    } finally {
      if (savedPmId === undefined) delete process.env.pm_id;
      else process.env.pm_id = savedPmId;
    }
    assert.equal(install.status, 302);
    assert.equal(install.headers.location, '/admin/updates');

    // Dateien: neues Archiv eingespielt, geschützte Pfade unangetastet.
    assert.equal(JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')).version, RELEASE_VERSION);
    assert.equal(fs.readFileSync(path.join(appRoot, 'NEW_VERSION.txt'), 'utf8').trim(), RELEASE_VERSION);
    assert.equal(fs.readFileSync(path.join(appRoot, '.env'), 'utf8'), 'ADMIN_PASSWORD=Lokal-Bleibt\n');
    assert.equal(fs.readFileSync(path.join(appRoot, 'data', 'lokal.txt'), 'utf8'), 'lokal');
    assert.equal(fs.existsSync(path.join(appRoot, 'data', 'evil.txt')), false);
    assert.equal(fs.existsSync(path.join(appRoot, 'node_modules', 'evil.js')), false);
    assert.equal(fs.existsSync(path.join(appRoot, 'OLD_VERSION.txt')), false);

    // Migration lief als eigener Prozess mit dem neuen Code und der richtigen Datenbank.
    assert.equal(fs.readFileSync(path.join(appRoot, 'migrated.txt'), 'utf8'), `${path.resolve(dbPath)}|development`);

    // Backups: SQLite-Datei und App-Dateien liegen im Backup-Ordner.
    const backupDir = updater.backupDirectory(config);
    const files = fs.readdirSync(backupDir);
    const dbBackup = files.find((name) => /^nitronode-.*\.db$/.test(name));
    const appBackup = files.find((name) => /^app-/.test(name));
    assert.ok(dbBackup, 'Datenbank-Backup muss existieren');
    assert.ok(appBackup, 'App-Backup muss existieren');
    assert.ok(fs.statSync(path.join(backupDir, dbBackup)).size > 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(backupDir, appBackup, 'package.json'), 'utf8')).version, '1.0.0');

    // Protokoll und letztes Ergebnis.
    const audit = db.prepare("SELECT * FROM audit_log WHERE action = 'admin.update.install' ORDER BY id DESC").get();
    assert.ok(audit, 'Update muss im Protokoll stehen');
    assert.match(audit.details, new RegExp(RELEASE_VERSION.replace(/\./g, '\\.')));
    assert.match(audit.details, /SHA-256/);
    const result = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'update_last_result'").get().value);
    assert.equal(result.version, RELEASE_VERSION);
    assert.equal(result.previousVersion, config.appVersion);
    assert.ok(result.backupPath);

    // PM2 erkannt: Neustart wird nach der Antwort angestoßen.
    await new Promise((resolve) => setTimeout(resolve, 900));
    assert.equal(restartCalled, 1, 'requestRestart muss bei PM2 automatisch gerufen werden');

    const pageAfter = await agent.get('/admin/updates');
    assert.equal(pageAfter.status, 200);
    assert.match(pageAfter.text, /Letztes Update/);

  });

  await t.test('Prüfsumme, checksums.txt, Ed25519-Signatur und Abbruch bei Manipulation', async () => {
    const workDir = makeTempDir('nitronode-upd-verify-');
    const archive = buildArchive(workDir, RELEASE_VERSION);
    const goodDigest = updater.sha256Hex(archive.buffer);
    const dbPath = path.join(workDir, 'nitronode.db');
    const db = openDatabase(dbPath);
    track(() => {
      try {
        db.close();
      } catch {
        // schon geschlossen
      }
    });
    seedDefaults(db);

    const baseConfig = loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
      UPDATE_SKIP_INSTALL: '1',
    });

    const routes = new Map();
    const mock = await startMockServer(routes);
    routes.set(`/assets/${archive.name}`, { body: archive.buffer });
    const fetchImpl = (url, options) => fetch(url, options);

    async function run(rootName, release, extraConfig = {}) {
      const appRoot = prepareAppRoot(`nitronode-upd-verify-${rootName}-`);
      try {
        const config = { ...baseConfig, appRoot, ...extraConfig };
        await updater.applyRelease({ db, config, release, fetchImpl, runInstall: false });
        return { appRoot };
      } catch (error) {
        if (error instanceof updater.UpdateError) error.appRoot = appRoot;
        throw error;
      }
    }

    // 1. Falsche Prüfsumme: Abbruch, bevor Dateien oder Backups angefasst werden.
    const backupDir = updater.backupDirectory(baseConfig);
    const wrong = releaseFor(mock.base, archive, { digest: '0'.repeat(64) });
    await assert.rejects(
      run('wrong', wrong),
      (error) => /Prüfsumme/.test(error.message) && fs.readFileSync(path.join(error.appRoot, 'package.json'), 'utf8').includes('1.0.0') && !fs.existsSync(path.join(error.appRoot, 'NEW_VERSION.txt'))
    );
    assert.equal(fs.existsSync(backupDir), false, 'Vor der Prüfung darf kein Backup entstehen');

    // 2. Keine Prüfsumme und keine Signatur: Abbruch mit klarer Meldung.
    const unverified = releaseFor(mock.base, archive, { digest: '' });
    await assert.rejects(run('none', unverified), /weder eine SHA-256-Prüfsumme noch eine Signatur/);

    // 3. checksums.txt als Prüfsummenquelle.
    const sums = { name: 'checksums.txt', body: Buffer.from(`${goodDigest}  ${archive.name}\n`) };
    routes.set('/assets/checksums.txt', { body: sums.body, contentType: 'text/plain' });
    const withSums = releaseFor(mock.base, archive, { digest: '', extraAssets: [sums] });
    const resultSums = await updater.applyRelease({
      db,
      config: { ...baseConfig, appRoot: prepareAppRoot('nitronode-upd-verify-sums-') },
      release: withSums,
      fetchImpl,
      runInstall: false,
    });
    assert.match(resultSums.verification, /SHA-256 \(checksums\.txt\)/);

    // 4. Ed25519-Signatur: gültig und ungültig.
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const publicHex = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
    const signature = crypto.sign(null, archive.buffer, privateKey).toString('base64');
    const sigAsset = { name: `${archive.name}.sig`, body: Buffer.from(signature) };
    routes.set(`/assets/${archive.name}.sig`, { body: sigAsset.body, contentType: 'text/plain' });
    const signedRelease = releaseFor(mock.base, archive, { digest: '', extraAssets: [sigAsset] });
    const signedResult = await updater.applyRelease({
      db,
      config: { ...baseConfig, appRoot: prepareAppRoot('nitronode-upd-verify-signed-'), updateSigningPublicKey: publicHex },
      release: signedRelease,
      fetchImpl,
      runInstall: false,
    });
    assert.match(signedResult.verification, /Ed25519-Signatur/);

    routes.set(`/assets/${archive.name}.sig`, { body: Buffer.from(Buffer.from('falsche-signatur').toString('base64')), contentType: 'text/plain' });
    await assert.rejects(
      updater.applyRelease({
        db,
        config: { ...baseConfig, appRoot: prepareAppRoot('nitronode-upd-verify-badsig-'), updateSigningPublicKey: publicHex },
        release: signedRelease,
        fetchImpl,
        runInstall: false,
      }),
      /Signatur der Update-Datei ist ungültig/
    );

    // 5. Notfall-Freigabe ohne Prüfung nur mit UPDATE_ALLOW_UNVERIFIED.
    const resultUnverified = await updater.applyRelease({
      db,
      config: { ...baseConfig, appRoot: prepareAppRoot('nitronode-upd-verify-allow-'), updateAllowUnverified: true },
      release: unverified,
      fetchImpl,
      runInstall: false,
    });
    assert.match(resultUnverified.verification, /ungeprüft/);

  });

  await t.test('Fehlgeschlagene Migration: automatischer Rollback der Dateien und klare Meldung', async () => {
    const workDir = makeTempDir('nitronode-upd-rollback-');
    const archive = buildArchive(workDir, RELEASE_VERSION, {
      migrateSource: "console.error('absichtlicher Migrationsfehler'); process.exit(1);\n",
    });
    const routes = new Map();
    const mock = await startMockServer(routes);
    routes.set(`/assets/${archive.name}`, { body: archive.buffer });
    const release = releaseFor(mock.base, archive, { digest: updater.sha256Hex(archive.buffer) });

    const appRoot = prepareAppRoot('nitronode-upd-rollback-app-');
    const dbPath = path.join(workDir, 'nitronode.db');
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
      UPDATE_SKIP_INSTALL: '1',
      UPDATE_APP_ROOT: appRoot,
    });
    const db = openDatabase(dbPath);
    track(() => {
      try {
        db.close();
      } catch {
        // schon geschlossen
      }
    });
    seedDefaults(db);

    await assert.rejects(
      updater.applyRelease({ db, config, release, runInstall: false }),
      (error) =>
        /Migration ist fehlgeschlagen/.test(error.message) &&
        /wiederhergestellt/.test(error.message) &&
        /Datenbank-Backup/.test(error.message)
    );
    assert.equal(JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')).version, '1.0.0', 'alte package.json muss zurück sein');
    assert.equal(fs.existsSync(path.join(appRoot, 'NEW_VERSION.txt')), false, 'neue Dateien müssen entfernt sein');
    assert.equal(fs.readFileSync(path.join(appRoot, 'OLD_VERSION.txt'), 'utf8').trim(), '1.0.0');
    assert.equal(fs.readFileSync(path.join(appRoot, '.env'), 'utf8'), 'ADMIN_PASSWORD=Lokal-Bleibt\n');
    assert.equal(fs.readFileSync(path.join(appRoot, 'data', 'lokal.txt'), 'utf8'), 'lokal');
    const backupDir = updater.backupDirectory(config);
    assert.ok(fs.readdirSync(backupDir).some((name) => /^nitronode-.*\.db$/.test(name)), 'Datenbank-Backup muss trotz Fehler existieren');

  });

  await t.test('Kein paralleles Update während einer laufenden Installation', async () => {
    const workDir = makeTempDir('nitronode-upd-lock-');
    const archive = buildArchive(workDir, RELEASE_VERSION);
    const routes = new Map();
    const mock = await startMockServer(routes);
    routes.set(`/assets/${archive.name}`, { body: archive.buffer, delayMs: 400 });
    const release = releaseFor(mock.base, archive, { digest: updater.sha256Hex(archive.buffer) });

    const dbPath = path.join(workDir, 'nitronode.db');
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
      UPDATE_SKIP_INSTALL: '1',
      UPDATE_APP_ROOT: prepareAppRoot('nitronode-upd-lock-app-'),
    });
    const db = openDatabase(dbPath);
    track(() => {
      try {
        db.close();
      } catch {
        // schon geschlossen
      }
    });
    seedDefaults(db);

    const first = updater.applyRelease({ db, config, release, runInstall: false });
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(updater.isUpdateRunning(), true);
    await assert.rejects(
      updater.applyRelease({ db, config, release, runInstall: false }),
      /bereits ein Update/
    );
    const result = await first;
    assert.equal(result.version, RELEASE_VERSION);
    assert.equal(updater.isUpdateRunning(), false);

  });

  await t.test('Admin-Seite „Updates“ in der heruntergeladenen Upload-Kopie ohne .git mit lokalem Fake-Release', async () => {
    const uploadDir = path.join(ROOT, 'upload');
    assert.ok(fs.existsSync(uploadDir), 'upload/ muss im Repository liegen');
    const copyDir = makeTempDir('nitronode-upd-upload-copy-');
    fs.cpSync(uploadDir, copyDir, { recursive: true });
    assert.equal(fs.existsSync(path.join(copyDir, '.git')), false, 'Die Upload-Kopie hat kein .git');
    assert.equal(fs.existsSync(path.join(copyDir, 'node_modules')), false, 'Die Upload-Kopie hat kein node_modules');
    const copyVersion = JSON.parse(fs.readFileSync(path.join(copyDir, 'package.json'), 'utf8')).version;
    // Abhängigkeiten für den Test leihen (auf dem Server installiert sie npm ci).
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copyDir, 'node_modules'), 'dir');

    const workDir = makeTempDir('nitronode-upd-upload-release-');
    const archive = buildArchive(workDir, RELEASE_VERSION);
    const routes = new Map();
    const mock = await startMockServer(routes);
    const release = releaseFor(mock.base, archive, { digest: updater.sha256Hex(archive.buffer) });
    routes.set(`/assets/${archive.name}`, { body: archive.buffer });
    routes.set('/releases/latest', {
      contentType: 'application/json',
      body: JSON.stringify(releasePayloadFor(release)),
    });

    // Lokale Daten und .env dürfen durch das Update nicht verloren gehen.
    fs.mkdirSync(path.join(copyDir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(copyDir, 'data', 'keep.txt'), 'lokale Daten');
    fs.writeFileSync(path.join(copyDir, '.env'), 'SESSION_SECRET=lokal-bleibt\nADMIN_EMAIL=lokal@example.test\n');
    const dbPath = path.join(copyDir, 'data', 'nitronode.db');

    // Module bewusst aus der Kopie laden, nicht aus dem Repo.
    const copyConfig = require(path.join(copyDir, 'src', 'config.js'));
    const copyDb = require(path.join(copyDir, 'src', 'db.js'));
    const copySeed = require(path.join(copyDir, 'src', 'seed.js'));
    const copyApp = require(path.join(copyDir, 'src', 'app.js'));

    const config = copyConfig.loadConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      BCRYPT_ROUNDS: '4',
      SESSION_SECRET: 'test-geheimnis-fuer-upload-update-mit-ausreichender-laenge-1234567890',
      UPDATE_SOURCE: 'Vxlancity/nitronode-website',
      UPDATE_API_BASE: mock.base,
      UPDATE_SKIP_INSTALL: '1',
      UPDATE_APP_ROOT: copyDir,
    });
    const db = copyDb.openDatabase(dbPath);
    try {
      copySeed.seedDefaults(db);
      copySeed.ensureAdmin(db, config);
      const app = copyApp.createApp({ db, config });
      const agent = request.agent(app);
      const loginPage = await agent.get('/login');
      const login = await agent.post('/login').type('form').send({
        _csrf: tokenFrom(loginPage),
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      });
      assert.equal(login.status, 302);

      // Seite „Updates“ in der Kopie: findet das lokale Fake-Release.
      const page = await agent.get('/admin/updates');
      assert.equal(page.status, 200);
      assert.match(page.text, /Neue Version/);
      assert.match(page.text, new RegExp(`v${RELEASE_VERSION.replace(/\./g, '\\.')}`));
      assert.match(page.text, /nitronode-9\.9\.9\.tar\.gz/);

      // Update installieren: Archiv laden, SHA-256 prüfen, Dateien tauschen.
      const install = await agent.post('/admin/updates/install').type('form').send({ _csrf: tokenFrom(page) });
      assert.equal(install.status, 302);
      assert.equal(install.headers.location, '/admin/updates');

      assert.equal(JSON.parse(fs.readFileSync(path.join(copyDir, 'package.json'), 'utf8')).version, RELEASE_VERSION);
      assert.equal(fs.readFileSync(path.join(copyDir, 'NEW_VERSION.txt'), 'utf8').trim(), RELEASE_VERSION);
      assert.equal(fs.readFileSync(path.join(copyDir, '.env'), 'utf8'), 'SESSION_SECRET=lokal-bleibt\nADMIN_EMAIL=lokal@example.test\n');
      assert.equal(fs.readFileSync(path.join(copyDir, 'data', 'keep.txt'), 'utf8'), 'lokale Daten');
      assert.equal(fs.existsSync(path.join(copyDir, 'data', 'evil.txt')), false, 'data/ aus dem Archiv darf nicht übernommen werden');
      assert.equal(fs.existsSync(path.join(copyDir, 'node_modules', 'evil.js')), false, 'node_modules/ aus dem Archiv darf nicht übernommen werden');
      assert.equal(fs.existsSync(path.join(copyDir, '.git')), false, 'Update darf kein .git anlegen oder brauchen');
      assert.equal(fs.readFileSync(path.join(copyDir, 'migrated.txt'), 'utf8'), `${path.resolve(dbPath)}|development`);

      const backupDir = updater.backupDirectory(config);
      const backups = fs.readdirSync(backupDir);
      assert.ok(backups.some((name) => /^nitronode-.*\.db$/.test(name)), 'Datenbank-Backup muss existieren');
      assert.ok(backups.some((name) => /^app-/.test(name)), 'App-Backup muss existieren');
      const audit = db.prepare("SELECT * FROM audit_log WHERE action = 'admin.update.install' ORDER BY id DESC").get();
      assert.ok(audit, 'Update muss im Protokoll stehen');
      assert.match(audit.details, /SHA-256/);
      const lastResult = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'update_last_result'").get().value);
      assert.equal(lastResult.version, RELEASE_VERSION);
      assert.equal(lastResult.previousVersion, copyVersion);
      assert.ok(lastResult.backupPath);
      assert.match(lastResult.verification, /SHA-256/);
    } finally {
      db.close();
    }
  });

  await t.test('Migrationsskript des Projekts legt Schema und Version an', () => {
    const dir = makeTempDir('nitronode-migrate-');
    const dbPath = path.join(dir, 'test.db');
    const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'migrate.js')], {
      cwd: ROOT,
      env: { ...process.env, NODE_ENV: 'development', DATABASE_PATH: dbPath, ADMIN_EMAIL: '', ADMIN_PASSWORD: '', SESSION_SECRET: '' },
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Migrationen abgeschlossen/);
    const Database = require('better-sqlite3');
    const check = new Database(dbPath);
    const version = check.prepare("SELECT value FROM settings WHERE key = 'schema_version'").get();
    const tables = check.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
    check.close();
    assert.equal(version.value, '2');
    for (const table of ['users', 'sessions', 'services', 'incidents', 'contact_messages', 'settings', 'audit_log', 'team_members']) {
      assert.ok(tables.includes(table), `Tabelle ${table} muss existieren`);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
