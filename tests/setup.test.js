'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults } = require('../src/seed');
const { createApp } = require('../src/app');
const data = require('../src/data');

const STRONG_PASSWORD = 'Starkes-Setup-Passwort-2026!';
// 1x1 PNG (gültig, klein)
const PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function tokenFrom(response) {
  const match = response.text.match(/name="_csrf" value="([a-f0-9]{64})"/);
  assert.ok(match, 'CSRF-Token muss im Formular stehen');
  return match[1];
}

function makeApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-setup-'));
  const dbPath = path.join(dir, 'nitronode.db');
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: dbPath,
    SESSION_SECRET: 'test-geheimnis-fuer-setup-mit-ausreichender-laenge-1234567890',
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'NitroNode-Admin-2026!',
    BCRYPT_ROUNDS: '4',
  });
  const db = openDatabase(dbPath);
  seedDefaults(db);
  const app = createApp({ db, config });
  return { app, db, dir };
}

function baseContent(token, overrides = {}) {
  return {
    _csrf: token,
    announcement_on: '1',
    announcement: 'Wartung am Sonntag.',
    legal_company: 'Musterfirma GmbH',
    legal_street: 'Musterstraße 5',
    legal_city: '12345 Musterstadt',
    legal_country: 'Deutschland',
    legal_phone: '0123 456789',
    legal_email: 'recht@example.test',
    legal_contact_email: 'kontakt@example.test',
    legal_hosting: 'Musterhosting GmbH',
    team_name: ['Alex Beispiel', 'Sam Muster'],
    team_role: ['Inhaber', 'Support'],
    team_area: ['Leitung', 'Hilfe'],
    team_avatar: ['', ''],
    team_id: ['', ''],
    service_name: ['Webhosting', 'Mailservice'],
    service_url: ['https://status.example.test/web', ''],
    service_sort: ['5', '15'],
    service_id: ['', ''],
    ...overrides,
  };
}

test('Setup-Assistent, Demo-Vorschau und Sperre nach Abschluss', async (t) => {
  const { app, db, dir } = makeApp();

  try {
    await t.test('Frischer Start: / leitet auf /setup, Demo-Seiten laden mit Hinweisbalken', async () => {
      const root = await request(app).get('/');
      assert.equal(root.status, 302);
      assert.equal(root.headers.location, '/setup');

      for (const restricted of ['/login', '/register', '/konto', '/admin', '/admin/einstellungen']) {
        const response = await request(app).get(restricted);
        assert.equal(response.status, 302, `${restricted} muss zum Setup umleiten`);
        assert.equal(response.headers.location, '/setup');
      }

      const welcome = await request(app).get('/setup');
      assert.equal(welcome.status, 200);
      assert.match(welcome.text, /Willkommen bei/);
      assert.match(welcome.text, /Schritt 01 \/ 07/);
      assert.match(
        welcome.text,
        /<span class="made-by">Made By <a href="https:\/\/github\.com\/Vxlancity" target="_blank" rel="noopener noreferrer">Vxlancity<\/a><\/span>/,
        'Auch die Setup-Seiten müssen das Wasserzeichen zeigen'
      );

      const status = await request(app).get('/status');
      assert.equal(status.status, 200);
      assert.match(status.text, /Demo-Vorschau – noch nicht eingerichtet/);
      assert.match(status.text, /Hosting-Plattform/);
      assert.match(status.text, /Made By <a href="https:\/\/github\.com\/Vxlancity"/);

      const team = await request(app).get('/team');
      assert.equal(team.status, 200);
      assert.match(team.text, /Demo-Vorschau/);
      assert.match(team.text, /Made By <a href="https:\/\/github\.com\/Vxlancity"/);
      for (const name of ['Jason', 'Nico', 'Jonas', 'Blockheater', 'redberry']) {
        assert.ok(team.text.includes(name), `Demo-Team enthält ${name}`);
      }

      const home = await request(app).get('/');
      assert.equal(home.status, 302);

      // Demo-Theme-CSS und Schema-Version liegen in der Datenbank.
      const theme = await request(app).get('/branding/theme.css');
      assert.equal(theme.status, 200);
      assert.match(theme.text, /--bg:#060914/);
      assert.equal(data.getSetting(db, 'setup_complete'), '0');
      assert.equal(data.getSetting(db, 'schema_version'), '3');
      assert.equal(data.listTeam(db).length, 5);
      assert.equal(data.listServices(db).length, 3);
    });

    let agent;
    let token;

    await t.test('Kein Zugriff ohne CSRF-Token', async () => {
      agent = request.agent(app);
      const welcome = await agent.get('/setup');
      token = tokenFrom(welcome);

      for (const route of ['/setup/willkommen', '/setup/system', '/setup/datenbank', '/setup/admin', '/setup/website', '/setup/inhalte', '/setup/abschluss']) {
        const response = await agent.post(route).type('form').send({ name: 'Ohne Token' });
        assert.equal(response.status, 403, `${route} muss ohne CSRF abgelehnt werden`);
      }
      // Auch mit falschem Token: abgelehnt.
      const wrong = await agent.post('/setup/admin').type('form').send({
        _csrf: 'a'.repeat(64),
        name: 'Falsch',
        email: 'falsch@example.test',
        password: STRONG_PASSWORD,
        password_confirm: STRONG_PASSWORD,
      });
      assert.equal(wrong.status, 403);
      assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users').get().c, 0);
    });

    await t.test('Systemprüfung und Datenbank-Schritt', async () => {
      const start = await agent.post('/setup/willkommen').type('form').send({ _csrf: token });
      assert.equal(start.status, 302);
      assert.equal(start.headers.location, '/setup/system');

      const system = await agent.get('/setup/system');
      assert.equal(system.status, 200);
      assert.match(system.text, /Systemprüfung/);
      assert.match(system.text, /Node\.js/);
      assert.match(system.text, /SESSION_SECRET/);
      assert.match(system.text, /HTTPS/);
      assert.doesNotMatch(system.text, /test-geheimnis-fuer-setup/);
      assert.doesNotMatch(system.text, new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

      const next = await agent.post('/setup/system').type('form').send({ _csrf: token });
      assert.equal(next.status, 302);
      assert.equal(next.headers.location, '/setup/datenbank');

      const dbPage = await agent.get('/setup/datenbank');
      assert.equal(dbPage.status, 200);
      assert.match(dbPage.text, /Verbindung erfolgreich/);

      const testConn = await agent.post('/setup/datenbank').type('form').send({ _csrf: token, action: 'test' });
      assert.equal(testConn.status, 200);
      assert.match(testConn.text, /Verbindung zur Datenbank erfolgreich/);

      const migrateResult = await agent.post('/setup/datenbank').type('form').send({ _csrf: token, action: 'migrate' });
      assert.equal(migrateResult.status, 200);
      assert.match(migrateResult.text, /Migrationen ausgeführt/);

      const proceed = await agent.post('/setup/datenbank').type('form').send({ _csrf: token, action: 'continue' });
      assert.equal(proceed.status, 302);
      assert.equal(proceed.headers.location, '/setup/admin');
    });

    await t.test('Ungültige Eingaben beim Admin-Konto werden abgelehnt', async () => {
      const cases = [
        { name: 'A', email: 'admin@example.test', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD },
        { name: 'Admin', email: 'keine-mail', password: STRONG_PASSWORD, password_confirm: STRONG_PASSWORD },
        { name: 'Admin', email: 'admin@example.test', password: 'kurz', password_confirm: 'kurz' },
        { name: 'Admin', email: 'admin@example.test', password: 'NitroNode-Admin-2026!', password_confirm: 'NitroNode-Admin-2026!' },
        { name: 'Admin', email: 'admin@example.test', password: STRONG_PASSWORD, password_confirm: 'Anderes-Passwort-2026!' },
      ];
      for (const payload of cases) {
        const response = await agent.post('/setup/admin').type('form').send({ _csrf: token, ...payload });
        assert.equal(response.status, 422, `Fall ${JSON.stringify(payload.email)} muss 422 liefern`);
        assert.match(response.text, /field-error/);
      }
      assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users').get().c, 0);

      // Kein Zugriff auf spätere Schritte ohne Admin-Konto.
      const website = await agent.get('/setup/website');
      assert.equal(website.status, 302);
      assert.equal(website.headers.location, '/setup/admin');
      const summary = await agent.get('/setup/abschluss');
      assert.equal(summary.status, 302);
      assert.equal(summary.headers.location, '/setup/admin');
    });

    await t.test('Admin-Konto anlegen und Fortschritt speichern (Abbruch/Fortsetzen)', async () => {
      const created = await agent.post('/setup/admin').type('form').send({
        _csrf: token,
        name: 'Alex Admin',
        email: 'admin@example.test',
        password: STRONG_PASSWORD,
        password_confirm: STRONG_PASSWORD,
      });
      assert.equal(created.status, 302);
      assert.equal(created.headers.location, '/setup/website');

      const row = db.prepare("SELECT * FROM users WHERE email = 'admin@example.test'").get();
      assert.ok(row);
      assert.equal(row.role, 'admin');
      assert.notEqual(row.password_hash, STRONG_PASSWORD);
      assert.match(row.password_hash, /^\$2[aby]\$/);

      // Admin-Konto-Schritt ist gesperrt, solange das Setup läuft.
      const again = await agent.get('/setup/admin');
      assert.equal(again.status, 302);
      assert.equal(again.headers.location, '/setup/website');

      // Sitzung unterbrechen und später fortsetzen: /setup bietet den gespeicherten Schritt an.
      const welcome = await agent.get('/setup');
      assert.equal(welcome.status, 200);
      assert.match(welcome.text, /Weiter bei Website/);
      const resumeToken = tokenFrom(welcome);
      assert.equal(resumeToken, token);

      const pause = await agent.post('/setup/willkommen').type('form').send({ _csrf: token });
      assert.equal(pause.status, 302);
      assert.equal(pause.headers.location, '/setup/system');

      // Zurück zum gespeicherten Schritt navigieren.
      const website = await agent.get('/setup/website');
      assert.equal(website.status, 200);
      assert.match(website.text, /NitroNode/);
      assert.match(website.text, /#060914/);
    });

    const websitePayload = {
      _csrf: '',
      site_name: 'Mein Hosting',
      site_description: 'Ein klar strukturiertes Hosting-Angebot für Testkunden.',
      site_contact_email: 'hallo@mein-hosting.test',
      site_github: 'https://github.com/beispiel',
      color_bg: '#101010',
      color_panel: '#202020',
      color_blue: '#3366ff',
      color_cyan: '#22ddcc',
      color_white: '#ffffff',
      color_muted: '#aaaaaa',
      logo_data: '',
      favicon_data: '',
      featherpanel_url: 'https://panel.example.test/api/',
      featherpanel_api_key: 'fp_setup_key_1234567890',
    };

    await t.test('Website-Schritt: ungültige Eingaben und Bildprüfung', async () => {
      token = tokenFrom(await agent.get('/setup/website'));
      const bad = [
        { ...websitePayload, _csrf: token, site_name: 'X' },
        { ...websitePayload, _csrf: token, site_description: 'zu kurz' },
        { ...websitePayload, _csrf: token, site_contact_email: 'kaputt' },
        { ...websitePayload, _csrf: token, site_github: 'javascript:alert(1)' },
        { ...websitePayload, _csrf: token, color_bg: 'rot' },
        { ...websitePayload, _csrf: token, logo_data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
        { ...websitePayload, _csrf: token, favicon_data: 'data:text/html;base64,PHNjcmlwdD4=' },
        { ...websitePayload, _csrf: token, logo_data: 'data:image/png;base64,' + Buffer.alloc(420 * 1024, 1).toString('base64') },
        { ...websitePayload, _csrf: token, featherpanel_url: 'kein-link' },
        { ...websitePayload, _csrf: token, featherpanel_url: '', featherpanel_api_key: 'fp_setup_key_1234567890' },
        { ...websitePayload, _csrf: token, featherpanel_api_key: 'kurz' },
      ];
      for (const payload of bad) {
        const response = await agent.post('/setup/website').type('form').send(payload);
        assert.equal(response.status, 422, `Eingabe muss abgelehnt werden: ${payload.site_name}/${payload.color_bg}/${String(payload.logo_data).slice(0, 30)}`);
      }
    });

    await t.test('Website-Schritt: gültige Angaben inklusive Logo und Favicon', async () => {
      const response = await agent.post('/setup/website').type('form').send({
        ...websitePayload,
        _csrf: token,
        logo_data: PNG_DATA_URI,
        favicon_data: PNG_DATA_URI,
      });
      assert.equal(response.status, 302);
      assert.equal(response.headers.location, '/setup/inhalte');
    });

    await t.test('Inhalte-Schritt: ungültige Eingaben werden abgelehnt', async () => {
      token = tokenFrom(await agent.get('/setup/inhalte'));
      const page = await agent.get('/setup/inhalte');
      assert.doesNotMatch(page.text, /\/media\/team\//, 'Setup-Formular darf ohne Avatare keine /media/team/-Bilder laden');
      assert.match(page.text, /Impressum &amp; Datenschutz/);
      assert.match(page.text, /Jason/);

      const cases = [
        baseContent(token, { announcement_on: '1', announcement: '' }),
        baseContent(token, { announcement: 'x'.repeat(241) }),
        baseContent(token, { legal_company: 'A' }),
        baseContent(token, { legal_email: 'keine-mail' }),
        baseContent(token, { team_name: ['NurEine'], team_role: [''], team_area: [''], team_avatar: [''] }),
        baseContent(token, { service_url: ['javascript:alert(1)'], service_sort: ['5'] }),
        baseContent(token, { service_sort: ['abc'] }),
        baseContent(token, { team_avatar: ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='] }),
      ];
      for (const payload of cases) {
        const response = await agent.post('/setup/inhalte').type('form').send(payload);
        assert.equal(response.status, 422, 'Ungültige Inhalte müssen abgelehnt werden');
      }
    });

    await t.test('Abschluss: Zusammenfassung, Abschluss und Sperre', async () => {
      const submit = await agent.post('/setup/inhalte').type('form').send(
        baseContent(token, {
          team_name: ['Alex Beispiel', 'Sam Muster'],
          team_role: ['Inhaber', 'Support'],
          team_area: ['Leitung', 'Hilfe'],
          team_avatar: ['', PNG_DATA_URI],
          team_id: ['', ''],
          service_name: ['Webhosting', 'Mailservice'],
          service_url: ['https://status.example.test/web', ''],
          service_sort: ['5', '15'],
          service_id: ['', ''],
        })
      );
      assert.equal(submit.status, 302, submit.text);
      assert.equal(submit.headers.location, '/setup/abschluss');

      const summary = await agent.get('/setup/abschluss');
      assert.equal(summary.status, 200);
      assert.match(summary.text, /Mein Hosting/);
      assert.match(summary.text, /admin@example\.test/);
      assert.match(summary.text, /Musterfirma GmbH/);
      assert.match(summary.text, /Webhosting/);
      assert.match(summary.text, /Backups/);
      assert.match(summary.text, /FeatherPanel/);
      assert.match(summary.text, /Eingerichtet: https:\/\/panel\.example\.test/);
      assert.doesNotMatch(summary.text, /Starkes-Setup-Passwort/);
      assert.doesNotMatch(summary.text, /fp_setup_key_1234567890/, 'Der API-Key darf nicht in der Zusammenfassung stehen');

      // Noch ist das Setup nicht abgeschlossen.
      assert.equal(data.getSetting(db, 'setup_complete'), '0');

      const finish = await agent.post('/setup/abschluss').type('form').send({ _csrf: token });
      assert.equal(finish.status, 200, finish.text);
      assert.match(finish.text, /Setup abgeschlossen/);
      assert.match(finish.text, /\/admin/);
      assert.match(finish.text, /\/login/);
      assert.match(finish.text, /Backups/);
      assert.doesNotMatch(finish.text, /Starkes-Setup-Passwort/);
      assert.doesNotMatch(finish.text, /Demo-Vorschau/);

      // Flag in der Datenbank gesetzt.
      assert.equal(data.getSetting(db, 'setup_complete'), '1');
      const admin = db.prepare("SELECT * FROM users WHERE email = 'admin@example.test'").get();
      assert.equal(admin.role, 'admin');
      assert.equal(admin.name, 'Alex Admin');

      // Einstellungen wurden übernommen.
      assert.equal(data.getSetting(db, 'site_name'), 'Mein Hosting');
      assert.equal(data.getSetting(db, 'color_bg'), '#101010');
      assert.equal(data.getSetting(db, 'legal_hosting'), 'Musterhosting GmbH');
      assert.equal(data.getSetting(db, 'announcement_on'), '1');
      assert.equal(data.getSetting(db, 'featherpanel_url'), 'https://panel.example.test');
      assert.equal(data.getSetting(db, 'featherpanel_api_key'), 'fp_setup_key_1234567890');
      assert.doesNotMatch(finish.text, /fp_setup_key_1234567890/, 'Der API-Key darf nicht auf der Abschlussseite stehen');
      assert.equal(data.listTeam(db).length, 2);
      assert.equal(data.listTeam(db)[1].name, 'Sam Muster');
      assert.ok(data.listTeam(db)[1].avatar.startsWith('data:image/png;base64,'));
      const services = data.listServices(db);
      assert.equal(services.length, 2);
      assert.equal(services[0].name, 'Webhosting');
      assert.equal(services[0].url, 'https://status.example.test/web');
      assert.equal(services[1].sort_order, 15);
    });

    await t.test('Nach Abschluss: /setup ist gesperrt, öffentliche Seite zeigt neue Inhalte', async () => {
      for (const route of ['/setup', '/setup/system', '/setup/datenbank', '/setup/admin', '/setup/website', '/setup/inhalte', '/setup/abschluss']) {
        const response = await agent.get(route);
        assert.equal(response.status, 403, `${route} muss nach Abschluss gesperrt sein`);
        assert.match(response.text, /Setup bereits abgeschlossen/);
      }
      const postFinish = await agent.post('/setup/abschluss').type('form').send({ _csrf: token });
      assert.equal(postFinish.status, 403);
      const postAdmin = await agent.post('/setup/admin').type('form').send({
        _csrf: token,
        name: 'Eindringling',
        email: 'neu@example.test',
        password: STRONG_PASSWORD,
        password_confirm: STRONG_PASSWORD,
      });
      assert.equal(postAdmin.status, 403);

      // Theme-CSS, Logo, Favicon und Avatar kommen aus der Datenbank.
      const theme = await request(app).get('/branding/theme.css');
      assert.equal(theme.status, 200);
      assert.match(theme.text, /--bg:#101010/);
      assert.match(theme.text, /--blue:#3366ff/);
      const logo = await request(app).get('/branding/logo');
      assert.equal(logo.status, 200);
      assert.equal(logo.headers['content-type'], 'image/png');
      const favicon = await request(app).get('/branding/favicon');
      assert.equal(favicon.status, 200);

      const home = await request(app).get('/');
      assert.equal(home.status, 200);
      assert.doesNotMatch(home.text, /Demo-Vorschau/);
      assert.match(home.text, /Mein Hosting/);
      assert.match(home.text, /Wartung am Sonntag\./);
      assert.match(home.text, /\/branding\/theme\.css/);
      assert.match(home.text, /\/branding\/logo/);
      assert.match(home.text, /\/branding\/favicon/);

      const team = await request(app).get('/team');
      assert.equal(team.status, 200);
      assert.match(team.text, /Alex Beispiel/);
      assert.match(team.text, /Sam Muster/);
      assert.doesNotMatch(team.text, /Blockheater/);
      const memberWithAvatar = data.listTeam(db).find((member) => member.avatar);
      assert.ok(memberWithAvatar);
      assert.match(team.text, new RegExp(`/media/team/${memberWithAvatar.id}`));
      const avatar = await request(app).get(`/media/team/${memberWithAvatar.id}`);
      assert.equal(avatar.status, 200);
      assert.equal(avatar.headers['content-type'], 'image/png');

      const status = await request(app).get('/status');
      assert.equal(status.status, 200);
      assert.match(status.text, /Webhosting/);
      assert.doesNotMatch(status.text, /Hosting-Plattform/);
      assert.match(status.text, /https:\/\/status\.example\.test\/web/);

      const impressum = await request(app).get('/impressum');
      assert.match(impressum.text, /Musterfirma GmbH/);
      assert.match(impressum.text, /Musterstraße 5/);
      assert.match(impressum.text, /hallo@mein-hosting\.test/);
      assert.doesNotMatch(impressum.text, /Jason Hattel/);

      const datenschutz = await request(app).get('/datenschutz');
      assert.match(datenschutz.text, /Musterhosting GmbH/);
      assert.match(datenschutz.text, /Musterfirma GmbH/);
      assert.match(datenschutz.text, /recht@example\.test/);
    });

    await t.test('Admin-Login direkt nach Setup und Einstellungen ändern die Seite', async () => {
      const userAgent = request.agent(app);
      const loginPage = await userAgent.get('/login');
      assert.equal(loginPage.status, 200);
      const loginToken = tokenFrom(loginPage);
      const login = await userAgent.post('/login').type('form').send({
        _csrf: loginToken,
        email: 'admin@example.test',
        password: STRONG_PASSWORD,
      });
      assert.equal(login.status, 302);
      assert.equal(login.headers.location, '/admin');

      const dashboard = await userAgent.get('/admin');
      assert.equal(dashboard.status, 200);
      assert.match(dashboard.text, /Alex Admin/);

      // Falsches Passwort wird abgelehnt.
      const wrongAgent = request.agent(app);
      const wrongToken = tokenFrom(await wrongAgent.get('/login'));
      const wrongLogin = await wrongAgent.post('/login').type('form').send({
        _csrf: wrongToken,
        email: 'admin@example.test',
        password: 'Falsches-Passwort-2026!',
      });
      assert.equal(wrongLogin.status, 401);

      const settingsPage = await userAgent.get('/admin/einstellungen');
      assert.equal(settingsPage.status, 200);
      assert.match(settingsPage.text, /Website-Einstellungen/);
      assert.match(settingsPage.text, /Impressum &amp; Datenschutz/);
      assert.match(settingsPage.text, /Alex Beispiel/);
      const teamAfterSetup = data.listTeam(db);
      const memberWithAvatarRow = teamAfterSetup.find((member) => member.avatar);
      const memberWithoutAvatarRow = teamAfterSetup.find((member) => !member.avatar);
      if (memberWithAvatarRow) {
        assert.ok(settingsPage.text.includes(`/media/team/${memberWithAvatarRow.id}`), 'Echter Avatar muss in den Einstellungen angezeigt werden');
      }
      if (memberWithoutAvatarRow) {
        assert.equal(
          settingsPage.text.includes(`/media/team/${memberWithoutAvatarRow.id}`),
          false,
          'Mitglied ohne Avatar darf kein /media/team/-Bild laden (404)'
        );
      }
      const settingsToken = tokenFrom(settingsPage);

      // Ungültige Eingaben im neuen Gesamtformular.
      const invalid = await userAgent.post('/admin/einstellungen').type('form').send({
        _csrf: settingsToken,
        site_name: 'X',
        site_description: 'zu kurz',
        site_contact_email: 'kaputt',
        color_bg: 'blau',
        announcement_on: '1',
        announcement: '',
        legal_company: 'A',
        legal_street: '',
        legal_city: '',
        legal_country: 'Deutschland',
        legal_email: 'nein',
        legal_contact_email: 'nein',
        team_name: [],
        team_role: [],
      });
      assert.equal(invalid.status, 422);

      // Gültige Änderungen an Website, Team und Rechtstexten.
      const teamRows = data.listTeam(db);
      const validUpdate = await userAgent.post('/admin/einstellungen').type('form').send({
        _csrf: settingsToken,
        site_name: 'Zweiter Name',
        site_description: 'Eine aktualisierte Beschreibung für die öffentliche Website.',
        site_contact_email: 'neu@mein-hosting.test',
        site_github: 'https://github.com/neu',
        color_bg: '#000000',
        color_panel: '#111111',
        color_blue: '#2244ff',
        color_cyan: '#33ffee',
        color_white: '#fefefe',
        color_muted: '#999999',
        logo_data: '',
        favicon_data: '',
        announcement_on: '0',
        announcement: 'Alter Hinweis',
        registration_open: '1',
        legal_company: 'Neue Firma AG',
        legal_street: 'Neue Straße 9',
        legal_city: '99999 Neustadt',
        legal_country: 'Deutschland',
        legal_phone: '0987 654321',
        legal_email: 'neu-recht@example.test',
        legal_contact_email: 'neu-kontakt@example.test',
        legal_hosting: 'Neues Hosting',
        team_id: [String(teamRows[0].id)],
        team_name: ['Nur Admin'],
        team_role: ['Administrator'],
        team_area: ['Alles'],
        team_avatar: [''],
      });
      assert.equal(validUpdate.status, 302, validUpdate.text);
      assert.equal(validUpdate.headers.location, '/admin/einstellungen');

      const home = await request(app).get('/');
      assert.equal(home.status, 200);
      assert.match(home.text, /Zweiter Name/);
      assert.doesNotMatch(home.text, /Mein Hosting/);
      assert.doesNotMatch(home.text, /class="announcement"/);
      assert.match(home.text, /mailto:neu@mein-hosting\.test/);

      const theme = await request(app).get('/branding/theme.css');
      assert.match(theme.text, /--bg:#000000/);

      const team = await request(app).get('/team');
      assert.match(team.text, /Nur Admin/);
      assert.doesNotMatch(team.text, /Sam Muster/);

      const impressum = await request(app).get('/impressum');
      assert.match(impressum.text, /Neue Firma AG/);
      assert.match(impressum.text, /Neue Straße 9/);
      assert.doesNotMatch(impressum.text, /Musterfirma GmbH/);

      const datenschutz = await request(app).get('/datenschutz');
      assert.match(datenschutz.text, /Neues Hosting/);

      // Dienste bleiben trotz Team-/Recht-Änderung erhalten.
      assert.equal(data.listServices(db).length, 2);

      // Einstellungen sind weiterhin nur für Administratoren erreichbar (nicht für Gäste).
      const guest = await request(app).get('/admin/einstellungen');
      assert.equal(guest.status, 302);
      assert.match(guest.headers.location, /^\/login/);
    });
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
