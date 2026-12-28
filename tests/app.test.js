'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin, ensureInitialAdmin } = require('../src/seed');
const { createApp } = require('../src/app');

const ADMIN_EMAIL = 'admin@nitronode.test';
const ADMIN_PASSWORD = 'Admin-Testpasswort-2026!';
const STRONG_PASSWORD = 'Sicheres-Passwort-2026!';

const config = loadConfig({
  NODE_ENV: 'test',
  DATABASE_PATH: ':memory:',
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BCRYPT_ROUNDS: '4',
  SESSION_SECRET: 'test-geheimnis-mit-mehr-als-zweiunddreissig-zeichen-1234567890',
});

const db = openDatabase(':memory:');
seedDefaults(db);
ensureAdmin(db, config);
const app = createApp({ db, config });

after(() => {
  try {
    db.close();
  } catch {
    // bereits geschlossen
  }
});

function tokenFrom(response) {
  const html = response.text || '';
  const match = html.match(/name="_csrf" value="([a-f0-9]+)"/);
  assert.ok(match, 'CSRF-Token muss im HTML vorhanden sein');
  return match[1];
}

async function tokenFor(agent, url = '/konto') {
  const response = await agent.get(url);
  assert.equal(response.status, 200, `GET ${url} muss 200 liefern`);
  return tokenFrom(response);
}

async function registerUser(agent, { name, email, password = STRONG_PASSWORD }) {
  const page = await agent.get('/register');
  assert.equal(page.status, 200);
  const response = await agent
    .post('/register')
    .type('form')
    .send({
      _csrf: tokenFrom(page),
      name,
      email,
      password,
      password_confirm: password,
      privacy: '1',
    });
  assert.equal(response.status, 302, `Registrierung von ${email} muss weiterleiten`);
  assert.equal(response.headers.location, '/konto');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  assert.ok(user, `Nutzer ${email} muss in der Datenbank existieren`);
  return { agent, user, response };
}

async function loginAgent(email, password) {
  const agent = request.agent(app);
  const page = await agent.get('/login');
  assert.equal(page.status, 200);
  const response = await agent
    .post('/login')
    .type('form')
    .send({ _csrf: tokenFrom(page), email, password });
  return { agent, response };
}

function auditCount(action, detailsLike = null) {
  if (detailsLike) {
    return db
      .prepare('SELECT COUNT(*) AS count FROM audit_log WHERE action = ? AND details LIKE ?')
      .get(action, `%${detailsLike}%`).count;
  }
  return db.prepare('SELECT COUNT(*) AS count FROM audit_log WHERE action = ?').get(action).count;
}

test('NitroNode Anwendung – Integration', async (t) => {
  let adminAgent;
  let adminToken;
  let adminUser;
  let anna;
  let max;
  let berta;
  let carl;
  let dora;

  await t.test('Konfiguration und Seed-Schutz in Produktion', () => {
    assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /SESSION_SECRET/);

    const prodConfig = loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: 'Prod-Test-Geheimnis-7fK2#pQ9!xL4$vN8@zR3',
      ADMIN_EMAIL,
      DATABASE_PATH: ':memory:',
    });
    assert.equal(prodConfig.isProd, true);
    assert.equal(prodConfig.allowDevAdminDefaults, false);

    const emptyDb = openDatabase(':memory:');
    seedDefaults(emptyDb);
    assert.throws(() => ensureInitialAdmin(emptyDb, prodConfig), /ADMIN_PASSWORD/);
    emptyDb.close();

    const seedDb = openDatabase(':memory:');
    seedDefaults(seedDb);
    const firstConfig = { ...prodConfig, adminPassword: 'Erstes-Admin-Passwort-2026!' };
    ensureInitialAdmin(seedDb, firstConfig);
    const adminRow = seedDb.prepare('SELECT * FROM users WHERE email = ?').get(ADMIN_EMAIL);
    assert.equal(adminRow.role, 'admin');
    seedDb
      .prepare('INSERT INTO sessions (sid, expires, sess, user_id) VALUES (?, ?, ?, ?)')
      .run('bestehende-admin-sitzung', Date.now() + 60000, JSON.stringify({ userId: adminRow.id }), adminRow.id);
    const resetConfig = { ...prodConfig, adminPassword: 'Zweites-Admin-Passwort-2026!' };
    const reset = ensureAdmin(seedDb, resetConfig, { resetPassword: true });
    assert.equal(reset.reset, true);
    assert.equal(seedDb.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(adminRow.id).c, 0);
    const resetRow = seedDb.prepare('SELECT * FROM users WHERE id = ?').get(adminRow.id);
    assert.equal(bcrypt.compareSync('Zweites-Admin-Passwort-2026!', resetRow.password_hash), true);
    assert.equal(bcrypt.compareSync('Erstes-Admin-Passwort-2026!', resetRow.password_hash), false);
    seedDb.close();
  });

  await t.test('Öffentliche Seiten, Rechtstexte und Sicherheitsheader', async () => {
    const home = await request(app).get('/');
    assert.equal(home.status, 200);
    assert.match(home.text, /Hosting,/);
    assert.match(home.text, /Klarheit/);
    assert.match(home.text, /Mehr als nur/);
    assert.match(home.text, /Konto erstellen/);
    assert.match(home.headers['content-security-policy'], /default-src 'self'/);
    assert.match(home.headers['content-security-policy'], /script-src 'self'/);
    assert.equal(home.headers['x-frame-options'], 'DENY');
    assert.equal(home.headers['x-content-type-options'], 'nosniff');
    assert.equal(home.headers['x-powered-by'], undefined);
    assert.doesNotMatch(home.text, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    assert.match(
      home.text,
      /<span class="made-by">Made By <a href="https:\/\/github\.com\/Vxlancity" target="_blank" rel="noopener noreferrer">Vxlancity<\/a><\/span>/
    );
    for (const url of ['/login', '/register', '/impressum', '/datenschutz', '/team', '/partner', '/status', '/kontakt']) {
      const page = await request(app).get(url);
      assert.equal(page.status, 200);
      assert.match(page.text, /Made By <a href="https:\/\/github\.com\/Vxlancity" target="_blank" rel="noopener noreferrer">Vxlancity<\/a>/);
    }

    // Die Lizenz ist auf der Website verlinkt und direkt abrufbar.
    assert.match(home.text, /<a href="\/LICENSE\.md">Lizenz<\/a>/);
    const license = await request(app).get('/LICENSE.md');
    assert.equal(license.status, 200);
    assert.match(license.headers['content-type'], /text\/markdown/);
    assert.match(license.text, /NitroNode Lizenz/);
    assert.match(license.text, /Copyright \(c\) 2026 Vxlancity/);
    assert.match(license.text, /https:\/\/github\.com\/Vxlancity/);
    assert.match(home.text, /data-reveal/);
    assert.match(home.text, /data-count=/);
    assert.match(home.text, /console-scan/);

    const status = await request(app).get('/status');
    assert.equal(status.status, 200);
    assert.match(status.text, /Alle Systeme betriebsbereit/);
    assert.match(status.text, /Hosting-Plattform/);
    assert.match(status.text, /Keine offenen Meldungen/);

    const team = await request(app).get('/team');
    assert.equal(team.status, 200);
    for (const name of ['Jason', 'Nico', 'Jonas', 'Blockheater', 'redberry']) {
      assert.match(team.text, new RegExp(name));
    }
    assert.match(team.text, /Inhaber/);
    assert.match(team.text, /Mit-Inhaber/);
    assert.match(team.text, /Supporter/);
    assert.match(team.text, /Projektleitung/);
    assert.match(team.text, /Support-Team/);

    const partner = await request(app).get('/partner');
    assert.equal(partner.status, 200);
    assert.match(partner.text, /Partnerschaft/);
    assert.match(partner.text, /Technologie &amp; Infrastruktur/);

    const contact = await request(app).get('/kontakt');
    assert.equal(contact.status, 200);
    assert.match(contact.text, /support@nitronode\.de/);
    assert.match(contact.text, /Zentrale Kontaktstelle/);

    const imprint = await request(app).get('/impressum');
    assert.equal(imprint.status, 200);
    for (const expected of [
      'Jason Hattel',
      'Bachstraße 10',
      '96123 Litzendorf',
      'Deutschland',
      '0151 58403681',
      'jasonhattel2011@yahoo.com',
      'support@nitronode.de',
      'Zentrale Kontaktstelle',
      'Deutsch und Englisch',
    ]) {
      assert.ok(imprint.text.includes(expected), `Impressum muss „${expected}“ enthalten`);
    }

    const privacy = await request(app).get('/datenschutz');
    assert.equal(privacy.status, 200);
    for (const expected of [
      'Datenschutz-Grundverordnung',
      'Jason Hattel',
      'Bachstraße 10',
      '96123 Litzendorf',
      'Art. 15 DSGVO',
      'Art. 77 DSGVO',
      'TDDDG',
      'bcrypt',
      'lokal eingebundene Schriftarten',
      'nitronode.sid',
      'Widerspruchsrecht',
      'Hosting',
      'Kontaktaufnahme',
    ]) {
      assert.ok(privacy.text.includes(expected), `Datenschutz muss „${expected}“ enthalten`);
    }
    assert.doesNotMatch(privacy.text, /support@nitbonode\.de/);

    const missing = await request(app).get('/gibt-es-nicht');
    assert.equal(missing.status, 404);
    assert.match(missing.text, /Seite nicht gefunden/);
  });

  await t.test('Adminbereich ist für Gäste nicht erreichbar', async () => {
    for (const url of ['/admin', '/admin/nutzer', '/admin/status', '/admin/einstellungen', '/admin/protokoll']) {
      const response = await request(app).get(url);
      assert.equal(response.status, 302, `${url} muss Gäste zur Anmeldung leiten`);
      assert.match(response.headers.location, /^\/login\?next=/);
    }

    const guest = request.agent(app);
    const contactPage = await guest.get('/kontakt');
    const guestToken = tokenFrom(contactPage);
    const adminId = db.prepare('SELECT id FROM users WHERE email = ?').get(ADMIN_EMAIL).id;

    const postWithoutCsrf = await guest.post(`/admin/nutzer/${adminId}/delete`).type('form').send({});
    assert.equal(postWithoutCsrf.status, 403);

    const postWithGuestCsrf = await guest
      .post(`/admin/nutzer/${adminId}/delete`)
      .type('form')
      .send({ _csrf: guestToken });
    assert.equal(postWithGuestCsrf.status, 302);
    assert.match(postWithGuestCsrf.headers.location, /^\/login/);
    assert.ok(db.prepare('SELECT id FROM users WHERE id = ?').get(adminId), 'Admin darf nicht gelöscht sein');

    const account = await request(app).get('/konto');
    assert.equal(account.status, 302);
    assert.match(account.headers.location, /^\/login\?next=%2Fkonto/);

    const logoutWithUser = await guest.post('/logout').type('form').send({ _csrf: guestToken });
    assert.equal(logoutWithUser.status, 302);
    assert.equal(logoutWithUser.headers.location, '/');
  });

  await t.test('Registrierung: Validierung, Hashing, Sitzung und CSRF', async () => {
    const agent = request.agent(app);
    const page = await agent.get('/register');
    assert.equal(page.status, 200);
    assert.equal(page.headers['cache-control'], 'no-store');
    assert.match(page.headers['x-robots-tag'], /noindex/);
    const token = tokenFrom(page);

    const withoutCsrf = await agent
      .post('/register')
      .type('form')
      .send({ name: 'Ohne Token', email: 'ohne@example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD, privacy: '1' });
    assert.equal(withoutCsrf.status, 403);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('ohne@example.test').c, 0);

    const weak = await agent
      .post('/register')
      .type('form')
      .send({ _csrf: token, name: 'Anna Beispiel', email: 'anna@example.test', password: 'kurz', password_confirm: 'kurz', privacy: '1' });
    assert.equal(weak.status, 422);
    assert.match(weak.text, /mindestens 10 Zeichen/);

    const mismatch = await agent
      .post('/register')
      .type('form')
      .send({ _csrf: token, name: 'Anna Beispiel', email: 'anna@example.test', password: STRONG_PASSWORD, password_confirm: 'Anderes-Passwort-2026!', privacy: '1' });
    assert.equal(mismatch.status, 422);
    assert.match(mismatch.text, /stimmen nicht überein/);

    const withoutPrivacy = await agent
      .post('/register')
      .type('form')
      .send({ _csrf: token, name: 'Anna Beispiel', email: 'anna@example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD });
    assert.equal(withoutPrivacy.status, 422);
    assert.match(withoutPrivacy.text, /Datenschutzerklärung/);

    const honeypot = await agent
      .post('/register')
      .type('form')
      .send({ _csrf: token, name: 'Bot', email: 'bot@example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD, privacy: '1', website: 'https://spam.example' });
    assert.equal(honeypot.status, 302);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('bot@example.test').c, 0);

    const valid = await agent
      .post('/register')
      .type('form')
      .send({ _csrf: token, name: 'Anna Beispiel', email: 'Anna@Example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD, privacy: '1' });
    assert.equal(valid.status, 302);
    assert.equal(valid.headers.location, '/konto');
    const cookie = (valid.headers['set-cookie'] || []).join(';');
    assert.match(cookie, /nitronode\.sid=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);

    const stored = db.prepare('SELECT * FROM users WHERE email = ?').get('anna@example.test');
    assert.ok(stored, 'E-Mail muss normalisiert gespeichert sein');
    assert.equal(stored.name, 'Anna Beispiel');
    assert.equal(stored.role, 'user');
    assert.equal(stored.is_blocked, 0);
    assert.notEqual(stored.password_hash, STRONG_PASSWORD);
    assert.match(stored.password_hash, /^\$2[aby]\$/);
    assert.equal(await bcrypt.compare(STRONG_PASSWORD, stored.password_hash), true);
    assert.equal(await bcrypt.compare('falsch', stored.password_hash), false);
    assert.equal(JSON.stringify(stored).includes(STRONG_PASSWORD), false);

    const sessionRow = db.prepare('SELECT * FROM sessions WHERE user_id = ?').get(stored.id);
    assert.ok(sessionRow, 'Es muss eine serverseitige Sitzung geben');
    const sessionData = JSON.parse(sessionRow.sess);
    assert.equal(sessionData.userId, stored.id);
    assert.equal(sessionData.cookie.httpOnly, true);

    const account = await agent.get('/konto');
    assert.equal(account.status, 200);
    assert.match(account.text, /Hallo, <span class="text-blue">Anna Beispiel\.<\/span>/);
    assert.match(account.text, /anna@example\.test/);
    assert.match(account.text, /Mitglied/);

    const duplicateAgent = request.agent(app);
    const duplicatePage = await duplicateAgent.get('/register');
    const duplicate = await duplicateAgent
      .post('/register')
      .type('form')
      .send({ _csrf: tokenFrom(duplicatePage), name: 'Anna Zwei', email: 'anna@example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD, privacy: '1' });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.text, /existiert bereits ein Konto/);

    anna = { agent, user: stored };
    assert.ok(auditCount('auth.register', 'anna@example.test') >= 1);
  });

  await t.test('Anmeldung, Fehlversuche, Logout und Passwortwechsel', async () => {
    const wrong = await loginAgent('anna@example.test', 'Das-ist-falsch-2026!');
    assert.equal(wrong.response.status, 401);
    assert.match(wrong.response.text, /E-Mail-Adresse oder Passwort ist nicht korrekt/);
    let failed = db.prepare('SELECT failed_login_attempts FROM users WHERE id = ?').get(anna.user.id).failed_login_attempts;
    assert.equal(failed, 1);

    const unknown = await loginAgent('gibtesnicht@example.test', 'Egal-2026!');
    assert.equal(unknown.response.status, 401);
    assert.match(unknown.response.text, /nicht korrekt/);

    const good = await loginAgent('anna@example.test', STRONG_PASSWORD);
    assert.equal(good.response.status, 302);
    assert.equal(good.response.headers.location, '/konto');
    const loggedIn = db.prepare('SELECT failed_login_attempts, locked_until, last_login_at FROM users WHERE id = ?').get(anna.user.id);
    assert.equal(loggedIn.failed_login_attempts, 0);
    assert.equal(loggedIn.locked_until, null);
    assert.ok(loggedIn.last_login_at);
    assert.ok(auditCount('auth.login', 'Erfolgreiche Anmeldung') >= 1);

    const extraSession = good.agent;
    const secondSession = await loginAgent('anna@example.test', STRONG_PASSWORD);
    assert.equal(secondSession.response.status, 302);

    // CSRF beim Logout erzwingen
    const accountPage = await extraSession.get('/konto');
    const accountToken = tokenFrom(accountPage);
    const logoutNoCsrf = await extraSession.post('/logout').type('form').send({});
    assert.equal(logoutNoCsrf.status, 403);

    // Passwortwechsel mit falschem aktuellen Passwort
    const wrongChange = await extraSession
      .post('/konto/password')
      .type('form')
      .send({ _csrf: accountToken, current_password: 'Falsches-Passwort-2026!', new_password: 'Neues-Passwort-2026!', new_password_confirm: 'Neues-Passwort-2026!' });
    assert.equal(wrongChange.status, 422);
    assert.match(wrongChange.text, /aktuelle Passwort ist nicht korrekt/);

    // Gleiches Passwort ablehnen
    const sameChange = await extraSession
      .post('/konto/password')
      .type('form')
      .send({ _csrf: accountToken, current_password: STRONG_PASSWORD, new_password: STRONG_PASSWORD, new_password_confirm: STRONG_PASSWORD });
    assert.equal(sameChange.status, 422);
    assert.match(sameChange.text, /muss sich vom aktuellen unterscheiden/);

    // Gültiger Wechsel beendet die zweite Sitzung
    const newPassword = 'Noch-Sicherer-2026!';
    const change = await extraSession
      .post('/konto/password')
      .type('form')
      .send({ _csrf: accountToken, current_password: STRONG_PASSWORD, new_password: newPassword, new_password_confirm: newPassword });
    assert.equal(change.status, 302);
    assert.equal(change.headers.location, '/konto');

    const secondAfterChange = await secondSession.agent.get('/konto');
    assert.equal(secondAfterChange.status, 302, 'Andere Sitzungen müssen abgemeldet sein');
    assert.match(secondAfterChange.headers.location, /^\/login/);

    const oldPassword = await loginAgent('anna@example.test', STRONG_PASSWORD);
    assert.equal(oldPassword.response.status, 401);
    const newPasswordLogin = await loginAgent('anna@example.test', newPassword);
    assert.equal(newPasswordLogin.response.status, 302);
    assert.ok(auditCount('auth.password_change') >= 1);

    // Die andere Sitzung (newPasswordLogin) abmelden und prüfen
    const tokenForLogout = await tokenFor(newPasswordLogin.agent, '/konto');
    const logout = await newPasswordLogin.agent.post('/logout').type('form').send({ _csrf: tokenForLogout });
    assert.equal(logout.status, 302);
    assert.equal(logout.headers.location, '/');
    const afterLogout = await newPasswordLogin.agent.get('/konto');
    assert.equal(afterLogout.status, 302);

    // Zweite Sitzung von Anna (extraSession) bleibt aktiv; für spätere Tests nutzen wir sie.
    anna.agent = extraSession;
    anna.password = newPassword;
    anna.user = db.prepare('SELECT * FROM users WHERE id = ?').get(anna.user.id);
  });

  await t.test('Admin-Anmeldung und normale Nutzer haben keinen Adminzugriff', async () => {
    const login = await loginAgent(ADMIN_EMAIL, ADMIN_PASSWORD);
    assert.equal(login.response.status, 302);
    assert.equal(login.response.headers.location, '/admin');
    adminAgent = login.agent;
    adminUser = db.prepare('SELECT * FROM users WHERE email = ?').get(ADMIN_EMAIL);

    const dashboard = await adminAgent.get('/admin');
    assert.equal(dashboard.status, 200);
    assert.match(dashboard.text, /Guten Tag, Vxlancity/);
    assert.match(dashboard.text, /Nutzerverwaltung|Nutzer gesamt/);
    assert.match(dashboard.text, /Made By <a href="https:\/\/github\.com\/Vxlancity" target="_blank" rel="noopener noreferrer">Vxlancity<\/a>/);
    assert.equal(dashboard.headers['cache-control'], 'no-store');
    assert.match(dashboard.headers['x-robots-tag'], /noindex/);
    adminToken = tokenFrom(dashboard);

    const usersPage = await adminAgent.get('/admin/nutzer');
    assert.equal(usersPage.status, 200);
    assert.match(usersPage.text, /Nutzerverwaltung/);
    assert.match(usersPage.text, /anna@example\.test/);

    // Normaler Nutzer
    const annaLogin = await loginAgent('anna@example.test', anna.password);
    assert.equal(annaLogin.response.status, 302);
    assert.equal(annaLogin.response.headers.location, '/konto');
    anna.agent = annaLogin.agent;
    const annaToken = await tokenFor(anna.agent, '/konto');

    for (const url of ['/admin', '/admin/nutzer', '/admin/status', '/admin/meldungen', '/admin/nachrichten', '/admin/einstellungen', '/admin/protokoll']) {
      const response = await anna.agent.get(url);
      assert.equal(response.status, 403, `${url} muss für normale Nutzer gesperrt sein`);
      assert.match(response.text, /Kein Zugriff/);
    }

    const forbiddenPost = await anna.agent
      .post(`/admin/nutzer/${adminUser.id}/role`)
      .type('form')
      .send({ _csrf: annaToken, role: 'user' });
    assert.equal(forbiddenPost.status, 403);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(adminUser.id).role, 'admin');

    const forbiddenStatusPost = await anna.agent
      .post('/admin/status/services')
      .type('form')
      .send({ _csrf: annaToken, name: 'Hack', category: 'Test', status: 'operational', sort_order: '1' });
    assert.equal(forbiddenStatusPost.status, 403);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM services WHERE name = ?').get('Hack').c, 0);
  });

  await t.test('Rollen, Sperren, Entsperren, Löschen und Schutzregeln', async () => {
    max = await registerUser(request.agent(app), { name: 'Max Moderator', email: 'max@example.test' });
    berta = await registerUser(request.agent(app), { name: 'Berta Block', email: 'berta@example.test' });
    carl = await registerUser(request.agent(app), { name: 'Carl Lösch', email: 'carl@example.test' });
    dora = await registerUser(request.agent(app), { name: 'Dora Admin', email: 'dora@example.test' });

    const promote = await adminAgent
      .post(`/admin/nutzer/${max.user.id}/role`)
      .type('form')
      .send({ _csrf: adminToken, role: 'moderator', return_to: '/admin/nutzer?q=max' });
    assert.equal(promote.status, 302);
    assert.equal(promote.headers.location, '/admin/nutzer?q=max');
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(max.user.id).role, 'moderator');
    assert.ok(auditCount('admin.user.role', 'Mitglied → Moderator') >= 1);

    // Moderator: erlaubte und gesperrte Bereiche
    const maxLogin = await loginAgent('max@example.test', STRONG_PASSWORD);
    assert.equal(maxLogin.response.status, 302);
    assert.equal(maxLogin.response.headers.location, '/admin');
    max.agent = maxLogin.agent;
    max.token = await tokenFor(max.agent, '/admin');

    const modDashboard = await max.agent.get('/admin');
    assert.equal(modDashboard.status, 200);
    assert.match(modDashboard.text, /Als Moderator pflegst du/);
    const modStatus = await max.agent.get('/admin/status');
    assert.equal(modStatus.status, 200);
    const modMessages = await max.agent.get('/admin/nachrichten');
    assert.equal(modMessages.status, 200);

    for (const url of ['/admin/nutzer', '/admin/einstellungen', '/admin/protokoll']) {
      const response = await max.agent.get(url);
      assert.equal(response.status, 403, `Moderator darf ${url} nicht öffnen`);
    }
    const modCannotListUsers = await max.agent.get('/admin/nutzer?q=anna');
    assert.equal(modCannotListUsers.status, 403);

    const modCannotChangeRole = await max.agent
      .post(`/admin/nutzer/${anna.user.id}/role`)
      .type('form')
      .send({ _csrf: max.token, role: 'admin' });
    assert.equal(modCannotChangeRole.status, 403);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(anna.user.id).role, 'user');

    const modCannotBlock = await max.agent
      .post(`/admin/nutzer/${anna.user.id}/block`)
      .type('form')
      .send({ _csrf: max.token });
    assert.equal(modCannotBlock.status, 403);
    assert.equal(db.prepare('SELECT is_blocked FROM users WHERE id = ?').get(anna.user.id).is_blocked, 0);

    // Suche und Filter
    const search = await adminAgent.get('/admin/nutzer?q=berta');
    assert.equal(search.status, 200);
    assert.match(search.text, /berta@example\.test/);
    assert.doesNotMatch(search.text, /carl@example\.test/);

    const roleFilter = await adminAgent.get('/admin/nutzer?role=moderator');
    assert.equal(roleFilter.status, 200);
    assert.match(roleFilter.text, /max@example\.test/);
    assert.doesNotMatch(roleFilter.text, /carl@example\.test/);

    // Berta wird gesperrt
    const bertaLogin = await loginAgent('berta@example.test', STRONG_PASSWORD);
    assert.equal(bertaLogin.response.status, 302);
    const bertaSessionBefore = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(berta.user.id).c;
    assert.ok(bertaSessionBefore >= 1);

    const block = await adminAgent
      .post(`/admin/nutzer/${berta.user.id}/block`)
      .type('form')
      .send({ _csrf: adminToken, return_to: '/admin/nutzer?state=blocked' });
    assert.equal(block.status, 302);
    assert.equal(block.headers.location, '/admin/nutzer?state=blocked');
    assert.equal(db.prepare('SELECT is_blocked FROM users WHERE id = ?').get(berta.user.id).is_blocked, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(berta.user.id).c, 0);
    assert.ok(auditCount('admin.user.block', 'berta@example.test') >= 1);

    const blockedSession = await bertaLogin.agent.get('/konto');
    assert.equal(blockedSession.status, 302);
    assert.match(blockedSession.headers.location, /^\/login/);

    const blockedLogin = await loginAgent('berta@example.test', STRONG_PASSWORD);
    assert.equal(blockedLogin.response.status, 403);
    assert.match(blockedLogin.response.text, /Konto ist gesperrt/);

    const blockedFilter = await adminAgent.get('/admin/nutzer?state=blocked');
    assert.match(blockedFilter.text, /berta@example\.test/);
    assert.doesNotMatch(blockedFilter.text, /carl@example\.test/);

    // Entsperren
    const unblock = await adminAgent
      .post(`/admin/nutzer/${berta.user.id}/unblock`)
      .type('form')
      .send({ _csrf: adminToken, return_to: '/admin/nutzer' });
    assert.equal(unblock.status, 302);
    assert.equal(db.prepare('SELECT is_blocked FROM users WHERE id = ?').get(berta.user.id).is_blocked, 0);
    assert.ok(auditCount('admin.user.unblock', 'berta@example.test') >= 1);
    const bertaAgain = await loginAgent('berta@example.test', STRONG_PASSWORD);
    assert.equal(bertaAgain.response.status, 302);
    const bertaAccount = await bertaAgain.agent.get('/konto');
    assert.equal(bertaAccount.status, 200);

    // Löschen
    const carlLogin = await loginAgent('carl@example.test', STRONG_PASSWORD);
    assert.equal(carlLogin.response.status, 302);
    assert.ok(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(carl.user.id).c >= 1);

    const remove = await adminAgent
      .post(`/admin/nutzer/${carl.user.id}/delete`)
      .type('form')
      .send({ _csrf: adminToken, return_to: '/admin/nutzer' });
    assert.equal(remove.status, 302);
    assert.equal(db.prepare('SELECT id FROM users WHERE id = ?').get(carl.user.id), undefined);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(carl.user.id).c, 0);
    assert.ok(auditCount('admin.user.delete', 'carl@example.test') >= 1);
    const carlAfter = await carlLogin.agent.get('/konto');
    assert.equal(carlAfter.status, 302);
    const carlLoginAttempt = await loginAgent('carl@example.test', STRONG_PASSWORD);
    assert.equal(carlLoginAttempt.response.status, 401);

    // Schutzregeln für das eigene Konto
    const selfRole = await adminAgent
      .post(`/admin/nutzer/${adminUser.id}/role`)
      .type('form')
      .send({ _csrf: adminToken, role: 'moderator' });
    assert.equal(selfRole.status, 302);
    let page = await adminAgent.get('/admin/nutzer');
    assert.match(page.text, /Du kannst deine eigene Rolle nicht ändern/);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(adminUser.id).role, 'admin');

    const selfBlock = await adminAgent
      .post(`/admin/nutzer/${adminUser.id}/block`)
      .type('form')
      .send({ _csrf: adminToken });
    assert.equal(selfBlock.status, 302);
    page = await adminAgent.get('/admin/nutzer');
    assert.match(page.text, /Du kannst dein eigenes Konto nicht sperren/);
    assert.equal(db.prepare('SELECT is_blocked FROM users WHERE id = ?').get(adminUser.id).is_blocked, 0);

    const selfDelete = await adminAgent
      .post(`/admin/nutzer/${adminUser.id}/delete`)
      .type('form')
      .send({ _csrf: adminToken });
    assert.equal(selfDelete.status, 302);
    page = await adminAgent.get('/admin/nutzer');
    assert.match(page.text, /Du kannst dein eigenes Konto nicht löschen/);
    assert.ok(db.prepare('SELECT id FROM users WHERE id = ?').get(adminUser.id));

    // Zweiten Admin anlegen und wieder herabstufen
    const promoteDora = await adminAgent
      .post(`/admin/nutzer/${dora.user.id}/role`)
      .type('form')
      .send({ _csrf: adminToken, role: 'admin' });
    assert.equal(promoteDora.status, 302);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(dora.user.id).role, 'admin');
    const demoteDora = await adminAgent
      .post(`/admin/nutzer/${dora.user.id}/role`)
      .type('form')
      .send({ _csrf: adminToken, role: 'user' });
    assert.equal(demoteDora.status, 302);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(dora.user.id).role, 'user');

    const invalidRole = await adminAgent
      .post(`/admin/nutzer/${dora.user.id}/role`)
      .type('form')
      .send({ _csrf: adminToken, role: 'superuser' });
    assert.equal(invalidRole.status, 302);
    page = await adminAgent.get('/admin/nutzer');
    assert.match(page.text, /Ungültige Rolle/);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(dora.user.id).role, 'user');
  });

  await t.test('Nutzerverwaltung: Nutzer anlegen und bearbeiten', async () => {
    // Moderatoren dürfen keine Konten anlegen oder bearbeiten.
    const modCreatePage = await max.agent.get('/admin/nutzer/neu');
    assert.equal(modCreatePage.status, 403);
    const modCreate = await max.agent
      .post('/admin/nutzer/neu')
      .type('form')
      .send({ _csrf: max.token, name: 'Nina Neu', email: 'nina@example.test', role: 'user', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD });
    assert.equal(modCreate.status, 403);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('nina@example.test').c, 0);

    const createPage = await adminAgent.get('/admin/nutzer/neu');
    assert.equal(createPage.status, 200);
    assert.match(createPage.text, /Nutzer anlegen/);
    assert.match(createPage.text, /name="_csrf"/);
    const createToken = tokenFrom(createPage);

    // Ohne CSRF-Token wird auch das Anlegen abgelehnt.
    const noCsrf = await adminAgent.post('/admin/nutzer/neu').type('form').send({
      name: 'Nina Neu',
      email: 'nina@example.test',
      role: 'user',
      password: STRONG_PASSWORD,
      password_confirm: STRONG_PASSWORD,
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('nina@example.test').c, 0);

    const invalid = await adminAgent.post('/admin/nutzer/neu').type('form').send({
      _csrf: createToken,
      name: 'X',
      email: 'kein',
      role: 'superuser',
      password: 'kurz',
      password_confirm: 'anders',
    });
    assert.equal(invalid.status, 422);
    assert.match(invalid.text, /mindestens 2 Zeichen/);
    assert.match(invalid.text, /gültige E-Mail-Adresse/);
    assert.match(invalid.text, /gültige Rolle/);
    assert.match(invalid.text, /mindestens 10 Zeichen/);

    const devPassword = await adminAgent.post('/admin/nutzer/neu').type('form').send({
      _csrf: createToken,
      name: 'Dev Konto',
      email: 'dev@example.test',
      role: 'user',
      password: config.devAdminPassword,
      password_confirm: config.devAdminPassword,
    });
    assert.equal(devPassword.status, 422);
    assert.match(devPassword.text, /Entwicklungs-Passwort/);

    const created = await adminAgent.post('/admin/nutzer/neu').type('form').send({
      _csrf: createToken,
      name: 'Nina Neu',
      email: 'nina@example.test',
      role: 'moderator',
      password: STRONG_PASSWORD,
      password_confirm: STRONG_PASSWORD,
    });
    assert.equal(created.status, 302);
    assert.equal(created.headers.location, '/admin/nutzer');
    const nina = db.prepare('SELECT * FROM users WHERE email = ?').get('nina@example.test');
    assert.ok(nina, 'Angelegter Nutzer muss in der Datenbank existieren');
    assert.equal(nina.role, 'moderator');
    assert.equal(nina.is_blocked, 0);
    assert.notEqual(nina.password_hash, STRONG_PASSWORD);
    assert.ok(await bcrypt.compare(STRONG_PASSWORD, nina.password_hash));
    assert.ok(auditCount('admin.user.create', 'nina@example.test') >= 1);

    const duplicate = await adminAgent.post('/admin/nutzer/neu').type('form').send({
      _csrf: createToken,
      name: 'Nina Zwei',
      email: 'nina@example.test',
      role: 'user',
      password: STRONG_PASSWORD,
      password_confirm: STRONG_PASSWORD,
    });
    assert.equal(duplicate.status, 422);
    assert.match(duplicate.text, /existiert bereits ein Konto/);

    // Anmeldung mit dem neu angelegten Konto funktioniert sofort.
    const ninaLogin = await loginAgent('nina@example.test', STRONG_PASSWORD);
    assert.equal(ninaLogin.response.status, 302);
    assert.equal(ninaLogin.response.headers.location, '/admin');
    assert.ok(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(nina.id).c >= 1);

    const editPage = await adminAgent.get(`/admin/nutzer/${nina.id}/bearbeiten`);
    assert.equal(editPage.status, 200);
    assert.match(editPage.text, /Nutzer bearbeiten/);
    assert.match(editPage.text, /nina@example\.test/);
    const editToken = tokenFrom(editPage);

    const editInvalid = await adminAgent.post(`/admin/nutzer/${nina.id}/bearbeiten`).type('form').send({
      _csrf: editToken,
      name: 'Nina Neu',
      email: 'anna@example.test',
      role: 'user',
      password: 'kurz',
      password_confirm: 'anders',
    });
    assert.equal(editInvalid.status, 422);
    assert.match(editInvalid.text, /existiert bereits ein Konto/);
    assert.match(editInvalid.text, /mindestens 10 Zeichen/);

    const edited = await adminAgent.post(`/admin/nutzer/${nina.id}/bearbeiten`).type('form').send({
      _csrf: editToken,
      name: 'Nina Moderator',
      email: 'nina.neu@example.test',
      role: 'moderator',
      password: '',
      password_confirm: '',
    });
    assert.equal(edited.status, 302);
    assert.equal(edited.headers.location, '/admin/nutzer');
    const ninaEdited = db.prepare('SELECT * FROM users WHERE id = ?').get(nina.id);
    assert.equal(ninaEdited.name, 'Nina Moderator');
    assert.equal(ninaEdited.email, 'nina.neu@example.test');
    assert.equal(ninaEdited.role, 'moderator');
    assert.ok(auditCount('admin.user.update', 'nina.neu@example.test') >= 1);

    // Passwort zurücksetzen beendet alle Sitzungen des Nutzers.
    const editedPage = await adminAgent.get(`/admin/nutzer/${nina.id}/bearbeiten`);
    const editToken2 = tokenFrom(editedPage);
    const newPassword = 'Neues-Passwort-2026!';
    const reset = await adminAgent.post(`/admin/nutzer/${nina.id}/bearbeiten`).type('form').send({
      _csrf: editToken2,
      name: 'Nina Moderator',
      email: 'nina.neu@example.test',
      role: 'moderator',
      password: newPassword,
      password_confirm: newPassword,
    });
    assert.equal(reset.status, 302);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(nina.id).c, 0);
    const oldLogin = await loginAgent('nina.neu@example.test', STRONG_PASSWORD);
    assert.equal(oldLogin.response.status, 401);
    const newLogin = await loginAgent('nina.neu@example.test', newPassword);
    assert.equal(newLogin.response.status, 302);

    // Die eigene Rolle ist auch im Bearbeiten-Formular geschützt.
    const selfPage = await adminAgent.get(`/admin/nutzer/${adminUser.id}/bearbeiten`);
    assert.equal(selfPage.status, 200);
    assert.match(selfPage.text, /Eigene Rolle|eigene Rolle/);
    const selfToken = tokenFrom(selfPage);
    const selfDemote = await adminAgent.post(`/admin/nutzer/${adminUser.id}/bearbeiten`).type('form').send({
      _csrf: selfToken,
      name: 'Vxlancity',
      email: ADMIN_EMAIL,
      role: 'user',
    });
    assert.equal(selfDemote.status, 422);
    assert.match(selfDemote.text, /nicht herabgestuft|eigene Rolle nicht ändern/);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(adminUser.id).role, 'admin');

    // Zweiten Admin anlegen und über das Bearbeiten-Formular herabstufen.
    const createToken2 = tokenFrom(await adminAgent.get('/admin/nutzer/neu'));
    const createAdmin = await adminAgent.post('/admin/nutzer/neu').type('form').send({
      _csrf: createToken2,
      name: 'Zweiter Admin',
      email: 'zweiter.admin@example.test',
      role: 'admin',
      password: STRONG_PASSWORD,
      password_confirm: STRONG_PASSWORD,
    });
    assert.equal(createAdmin.status, 302);
    const secondAdmin = db.prepare('SELECT * FROM users WHERE email = ?').get('zweiter.admin@example.test');
    assert.equal(secondAdmin.role, 'admin');
    const secondPage = await adminAgent.get(`/admin/nutzer/${secondAdmin.id}/bearbeiten`);
    const secondToken = tokenFrom(secondPage);
    const demoteSecond = await adminAgent.post(`/admin/nutzer/${secondAdmin.id}/bearbeiten`).type('form').send({
      _csrf: secondToken,
      name: 'Zweiter Admin',
      email: 'zweiter.admin@example.test',
      role: 'user',
    });
    assert.equal(demoteSecond.status, 302);
    assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(secondAdmin.id).role, 'user');

    const missingEdit = await adminAgent.get('/admin/nutzer/999999/bearbeiten');
    assert.equal(missingEdit.status, 404);
  });

  await t.test('Statusdienste: Anlegen, Validierung, öffentliche Wirkung, Löschen', async () => {
    const createInvalid = await adminAgent
      .post('/admin/status/services')
      .type('form')
      .send({ _csrf: adminToken, name: 'X', category: '', status: 'quatsch', sort_order: 'abc', description: '', note: '' });
    assert.equal(createInvalid.status, 422);
    assert.match(createInvalid.text, /mindestens 2 Zeichen/);
    assert.match(createInvalid.text, /gültigen Status/);

    const create = await adminAgent
      .post('/admin/status/services')
      .type('form')
      .send({
        _csrf: adminToken,
        name: 'Test-Dienst',
        category: 'Testkategorie',
        description: 'Ein Dienst für den Integrationstest.',
        status: 'operational',
        note: '',
        sort_order: '5',
      });
    assert.equal(create.status, 302);
    assert.equal(create.headers.location, '/admin/status');
    const service = db.prepare('SELECT * FROM services WHERE name = ?').get('Test-Dienst');
    assert.ok(service);
    assert.ok(auditCount('admin.service.create', 'Test-Dienst') >= 1);

    let publicStatus = await request(app).get('/status');
    assert.match(publicStatus.text, /Test-Dienst/);
    assert.match(publicStatus.text, /Alle Systeme betriebsbereit/);

    // Moderator darf Dienste bearbeiten
    const update = await max.agent
      .post(`/admin/status/services/${service.id}`)
      .type('form')
      .send({
        _csrf: max.token,
        name: 'Test-Dienst',
        category: 'Testkategorie',
        description: 'Ein Dienst für den Integrationstest.',
        status: 'degraded',
        note: 'Eingeschränkte Leistung im Test.',
        sort_order: '5',
      });
    assert.equal(update.status, 302);
    assert.equal(update.headers.location, '/admin/status');
    publicStatus = await request(app).get('/status');
    assert.match(publicStatus.text, /Test-Dienst/);
    assert.match(publicStatus.text, /Beeinträchtigung aktiv/);
    assert.match(publicStatus.text, /Eingeschränkte Leistung im Test\./);
    assert.match(publicStatus.text, /service-pill--warn/);

    const home = await request(app).get('/');
    assert.match(home.text, /Beeinträchtigung aktiv/);
    assert.match(home.text, /Test-Dienst/);

    const updateInvalid = await max.agent
      .post(`/admin/status/services/${service.id}`)
      .type('form')
      .send({ _csrf: max.token, name: '', category: 'Testkategorie', status: 'degraded', sort_order: '5' });
    assert.equal(updateInvalid.status, 422);
    assert.match(updateInvalid.text, /Name des Dienstes/);

    const remove = await adminAgent
      .post(`/admin/status/services/${service.id}/delete`)
      .type('form')
      .send({ _csrf: adminToken });
    assert.equal(remove.status, 302);
    assert.equal(db.prepare('SELECT id FROM services WHERE id = ?').get(service.id), undefined);
    assert.ok(auditCount('admin.service.delete', 'Test-Dienst') >= 1);
    publicStatus = await request(app).get('/status');
    assert.doesNotMatch(publicStatus.text, /Test-Dienst/);
    assert.match(publicStatus.text, /Alle Systeme betriebsbereit/);

    const missing = await adminAgent.get('/admin/status/services/999999/delete');
    assert.equal(missing.status, 404);
  });

  await t.test('Meldungen: Entwurf, Veröffentlichung, Bearbeiten, Behoben, Löschen', async () => {
    const create = await max.agent
      .post('/admin/meldungen')
      .type('form')
      .send({
        _csrf: max.token,
        title: 'Geplante Wartung am Wochenende',
        severity: 'maintenance',
        status: 'scheduled',
        body: 'Wir aktualisieren die Hosting-Plattform.\nDie Dienste bleiben erreichbar.',
        is_published: '1',
      });
    assert.equal(create.status, 302);
    const incident = db.prepare('SELECT * FROM incidents WHERE title = ?').get('Geplante Wartung am Wochenende');
    assert.ok(incident);
    assert.equal(incident.is_published, 1);
    assert.equal(incident.resolved_at, null);

    let publicStatus = await request(app).get('/status');
    assert.match(publicStatus.text, /Geplante Wartung am Wochenende/);
    assert.match(publicStatus.text, /Wartung/);
    assert.match(publicStatus.text, /Geplant/);
    assert.match(publicStatus.text, /Offene Meldungen/);

    let home = await request(app).get('/');
    assert.match(home.text, /Offene Meldungen/);

    // Entwurf anlegen (nicht veröffentlicht)
    const draft = await max.agent
      .post('/admin/meldungen')
      .type('form')
      .send({
        _csrf: max.token,
        title: 'Interner Entwurf',
        severity: 'minor',
        status: 'investigating',
        body: 'Dieser Entwurf darf nicht öffentlich erscheinen.',
      });
    assert.equal(draft.status, 302);
    const draftIncident = db.prepare('SELECT * FROM incidents WHERE title = ?').get('Interner Entwurf');
    assert.ok(draftIncident);
    assert.equal(draftIncident.is_published, 0);
    publicStatus = await request(app).get('/status');
    assert.doesNotMatch(publicStatus.text, /Interner Entwurf/);
    const adminList = await max.agent.get('/admin/meldungen');
    assert.match(adminList.text, /Interner Entwurf/);
    assert.match(adminList.text, /Entwurf/);

    // Validierungsfehler
    const invalid = await max.agent
      .post('/admin/meldungen')
      .type('form')
      .send({ _csrf: max.token, title: 'X', severity: 'falsch', status: 'falsch', body: 'kurz' });
    assert.equal(invalid.status, 422);
    assert.match(invalid.text, /mindestens 3 Zeichen/);
    assert.match(invalid.text, /gültige Einstufung/);

    // Bearbeiten: Status auf behoben
    const editPage = await max.agent.get(`/admin/meldungen/${incident.id}`);
    assert.equal(editPage.status, 200);
    assert.match(editPage.text, /Meldung bearbeiten/);
    const editToken = tokenFrom(editPage);
    const edit = await max.agent
      .post(`/admin/meldungen/${incident.id}`)
      .type('form')
      .send({
        _csrf: editToken,
        title: 'Geplante Wartung abgeschlossen',
        severity: 'maintenance',
        status: 'resolved',
        body: 'Die Wartung wurde erfolgreich abgeschlossen.',
        is_published: '1',
        return_to: '/admin/meldungen',
      });
    assert.equal(edit.status, 302);
    assert.equal(edit.headers.location, '/admin/meldungen');
    const resolved = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incident.id);
    assert.equal(resolved.status, 'resolved');
    assert.ok(resolved.resolved_at);
    assert.equal(resolved.title, 'Geplante Wartung abgeschlossen');

    publicStatus = await request(app).get('/status');
    assert.match(publicStatus.text, /Geplante Wartung abgeschlossen/);
    assert.match(publicStatus.text, /Kürzlich behoben/);
    assert.match(publicStatus.text, /Behoben am/);
    assert.match(publicStatus.text, /Keine offenen Meldungen/);

    // Schnellaktion: wieder öffnen
    const reopen = await max.agent
      .post(`/admin/meldungen/${incident.id}/status`)
      .type('form')
      .send({ _csrf: editToken, action: 'reopen', return_to: '/admin/meldungen' });
    assert.equal(reopen.status, 302);
    let quick = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incident.id);
    assert.equal(quick.status, 'investigating');
    assert.equal(quick.resolved_at, null);
    publicStatus = await request(app).get('/status');
    assert.match(publicStatus.text, /In Untersuchung/);
    assert.doesNotMatch(publicStatus.text, /Keine offenen Meldungen/);

    // Schnellaktion: als behoben markieren
    const resolve = await max.agent
      .post(`/admin/meldungen/${incident.id}/status`)
      .type('form')
      .send({ _csrf: editToken, action: 'resolve', return_to: '/admin/meldungen' });
    assert.equal(resolve.status, 302);
    quick = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incident.id);
    assert.equal(quick.status, 'resolved');
    assert.ok(quick.resolved_at);

    // Löschen
    const remove = await max.agent
      .post(`/admin/meldungen/${draftIncident.id}/delete`)
      .type('form')
      .send({ _csrf: editToken, return_to: '/admin/meldungen' });
    assert.equal(remove.status, 302);
    assert.equal(db.prepare('SELECT id FROM incidents WHERE id = ?').get(draftIncident.id), undefined);
    assert.ok(auditCount('admin.incident.delete', 'Interner Entwurf') >= 1);

    const editMissing = await max.agent.get('/admin/meldungen/999999');
    assert.equal(editMissing.status, 404);
  });

  await t.test('Kontaktformular, Postfach, Erledigt-Status und XSS-Schutz', async () => {
    const guest = request.agent(app);
    const contactPage = await guest.get('/kontakt');
    const guestToken = tokenFrom(contactPage);
    assert.equal(contactPage.status, 200);

    const invalid = await guest
      .post('/kontakt')
      .type('form')
      .send({ _csrf: guestToken, name: 'A', email: 'keine-mail', subject: 'Hi', message: 'zu kurz' });
    assert.equal(invalid.status, 422);
    assert.match(invalid.text, /Bitte prüfe die markierten Felder/);
    assert.match(invalid.text, /gültige E-Mail-Adresse/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM contact_messages').get().c, 0);

    const honeypot = await guest
      .post('/kontakt')
      .type('form')
      .send({ _csrf: guestToken, name: 'Spam Bot', email: 'bot@example.test', subject: 'Spam', message: 'Das ist eine Spam-Nachricht.', privacy: '1', website: 'https://spam.example' });
    assert.equal(honeypot.status, 302);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM contact_messages').get().c, 0);

    const xss = '<script>alert("xss")</script>';
    const valid = await guest
      .post('/kontakt')
      .type('form')
      .send({
        _csrf: guestToken,
        name: 'Erika Test',
        email: 'erika@example.test',
        subject: `Frage zur Plattform ${xss}`,
        message: `Hallo Team,\nbitte prüft mein Anliegen. ${xss}`,
        privacy: '1',
      });
    assert.equal(valid.status, 302);
    assert.equal(valid.headers.location, '/kontakt');
    const flashPage = await guest.get('/kontakt');
    assert.match(flashPage.text, /Danke für deine Nachricht/);

    const stored = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC LIMIT 1').get();
    assert.ok(stored);
    assert.equal(stored.status, 'new');
    assert.equal(stored.email, 'erika@example.test');

    const inbox = await max.agent.get('/admin/nachrichten');
    assert.equal(inbox.status, 200);
    assert.match(inbox.text, /Erika Test/);
    assert.match(inbox.text, /Frage zur Plattform/);
    assert.ok(inbox.text.includes('&lt;script&gt;alert(&#34;xss&#34;)&lt;/script&gt;'));
    assert.equal(inbox.text.includes('<script>alert("xss")</script>'), false);
    assert.match(inbox.text, /Nachrichten/);

    const inboxToken = tokenFrom(inbox);
    const done = await max.agent
      .post(`/admin/nachrichten/${stored.id}/status`)
      .type('form')
      .send({ _csrf: inboxToken, action: 'done', return_to: '/admin/nachrichten?status=new' });
    assert.equal(done.status, 302);
    assert.equal(done.headers.location, '/admin/nachrichten?status=new');
    const handled = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(stored.id);
    assert.equal(handled.status, 'done');
    assert.equal(handled.handled_by, max.user.id);
    assert.ok(handled.handled_at);
    assert.ok(auditCount('admin.message.done', 'Frage zur Plattform') >= 1);

    const newList = await max.agent.get('/admin/nachrichten?status=new');
    assert.doesNotMatch(newList.text, /Erika Test/);
    const doneList = await max.agent.get('/admin/nachrichten?status=done');
    assert.match(doneList.text, /Erika Test/);
    assert.match(doneList.text, /Erledigt am/);

    const reopen = await max.agent
      .post(`/admin/nachrichten/${stored.id}/status`)
      .type('form')
      .send({ _csrf: inboxToken, action: 'reopen', return_to: '/admin/nachrichten?status=done' });
    assert.equal(reopen.status, 302);
    assert.equal(db.prepare('SELECT status FROM contact_messages WHERE id = ?').get(stored.id).status, 'new');

    const remove = await max.agent
      .post(`/admin/nachrichten/${stored.id}/delete`)
      .type('form')
      .send({ _csrf: inboxToken, return_to: '/admin/nachrichten' });
    assert.equal(remove.status, 302);
    assert.equal(db.prepare('SELECT id FROM contact_messages WHERE id = ?').get(stored.id), undefined);
    assert.ok(auditCount('admin.message.delete', 'Frage zur Plattform') >= 1);
  });

  await t.test('Einstellungen: Hinweisbalken, Support-Adresse und Registrierung', async () => {
    const modSettings = await max.agent.get('/admin/einstellungen');
    assert.equal(modSettings.status, 403);
    const modSettingsPost = await max.agent
      .post('/admin/einstellungen')
      .type('form')
      .send({ _csrf: max.token, support_email: 'mod@example.test', registration_open: '1' });
    assert.equal(modSettingsPost.status, 403);

    const settingsPage = await adminAgent.get('/admin/einstellungen');
    assert.equal(settingsPage.status, 200);
    assert.match(settingsPage.text, /Website-Einstellungen/);
    const settingsToken = tokenFrom(settingsPage);

    const invalid = await adminAgent
      .post('/admin/einstellungen')
      .type('form')
      .send({ _csrf: settingsToken, support_email: 'keine-mail', announcement: 'x'.repeat(241), registration_open: '1' });
    assert.equal(invalid.status, 422);
    assert.match(invalid.text, /gültige Support-E-Mail-Adresse/);
    assert.match(invalid.text, /höchstens 240 Zeichen/);

    const update = await adminAgent
      .post('/admin/einstellungen')
      .type('form')
      .send({
        _csrf: settingsToken,
        support_email: 'hilfe@nitronode.de',
        announcement: 'Geplante Wartung am Sonntag ab 02:00 Uhr.',
      });
    assert.equal(update.status, 302);
    assert.equal(update.headers.location, '/admin/einstellungen');

    const home = await request(app).get('/');
    assert.match(home.text, /Geplante Wartung am Sonntag ab 02:00 Uhr\./);
    assert.match(home.text, /class="announcement"/);
    assert.match(home.text, /mailto:hilfe@nitronode\.de/);
    const contact = await request(app).get('/kontakt');
    assert.match(contact.text, /mailto:hilfe@nitronode\.de/);

    // Registrierung geschlossen
    const closedAgent = request.agent(app);
    const registerPage = await closedAgent.get('/register');
    assert.equal(registerPage.status, 200);
    assert.match(registerPage.text, /Registrierung neuer Konten ist derzeit geschlossen/);
    assert.doesNotMatch(registerPage.text, /action="\/register"/);
    const closedToken = tokenFrom(await closedAgent.get('/login'));
    const closedPost = await closedAgent
      .post('/register')
      .type('form')
      .send({ _csrf: closedToken, name: 'Zu Spät', email: 'zuspät@example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD, privacy: '1' });
    assert.equal(closedPost.status, 403);
    assert.match(closedPost.text, /Registrierung ist derzeit geschlossen/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('zuspät@example.test').c, 0);

    // Registrierung wieder öffnen, Hinweis leeren
    const reopen = await adminAgent
      .post('/admin/einstellungen')
      .type('form')
      .send({ _csrf: settingsToken, support_email: 'support@nitronode.de', announcement: '', registration_open: '1' });
    assert.equal(reopen.status, 302);
    const homeAfter = await request(app).get('/');
    assert.doesNotMatch(homeAfter.text, /class="announcement"/);
    assert.match(homeAfter.text, /mailto:support@nitronode\.de/);
    assert.ok(auditCount('admin.settings.update') >= 2);

    const registerOpen = await request(app).get('/register');
    assert.doesNotMatch(registerOpen.text, /derzeit geschlossen/);
    assert.match(registerOpen.text, /action="\/register"/);
    assert.match(registerOpen.text, /Konto erstellen/);
  });

  await t.test('Protokoll, Admin-Übersicht und optionale IP-Freigabe', async () => {
    const audit = await adminAgent.get('/admin/protokoll');
    assert.equal(audit.status, 200);
    assert.match(audit.text, /Protokoll/);
    assert.match(audit.text, /Rolle geändert/);
    assert.match(audit.text, /Dienst angelegt/);
    assert.match(audit.text, /Konto gelöscht/);
    assert.doesNotMatch(audit.text, /<script>alert/);

    const modAudit = await max.agent.get('/admin/protokoll');
    assert.equal(modAudit.status, 403);

    const dashboard = await adminAgent.get('/admin');
    assert.equal(dashboard.status, 200);
    assert.match(dashboard.text, /Nutzer gesamt/);
    assert.match(dashboard.text, /Neue Nachrichten/);

    // Optionale IP-Freigabe: fremde IP erhält 404, lokale IP darf weiter
    const blockedByIpApp = createApp({
      db,
      config: { ...config, adminAllowedIps: ['203.0.113.9'] },
    });
    const blockedIp = await request(blockedByIpApp).get('/admin');
    assert.equal(blockedIp.status, 404);
    assert.doesNotMatch(blockedIp.text, /Nutzerverwaltung/);

    const allowedByIpApp = createApp({
      db,
      config: { ...config, adminAllowedIps: ['203.0.113.9', '::ffff:127.0.0.1', '127.0.0.1', '::1'] },
    });
    const allowedIp = await request(allowedByIpApp).get('/admin');
    assert.equal(allowedIp.status, 302);
    assert.match(allowedIp.headers.location, /^\/login/);
  });
});
