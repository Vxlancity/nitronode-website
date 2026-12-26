'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const request = require('supertest');

const { loadConfig, DEV_ADMIN_PASSWORD, DEV_SESSION_SECRET } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin, ensureInitialAdmin } = require('../src/seed');
const { createApp } = require('../src/app');

const ROOT = path.join(__dirname, '..');
const ADMIN_EMAIL = 'admin@security.test';
const ADMIN_PASSWORD = 'Admin-Sicherheits-Passwort-2026!';
const STRONG = 'Sicherheits-Passwort-2026!';
const GOOD_PROD_SECRET = 'Prod-Geheimnis-7fK2#pQ9!xL4$vN8@zR3-tW6+yB1';
const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_PATH: ':memory:',
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BCRYPT_ROUNDS: '4',
  SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
};

function makeApp(extraEnv = {}) {
  const config = loadConfig({ ...BASE_ENV, ...extraEnv });
  const db = openDatabase(':memory:');
  seedDefaults(db);
  ensureAdmin(db, config);
  const app = createApp({ db, config });
  return { app, db, config };
}

function tokenFrom(response) {
  const match = (response.text || '').match(/name="_csrf" value="([a-f0-9]+)"/);
  assert.ok(match, 'CSRF-Token muss im HTML vorhanden sein');
  return match[1];
}

function cookiePair(response) {
  const header = response.headers['set-cookie'];
  assert.ok(header && header.length, 'Set-Cookie erwartet');
  return header[0].split(';')[0];
}

function rawSid(pair) {
  const value = decodeURIComponent(pair.split('=').slice(1).join('='));
  return value.replace(/^s:/, '').split('.')[0];
}

async function loginAs(app, email, password) {
  const agent = request.agent(app);
  const page = await agent.get('/login');
  const response = await agent.post('/login').type('form').send({ _csrf: tokenFrom(page), email, password });
  return { agent, response, page };
}

async function registerVia(agent, name, email, password = STRONG) {
  const page = await agent.get('/register');
  return agent
    .post('/register')
    .type('form')
    .send({ _csrf: tokenFrom(page), name, email, password, password_confirm: password, privacy: '1' });
}

test('Sicherheit: Konfiguration, Header, Sessions, Rechte, XSS, SQLi und Export-Pfade', async (t) => {
  const { app, db, config } = makeApp();

  await t.test('Produktion lehnt unsichere Defaults und schwache Secrets ab', () => {
    assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /SESSION_SECRET/);
    assert.throws(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'kurz' }), /SESSION_SECRET/);
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: DEV_SESSION_SECRET }),
      /Entwicklungswert/
    );
    assert.throws(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(48) }), /zu schwach/);
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: GOOD_PROD_SECRET, ADMIN_PASSWORD: DEV_ADMIN_PASSWORD }),
      /ADMIN_PASSWORD/
    );
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: GOOD_PROD_SECRET, ADMIN_PASSWORD: 'zu-kurz' }),
      /ADMIN_PASSWORD/
    );
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: GOOD_PROD_SECRET, ADMIN_EMAIL: 'keine-mail' }),
      /ADMIN_EMAIL/
    );

    const prodConfig = loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: GOOD_PROD_SECRET,
      ADMIN_EMAIL,
      DATABASE_PATH: ':memory:',
    });
    assert.equal(prodConfig.isProd, true);
    assert.equal(prodConfig.cookieSecure, true);
    assert.equal(prodConfig.allowDevAdminDefaults, false);

    const emptyDb = openDatabase(':memory:');
    seedDefaults(emptyDb);
    assert.throws(() => ensureInitialAdmin(emptyDb, prodConfig), /ADMIN_PASSWORD/);
    assert.throws(
      () => ensureInitialAdmin(emptyDb, { ...prodConfig, adminPassword: DEV_ADMIN_PASSWORD }),
      /Entwicklungs-Passwort/
    );
    emptyDb.close();
  });

  await t.test('Sichere Header, HSTS nur in Produktion, Body-Limit und Fehler ohne Interna', async () => {
    const guest = await request(app).get('/');
    assert.equal(guest.status, 200);
    const csp = guest.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(guest.headers['x-frame-options'], 'DENY');
    assert.equal(guest.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.equal(guest.headers['x-content-type-options'], 'nosniff');
    assert.equal(guest.headers['x-powered-by'], undefined);
    assert.equal(guest.headers['strict-transport-security'], undefined);

    // Produktions-App: HSTS und upgrade-insecure-requests sind aktiv, Cookies sind Secure.
    const prodConfig = loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: GOOD_PROD_SECRET,
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      DATABASE_PATH: ':memory:',
      BCRYPT_ROUNDS: '4',
      TRUST_PROXY: '1',
    });
    const prodDb = openDatabase(':memory:');
    seedDefaults(prodDb);
    ensureAdmin(prodDb, prodConfig);
    const prodApp = createApp({ db: prodDb, config: prodConfig });
    const prodHome = await request(prodApp).get('/');
    assert.match(prodHome.headers['strict-transport-security'], /max-age=15552000/);
    assert.match(prodHome.headers['content-security-policy'], /upgrade-insecure-requests/);
    const prodLogin = await request(prodApp).get('/login').set('X-Forwarded-Proto', 'https');
    const prodCookie = prodLogin.headers['set-cookie'][0];
    assert.match(prodCookie, /HttpOnly/i);
    assert.match(prodCookie, /SameSite=Lax/i);
    assert.match(prodCookie, /Secure/i);
    prodDb.close();

    // Body-Limit: zu große Anfrage wird mit 413 beantwortet, ohne Stacktrace.
    const agent = request.agent(app);
    const page = await agent.get('/login');
    const tooBig = await agent
      .post('/login')
      .type('form')
      .send({ _csrf: tokenFrom(page), email: 'a@example.test', password: 'x'.repeat(30000) });
    assert.equal(tooBig.status, 413);
    assert.match(tooBig.text, /Anfrage zu groß/);
    assert.doesNotMatch(tooBig.text, /at \/|TypeError|PayloadTooLargeError|node_modules/);
  });

  await t.test('Session-Handling: Rotation, Cookie-Flags, Logout und gesperrte Konten', async () => {
    const agent = request.agent(app);
    const page = await agent.get('/login');
    const before = cookiePair(page);
    assert.match(page.headers['set-cookie'][0], /HttpOnly/i);
    assert.match(page.headers['set-cookie'][0], /SameSite=Lax/i);

    const login = await agent.post('/login').type('form').send({ _csrf: tokenFrom(page), email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    assert.equal(login.status, 302);
    const after = cookiePair(login);
    assert.notEqual(rawSid(before), rawSid(after), 'Session-ID muss beim Login neu erzeugt werden');
    const oldRow = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE sid = ?').get(rawSid(before));
    assert.equal(oldRow.c, 0, 'alte Session muss beim Login gelöscht werden');
    const newRow = db.prepare('SELECT user_id FROM sessions WHERE sid = ?').get(rawSid(after));
    assert.ok(newRow && newRow.user_id, 'neue Session muss dem Nutzer zugeordnet sein');

    const reuseOld = await request(app).get('/admin').set('Cookie', before);
    assert.equal(reuseOld.status, 302);
    assert.match(reuseOld.headers.location, /^\/login/);

    // Logout beendet die Session auch serverseitig.
    const konto = await agent.get('/admin');
    const logout = await agent.post('/logout').type('form').send({ _csrf: tokenFrom(konto) });
    assert.equal(logout.status, 302);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE sid = ?').get(rawSid(after)).c, 0);
    const reuseAfterLogout = await request(app).get('/admin').set('Cookie', after);
    assert.equal(reuseAfterLogout.status, 302);
    assert.match(reuseAfterLogout.headers.location, /^\/login/);

    // Gesperrtes Konto: bestehende Sitzung wird ungültig.
    const annaAgent = request.agent(app);
    await registerVia(annaAgent, 'Anna Sperre', 'anna.sperre@security.test');
    const annaSid = rawSid(cookiePair(await annaAgent.get('/konto')));
    const admin = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
    const annaId = db.prepare('SELECT id FROM users WHERE email = ?').get('anna.sperre@security.test').id;
    const token = tokenFrom(await admin.agent.get('/admin/nutzer'));
    const block = await admin.agent
      .post(`/admin/nutzer/${annaId}/block`)
      .type('form')
      .send({ _csrf: token, return_to: '/admin/nutzer' });
    assert.equal(block.status, 302);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE sid = ?').get(annaSid).c, 0);
    const blockedAccess = await annaAgent.get('/konto');
    assert.equal(blockedAccess.status, 302);
    assert.match(blockedAccess.headers.location, /^\/login/);
  });

  await t.test('CSRF-Schutz bei allen schreibenden Formularen und Admin-Endpunkten', async () => {
    const admin = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
    const token = tokenFrom(await admin.agent.get('/admin/nutzer'));
    const normalId = db.prepare('SELECT id FROM users WHERE email = ?').get(ADMIN_EMAIL).id;

    // Ohne Token: 403, keine Änderung.
    const noToken = await admin.agent.post('/admin/einstellungen').type('form').send({ support_email: 'csrf@example.test' });
    assert.equal(noToken.status, 403);
    const wrongToken = await admin.agent
      .post(`/admin/nutzer/${normalId}/role`)
      .type('form')
      .send({ _csrf: 'a'.repeat(64), role: 'user' });
    assert.equal(wrongToken.status, 403);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(normalId).role, 'admin');

    // Gast ohne Token wird abgelehnt; Gast mit Token wird zur Anmeldung geleitet.
    const guestAgent = request.agent(app);
    const guestPage = await guestAgent.get('/login');
    const guestPost = await guestAgent.post('/admin/updates/install').type('form').send({});
    assert.equal(guestPost.status, 403);
    const guestWithToken = await guestAgent
      .post('/admin/updates/install')
      .type('form')
      .send({ _csrf: tokenFrom(guestPage) });
    assert.equal(guestWithToken.status, 302);
    assert.match(guestWithToken.headers.location, /^\/login/);
    assert.ok(token);
  });

  await t.test('XSS-Schutz in Admin-Listen, Meldungen, Kontaktnachrichten und Status-Einträgen', async () => {
    const guest = request.agent(app);
    const contactPage = await guest.get('/kontakt');
    const contact = await guest.post('/kontakt').type('form').send({
      _csrf: tokenFrom(contactPage),
      name: 'XSS Tester',
      email: 'xss@security.test',
      subject: '<img src=x onerror=alert(1)>',
      message: "<script>alert('msg')</script> Bitte pruefen Sie diese Nachricht.",
      privacy: '1',
    });
    assert.equal(contact.status, 302);

    const admin = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
    const inbox = await admin.agent.get('/admin/nachrichten');
    assert.equal(inbox.status, 200);
    assert.doesNotMatch(inbox.text, /<img src=x onerror=alert\(1\)>/);
    assert.doesNotMatch(inbox.text, /<script>alert\('msg'\)<\/script>/);
    assert.match(inbox.text, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(inbox.text, /&lt;script&gt;alert\(&#39;msg&#39;\)&lt;\/script&gt;/);
    const dashboard = await admin.agent.get('/admin');
    assert.doesNotMatch(dashboard.text, /<img src=x onerror=alert\(1\)>/);

    const token = tokenFrom(await admin.agent.get('/admin/meldungen'));
    const incident = await admin.agent.post('/admin/meldungen').type('form').send({
      _csrf: token,
      title: 'Wartungsfenster Sicherheitscheck',
      body: '<script>alert("inc")</script> Test der Statusmeldung mit Markup.',
      severity: 'minor',
      status: 'investigating',
      is_published: '1',
    });
    assert.equal(incident.status, 302);
    const statusPage = await request(app).get('/status');
    assert.doesNotMatch(statusPage.text, /<script>alert\("inc"\)<\/script>/);
    assert.match(statusPage.text, /&lt;script&gt;alert\(&#34;inc&#34;\)&lt;\/script&gt;/);
    const adminIncidents = await admin.agent.get('/admin/meldungen');
    assert.doesNotMatch(adminIncidents.text, /<script>alert\("inc"\)<\/script>/);

    const statusToken = tokenFrom(await admin.agent.get('/admin/status'));
    const service = await admin.agent.post('/admin/status/services').type('form').send({
      _csrf: statusToken,
      name: 'Testdienst XSS',
      category: 'Test',
      description: '<svg onload=alert(1)> Beschreibung',
      status: 'operational',
      note: '<img src=x onerror=alert(2)>',
      sort_order: '99',
    });
    assert.equal(service.status, 302);
    for (const url of ['/status']) {
      const page = await request(app).get(url);
      assert.doesNotMatch(page.text, /<svg onload=alert\(1\)>/);
      assert.doesNotMatch(page.text, /<img src=x onerror=alert\(2\)>/);
      assert.match(page.text, /&lt;svg onload=alert\(1\)&gt;/);
    }
    const adminStatus = await admin.agent.get('/admin/status');
    assert.doesNotMatch(adminStatus.text, /<svg onload=alert\(1\)>/);
  });

  await t.test('SQL-Injection-Schutz und strikte ID-Prüfung', async () => {
    const admin = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
    const search = await admin.agent.get('/admin/nutzer').query({ q: "' OR 1=1 --" });
    assert.equal(search.status, 200);
    assert.match(search.text, /Keine Konten gefunden/);
    assert.doesNotMatch(search.text, /admin@security\.test/);

    const guest = request.agent(app);
    const page = await guest.get('/login');
    const sessionsBefore = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c;
    const injectedLogin = await guest
      .post('/login')
      .type('form')
      .send({ _csrf: tokenFrom(page), email: "'OR'1'='1'@example.test", password: 'irgendwas-langes-2026' });
    assert.equal(injectedLogin.status, 401);
    const sessionsAfter = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c;
    assert.equal(sessionsAfter, sessionsBefore, 'Injizierter Login darf keine angemeldete Session erzeugen');

    const badId = await admin.agent.get(`/admin/meldungen/${encodeURIComponent("1' OR '1'='1")}`);
    assert.equal(badId.status, 404);
    const badSuffix = await admin.agent.get('/admin/meldungen/1abc');
    assert.equal(badSuffix.status, 404);
  });

  await t.test('Rechteprüfung: Moderator und normale Nutzer auf Admin-Routen (auch direkte POSTs)', async () => {
    const modAgent = request.agent(app);
    const regMod = await registerVia(modAgent, 'Moderator Max', 'mod.security@security.test');
    assert.equal(regMod.status, 302);
    const memberAgent = request.agent(app);
    const regMember = await registerVia(memberAgent, 'Mitglied Mia', 'mia.security@security.test');
    assert.equal(regMember.status, 302);

    const admin = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
    const adminId = db.prepare('SELECT id FROM users WHERE email = ?').get(ADMIN_EMAIL).id;
    const modId = db.prepare('SELECT id FROM users WHERE email = ?').get('mod.security@security.test').id;
    const memberId = db.prepare('SELECT id FROM users WHERE email = ?').get('mia.security@security.test').id;
    const adminToken = tokenFrom(await admin.agent.get('/admin/nutzer'));
    const promote = await admin.agent
      .post(`/admin/nutzer/${modId}/role`)
      .type('form')
      .send({ _csrf: adminToken, role: 'moderator', return_to: '/admin/nutzer' });
    assert.equal(promote.status, 302);

    const mod = await loginAs(app, 'mod.security@security.test', STRONG);
    assert.equal(mod.response.status, 302);
    for (const url of ['/admin', '/admin/status', '/admin/meldungen', '/admin/nachrichten']) {
      assert.equal((await mod.agent.get(url)).status, 200, `Moderator darf ${url} sehen`);
    }
    for (const url of ['/admin/nutzer', '/admin/einstellungen', '/admin/protokoll', '/admin/updates']) {
      assert.equal((await mod.agent.get(url)).status, 403, `Moderator darf ${url} nicht sehen`);
    }

    const modToken = tokenFrom(await mod.agent.get('/admin/status'));
    const modPosts = [
      [`/admin/nutzer/${memberId}/role`, { _csrf: modToken, role: 'admin' }],
      [`/admin/nutzer/${memberId}/block`, { _csrf: modToken }],
      [`/admin/nutzer/${memberId}/unblock`, { _csrf: modToken }],
      [`/admin/nutzer/${memberId}/delete`, { _csrf: modToken }],
      [`/admin/nutzer/${adminId}/delete`, { _csrf: modToken }],
      ['/admin/einstellungen', { _csrf: modToken, support_email: 'mod@example.test', announcement: '', registration_open: '1' }],
      ['/admin/updates/check', { _csrf: modToken }],
      ['/admin/updates/install', { _csrf: modToken }],
    ];
    for (const [url, body] of modPosts) {
      const response = await mod.agent.post(url).type('form').send(body);
      assert.equal(response.status, 403, `Moderator-POST ${url} muss 403 liefern`);
    }
    assert.equal(db.prepare('SELECT role, is_blocked FROM users WHERE id = ?').get(memberId).role, 'user');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE id = ?').get(adminId).c, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE id = ?').get(memberId).c, 1);
    assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'support_email'").get().value, 'support@nitronode.de');
    assert.equal(db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action LIKE 'admin.update.%'").get().c, 0);

    // Normales Mitglied
    const member = await loginAs(app, 'mia.security@security.test', STRONG);
    const memberToken = tokenFrom(await member.agent.get('/konto'));
    assert.equal((await member.agent.get('/admin')).status, 403);
    assert.equal((await member.agent.get('/admin/updates')).status, 403);
    const servicesBefore = db.prepare('SELECT COUNT(*) AS c FROM services').get().c;
    const memberPosts = [
      ['/admin/status/services', { _csrf: memberToken, name: 'Hackdienst', category: 'Test', status: 'operational', sort_order: '1' }],
      [`/admin/nutzer/${modId}/role`, { _csrf: memberToken, role: 'admin' }],
      ['/admin/updates/install', { _csrf: memberToken }],
      ['/admin/updates/check', { _csrf: memberToken }],
    ];
    for (const [url, body] of memberPosts) {
      const response = await member.agent.post(url).type('form').send(body);
      assert.equal(response.status, 403, `Mitglied-POST ${url} muss 403 liefern`);
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM services').get().c, servicesBefore);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(modId).role, 'moderator');
  });

  await t.test('Brute-Force-Schutz: Konto wird nach 10 Fehlversuchen gesperrt', async () => {
    const agent = request.agent(app);
    const reg = await registerVia(agent, 'Lock Test', 'lock.security@security.test');
    assert.equal(reg.status, 302);
    const fresh = request.agent(app);
    const page = await fresh.get('/login');
    const token = tokenFrom(page);
    for (let i = 0; i < 10; i += 1) {
      const attempt = await fresh
        .post('/login')
        .type('form')
        .send({ _csrf: token, email: 'lock.security@security.test', password: `Falsch-Passwort-${i}-2026!` });
      assert.equal(attempt.status, 401);
    }
    const row = db.prepare('SELECT locked_until FROM users WHERE email = ?').get('lock.security@security.test');
    assert.ok(row.locked_until, 'Konto muss gesperrt sein');
    const blocked = await fresh
      .post('/login')
      .type('form')
      .send({ _csrf: token, email: 'lock.security@security.test', password: STRONG });
    assert.equal(blocked.status, 429);
    assert.match(blocked.text, /Zu viele Fehlversuche/);
  });

  await t.test('Passwortregeln bei Registrierung', async () => {
    const agent = request.agent(app);
    const page = await agent.get('/register');
    const token = tokenFrom(page);
    const short = await agent.post('/register').type('form').send({
      _csrf: token,
      name: 'Kurz Passwort',
      email: 'kurz@security.test',
      password: 'NeunZehn1',
      password_confirm: 'NeunZehn1',
      privacy: '1',
    });
    assert.equal(short.status, 422);
    assert.match(short.text, /mindestens 10 Zeichen/);
    const long = await agent.post('/register').type('form').send({
      _csrf: token,
      name: 'Lang Passwort',
      email: 'lang@security.test',
      password: 'A'.repeat(80),
      password_confirm: 'A'.repeat(80),
      privacy: '1',
    });
    assert.equal(long.status, 422);
    assert.match(long.text, /zu lang/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email IN (?, ?)').get('kurz@security.test', 'lang@security.test').c, 0);
    assert.ok(token);
  });

  await t.test('Rate-Limits für Kontakt, Login und Registrierung', async () => {
    const limited = makeApp({ NODE_ENV: 'development' });
    const guest = request.agent(limited.app);
    const page = await guest.get('/kontakt');
    const token = tokenFrom(page);
    for (let i = 0; i < 5; i += 1) {
      const ok = await guest.post('/kontakt').type('form').send({
        _csrf: token,
        name: 'Rate Tester',
        email: 'rate@security.test',
        subject: `Nachricht Nummer ${i}`,
        message: 'Eine gueltige Nachricht mit ausreichender Laenge.',
        privacy: '1',
      });
      assert.equal(ok.status, 302, `Nachricht ${i + 1} muss durchgehen`);
    }
    const blockedContact = await guest.post('/kontakt').type('form').send({
      _csrf: token,
      name: 'Rate Tester',
      email: 'rate@security.test',
      subject: 'Nachricht Nummer 6',
      message: 'Eine gueltige Nachricht mit ausreichender Laenge.',
      privacy: '1',
    });
    assert.equal(blockedContact.status, 429);
    assert.match(blockedContact.text, /Zu viele Nachrichten/);

    const loginAgent = request.agent(limited.app);
    const loginPage = await loginAgent.get('/login');
    const loginToken = tokenFrom(loginPage);
    let lastStatus = 0;
    for (let i = 0; i < 31; i += 1) {
      const response = await loginAgent
        .post('/login')
        .type('form')
        .send({ _csrf: loginToken, email: 'niemand@security.test', password: `Falsch-${i}-Passwort-2026!` });
      lastStatus = response.status;
      if (i < 30) assert.equal(response.status, 401, `Versuch ${i + 1} muss 401 liefern`);
    }
    assert.equal(lastStatus, 429, '31. Login-Versuch muss gedrosselt werden');

    const regAgent = request.agent(limited.app);
    const regPage = await regAgent.get('/register');
    const regToken = tokenFrom(regPage);
    let lastReg = 0;
    for (let i = 0; i < 11; i += 1) {
      const response = await regAgent.post('/register').type('form').send({
        _csrf: regToken,
        name: 'Reg Rate',
        email: 'ungueltig',
        password: STRONG,
        password_confirm: STRONG,
        privacy: '1',
      });
      lastReg = response.status;
      if (i < 10) assert.equal(response.status, 422, `Registrierung ${i + 1} muss 422 liefern`);
    }
    assert.equal(lastReg, 429, '11. Registrierungs-Versuch muss gedrosselt werden');
    limited.db.close();
  });

  await t.test('Export-Pfadschutz: gefährliche EXPORT_OUT_DIR-Werte werden abgelehnt', () => {
    const script = path.join(ROOT, 'scripts', 'export-static.js');
    const cases = [
      ['/', /Wurzelverzeichnis/],
      [ROOT, /Projektverzeichnis/],
      [path.join(ROOT, 'public', 'export-test'), /public\//],
      [path.join(ROOT, 'src', 'export-test'), /nur der Ordner dist/],
    ];
    for (const [outDir, pattern] of cases) {
      const result = spawnSync(process.execPath, [script], {
        cwd: ROOT,
        env: { ...process.env, NODE_ENV: 'development', EXPORT_OUT_DIR: outDir },
        encoding: 'utf8',
        timeout: 30000,
      });
      assert.notEqual(result.status, 0, `Export nach ${outDir} muss abbrechen`);
      assert.match(result.stderr, pattern);
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'package.json')), 'Projektdateien müssen unversehrt bleiben');
    assert.ok(fs.existsSync(path.join(ROOT, 'src', 'app.js')));
    assert.ok(fs.existsSync(path.join(ROOT, 'public', 'css', 'site.css')));
    assert.ok(config.sessionSecret.length >= 32);
  });
});
