'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const bcrypt = require('bcryptjs');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin } = require('../src/seed');
const { createApp } = require('../src/app');
const data = require('../src/data');
const featherpanel = require('../src/featherpanel');
const { collectSiteContent } = require('../src/site-content');

const ADMIN_EMAIL = 'admin@featherpanel.test';
const ADMIN_PASSWORD = 'Admin-FeatherPanel-Passwort-2026!';
const LOCAL_PASSWORD = 'Lokales-Passwort-2026!';
const PANEL_KEY = 'fp_secret_key_Test_1234567890';

function makeApp() {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    BCRYPT_ROUNDS: '4',
    SESSION_SECRET: 'test-geheimnis-featherpanel-mit-ausreichender-laenge-1234567890',
  });
  const db = openDatabase(':memory:');
  seedDefaults(db);
  ensureAdmin(db, config);
  const app = createApp({ db, config });
  return { app, db, config };
}

function tokenFrom(response) {
  const html = response.text || '';
  const match = html.match(/name="_csrf" value="([a-f0-9]+)"/);
  assert.ok(match, 'CSRF-Token muss im HTML vorhanden sein');
  return match[1];
}

async function loginAdmin(app, email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
  const agent = request.agent(app);
  const page = await agent.get('/login');
  assert.equal(page.status, 200);
  const response = await agent
    .post('/login')
    .type('form')
    .send({ _csrf: tokenFrom(page), email, password });
  assert.equal(response.status, 302);
  return agent;
}

async function register(agent, { name, email, password = LOCAL_PASSWORD }) {
  const page = await agent.get('/register');
  assert.equal(page.status, 200);
  return agent.post('/register').type('form').send({
    _csrf: tokenFrom(page),
    name,
    email,
    password,
    password_confirm: password,
    privacy: '1',
  });
}

function startMockPanel(handler) {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
      });
      req.on('end', () => {
        let body = null;
        try {
          body = raw ? JSON.parse(raw) : null;
        } catch {
          body = raw;
        }
        requests.push({ method: req.method, url: req.url, headers: req.headers, body });
        const reply = (handler && handler({ req, body, requests })) || {};
        const status = reply.status || 201;
        const payload = reply.payload || {
          success: true,
          message: 'User created successfully',
          data: { user_id: 77, uuid: 'panel-uuid-123' },
          error: false,
          error_message: null,
          error_code: null,
        };
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}`, requests });
    });
  });
}

function closeMockPanel(mock) {
  return new Promise((resolve) => {
    mock.server.closeAllConnections();
    mock.server.close(() => resolve());
  });
}

async function closedPortUrl() {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return `http://127.0.0.1:${port}`;
}

function settingsPayload(overrides = {}) {
  return {
    site_name: 'NitroNode',
    site_description: 'Beschreibung für den FeatherPanel-Test.',
    site_contact_email: 'support@example.test',
    site_github: '',
    announcement_on: '0',
    announcement: '',
    registration_open: '1',
    legal_company: 'Jason Hattel',
    legal_street: 'Bachstraße 10',
    legal_city: '96123 Litzendorf',
    legal_country: 'Deutschland',
    legal_phone: '0151 58403681',
    legal_email: 'jasonhattel2011@yahoo.com',
    legal_contact_email: 'support@example.test',
    legal_hosting: '',
    featherpanel_url: '',
    featherpanel_api_key: '',
    ...overrides,
  };
}

test('FeatherPanel-Modul: Adresse, API-Key, Zufallspasswort und Benutzername', () => {
  assert.equal(featherpanel.normalizeBaseUrl('https://panel.example.com/'), 'https://panel.example.com');
  assert.equal(featherpanel.normalizeBaseUrl('https://panel.example.com/api/'), 'https://panel.example.com');
  assert.equal(featherpanel.normalizeBaseUrl('  http://127.0.0.1:8080/sub/  '), 'http://127.0.0.1:8080/sub');
  assert.equal(featherpanel.normalizeBaseUrl('panel.example.com'), '');
  assert.equal(featherpanel.normalizeBaseUrl('ftp://panel.example.com'), '');
  assert.equal(featherpanel.normalizeBaseUrl('javascript:alert(1)'), '');
  assert.equal(featherpanel.normalizeBaseUrl('https://user:pass@panel.example.com'), '');
  assert.equal(featherpanel.normalizeBaseUrl('https://panel.example.com/?x=1'), '');

  // Ohne Eingaben bleibt alles leer; ein Key ohne Adresse ist ein Fehler.
  const empty = featherpanel.validateSettings({}, {});
  assert.deepEqual(empty.errors, {});
  assert.deepEqual(empty.values, { url: '', apiKey: '' });

  const keyOnly = featherpanel.validateSettings(
    { featherpanel_url: '', featherpanel_api_key: PANEL_KEY },
    {}
  );
  assert.match(keyOnly.errors.featherpanel_url, /FeatherPanel-Adresse/);
  assert.deepEqual(keyOnly.values, { url: '', apiKey: PANEL_KEY });

  const badUrl = featherpanel.validateSettings(
    { featherpanel_url: 'kein-link', featherpanel_api_key: PANEL_KEY },
    {}
  );
  assert.match(badUrl.errors.featherpanel_url, /vollständige FeatherPanel-Adresse/);

  const badKey = featherpanel.validateSettings(
    { featherpanel_url: 'https://panel.example.com', featherpanel_api_key: 'kurz' },
    {}
  );
  assert.match(badKey.errors.featherpanel_api_key, /ungültig/);

  const valid = featherpanel.validateSettings(
    { featherpanel_url: 'https://panel.example.com/api/', featherpanel_api_key: PANEL_KEY },
    {}
  );
  assert.deepEqual(valid.errors, {});
  assert.deepEqual(valid.values, { url: 'https://panel.example.com', apiKey: PANEL_KEY });

  // Bestehender Key bleibt erhalten, solange kein neuer Key gesendet oder entfernt wird.
  const keep = featherpanel.validateSettings(
    { featherpanel_url: 'https://panel.example.com', featherpanel_api_key: '' },
    { apiKey: PANEL_KEY }
  );
  assert.equal(keep.values.apiKey, PANEL_KEY);
  assert.deepEqual(keep.errors, {});

  const remove = featherpanel.validateSettings(
    { featherpanel_url: 'https://panel.example.com', featherpanel_api_key: '', featherpanel_remove_key: '1' },
    { apiKey: PANEL_KEY }
  );
  assert.equal(remove.values.apiKey, '');
  assert.deepEqual(remove.errors, {});

  const urlClearedWithKey = featherpanel.validateSettings(
    { featherpanel_url: '', featherpanel_api_key: '' },
    { apiKey: PANEL_KEY }
  );
  assert.match(urlClearedWithKey.errors.featherpanel_url, /FeatherPanel-Adresse/);

  assert.equal(featherpanel.isConfigured({ featherpanel_url: 'https://panel.example.com', featherpanel_api_key: PANEL_KEY }), true);
  assert.equal(featherpanel.isConfigured({ featherpanel_url: '', featherpanel_api_key: PANEL_KEY }), false);
  assert.equal(featherpanel.isConfigured({ featherpanel_url: 'https://panel.example.com', featherpanel_api_key: '' }), false);

  // Zufallspasswort: lang, stark, jedes Mal anders.
  const passwords = new Set();
  for (let i = 0; i < 20; i += 1) {
    const password = featherpanel.generateRandomPassword();
    assert.equal(password.length, 20);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[a-z]/);
    assert.match(password, /[0-9]/);
    assert.match(password, /[!#%+\-=@_]/);
    assert.match(password, /^[A-Za-z0-9!#%+\-=@_]+$/);
    passwords.add(password);
  }
  assert.equal(passwords.size, 20, 'Zufallspasswörter müssen sich unterscheiden');

  const username = featherpanel.generateUsername('Anna Beispiel', 'anna@example.test');
  assert.match(username, /^[A-Za-z0-9_]{3,32}$/);
  assert.match(username, /^anna_beispiel_[a-z0-9]{4}$/);
  assert.notEqual(username, featherpanel.generateUsername('Anna Beispiel', 'anna@example.test'));
  assert.match(featherpanel.generateUsername('Jürgen Müller', 'j@example.test'), /^jurgen_muller_[a-z0-9]{4}$/);
  assert.match(featherpanel.generateUsername('A', 'a@example.test'), /^[a-z0-9_]{3,32}$/);
  assert.match(featherpanel.generateUsername('123 456', '123@example.test'), /^u_[a-z0-9_]{3,30}$/);

  assert.deepEqual(featherpanel.splitName('Anna Beispiel'), { firstName: 'Anna', lastName: 'Beispiel' });
  assert.deepEqual(featherpanel.splitName('Anna Maria Beispiel'), { firstName: 'Anna', lastName: 'Maria Beispiel' });
  assert.deepEqual(featherpanel.splitName('Anna'), { firstName: 'Anna', lastName: 'Anna' });

  for (const key of Object.keys(featherpanel.USER_MESSAGES)) {
    assert.match(featherpanel.USER_MESSAGES[key], /Vxlancity/, `Fehlermeldung ${key} muss den Entwickler nennen`);
  }
});

test('Admin: FeatherPanel-Key speichern, nie anzeigen, nie exportieren, entfernen', async () => {
  const { app, db } = makeApp();
  const admin = await loginAdmin(app);

  const guest = request.agent(app);
  const registerPage = await guest.get('/register');
  assert.equal(registerPage.status, 200);
  assert.doesNotMatch(registerPage.text, /FeatherPanel/);

  const dashboardBefore = await admin.get('/admin');
  assert.equal(dashboardBefore.status, 200);
  assert.match(dashboardBefore.text, /FeatherPanel-Anbindung fehlt/);
  assert.match(dashboardBefore.text, /Bei neuen Registrierungen wird derzeit kein FeatherPanel-Konto angelegt/);
  assert.match(dashboardBefore.text, /href="\/admin\/einstellungen"/);

  const settingsPage = await admin.get('/admin/einstellungen');
  assert.equal(settingsPage.status, 200);
  assert.match(settingsPage.text, /FeatherPanel-Anbindung/);
  assert.match(settingsPage.text, /FeatherPanel-Anbindung fehlt/);
  assert.match(settingsPage.text, /name="featherpanel_url"/);
  assert.match(settingsPage.text, /name="featherpanel_api_key"/);
  let token = tokenFrom(settingsPage);

  // Ungültige Adresse und zu kurzer Key werden abgelehnt und nicht gespeichert.
  const invalid = await admin
    .post('/admin/einstellungen')
    .type('form')
    .send({ _csrf: token, ...settingsPayload({ featherpanel_url: 'kein-link', featherpanel_api_key: 'kurz' }) });
  assert.equal(invalid.status, 422);
  assert.match(invalid.text, /vollständige FeatherPanel-Adresse/);
  assert.match(invalid.text, /API-Key ist ungültig/);
  assert.equal(data.getSetting(db, 'featherpanel_api_key'), undefined);
  assert.equal(data.getSetting(db, 'featherpanel_url'), undefined);

  // Key ohne Adresse wird abgelehnt.
  const keyOnly = await admin
    .post('/admin/einstellungen')
    .type('form')
    .send({ _csrf: token, ...settingsPayload({ featherpanel_url: '', featherpanel_api_key: PANEL_KEY }) });
  assert.equal(keyOnly.status, 422);
  assert.match(keyOnly.text, /FeatherPanel-Adresse/);
  assert.equal(data.getSetting(db, 'featherpanel_api_key'), undefined);

  // Gültige Adresse und Key werden gespeichert.
  const saved = await admin
    .post('/admin/einstellungen')
    .type('form')
    .send({ _csrf: token, ...settingsPayload({ featherpanel_url: 'https://panel.example.com/api/', featherpanel_api_key: PANEL_KEY }) });
  assert.equal(saved.status, 302);
  assert.equal(saved.headers.location, '/admin/einstellungen');
  assert.equal(data.getSetting(db, 'featherpanel_url'), 'https://panel.example.com');
  assert.equal(data.getSetting(db, 'featherpanel_api_key'), PANEL_KEY);
  assert.ok(
    db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'admin.settings.update' AND details LIKE '%FeatherPanel: eingerichtet%'").get().c >= 1
  );
  assert.equal(
    db.prepare('SELECT COUNT(*) AS c FROM audit_log WHERE details LIKE ?').get(`%${PANEL_KEY}%`).c,
    0,
    'Der API-Key darf nie im Protokoll erscheinen'
  );

  const settingsAfter = await admin.get('/admin/einstellungen');
  assert.equal(settingsAfter.status, 200);
  assert.match(settingsAfter.text, /FeatherPanel ist eingerichtet/);
  assert.match(settingsAfter.text, /API-Key gespeichert/);
  assert.match(settingsAfter.text, /name="featherpanel_remove_key"/);
  assert.equal(settingsAfter.text.includes(PANEL_KEY), false, 'Der API-Key darf nicht im Adminformular erscheinen');
  token = tokenFrom(settingsAfter);

  const dashboardAfter = await admin.get('/admin');
  assert.equal(dashboardAfter.status, 200);
  assert.doesNotMatch(dashboardAfter.text, /FeatherPanel-Anbindung fehlt/);
  assert.equal(dashboardAfter.text.includes(PANEL_KEY), false);

  // Gäste und öffentliche Seiten sehen weder Key noch interne Einstellung.
  for (const url of ['/', '/register', '/login', '/status', '/team', '/kontakt']) {
    const page = await request(app).get(url);
    assert.equal(page.status, 200, `${url} muss erreichbar sein`);
    assert.equal(page.text.includes(PANEL_KEY), false, `${url} darf den API-Key nicht enthalten`);
  }
  const registerWithPanel = await guest.get('/register');
  assert.match(registerWithPanel.text, /FeatherPanel-Zugang inklusive/);
  assert.match(registerWithPanel.text, /nur einmal/);
  assert.match(registerWithPanel.text, /Vxlancity/);
  assert.equal(registerWithPanel.text.includes(PANEL_KEY), false);

  // Der Inhaltssnapshot (Grundlage des statischen Exports) enthält keine FeatherPanel-Daten.
  const snapshot = collectSiteContent(db);
  assert.equal('featherpanel_api_key' in snapshot.settings, false);
  assert.equal('featherpanel_url' in snapshot.settings, false);
  assert.equal(JSON.stringify(snapshot).includes(PANEL_KEY), false);

  // Andere Einstellungen speichern, Key-Feld leer lassen: Key bleibt erhalten.
  const keep = await admin
    .post('/admin/einstellungen')
    .type('form')
    .send({
      _csrf: token,
      ...settingsPayload({
        site_name: 'NitroNode Test',
        featherpanel_url: 'https://panel.example.com',
        featherpanel_api_key: '',
      }),
    });
  assert.equal(keep.status, 302);
  assert.equal(data.getSetting(db, 'featherpanel_api_key'), PANEL_KEY);
  assert.equal(data.getSetting(db, 'site_name'), 'NitroNode Test');

  // Entfernen schaltet die Anbindung aus.
  const afterKeep = await admin.get('/admin/einstellungen');
  assert.equal(afterKeep.text.includes(PANEL_KEY), false);
  token = tokenFrom(afterKeep);
  const removed = await admin
    .post('/admin/einstellungen')
    .type('form')
    .send({
      _csrf: token,
      ...settingsPayload({
        site_name: 'NitroNode Test',
        featherpanel_url: 'https://panel.example.com',
        featherpanel_api_key: '',
        featherpanel_remove_key: '1',
      }),
    });
  assert.equal(removed.status, 302);
  assert.equal(data.getSetting(db, 'featherpanel_api_key'), '');
  const dashboardRemoved = await admin.get('/admin');
  assert.match(dashboardRemoved.text, /FeatherPanel-Anbindung fehlt/);
});

test('Registrierung mit FeatherPanel: Konto, zufälliges Passwort nur einmal sichtbar', async () => {
  const { app, db } = makeApp();
  const mock = await startMockPanel();
  try {
    data.setSetting(db, 'featherpanel_url', `${mock.url}/`);
    data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);

    const agent = request.agent(app);
    const page = await agent.get('/register');
    assert.equal(page.status, 200);
    assert.match(page.text, /FeatherPanel-Zugang inklusive/);

    const response = await agent.post('/register').type('form').send({
      _csrf: tokenFrom(page),
      name: 'Anna Beispiel',
      email: 'Anna@Example.test',
      password: LOCAL_PASSWORD,
      password_confirm: LOCAL_PASSWORD,
      privacy: '1',
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.location, '/konto');

    // FeatherPanel wurde mit dem gespeicherten Key und einem Zufallspasswort aufgerufen.
    assert.equal(mock.requests.length, 1);
    const call = mock.requests[0];
    assert.equal(call.method, 'PUT');
    assert.equal(call.url, '/api/admin/users');
    assert.equal(call.headers.authorization, `Bearer ${PANEL_KEY}`);
    assert.match(call.headers.accept, /application\/json/);
    assert.match(call.headers['content-type'], /application\/json/);
    assert.equal(call.body.first_name, 'Anna');
    assert.equal(call.body.last_name, 'Beispiel');
    assert.equal(call.body.email, 'anna@example.test');
    assert.match(call.body.username, /^anna_beispiel_[a-z0-9]{4}$/);
    const panelPassword = call.body.password;
    assert.equal(typeof panelPassword, 'string');
    assert.ok(panelPassword.length >= 16, 'FeatherPanel-Passwort muss lang sein');
    assert.notEqual(panelPassword, LOCAL_PASSWORD);
    assert.match(panelPassword, /[A-Z]/);
    assert.match(panelPassword, /[a-z]/);
    assert.match(panelPassword, /[0-9]/);
    assert.match(panelPassword, /[!#%+\-=@_]/);

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get('anna@example.test');
    assert.ok(user, 'Lokales Konto muss existieren');
    assert.equal(user.role, 'user');
    assert.equal(user.panel_username, call.body.username);
    assert.equal(user.panel_user_id, '77');
    assert.equal(user.panel_user_uuid, 'panel-uuid-123');
    assert.ok(user.panel_created_at);
    assert.equal(await bcrypt.compare(LOCAL_PASSWORD, user.password_hash), true, 'NitroNode-Passwort bleibt das selbst gewählte');
    assert.equal(JSON.stringify(user).includes(panelPassword), false, 'Panel-Passwort darf nicht in der Nutzertabelle stehen');
    assert.ok(
      db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.register' AND details LIKE ?").get(`%FeatherPanel-Konto ${call.body.username}%`).c >= 1
    );
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM audit_log WHERE details LIKE ?').get(`%${panelPassword}%`).c,
      0,
      'Das Panel-Passwort darf nicht im Protokoll stehen'
    );

    // Erste Kontoseite: Passwort wird genau einmal angezeigt, mit allen Hinweisen.
    const firstAccount = await agent.get('/konto');
    assert.equal(firstAccount.status, 200);
    assert.match(firstAccount.text, /nur einmal sichtbar/);
    assert.match(firstAccount.text, /nur jetzt einmal/);
    const shown = firstAccount.text.match(/class="account-secret-value">([^<]+)<\/code>/);
    assert.ok(shown, 'Das Einmal-Passwort muss auf der Kontoseite stehen');
    assert.equal(shown[1], panelPassword);
    assert.ok(firstAccount.text.includes(call.body.username), 'Benutzername muss angezeigt werden');
    assert.ok(firstAccount.text.includes(mock.url), 'FeatherPanel-Adresse muss angezeigt werden');
    assert.match(firstAccount.text, /Passwort vergessen\?/);
    assert.match(firstAccount.text, /kann nicht wiederhergestellt werden/);
    assert.match(firstAccount.text, /Vxlancity/);
    assert.match(firstAccount.text, /https:\/\/github\.com\/Vxlancity/);
    assert.ok(
      firstAccount.text.includes('speichere jetzt dein FeatherPanel-Passwort'),
      'Erfolgsmeldung muss auf das einmalige Passwort hinweisen'
    );

    // Nach der Anzeige ist das Passwort aus der Sitzung entfernt und nirgends gespeichert.
    const sessionsAfterFirst = db
      .prepare('SELECT sess FROM sessions WHERE user_id = ?')
      .all(user.id)
      .map((row) => row.sess)
      .join('\n');
    assert.equal(sessionsAfterFirst.includes(panelPassword), false, 'Panel-Passwort muss aus der Sitzung gelöscht sein');
    assert.equal(fsContainsInDb(db, panelPassword), false, 'Panel-Passwort darf nirgends in der Datenbank stehen');

    // Zweiter Aufruf: Passwort ist weg, aber der dauerhafte Hinweis bleibt.
    const secondAccount = await agent.get('/konto');
    assert.equal(secondAccount.status, 200);
    assert.equal(secondAccount.text.includes(panelPassword), false, 'Passwort darf nur einmal sichtbar sein');
    assert.doesNotMatch(secondAccount.text, /account-secret-value/);
    assert.doesNotMatch(secondAccount.text, /nur einmal sichtbar/);
    assert.match(secondAccount.text, /FeatherPanel-Zugang/);
    assert.ok(secondAccount.text.includes(call.body.username));
    assert.match(secondAccount.text, /FeatherPanel-Passwort vergessen\?/);
    assert.match(secondAccount.text, /kann nicht wiederhergestellt werden/);
    assert.match(secondAccount.text, /Vxlancity/);

    // Auch Admins sehen das Passwort nirgends.
    const admin = await loginAdmin(app);
    for (const url of ['/admin', '/admin/nutzer', `/admin/nutzer/${user.id}/bearbeiten`, '/admin/protokoll', '/admin/einstellungen']) {
      const pageAdmin = await admin.get(url);
      assert.equal(pageAdmin.status, 200, `${url} muss 200 liefern`);
      assert.equal(pageAdmin.text.includes(panelPassword), false, `${url} darf das Panel-Passwort nicht enthalten`);
    }
    const usersPage = await admin.get(`/admin/nutzer?q=anna`);
    assert.match(usersPage.text, /anna@example\.test/);

    // Anmeldung funktioniert weiterhin mit dem lokalen NitroNode-Passwort.
    const login = await loginAdmin(app, 'anna@example.test', LOCAL_PASSWORD);
    const accountAgain = await login.get('/konto');
    assert.equal(accountAgain.status, 200);
    assert.equal(accountAgain.text.includes(panelPassword), false);
    assert.match(accountAgain.text, /FeatherPanel-Zugang/);
    assert.match(accountAgain.text, /Vxlancity/);
  } finally {
    await closeMockPanel(mock);
  }
});

function fsContainsInDb(db, needle) {
  const tables = ['users', 'sessions', 'settings', 'audit_log', 'contact_messages', 'incidents', 'services', 'team_members'];
  for (const table of tables) {
    const rows = db.prepare(`SELECT * FROM ${table}`).all();
    if (JSON.stringify(rows).includes(needle)) return true;
  }
  return false;
}

test('Registrierung ohne FeatherPanel-Key läuft wie bisher', async () => {
  const { app, db } = makeApp();
  const mock = await startMockPanel();
  try {
    const agent = request.agent(app);
    const page = await agent.get('/register');
    assert.equal(page.status, 200);
    assert.doesNotMatch(page.text, /FeatherPanel/);

    const response = await agent.post('/register').type('form').send({
      _csrf: tokenFrom(page),
      name: 'Berta Ohne Panel',
      email: 'berta@example.test',
      password: LOCAL_PASSWORD,
      password_confirm: LOCAL_PASSWORD,
      privacy: '1',
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.location, '/konto');
    assert.equal(mock.requests.length, 0, 'Ohne Key darf kein FeatherPanel-Aufruf passieren');

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get('berta@example.test');
    assert.ok(user);
    assert.equal(user.panel_username, '');
    assert.equal(user.panel_user_id, '');
    assert.equal(user.panel_user_uuid, '');
    assert.equal(user.panel_created_at, null);
    assert.equal(await bcrypt.compare(LOCAL_PASSWORD, user.password_hash), true);

    const account = await agent.get('/konto');
    assert.equal(account.status, 200);
    assert.doesNotMatch(account.text, /account-secret-value/);
    assert.doesNotMatch(account.text, /nur einmal sichtbar/);
    assert.doesNotMatch(account.text, /FeatherPanel-Zugang/);

    const admin = await loginAdmin(app);
    const dashboard = await admin.get('/admin');
    assert.match(dashboard.text, /FeatherPanel-Anbindung fehlt/);
  } finally {
    await closeMockPanel(mock);
  }
});

test('FeatherPanel-Fehler: verständliche Meldung, kein halber Account', async () => {
  const scenarios = [
    {
      name: 'falscher API-Key',
      status: 401,
      payload: {
        success: false,
        message: 'Invalid API key',
        data: null,
        error: true,
        error_message: 'Invalid API key',
        error_code: 'INVALID_API_KEY',
      },
      expect: [/API-Key ungültig/, /Es wurde kein Konto angelegt/, /Vxlancity/],
    },
    {
      name: 'fehlende Berechtigung',
      status: 403,
      payload: {
        success: false,
        message: 'Forbidden - Insufficient permissions',
        data: null,
        error: true,
        error_code: 'NOT_AUTHORIZED',
      },
      expect: [/keine Berechtigung/, /kein Konto angelegt/, /Vxlancity/],
    },
    {
      name: 'Benutzername vergeben',
      status: 409,
      payload: {
        success: false,
        message: 'Username already exists',
        data: null,
        error: true,
        error_message: 'Username already exists',
        error_code: 'USERNAME_ALREADY_EXISTS',
        errors: [{ code: 'USERNAME_ALREADY_EXISTS', detail: 'Username already exists', status: 409 }],
      },
      expect: [/Benutzername ist bereits vergeben/, /kein Konto angelegt/, /Vxlancity/],
    },
    {
      name: 'E-Mail im Panel bereits vorhanden',
      status: 409,
      payload: {
        success: false,
        message: 'Email already exists',
        data: null,
        error: true,
        error_message: 'Email already exists',
        error_code: 'EMAIL_ALREADY_EXISTS',
        errors: [{ code: 'EMAIL_ALREADY_EXISTS', detail: 'Email already exists', status: 409 }],
      },
      expect: [/existiert im FeatherPanel bereits ein Konto/, /kein NitroNode-Konto angelegt/, /Vxlancity/],
    },
    {
      name: 'Panel-Fehler 500',
      status: 500,
      payload: {
        success: false,
        message: 'Failed to create user',
        data: null,
        error: true,
        error_code: 'FAILED_TO_CREATE_USER',
      },
      expect: [/konnte dein Konto nicht anlegen/, /kein Konto angelegt/, /Vxlancity/],
    },
  ];

  for (const scenario of scenarios) {
    const { app, db } = makeApp();
    const mock = await startMockPanel(() => ({ status: scenario.status, payload: scenario.payload }));
    try {
      data.setSetting(db, 'featherpanel_url', mock.url);
      data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);

      const agent = request.agent(app);
      const response = await register(agent, {
        name: 'Carl Fehler',
        email: 'carl@example.test',
      });
      assert.equal(response.status, 502, `${scenario.name}: Registrierung muss sauber fehlschlagen`);
      for (const pattern of scenario.expect) {
        assert.match(response.text, pattern, `${scenario.name}: Meldung muss passen`);
      }
      assert.doesNotMatch(response.text, /account-secret-value/);
      assert.equal(response.headers['set-cookie'], undefined, `${scenario.name}: keine Anmelde-Sitzung anlegen`);

      assert.equal(mock.requests.length, 1, `${scenario.name}: genau ein Panel-Aufruf`);
      assert.equal(mock.requests[0].method, 'PUT');
      assert.equal(mock.requests[0].url, '/api/admin/users');
      assert.equal(mock.requests[0].headers.authorization, `Bearer ${PANEL_KEY}`);

      assert.equal(
        db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('carl@example.test').c,
        0,
        `${scenario.name}: Es darf kein lokales Konto zurückbleiben`
      );
      assert.equal(
        db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'user'").get().c,
        0,
        `${scenario.name}: Kein halber Account`
      );
      assert.equal(
        db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c,
        0,
        `${scenario.name}: Keine angemeldete Sitzung`
      );
      assert.equal(
        db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.register'").get().c,
        0,
        `${scenario.name}: Kein Registrierungs-Protokolleintrag`
      );

      const account = await agent.get('/konto');
      assert.equal(account.status, 302, `${scenario.name}: Konto bleibt nicht angemeldet`);
      assert.match(account.headers.location, /^\/login/);
    } finally {
      await closeMockPanel(mock);
    }
  }

  // Panel nicht erreichbar.
  {
    const { app, db } = makeApp();
    data.setSetting(db, 'featherpanel_url', await closedPortUrl());
    data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);
    const agent = request.agent(app);
    const response = await register(agent, { name: 'Dora Offline', email: 'dora@example.test' });
    assert.equal(response.status, 502);
    assert.match(response.text, /nicht erreichbar/);
    assert.match(response.text, /Es wurde kein Konto angelegt/);
    assert.match(response.text, /Vxlancity/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('dora@example.test').c, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'user'").get().c, 0);
  }

  // Nach einem Fehler funktioniert die Registrierung wieder, sobald das Panel antwortet.
  {
    const { app, db } = makeApp();
    let fail = true;
    const mock = await startMockPanel(() =>
      fail
        ? { status: 500, payload: { success: false, message: 'Failed to create user', error_code: 'FAILED_TO_CREATE_USER' } }
        : { status: 201, payload: { success: true, data: { user_id: 88, uuid: 'uuid-88' } } }
    );
    try {
      data.setSetting(db, 'featherpanel_url', mock.url);
      data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);
      const first = await register(request.agent(app), { name: 'Emil Erst', email: 'emil@example.test' });
      assert.equal(first.status, 502);
      fail = false;
      const second = await register(request.agent(app), { name: 'Emil Erst', email: 'emil@example.test' });
      assert.equal(second.status, 302);
      assert.equal(second.headers.location, '/konto');
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get('emil@example.test');
      assert.ok(user);
      assert.equal(user.panel_user_uuid, 'uuid-88');
      assert.equal(db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'user'").get().c, 1);
    } finally {
      await closeMockPanel(mock);
    }
  }
});
