'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const tls = require('node:tls');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin } = require('../src/seed');
const { createApp } = require('../src/app');
const data = require('../src/data');
const mailer = require('../src/mailer');
const featherpanel = require('../src/featherpanel');
const emailVerification = require('../src/email-verification');
const { collectSiteContent } = require('../src/site-content');

const ADMIN_EMAIL = 'admin@email.test';
const ADMIN_PASSWORD = 'Admin-Email-Passwort-2026!';
const LOCAL_PASSWORD = 'Lokales-Passwort-2026!';
const MOD_PASSWORD = 'Moderator-Passwort-2026!';
const SMTP_PASSWORD = 'Smtp-Geheim-2026!';
const PANEL_KEY = 'fp_secret_key_Email_1234567890';

// Testzertifikat (SAN: DNS localhost, IP 127.0.0.1), gültig bis 2036.
const TLS_KEY = `-----BEGIN PRIVATE KEY-----
MIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQDghXFO0HUW1RVY
kcM9pRy5ESK4FSpecpi/XNZkrAWEF5VYuowBPM5g3tN6euaV5a7h6aEocjG7prDo
cXMJE2KMWRKHBM7JpO45PO26TNEa0yMCpbvcHL3/G7khwMqyOYTBZbpQUtRmYD3Z
4u6RSGNQScxAfKJuOZhVmYQkzpVzNL0+SogLCjaO9Z7v0I7xYBTRGGDeNj2CMEE/
wMfjvI64KiJMsu9gfdDT0tGaJrxxHi959Nvf9s5v54cIWCFzHTIOSJOGMyqEWHMP
IeuNrzKpe7Ja5OT+b+bjYKCMwhaX/HpehMZZ3arlQSp/r9hDP0Hn2yhs53cN7Tq8
Bt4UlVPHAgMBAAECggEAASz3CWxyWILCywUZtR5tYT4I5QGIsxg9hYRVGQ+E3eAJ
ElReZvlBtA8mo1W2abgwq2fU8LMcYI5Vuc8yRNdlpN993ILMGbvehXffX3eHLBvz
6yUhWoc0qtEjLd07vSWA9PRKk/YYZ6ApuBTbSUZ27VTdmBmETjhzUZYYCOCjYV2K
/GxcQs9KQ3QiTrEHJCZJaGSe8Tx2V7YFn2NNvjuTMc2NVIDJh43pXfPiqIvovEgr
bzYi4u3KNkCYxsUAteScGCopriJmY4ftM+IJtVZS6AjAsTbGsS8LEbiJyEybyLsa
fCGf111892TRSFMrwhQcin+3ERoojNwlA0q/NUMiiQKBgQD3G/Hh19Y/hPeHjoGV
NTcDChoP0ZSEKNfSbR4WNQezDbQ+hUr0z31rPFIqLdMYrfz2D6wyr128OM9EO5g/
8iM/0Qp3A+MyQXwDanSbesOA+q5of5JzGR/IYmzth9e6GKgnFUTu2UGpXcHUcknI
MpxY/Ve6gImXS1F5mIAXsuDKOQKBgQDomXJfc9FQoAN91e4+2wxuJXbq1KELJ5bY
8gWwaXb+sbyJGYCSfoUeM7lkFf1kNdW3s3Z3aIpLgDhxBtpg5dHL3VCg01EyII8N
MJ6yo17khClfw5kiud6p7ohl7h6kmwPYhPi+hPbFEUtbqlc0jo7Nmt/CW1oHyA7b
S72a+58N/wKBgFMPnJ2KXGTbgAybtSj/Sy+FXL9GdkJ6LBl6Piu+xYjFKXn+efSS
Lhk2nHO7FYLtMONQ31PmKH7VJa5Mzd9ot7qCvJ7Gur6wzkujo/CDMmYPXUKY5xQz
NMC5fN3W1IekNBl3B8W1V2Hjtvx/MhfOE0nCVpPFEvq9AXT68suEgBTZAoGAK8Or
dHBLQvtIjOWytRrsBNGBxX+KaZniVSF8lovReuygR7+HpIivrVYYHM/SZIeIlc7r
jF4cH0aZ2BJtBmxXhB85K3l3PpJHuDics4nvsdl4G2+nIZSNY7Xg7iTWmSwdliC2
2MoV0FCHuFCdpeLo1aC9V0lu8CXhPbvLihyr+asCgYAmumrfXUXQy1gQ3IwfjJYi
wBVSntPzdsp1anx61Q47CWBGxyGnkRpRkgG4zdhHQbfk13Xjp0ZElWVQu9xG7tfo
Wsg2aSLq//gYhM+lnGMKgkQdYE28msYs6FjhJoTaMZmbb8C7DDmJJArAy5UR3Stc
mpYmK3WbSZCGwIS7PjJQ8Q==
-----END PRIVATE KEY-----
`;
const TLS_CERT = `-----BEGIN CERTIFICATE-----
MIIDJTCCAg2gAwIBAgIUXYVcRrjibY8jcXuH2T4qLchmqoMwDQYJKoZIhvcNAQEL
BQAwFDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTIyOTEyMjUwOVoXDTM2MTIy
NjEyMjUwOVowFDESMBAGA1UEAwwJbG9jYWxob3N0MIIBIjANBgkqhkiG9w0BAQEF
AAOCAQ8AMIIBCgKCAQEA4IVxTtB1FtUVWJHDPaUcuREiuBUqXnKYv1zWZKwFhBeV
WLqMATzOYN7TenrmleWu4emhKHIxu6aw6HFzCRNijFkShwTOyaTuOTztukzRGtMj
AqW73By9/xu5IcDKsjmEwWW6UFLUZmA92eLukUhjUEnMQHyibjmYVZmEJM6VczS9
PkqICwo2jvWe79CO8WAU0Rhg3jY9gjBBP8DH47yOuCoiTLLvYH3Q09LRmia8cR4v
efTb3/bOb+eHCFghcx0yDkiThjMqhFhzDyHrja8yqXuyWuTk/m/m42CgjMIWl/x6
XoTGWd2q5UEqf6/YQz9B59sobOd3De06vAbeFJVTxwIDAQABo28wbTAdBgNVHQ4E
FgQU65tCWoRQa/xvjY3BSwBZwf9l0AswHwYDVR0jBBgwFoAU65tCWoRQa/xvjY3B
SwBZwf9l0AswDwYDVR0TAQH/BAUwAwEB/zAaBgNVHREEEzARgglsb2NhbGhvc3SH
BH8AAAEwDQYJKoZIhvcNAQELBQADggEBADqEyZtfnVA6ROCdim0vTSFO5ZOJguhP
NpnMue+J+Xy+MavCHycaN3eaY3jxhUFz4w5DeCxbB9jUSFkoSTVEn9Bx5GfUfWff
gR9DiuzFq7s9Hbnj2MUBvDMGNvgsRArtVrXstRGlsAV1mT87wJQ5kGnDDTCc0BEo
GeYayWfPjL0O9VjQN+mpIvPEkypXpItMYJdsKpqkH4bshE3xa4CQgNnjY4bYnUL6
+8ZmS3Fq2gkMoPfhD2rXp7/fdRRDsFRYlrAe8MtetM/GZ4yIIUKlrjO/38hD3eI8
3M7NGW4eQuu37PvM+kZ85ag+ep341E/2m0iNrpBpUY4qWSv37MQlpao=
-----END CERTIFICATE-----
`;

function createMailStub() {
  const sent = [];
  let handler = null;
  const stub = {
    ...mailer,
    setHandler(fn) {
      handler = fn;
    },
    async sendMail(config, message) {
      sent.push({ config, message, kind: 'mail' });
      return handler ? handler(config, message, sent) : { ok: true };
    },
    async sendTestMail(config, payload) {
      const message = mailer.buildTestMessage(payload);
      sent.push({ config, message, payload, kind: 'test' });
      return handler ? handler(config, message, sent) : { ok: true };
    },
  };
  return { stub, sent };
}

function makeApp(options = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    BCRYPT_ROUNDS: '4',
    SESSION_SECRET: 'test-geheimnis-email-mit-ausreichender-laenge-1234567890',
  });
  const db = openDatabase(':memory:');
  seedDefaults(db);
  ensureAdmin(db, config);
  const { stub, sent } = createMailStub();
  const app = createApp({ db, config, mail: options.mail || stub });
  return { app, db, config, mail: stub, sent };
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
  const response = await agent.post('/login').type('form').send({
    _csrf: tokenFrom(page),
    email,
    password,
  });
  assert.equal(response.status, 302);
  return agent;
}

async function loginUser(app, email, password) {
  const agent = request.agent(app);
  const page = await agent.get('/login');
  assert.equal(page.status, 200);
  return agent.post('/login').type('form').send({
    _csrf: tokenFrom(page),
    email,
    password,
  });
}

async function register(agent, { name = 'Anna Beispiel', email = 'anna@example.test', password = LOCAL_PASSWORD } = {}) {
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

function configureMail(db, overrides = {}) {
  const values = {
    smtp_host: 'smtp.example.test',
    smtp_port: '587',
    smtp_encryption: 'starttls',
    smtp_username: 'mailer@example.test',
    smtp_password: SMTP_PASSWORD,
    mail_from_email: 'noreply@example.test',
    mail_from_name: 'NitroNode Test',
    email_verification: '1',
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) data.setSetting(db, key, value);
}

function settingsPayload(overrides = {}) {
  return {
    site_name: 'NitroNode',
    site_description: 'Beschreibung für den E-Mail-Test.',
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
    smtp_host: 'smtp.example.test',
    smtp_port: '587',
    smtp_encryption: 'starttls',
    smtp_username: 'mailer@example.test',
    smtp_password: '',
    mail_from_email: 'noreply@example.test',
    mail_from_name: 'NitroNode Test',
    ...overrides,
  };
}

function extractCode(message) {
  const match = String(message && message.text ? message.text : '').match(/\b(\d{6})\b/);
  assert.ok(match, `Bestätigungscode muss in der Mail stehen: ${message && message.text}`);
  return match[1];
}

function wrongCodeFor(code) {
  const next = (Number(code) + 1) % 1000000;
  return String(next).padStart(6, '0');
}

function dbContains(db, needle) {
  const tables = [
    'users',
    'sessions',
    'settings',
    'audit_log',
    'contact_messages',
    'incidents',
    'services',
    'team_members',
    'email_verifications',
  ];
  for (const table of tables) {
    const rows = db.prepare(`SELECT * FROM ${table}`).all();
    if (JSON.stringify(rows).includes(needle)) return true;
  }
  return false;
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

function closeServer(server) {
  return new Promise((resolve) => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(() => resolve());
  });
}

function startSmtpServer(options = {}) {
  return new Promise((resolve) => {
    const state = { commands: [], authCommands: [], messages: [] };

    function attach(socket) {
      socket.on('error', () => {});
      let buffer = '';
      let inData = false;
      let loginStep = 0;
      socket.write('220 localhost ESMTP NitroNode Test\r\n');

      const handleLine = (line) => {
        if (loginStep === 1) {
          loginStep = 2;
          state.authCommands.push('LOGIN_USER');
          socket.write('334 UGFzc3dvcmQ6\r\n');
          return;
        }
        if (loginStep === 2) {
          loginStep = 0;
          state.authCommands.push('LOGIN_PASS');
          if (options.failAuth) socket.write('535 5.7.8 Authentication failed\r\n');
          else socket.write('235 2.7.0 Authentication successful\r\n');
          return;
        }
        if (/^EHLO /i.test(line)) {
          state.commands.push(line);
          const caps = ['250-localhost', options.authLoginOnly ? '250-AUTH LOGIN' : '250-AUTH PLAIN LOGIN', '250 SIZE 10485760'];
          socket.write(`${caps.join('\r\n')}\r\n`);
          return;
        }
        if (/^AUTH PLAIN /i.test(line)) {
          state.authCommands.push(line);
          if (options.failAuth) socket.write('535 5.7.8 Authentication failed\r\n');
          else socket.write('235 2.7.0 Authentication successful\r\n');
          return;
        }
        if (/^AUTH LOGIN$/i.test(line)) {
          state.authCommands.push('AUTH LOGIN');
          loginStep = 1;
          socket.write('334 VXNlcm5hbWU6\r\n');
          return;
        }
        if (/^MAIL FROM:/i.test(line)) {
          state.commands.push(line);
          socket.write('250 2.1.0 OK\r\n');
          return;
        }
        if (/^RCPT TO:/i.test(line)) {
          state.commands.push(line);
          if (options.failRcpt) socket.write('550 5.1.1 Recipient rejected\r\n');
          else socket.write('250 2.1.5 OK\r\n');
          return;
        }
        if (/^DATA$/i.test(line)) {
          state.commands.push(line);
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
          inData = true;
          return;
        }
        if (/^QUIT$/i.test(line)) {
          state.commands.push(line);
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
          return;
        }
        socket.write('502 5.5.2 Command not implemented\r\n');
      };

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        for (;;) {
          if (inData) {
            const end = buffer.indexOf('\r\n.\r\n');
            if (end < 0) return;
            state.messages.push(buffer.slice(0, end));
            buffer = buffer.slice(end + 5);
            inData = false;
            socket.write('250 2.0.0 OK queued\r\n');
            continue;
          }
          const index = buffer.indexOf('\r\n');
          if (index < 0) return;
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          handleLine(line);
        }
      });
    }

    const server = options.tls
      ? tls.createServer({ key: TLS_KEY, cert: TLS_CERT }, attach)
      : net.createServer(attach);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, state });
    });
  });
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function decodeMessageBody(raw) {
  const split = raw.indexOf('\r\n\r\n');
  assert.ok(split >= 0, 'Mail muss Header und Body trennen');
  return Buffer.from(raw.slice(split + 4).replace(/\r\n/g, ''), 'base64').toString('utf8');
}

test('E-Mail-Modul: SMTP-Einstellungen validieren, Passwort behalten oder entfernen', () => {
  const base = {
    smtp_host: 'smtp.example.test',
    smtp_port: '587',
    smtp_encryption: 'starttls',
    smtp_username: 'mailer@example.test',
    smtp_password: SMTP_PASSWORD,
    mail_from_email: 'noreply@example.test',
    mail_from_name: 'NitroNode Test',
    email_verification: '1',
  };
  const current = {
    host: 'smtp.example.test',
    port: '587',
    encryption: 'starttls',
    username: 'mailer@example.test',
    password: SMTP_PASSWORD,
    fromEmail: 'noreply@example.test',
    fromName: 'NitroNode Test',
    verificationEnabled: '1',
  };

  const empty = mailer.validateSettings({}, {});
  assert.deepEqual(empty.errors, {});
  assert.equal(empty.values.host, '');
  assert.equal(empty.values.verificationEnabled, '0');

  // Alte Formulare ohne Mail-Felder lassen den gespeicherten Stand unverändert.
  const legacy = mailer.validateSettings({ support_email: 'x@example.test' }, current);
  assert.deepEqual(legacy.errors, {});
  assert.equal(legacy.values.password, SMTP_PASSWORD);
  assert.equal(legacy.values.verificationEnabled, '1');

  const valid = mailer.validateSettings(base, {});
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.values.host, 'smtp.example.test');
  assert.equal(valid.values.port, '587');
  assert.equal(valid.values.encryption, 'starttls');
  assert.equal(valid.values.username, 'mailer@example.test');
  assert.equal(valid.values.password, SMTP_PASSWORD);
  assert.equal(valid.values.fromEmail, 'noreply@example.test');
  assert.equal(valid.values.verificationEnabled, '1');

  const sslDefaultPort = mailer.validateSettings(
    { ...base, smtp_port: '', smtp_encryption: 'ssl' },
    {}
  );
  assert.deepEqual(sslDefaultPort.errors, {});
  assert.equal(sslDefaultPort.values.port, '465');
  assert.equal(sslDefaultPort.values.encryption, 'ssl');

  const badHost = mailer.validateSettings({ ...base, smtp_host: 'https://smtp.example.test' }, {});
  assert.match(badHost.errors.smtp_host, /gültigen SMTP-Host/);
  const badPort = mailer.validateSettings({ ...base, smtp_port: '99999' }, {});
  assert.match(badPort.errors.smtp_port, /gültigen SMTP-Port/);
  const badEncryption = mailer.validateSettings({ ...base, smtp_encryption: 'none' }, {});
  assert.match(badEncryption.errors.smtp_encryption, /STARTTLS oder SSL\/TLS/);
  const badFrom = mailer.validateSettings({ ...base, mail_from_email: 'kaputt' }, {});
  assert.match(badFrom.errors.mail_from_email, /gültige Absenderadresse/);
  const missingFrom = mailer.validateSettings({ ...base, mail_from_email: '' }, {});
  assert.match(missingFrom.errors.mail_from_email, /Absenderadresse/);
  const badFromName = mailer.validateSettings({ ...base, mail_from_name: 'A<B' }, {});
  assert.match(badFromName.errors.mail_from_name, /Absendername/);
  const userWithoutPassword = mailer.validateSettings(
    { ...base, smtp_password: '' },
    { ...current, password: '' }
  );
  assert.match(userWithoutPassword.errors.smtp_password, /SMTP-Passwort/);
  const passwordWithoutUser = mailer.validateSettings({ ...base, smtp_username: '' }, {});
  assert.match(passwordWithoutUser.errors.smtp_username, /SMTP-Benutzernamen/);

  // Leeres Passwortfeld behält das gespeicherte Passwort.
  const keep = mailer.validateSettings({ ...base, smtp_password: '' }, current);
  assert.deepEqual(keep.errors, {});
  assert.equal(keep.values.password, SMTP_PASSWORD);

  // Entfernen nur zusammen mit leerem Benutzernamen (oder neuem Passwort).
  const removeWithUser = mailer.validateSettings(
    { ...base, smtp_password: '', smtp_remove_password: '1' },
    current
  );
  assert.match(removeWithUser.errors.smtp_password, /SMTP-Passwort/);
  const removed = mailer.validateSettings(
    { ...base, smtp_username: '', smtp_password: '', smtp_remove_password: '1' },
    current
  );
  assert.deepEqual(removed.errors, {});
  assert.equal(removed.values.password, '');
  assert.equal(removed.values.username, '');

  // E-Mail-Bestätigung an ohne vollständige SMTP-Daten ist ein Fehler.
  const verificationWithoutSmtp = mailer.validateSettings(
    {
      ...base,
      smtp_host: '',
      smtp_port: '',
      smtp_username: '',
      smtp_password: '',
      mail_from_email: '',
      mail_from_name: '',
      email_verification: '1',
    },
    {}
  );
  assert.match(verificationWithoutSmtp.errors.email_verification, /SMTP-Host/);
  const verificationOffWithoutSmtp = mailer.validateSettings(
    {
      ...base,
      smtp_host: '',
      smtp_port: '',
      smtp_username: '',
      smtp_password: '',
      mail_from_email: '',
      mail_from_name: '',
      email_verification: '0',
    },
    {}
  );
  assert.deepEqual(verificationOffWithoutSmtp.errors, {});

  const cfg = mailer.configFromSettings({
    smtp_host: 'smtp.example.test',
    smtp_port: '465',
    smtp_encryption: 'ssl',
    smtp_username: 'mailer@example.test',
    smtp_password: SMTP_PASSWORD,
    mail_from_email: 'noreply@example.test',
    mail_from_name: '',
    site_name: 'Meine Seite',
  });
  assert.equal(cfg.configured, true);
  assert.equal(cfg.port, 465);
  assert.equal(cfg.encryption, 'ssl');
  assert.equal(cfg.fromName, 'Meine Seite');
  assert.equal(mailer.isConfigured({ smtp_host: 'smtp.example.test' }), false);
  assert.equal(
    mailer.isConfigured({
      smtp_host: 'smtp.example.test',
      smtp_port: '587',
      smtp_encryption: 'starttls',
      smtp_username: 'mailer@example.test',
      smtp_password: '',
      mail_from_email: 'noreply@example.test',
    }),
    false
  );
  assert.match(mailer.errorMessage({ code: 'auth_failed' }), /Anmeldung am Mailserver/);
  assert.doesNotMatch(mailer.errorMessage({ code: 'auth_failed' }), /Smtp-Geheim/);
});

test('SMTP-Client: STARTTLS-Zwang, AUTH PLAIN/LOGIN, SSL und Fehlerfälle ohne Passwort-Leak', async () => {
  // AUTH PLAIN über Klartext nur mit Testoption allowPlain (Produktion nutzt STARTTLS/SSL).
  {
    const mock = await startSmtpServer();
    try {
      const config = {
        host: '127.0.0.1',
        port: mock.port,
        encryption: 'starttls',
        username: 'mailer@example.test',
        password: SMTP_PASSWORD,
        fromEmail: 'noreply@example.test',
        fromName: 'NitroNode Test',
      };
      const message = {
        to: 'empfaenger@example.test',
        subject: 'Bestätigungscode für NitroNode',
        text: 'Hallo,\r\n\r\nCode: 123456\r\n',
      };
      const result = await mailer.sendMail(config, message, { allowPlain: true });
      assert.deepEqual(result, { ok: true });
      assert.equal(mock.state.authCommands.length, 1);
      assert.match(mock.state.authCommands[0], /^AUTH PLAIN /);
      const token = mock.state.authCommands[0].split(' ')[2];
      assert.equal(Buffer.from(token, 'base64').toString('utf8'), `\u0000mailer@example.test\u0000${SMTP_PASSWORD}`);
      assert.ok(mock.state.commands.some((line) => line.startsWith('EHLO ')));
      assert.ok(mock.state.commands.includes('MAIL FROM:<noreply@example.test>'));
      assert.ok(mock.state.commands.includes('RCPT TO:<empfaenger@example.test>'));
      assert.ok(mock.state.commands.includes('DATA'));
      assert.equal(mock.state.messages.length, 1);
      const raw = mock.state.messages[0];
      assert.match(raw, /^From: "NitroNode Test" <noreply@example\.test>/);
      assert.match(raw, /\r\nTo: <empfaenger@example\.test>/);
      assert.match(raw, /\r\nSubject: =\?UTF-8\?B\?/);
      assert.match(decodeMessageBody(raw), /Code: 123456/);
      assert.equal(raw.includes(SMTP_PASSWORD), false, 'SMTP-Passwort darf nicht in der Mail stehen');
    } finally {
      await closeServer(mock.server);
    }
  }

  // AUTH LOGIN, wenn der Server nur LOGIN anbietet.
  {
    const mock = await startSmtpServer({ authLoginOnly: true });
    try {
      const result = await mailer.sendMail(
        {
          host: '127.0.0.1',
          port: mock.port,
          encryption: 'starttls',
          username: 'mailer@example.test',
          password: SMTP_PASSWORD,
          fromEmail: 'noreply@example.test',
          fromName: 'NitroNode Test',
        },
        { to: 'login@example.test', subject: 'Login Test', text: 'Hallo' },
        { allowPlain: true }
      );
      assert.deepEqual(result, { ok: true });
      assert.deepEqual(mock.state.authCommands, ['AUTH LOGIN', 'LOGIN_USER', 'LOGIN_PASS']);
      assert.equal(mock.state.messages.length, 1);
    } finally {
      await closeServer(mock.server);
    }
  }

  // Implizites SSL/TLS mit Zertifikatsprüfung (Testzertifikat als CA).
  {
    const mock = await startSmtpServer({ tls: true });
    try {
      const result = await mailer.sendMail(
        {
          host: '127.0.0.1',
          port: mock.port,
          encryption: 'ssl',
          username: 'mailer@example.test',
          password: SMTP_PASSWORD,
          fromEmail: 'noreply@example.test',
          fromName: 'NitroNode Test',
        },
        { to: 'ssl@example.test', subject: 'SSL Test', text: 'Verschlüsselte Testmail' },
        { tlsOptions: { ca: TLS_CERT } }
      );
      assert.deepEqual(result, { ok: true });
      assert.equal(mock.state.messages.length, 1);
      assert.match(decodeMessageBody(mock.state.messages[0]), /Verschlüsselte Testmail/);
    } finally {
      await closeServer(mock.server);
    }
  }

  // STARTTLS nicht angeboten: Abbruch vor AUTH, keine Zugangsdaten über Klartext.
  {
    const mock = await startSmtpServer();
    try {
      const result = await mailer.sendMail(
        {
          host: '127.0.0.1',
          port: mock.port,
          encryption: 'starttls',
          username: 'mailer@example.test',
          password: SMTP_PASSWORD,
          fromEmail: 'noreply@example.test',
          fromName: 'NitroNode Test',
        },
        { to: 'starttls@example.test', subject: 'Ohne STARTTLS', text: 'Hallo' }
      );
      assert.deepEqual(result, { ok: false, code: 'tls_failed' });
      assert.equal(mock.state.authCommands.length, 0, 'Ohne STARTTLS dürfen keine Zugangsdaten gesendet werden');
      assert.equal(mock.state.commands.some((line) => /^(AUTH|MAIL|RCPT|DATA)/i.test(line)), false);
      assert.equal(JSON.stringify(result).includes(SMTP_PASSWORD), false);
    } finally {
      await closeServer(mock.server);
    }
  }

  // Falsche SMTP-Anmeldung, abgelehnter Empfänger und nicht erreichbarer Server.
  {
    const mock = await startSmtpServer({ failAuth: true });
    try {
      const result = await mailer.sendMail(
        {
          host: '127.0.0.1',
          port: mock.port,
          encryption: 'starttls',
          username: 'mailer@example.test',
          password: SMTP_PASSWORD,
          fromEmail: 'noreply@example.test',
        },
        { to: 'auth@example.test', subject: 'Auth', text: 'Hallo' },
        { allowPlain: true }
      );
      assert.deepEqual(result, { ok: false, code: 'auth_failed' });
    } finally {
      await closeServer(mock.server);
    }
  }
  {
    const mock = await startSmtpServer({ failRcpt: true });
    try {
      const result = await mailer.sendMail(
        {
          host: '127.0.0.1',
          port: mock.port,
          encryption: 'starttls',
          username: 'mailer@example.test',
          password: SMTP_PASSWORD,
          fromEmail: 'noreply@example.test',
        },
        { to: 'rcpt@example.test', subject: 'RCPT', text: 'Hallo' },
        { allowPlain: true }
      );
      assert.deepEqual(result, { ok: false, code: 'rejected' });
    } finally {
      await closeServer(mock.server);
    }
  }
  {
    const port = await freePort();
    const result = await mailer.sendMail(
      {
        host: '127.0.0.1',
        port,
        encryption: 'starttls',
        fromEmail: 'noreply@example.test',
      },
      { to: 'offline@example.test', subject: 'Offline', text: 'Hallo' },
      { allowPlain: true, timeoutMs: 1500 }
    );
    assert.deepEqual(result, { ok: false, code: 'unreachable' });
  }
  const notConfigured = await mailer.sendMail({}, { to: 'x@example.test', subject: 'X', text: 'X' });
  assert.deepEqual(notConfigured, { ok: false, code: 'not_configured' });
});

test('Admin: SMTP speichern, Testmail senden, Passwort nie anzeigen, Moderator gesperrt', async () => {
  const { app, db, mail, sent } = makeApp();
  const admin = await loginAdmin(app);

  const page = await admin.get('/admin/einstellungen');
  assert.equal(page.status, 200);
  assert.match(page.text, /E-Mail &amp; Bestätigung/);
  assert.match(page.text, /name="smtp_host"/);
  assert.match(page.text, /name="smtp_port"/);
  assert.match(page.text, /name="smtp_encryption"/);
  assert.match(page.text, /name="smtp_username"/);
  assert.match(page.text, /name="smtp_password"/);
  assert.match(page.text, /name="mail_from_email"/);
  assert.match(page.text, /name="mail_from_name"/);
  assert.match(page.text, /name="email_verification"/);
  assert.match(page.text, /name="test_email"/);
  assert.match(page.text, /Testmail senden/);
  assert.match(page.text, /Mailversand ist nicht eingerichtet/);
  let token = tokenFrom(page);

  // Bestätigung an ohne SMTP wird abgelehnt und nicht gespeichert.
  const withoutSmtp = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({
      smtp_host: '',
      smtp_port: '',
      smtp_username: '',
      smtp_password: '',
      mail_from_email: '',
      mail_from_name: '',
      email_verification: '1',
    }),
  });
  assert.equal(withoutSmtp.status, 422);
  assert.match(withoutSmtp.text, /Zum Einschalten der E-Mail-Bestätigung/);
  assert.equal(data.getSetting(db, 'email_verification'), undefined);
  assert.equal(data.getSetting(db, 'smtp_host'), undefined);

  // Ungültiger Port und ungültige Verschlüsselung werden abgelehnt.
  const badPort = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({ smtp_port: '99999', email_verification: '1' }),
  });
  assert.equal(badPort.status, 422);
  assert.match(badPort.text, /gültigen SMTP-Port/);
  const badEncryption = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({ smtp_encryption: 'none', email_verification: '1' }),
  });
  assert.equal(badEncryption.status, 422);
  assert.match(badEncryption.text, /STARTTLS oder SSL\/TLS/);

  // Gültige SMTP-Daten und Bestätigung einschalten.
  const saved = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({
      smtp_password: SMTP_PASSWORD,
      email_verification: '1',
    }),
  });
  assert.equal(saved.status, 302);
  assert.equal(saved.headers.location, '/admin/einstellungen');
  assert.equal(data.getSetting(db, 'smtp_host'), 'smtp.example.test');
  assert.equal(data.getSetting(db, 'smtp_port'), '587');
  assert.equal(data.getSetting(db, 'smtp_encryption'), 'starttls');
  assert.equal(data.getSetting(db, 'smtp_username'), 'mailer@example.test');
  assert.equal(data.getSetting(db, 'smtp_password'), SMTP_PASSWORD);
  assert.equal(data.getSetting(db, 'mail_from_email'), 'noreply@example.test');
  assert.equal(data.getSetting(db, 'mail_from_name'), 'NitroNode Test');
  assert.equal(data.getSetting(db, 'email_verification'), '1');

  assert.equal(
    db.prepare('SELECT COUNT(*) AS c FROM audit_log WHERE details LIKE ?').get(`%${SMTP_PASSWORD}%`).c,
    0,
    'SMTP-Passwort darf nie im Protokoll erscheinen'
  );
  assert.ok(
    db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'admin.settings.update' AND details LIKE '%SMTP eingerichtet%'").get().c >= 1
  );
  assert.ok(
    db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'admin.settings.update' AND details LIKE '%Bestätigung: an%'").get().c >= 1
  );

  const after = await admin.get('/admin/einstellungen');
  assert.equal(after.status, 200);
  assert.match(after.text, /Mailversand ist eingerichtet, E-Mail-Bestätigung ist aktiv/);
  assert.match(after.text, /SMTP-Passwort.*gespeichert/s);
  assert.match(after.text, /name="smtp_remove_password"/);
  assert.equal(after.text.includes(SMTP_PASSWORD), false, 'SMTP-Passwort darf nicht im Adminformular erscheinen');
  token = tokenFrom(after);

  // Inhaltssnapshot enthält keine SMTP- oder Bestätigungsdaten.
  const snapshot = collectSiteContent(db);
  const snapshotJson = JSON.stringify(snapshot);
  for (const forbidden of [
    'smtp_host',
    'smtp_port',
    'smtp_encryption',
    'smtp_username',
    'smtp_password',
    'mail_from_email',
    'mail_from_name',
    'email_verification',
  ]) {
    assert.equal(forbidden in snapshot.settings, false, `${forbidden} gehört nicht in den Snapshot`);
  }
  assert.equal(snapshotJson.includes(SMTP_PASSWORD), false);
  assert.equal(snapshotJson.includes('smtp.example.test'), false);

  // Testmail an ungültige Adresse.
  const invalidTest = await admin
    .post('/admin/einstellungen/testmail')
    .type('form')
    .send({ _csrf: token, test_email: 'keine-mail' });
  assert.equal(invalidTest.status, 302);
  assert.equal(sent.length, 0);
  const invalidFlash = await admin.get('/admin/einstellungen');
  assert.match(invalidFlash.text, /Bitte gib eine gültige Empfängeradresse für die Testmail ein/);

  // Testmail mit gespeicherten SMTP-Daten.
  const testMail = await admin
    .post('/admin/einstellungen/testmail')
    .type('form')
    .send({ _csrf: token, test_email: 'test@example.test' });
  assert.equal(testMail.status, 302);
  assert.equal(testMail.headers.location, '/admin/einstellungen');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'test');
  assert.equal(sent[0].config.host, 'smtp.example.test');
  assert.equal(sent[0].config.password, SMTP_PASSWORD);
  assert.equal(sent[0].payload.to, 'test@example.test');
  assert.equal(sent[0].message.to, 'test@example.test');
  assert.match(sent[0].message.text, /Testmail von NitroNode/);
  const successPage = await admin.get('/admin/einstellungen');
  assert.match(successPage.text, /Testmail wurde an test@example\.test versendet/);
  assert.equal(successPage.text.includes(SMTP_PASSWORD), false);
  assert.ok(
    db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'admin.mail.test' AND details LIKE '%test@example.test%'").get().c >= 1
  );
  assert.equal(
    db.prepare('SELECT COUNT(*) AS c FROM audit_log WHERE details LIKE ?').get(`%${SMTP_PASSWORD}%`).c,
    0
  );

  // Fehlgeschlagene Testmail zeigt eine verständliche Meldung ohne Passwort.
  mail.setHandler(() => ({ ok: false, code: 'auth_failed' }));
  const failedTest = await admin
    .post('/admin/einstellungen/testmail')
    .type('form')
    .send({ _csrf: token, test_email: 'fail@example.test' });
  assert.equal(failedTest.status, 302);
  const failedPage = await admin.get('/admin/einstellungen');
  assert.match(failedPage.text, /Testmail konnte nicht gesendet werden: Die Anmeldung am Mailserver ist fehlgeschlagen/);
  assert.equal(failedPage.text.includes(SMTP_PASSWORD), false);
  mail.setHandler(null);

  // Moderator und Gast dürfen keine Einstellungen und keine Testmail senden.
  const hash = bcrypt.hashSync(MOD_PASSWORD, 4);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (name, email, password_hash, role, is_blocked, email_verified_at, created_at, updated_at)
     VALUES ('Mod', 'mod@example.test', ?, 'moderator', 0, ?, ?, ?)`
  ).run(hash, now, now, now);
  const modAgent = request.agent(app);
  const modPage = await modAgent.get('/login');
  const modLogin = await modAgent.post('/login').type('form').send({
    _csrf: tokenFrom(modPage),
    email: 'mod@example.test',
    password: MOD_PASSWORD,
  });
  assert.equal(modLogin.status, 302);
  const modGet = await modAgent.get('/admin/einstellungen');
  assert.equal(modGet.status, 403);
  const modPost = await modAgent
    .post('/admin/einstellungen/testmail')
    .type('form')
    .send({ _csrf: 'x', test_email: 'mod@example.test' });
  assert.equal(modPost.status, 403);
  const guestPost = await request(app).post('/admin/einstellungen/testmail').type('form').send({ test_email: 'gast@example.test' });
  assert.equal(guestPost.status, 403);

  // Andere Einstellungen speichern mit leerem Passwortfeld: Passwort bleibt erhalten.
  const keep = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({
      site_name: 'NitroNode Test',
      smtp_password: '',
      email_verification: '1',
    }),
  });
  assert.equal(keep.status, 302);
  assert.equal(data.getSetting(db, 'smtp_password'), SMTP_PASSWORD);
  const keepPage = await admin.get('/admin/einstellungen');
  assert.equal(keepPage.text.includes(SMTP_PASSWORD), false);
  token = tokenFrom(keepPage);

  // Passwort entfernen mit noch gesetztem Benutzernamen ist ein Fehler.
  const removeError = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({
      smtp_host: 'smtp.example.test',
      smtp_username: 'mailer@example.test',
      smtp_password: '',
      smtp_remove_password: '1',
      mail_from_email: 'noreply@example.test',
      email_verification: '0',
    }),
  });
  assert.equal(removeError.status, 422);
  assert.match(removeError.text, /SMTP-Passwort/);
  assert.equal(data.getSetting(db, 'smtp_password'), SMTP_PASSWORD);

  // Ohne Benutzername lässt sich das Passwort entfernen; Bestätigung dabei aus.
  const removePage = await admin.get('/admin/einstellungen');
  token = tokenFrom(removePage);
  const removed = await admin.post('/admin/einstellungen').type('form').send({
    _csrf: token,
    ...settingsPayload({
      site_name: 'NitroNode Test',
      smtp_host: 'smtp.example.test',
      smtp_username: '',
      smtp_password: '',
      smtp_remove_password: '1',
      mail_from_email: 'noreply@example.test',
      email_verification: '0',
    }),
  });
  assert.equal(removed.status, 302);
  assert.equal(data.getSetting(db, 'smtp_password'), '');
  assert.equal(data.getSetting(db, 'smtp_username'), '');
  assert.equal(data.getSetting(db, 'email_verification'), '0');
  const removedPage = await admin.get('/admin/einstellungen');
  assert.match(removedPage.text, /Mailversand ist eingerichtet, E-Mail-Bestätigung ist ausgeschaltet/);
  assert.equal(removedPage.text.includes(SMTP_PASSWORD), false);
});

test('E-Mail-Bestätigung aus (Standard): Registrierung ohne Mail, Konto sofort aktiv', async () => {
  const { app, db, sent } = makeApp();
  configureMail(db, { email_verification: '0' });
  const agent = request.agent(app);
  const page = await agent.get('/register');
  assert.doesNotMatch(page.text, /E-Mail-Bestätigung:/);
  const response = await register(agent, { name: 'Berta Ohne Code', email: 'berta@example.test' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.location, '/konto');
  assert.equal(sent.length, 0, 'Bei ausgeschalteter Bestätigung darf keine Mail gesendet werden');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get('berta@example.test');
  assert.ok(user.email_verified_at, 'Konto muss sofort bestätigt sein');
  const account = await agent.get('/konto');
  assert.equal(account.status, 200);
  assert.match(account.text, /Berta Ohne Code/);
  const login = await loginUser(app, 'berta@example.test', LOCAL_PASSWORD);
  assert.equal(login.status, 302);
  assert.equal(login.headers.location, '/konto');
});

test('E-Mail-Bestätigung an: Code nur per Mail, falsch/richtig, FeatherPanel erst danach, Einmal-Passwort bleibt', async () => {
  const { app, db, mail, sent } = makeApp();
  const mockPanel = await startMockPanel();
  try {
    configureMail(db);
    data.setSetting(db, 'featherpanel_url', mockPanel.url);
    data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);

    const agent = request.agent(app);
    const page = await agent.get('/register');
    assert.equal(page.status, 200);
    assert.match(page.text, /E-Mail-Bestätigung:/);
    assert.match(page.text, /6-stelligen Code/);
    assert.match(page.text, /Nach der Bestätigung deiner E-Mail-Adresse/);

    const response = await register(agent, { name: 'Anna Beispiel', email: 'Anna@Example.test' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.location, '/register/bestaetigen?email=anna%40example.test');

    // Genau eine Bestätigungsmail, keine FeatherPanel-Anfrage vor der Bestätigung.
    assert.equal(sent.length, 1);
    assert.equal(mockPanel.requests.length, 0, 'FeatherPanel darf vor der E-Mail-Bestätigung nicht aufgerufen werden');
    const mailEntry = sent[0];
    assert.equal(mailEntry.config.host, 'smtp.example.test');
    assert.equal(mailEntry.config.password, SMTP_PASSWORD);
    assert.equal(mailEntry.message.to, 'anna@example.test');
    assert.match(mailEntry.message.subject, /Bestätigungscode/);
    assert.match(mailEntry.message.text, /Hallo Anna Beispiel/);
    assert.match(mailEntry.message.text, /15 Minuten gültig/);
    assert.equal(mailEntry.message.text.includes(SMTP_PASSWORD), false);
    const code = extractCode(mailEntry.message);

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get('anna@example.test');
    assert.ok(user, 'Lokales Konto muss für die Bestätigung existieren');
    assert.equal(user.email_verified_at, null);
    assert.equal(user.panel_username, '');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.register'").get().c, 0);

    const verificationRow = db.prepare('SELECT * FROM email_verifications WHERE user_id = ?').get(user.id);
    assert.ok(verificationRow);
    assert.equal(verificationRow.email, 'anna@example.test');
    assert.notEqual(verificationRow.code_hash, code);
    assert.equal(verificationRow.code_hash.includes(code), false, 'Code darf nicht im Klartext gespeichert werden');
    assert.equal(verificationRow.attempts, 0);
    const ttlMs = new Date(verificationRow.expires_at).getTime() - Date.now();
    assert.ok(ttlMs > 14 * 60 * 1000 && ttlMs <= 15 * 60 * 1000, 'Code muss etwa 15 Minuten gültig sein');
    assert.equal(dbContains(db, code), false, 'Bestätigungscode darf nirgends im Klartext in der Datenbank stehen');

    // Ohne Bestätigung kein Konto-Zugriff.
    const accountBefore = await agent.get('/konto');
    assert.equal(accountBefore.status, 302);
    assert.match(accountBefore.headers.location, /^\/login/);

    const verifyPage = await agent.get('/register/bestaetigen?email=anna%40example.test');
    assert.equal(verifyPage.status, 200);
    assert.match(verifyPage.text, /E-Mail-Adresse bestätigen/);
    assert.match(verifyPage.text, /name="code"/);
    assert.match(verifyPage.text, /Neuen Code anfordern/);
    assert.match(verifyPage.text, /6-stelligen Code/);
    let token = tokenFrom(verifyPage);

    // Falscher Code: begrenzte Versuche, Konto bleibt unbestätigt, kein Panel-Aufruf.
    const wrong = wrongCodeFor(code);
    const wrongResponse = await agent
      .post('/register/bestaetigen')
      .type('form')
      .send({ _csrf: token, email: 'anna@example.test', code: wrong });
    assert.equal(wrongResponse.status, 422);
    assert.match(wrongResponse.text, /Bestätigungscode ist nicht korrekt/);
    assert.match(wrongResponse.text, /Noch 4 Versuche/);
    assert.equal(db.prepare('SELECT attempts FROM email_verifications WHERE user_id = ?').get(user.id).attempts, 1);
    assert.equal(mockPanel.requests.length, 0);
    assert.equal(
      db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(user.id).email_verified_at,
      null
    );
    token = tokenFrom(wrongResponse);

    // Code ist an die E-Mail-Adresse gebunden.
    const otherEmail = await agent
      .post('/register/bestaetigen')
      .type('form')
      .send({ _csrf: token, email: 'other@example.test', code });
    assert.equal(otherEmail.status, 422);
    assert.match(otherEmail.text, /ungültig oder abgelaufen/);
    assert.equal(db.prepare('SELECT attempts FROM email_verifications WHERE user_id = ?').get(user.id).attempts, 1);
    assert.equal(mockPanel.requests.length, 0);

    // Anmeldung vor der Bestätigung wird abgelehnt und verweist auf die Bestätigungsseite.
    const earlyLogin = await loginUser(app, 'anna@example.test', LOCAL_PASSWORD);
    assert.equal(earlyLogin.status, 403);
    assert.match(earlyLogin.text, /E-Mail-Adresse ist noch nicht bestätigt/);
    assert.match(earlyLogin.text, /\/register\/bestaetigen\?email=anna%40example\.test/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c, 0);

    // Richtiger Code: Konto wird bestätigt, FeatherPanel-Konto entsteht jetzt, Einmal-Passwort bleibt.
    const verified = await agent
      .post('/register/bestaetigen')
      .type('form')
      .send({ _csrf: token, email: 'anna@example.test', code });
    assert.equal(verified.status, 302);
    assert.equal(verified.headers.location, '/konto');

    assert.equal(mockPanel.requests.length, 1, 'FeatherPanel muss nach der Bestätigung genau einmal aufgerufen werden');
    const call = mockPanel.requests[0];
    assert.equal(call.method, 'PUT');
    assert.equal(call.url, '/api/admin/users');
    assert.equal(call.headers.authorization, `Bearer ${PANEL_KEY}`);
    assert.equal(call.body.email, 'anna@example.test');
    assert.match(call.body.username, /^anna_beispiel_[a-z0-9]{4}$/);
    const panelPassword = call.body.password;
    assert.ok(panelPassword.length >= 16);

    const verifiedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    assert.ok(verifiedUser.email_verified_at, 'Konto muss nach Code-Eingabe bestätigt sein');
    assert.equal(verifiedUser.panel_username, call.body.username);
    assert.equal(verifiedUser.panel_user_uuid, 'panel-uuid-123');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications WHERE user_id = ?').get(user.id).c, 0);
    assert.ok(
      db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.register' AND details LIKE '%E-Mail-Adresse bestätigt%'").get().c >= 1
    );
    assert.equal(dbContains(db, code), false);
    for (const table of ['users', 'settings', 'audit_log', 'email_verifications']) {
      const rows = db.prepare(`SELECT * FROM ${table}`).all();
      assert.equal(
        JSON.stringify(rows).includes(panelPassword),
        false,
        `Panel-Passwort darf nicht in ${table} stehen`
      );
    }

    // Einmal-Passwort auf /konto, danach nie wieder.
    const firstAccount = await agent.get('/konto');
    assert.equal(firstAccount.status, 200);
    assert.match(firstAccount.text, /nur einmal sichtbar/);
    const shown = firstAccount.text.match(/class="account-secret-value">([^<]+)<\/code>/);
    assert.ok(shown, 'Einmal-Passwort muss auf der Kontoseite stehen');
    assert.equal(shown[1], panelPassword);
    assert.match(firstAccount.text, /Vxlancity/);
    assert.equal(firstAccount.text.includes(code), false, 'Bestätigungscode darf nicht auf der Kontoseite stehen');
    assert.equal(
      dbContains(db, panelPassword),
      false,
      'Panel-Passwort darf nach der Einmal-Anzeige nicht mehr in der Datenbank (auch nicht in der Sitzung) stehen'
    );

    const secondAccount = await agent.get('/konto');
    assert.equal(secondAccount.status, 200);
    assert.equal(secondAccount.text.includes(panelPassword), false, 'Panel-Passwort darf nur einmal sichtbar sein');
    assert.doesNotMatch(secondAccount.text, /account-secret-value/);
    assert.match(secondAccount.text, /FeatherPanel-Zugang/);
    assert.match(secondAccount.text, /Vxlancity/);
  } finally {
    await closeServer(mockPanel.server);
  }
});

test('E-Mail-Bestätigung: Ablauf nach 15 Minuten, höchstens 5 Versuche, neuer Code per Mail', async () => {
  const { app, db, sent } = makeApp();
  configureMail(db);

  const agent = request.agent(app);
  const response = await register(agent, { name: 'Cara Code', email: 'cara@example.test' });
  assert.equal(response.status, 302);
  assert.equal(sent.length, 1);
  const firstCode = extractCode(sent[0].message);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get('cara@example.test');
  assert.ok(user);

  let verifyPage = await agent.get('/register/bestaetigen?email=cara%40example.test');
  let token = tokenFrom(verifyPage);

  // Abgelaufener Code wird abgelehnt.
  db.prepare('UPDATE email_verifications SET expires_at = ? WHERE user_id = ?').run(
    new Date(Date.now() - 1000).toISOString(),
    user.id
  );
  const expired = await agent
    .post('/register/bestaetigen')
    .type('form')
    .send({ _csrf: token, email: 'cara@example.test', code: firstCode });
  assert.equal(expired.status, 422);
  assert.match(expired.text, /Bestätigungscode ist abgelaufen/);
  assert.equal(db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(user.id).email_verified_at, null);

  // Unbekannte Adresse beim Neuanfordern: generische Antwort, keine Mail.
  const unknownResend = await agent
    .post('/register/bestaetigen/neu')
    .type('form')
    .send({ _csrf: token, email: 'unbekannt@example.test' });
  assert.equal(unknownResend.status, 302);
  assert.equal(sent.length, 1, 'Für unbekannte Adressen darf keine Mail rausgehen');
  const unknownPage = await agent.get(unknownResend.headers.location);
  assert.match(unknownPage.text, /Falls für diese Adresse ein unbestätigtes Konto existiert/);

  // Neuen Code anfordern.
  const resend = await agent
    .post('/register/bestaetigen/neu')
    .type('form')
    .send({ _csrf: token, email: 'cara@example.test' });
  assert.equal(resend.status, 302);
  assert.equal(sent.length, 2);
  const secondCode = extractCode(sent[1].message);
  assert.notEqual(secondCode, firstCode);
  const row = db.prepare('SELECT * FROM email_verifications WHERE user_id = ?').get(user.id);
  assert.equal(row.attempts, 0);
  assert.ok(new Date(row.expires_at).getTime() > Date.now());

  verifyPage = await agent.get('/register/bestaetigen?email=cara%40example.test');
  token = tokenFrom(verifyPage);
  const secondWrong = wrongCodeFor(secondCode);
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const wrong = await agent
      .post('/register/bestaetigen')
      .type('form')
      .send({ _csrf: token, email: 'cara@example.test', code: secondWrong });
    assert.equal(wrong.status, 422);
    if (attempt < 5) {
      assert.match(wrong.text, new RegExp(`Noch ${5 - attempt} Versuch`));
    } else {
      assert.match(wrong.text, /Zu viele Fehlversuche/);
      assert.match(wrong.text, /fordere einen neuen Code an/);
    }
    token = tokenFrom(wrong);
  }
  assert.equal(db.prepare('SELECT attempts FROM email_verifications WHERE user_id = ?').get(user.id).attempts, 5);

  // Auch der richtige Code wird nach 5 Fehlversuchen abgelehnt.
  const locked = await agent
    .post('/register/bestaetigen')
    .type('form')
    .send({ _csrf: token, email: 'cara@example.test', code: secondCode });
  assert.equal(locked.status, 422);
  assert.match(locked.text, /Zu viele Fehlversuche/);
  assert.equal(db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(user.id).email_verified_at, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c, 0);
  token = tokenFrom(locked);

  // Neuer Code nach zu vielen Fehlversuchen funktioniert.
  const thirdResend = await agent
    .post('/register/bestaetigen/neu')
    .type('form')
    .send({ _csrf: token, email: 'cara@example.test' });
  assert.equal(thirdResend.status, 302);
  assert.equal(sent.length, 3);
  const thirdCode = extractCode(sent[2].message);
  assert.notEqual(thirdCode, secondCode);
  token = tokenFrom(await agent.get('/register/bestaetigen?email=cara%40example.test'));
  const success = await agent
    .post('/register/bestaetigen')
    .type('form')
    .send({ _csrf: token, email: 'cara@example.test', code: thirdCode });
  assert.equal(success.status, 302);
  assert.equal(success.headers.location, '/konto');
  assert.ok(db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(user.id).email_verified_at);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications WHERE user_id = ?').get(user.id).c, 0);
});

test('E-Mail-Bestätigung ohne Mailversand: klare Meldungen im Admin und Registrierungsformular, kein Konto', async () => {
  const { app, db, sent } = makeApp();
  const mockPanel = await startMockPanel();
  try {
    data.setSetting(db, 'email_verification', '1');
    data.setSetting(db, 'featherpanel_url', mockPanel.url);
    data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);

    const guest = request.agent(app);
    const registerPage = await guest.get('/register');
    assert.equal(registerPage.status, 200);
    assert.match(registerPage.text, /Mailversand ist derzeit nicht eingerichtet/);
    assert.match(registerPage.text, /Neue Registrierungen sind deshalb gerade nicht möglich/);
    assert.doesNotMatch(registerPage.text, /action="\/register"/);

    const loginPage = await guest.get('/login');
    const post = await guest.post('/register').type('form').send({
      _csrf: tokenFrom(loginPage),
      name: 'Dora Ohne SMTP',
      email: 'dora@example.test',
      password: LOCAL_PASSWORD,
      password_confirm: LOCAL_PASSWORD,
      privacy: '1',
    });
    assert.equal(post.status, 503);
    assert.match(post.text, /Mailversand ist nicht eingerichtet/);
    assert.match(post.text, /Es wurde kein Konto angelegt/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('dora@example.test').c, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications').get().c, 0);
    assert.equal(mockPanel.requests.length, 0);
    assert.equal(sent.length, 0);

    const admin = await loginAdmin(app);
    const dashboard = await admin.get('/admin');
    assert.equal(dashboard.status, 200);
    assert.match(dashboard.text, /E-Mail-Bestätigung ohne Mailversand/);
    assert.match(dashboard.text, /Neue Registrierungen sind deshalb blockiert/);
    assert.match(dashboard.text, /href="\/admin\/einstellungen"/);

    const settings = await admin.get('/admin/einstellungen');
    assert.equal(settings.status, 200);
    assert.match(settings.text, /E-Mail-Bestätigung ohne Mailversand/);
    assert.match(settings.text, /Neue Registrierungen sind blockiert/);
  } finally {
    await closeServer(mockPanel.server);
  }
});

test('Versandfehler bei Registrierung: kein hängendes Konto; Abschalten gibt offene Bestätigungen frei', async () => {
  const { app, db, mail, sent } = makeApp();
  const mockPanel = await startMockPanel();
  try {
    configureMail(db);
    data.setSetting(db, 'featherpanel_url', mockPanel.url);
    data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);
    mail.setHandler(() => ({ ok: false, code: 'unreachable' }));

    const agent = request.agent(app);
    const failed = await register(agent, { name: 'Emil Fehler', email: 'emil@example.test' });
    assert.equal(failed.status, 502);
    assert.match(failed.text, /Bestätigungsmail konnte nicht gesendet werden/);
    assert.match(failed.text, /Es wurde kein Konto angelegt/);
    assert.equal(failed.text.includes(SMTP_PASSWORD), false);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('emil@example.test').c, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications').get().c, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.register'").get().c, 0);
    assert.equal(mockPanel.requests.length, 0, 'Bei Mailfehler darf kein FeatherPanel-Konto entstehen');

    // Mit funktionierendem Versand klappt dieselbe Adresse danach.
    mail.setHandler(null);
    const second = await register(request.agent(app), { name: 'Emil Fehler', email: 'emil@example.test' });
    assert.equal(second.status, 302);
    assert.equal(sent.length, 2, 'Eine fehlgeschlagene und eine erfolgreiche Mail');
    const code = extractCode(sent[1].message);
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get('emil@example.test');
    assert.ok(user);
    assert.equal(user.email_verified_at, null);

    let verifyPage = await agent.get('/register/bestaetigen?email=emil%40example.test');
    let token = tokenFrom(verifyPage);

    // Erneutes Anfordern bei Versandfehler: Meldung, alter Code bleibt bestehen.
    mail.setHandler(() => ({ ok: false, code: 'unreachable' }));
    const resendFail = await agent
      .post('/register/bestaetigen/neu')
      .type('form')
      .send({ _csrf: token, email: 'emil@example.test' });
    assert.equal(resendFail.status, 302);
    const resendPage = await agent.get(resendFail.headers.location);
    assert.match(resendPage.text, /Bestätigungsmail konnte nicht gesendet werden/);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications WHERE user_id = ?').get(user.id).c, 1);
    assert.equal(extractCode(sent[1].message), code);
    mail.setHandler(null);

    // Admin schaltet die E-Mail-Bestätigung aus: offene Bestätigung wird freigeschaltet.
    const admin = await loginAdmin(app);
    const settingsPage = await admin.get('/admin/einstellungen');
    token = tokenFrom(settingsPage);
    const off = await admin.post('/admin/einstellungen').type('form').send({
      _csrf: token,
      ...settingsPayload({
        featherpanel_url: mockPanel.url,
        smtp_password: '',
        email_verification: '0',
      }),
    });
    assert.equal(off.status, 302);
    assert.equal(data.getSetting(db, 'email_verification'), '0');
    assert.equal(data.getSetting(db, 'smtp_password'), SMTP_PASSWORD);
    assert.ok(db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(user.id).email_verified_at);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications').get().c, 0);
    assert.ok(
      db
        .prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'admin.settings.update' AND details LIKE '%offene Bestätigungen freigeschaltet%'")
        .get().c >= 1
    );

    // Der zuvor offene Nutzer kann sich jetzt anmelden.
    const login = await loginUser(app, 'emil@example.test', LOCAL_PASSWORD);
    assert.equal(login.status, 302);
    assert.equal(login.headers.location, '/konto');
  } finally {
    await closeServer(mockPanel.server);
  }
});

test('E-Mail-Bestätigung mit FeatherPanel: Panel-Fehler bei Bestätigung räumt das lokale Konto auf', async () => {
  const { app, db, sent } = makeApp();
  let failPanel = true;
  const mockPanel = await startMockPanel(() =>
    failPanel
      ? { status: 500, payload: { success: false, message: 'Failed to create user', error_code: 'FAILED_TO_CREATE_USER' } }
      : { status: 201, payload: { success: true, data: { user_id: 99, uuid: 'uuid-99' } } }
  );
  try {
    configureMail(db);
    data.setSetting(db, 'featherpanel_url', mockPanel.url);
    data.setSetting(db, 'featherpanel_api_key', PANEL_KEY);

    const agent = request.agent(app);
    const registered = await register(agent, { name: 'Frida Panel', email: 'frida@example.test' });
    assert.equal(registered.status, 302);
    const firstCode = extractCode(sent[0].message);
    let token = tokenFrom(await agent.get('/register/bestaetigen?email=frida%40example.test'));
    const failed = await agent
      .post('/register/bestaetigen')
      .type('form')
      .send({ _csrf: token, email: 'frida@example.test', code: firstCode });
    assert.equal(failed.status, 502);
    assert.match(failed.text, /Es wurde kein Konto angelegt/);
    assert.match(failed.text, /Vxlancity/);
    assert.equal(mockPanel.requests.length, 1);
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM users WHERE email = ?').get('frida@example.test').c,
      0,
      'Lokales Konto muss nach Panel-Fehler entfernt sein'
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM email_verifications').get().c, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id IS NOT NULL').get().c, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'auth.register'").get().c, 0);

    // Nach Behebung des Panel-Fehlers klappt Registrierung + Bestätigung.
    failPanel = false;
    const second = await register(request.agent(app), { name: 'Frida Panel', email: 'frida@example.test' });
    assert.equal(second.status, 302);
    const secondCode = extractCode(sent[1].message);
    token = tokenFrom(await agent.get('/register/bestaetigen?email=frida%40example.test'));
    const verified = await agent
      .post('/register/bestaetigen')
      .type('form')
      .send({ _csrf: token, email: 'frida@example.test', code: secondCode });
    assert.equal(verified.status, 302);
    assert.equal(verified.headers.location, '/konto');
    assert.equal(mockPanel.requests.length, 2);
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get('frida@example.test');
    assert.ok(user.email_verified_at);
    assert.equal(user.panel_user_uuid, 'uuid-99');
    const account = await agent.get('/konto');
    assert.match(account.text, /account-secret-value/);
    assert.match(account.text, /nur einmal sichtbar/);
    assert.match(account.text, /Vxlancity/);
  } finally {
    await closeServer(mockPanel.server);
  }
});

test('Datenbankmigration: bestehende Konten gelten als bestätigt, offene Bestätigungen bleiben offen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-mail-migrate-'));
  const dbPath = path.join(dir, 'nitronode.db');
  try {
    const old = new Database(dbPath);
    old.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        is_blocked INTEGER NOT NULL DEFAULT 0,
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    old.prepare(
      `INSERT INTO users (name, email, password_hash, role, is_blocked, created_at, updated_at)
       VALUES ('Alt', 'alt@example.test', 'x', 'user', 0, '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z')`
    ).run();
    old.close();

    let db = openDatabase(dbPath);
    assert.equal(data.getSetting(db, 'schema_version'), '4');
    const migrated = db.prepare('SELECT * FROM users WHERE email = ?').get('alt@example.test');
    assert.equal(migrated.email_verified_at, '2026-12-01T10:00:00.000Z');
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'email_verifications'").get());

    // Ein offenes, unbestätigtes Konto bleibt beim erneuten Öffnen unbestätigt.
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (name, email, password_hash, role, is_blocked, created_at, updated_at)
       VALUES ('Offen', 'offen@example.test', 'x', 'user', 0, ?, ?)`
    ).run(now, now);
    db.close();
    db = openDatabase(dbPath);
    const open = db.prepare('SELECT * FROM users WHERE email = ?').get('offen@example.test');
    assert.equal(open.email_verified_at, null);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
