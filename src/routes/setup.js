'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const data = require('../data');
const { DEV_SESSION_SECRET, DEV_ADMIN_PASSWORD } = require('../config');
const {
  normalizeEmail,
  isEmail,
  validateName,
  validatePassword,
} = require('../validation');
const { nowIso } = require('../helpers');
const { openDatabase, migrate } = require('../db');
const { setFlash } = require('../middleware');
const siteSettings = require('../site-settings');
const featherpanel = require('../featherpanel');

const STEPS = [
  { key: 'willkommen', no: '01', title: 'Willkommen' },
  { key: 'system', no: '02', title: 'Systemprüfung' },
  { key: 'datenbank', no: '03', title: 'Datenbank' },
  { key: 'admin', no: '04', title: 'Admin-Konto' },
  { key: 'website', no: '05', title: 'Website' },
  { key: 'inhalte', no: '06', title: 'Inhalte' },
  { key: 'abschluss', no: '07', title: 'Abschluss' },
];

const STEP_KEYS = new Set(STEPS.map((step) => step.key));

function bodyText(body, key) {
  const value = body && typeof body[key] === 'string' ? body[key] : '';
  return value.replace(/\u0000/g, '').trim();
}

function isWritableDir(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function systemChecks(config, req) {
  const nodeVersion = process.versions.node;
  const nodeMajor = Number.parseInt(nodeVersion.split('.')[0], 10);
  const checks = [];

  checks.push({
    key: 'node',
    label: 'Node.js',
    status: nodeMajor >= 22 ? 'ok' : 'error',
    detail: nodeMajor >= 22
      ? `Version ${nodeVersion} – erfüllt die Anforderung (mindestens 22).`
      : `Version ${nodeVersion} ist zu alt. Bitte Node.js 22 LTS oder neuer installieren.`,
  });

  const dbIsMemory = config.dbPath === ':memory:';
  const dataDir = dbIsMemory ? path.join(config.appRoot, 'data') : path.dirname(path.resolve(config.dbPath));
  const dataWritable = dbIsMemory ? true : isWritableDir(dataDir);
  checks.push({
    key: 'database',
    label: 'Schreibrechte Datenbank',
    status: dataWritable ? 'ok' : 'error',
    detail: dbIsMemory
      ? 'In-Memory-Datenbank aktiv (nur für Tests).'
      : dataWritable
        ? 'Der Datenordner ist beschreibbar.'
        : 'Der Datenordner ist nicht beschreibbar. Bitte Schreibrechte für den Datenordner prüfen.',
  });

  const logsDir = path.join(config.appRoot, 'logs');
  const logsOk = fs.existsSync(logsDir) ? isWritableDir(logsDir) : isWritableDir(config.appRoot);
  checks.push({
    key: 'logs',
    label: 'Schreibrechte Logs',
    status: logsOk ? 'ok' : 'warn',
    detail: logsOk
      ? fs.existsSync(logsDir)
        ? 'Der Logordner ist beschreibbar.'
        : 'Der Projektordner ist beschreibbar; Logs laufen über Dienstprotokoll (systemd/journalctl) oder Konsole.'
      : 'Weder Logordner noch Projektordner sind beschreibbar. Bitte Rechte prüfen, damit Logs geschrieben werden können.',
  });

  const secretOk = config.sessionSecret && config.sessionSecret !== DEV_SESSION_SECRET && config.sessionSecret.length >= 32;
  checks.push({
    key: 'session',
    label: 'SESSION_SECRET',
    status: secretOk ? 'ok' : 'warn',
    detail: secretOk
      ? 'Ein eigenes Geheimnis mit ausreichender Länge ist gesetzt.'
      : 'Es ist noch kein eigenes SESSION_SECRET gesetzt. Für den Livebetrieb in der .env ein Geheimnis mit mindestens 32 Zeichen setzen.',
  });

  checks.push({
    key: 'env',
    label: 'NODE_ENV',
    status: config.isProd ? 'ok' : 'warn',
    detail: config.isProd
      ? 'Produktionsmodus aktiv.'
      : `Aktuell: ${config.nodeEnv}. Für den Livebetrieb NODE_ENV=production setzen.`,
  });

  checks.push({
    key: 'port',
    label: 'Port',
    status: 'ok',
    detail: `Die Anwendung ist auf Port ${config.port} konfiguriert.`,
  });

  const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const httpsOk = req.secure || forwardedProto === 'https';
  checks.push({
    key: 'https',
    label: 'HTTPS / Proxy',
    status: httpsOk ? 'ok' : 'warn',
    detail: httpsOk
      ? 'Die Verbindung läuft verschlüsselt über HTTPS.'
      : config.isProd && config.trustProxy === false
        ? 'Kein HTTPS erkannt und TRUST_PROXY ist nicht gesetzt. Bitte Reverse-Proxy mit TLS davor schalten und TRUST_PROXY=1 setzen.'
        : 'Kein HTTPS erkannt. Für den Livebetrieb einen Reverse-Proxy mit TLS (z. B. nginx) davor schalten und TRUST_PROXY=1 setzen. Lokal über http:// ist das in Ordnung.',
  });

  return {
    checks,
    hasErrors: checks.some((check) => check.status === 'error'),
  };
}

function testConnection(db, config, rawPath) {
  const candidate = (rawPath || '').trim();
  const current = !candidate || candidate === config.dbPath;
  if (current) {
    try {
      db.prepare('SELECT 1 AS ok').get();
      const version = data.getSetting(db, 'schema_version') || 'unbekannt';
      return {
        ok: true,
        current: true,
        path: config.dbPath,
        message: `Verbindung zur Datenbank erfolgreich. Schema-Version: ${version}.`,
      };
    } catch {
      return { ok: false, current: true, path: config.dbPath, message: 'Die Verbindung zur Datenbank ist fehlgeschlagen.' };
    }
  }
  if (candidate === ':memory:') {
    return { ok: false, current: false, path: candidate, message: 'Für den dauerhaften Betrieb bitte einen Dateipfad angeben.' };
  }
  if (!path.isAbsolute(candidate) || candidate.length > 300 || !/\.(db|sqlite|sqlite3)$/i.test(candidate)) {
    return {
      ok: false,
      current: false,
      path: candidate,
      message: 'Bitte einen absoluten Pfad mit der Endung .db, .sqlite oder .sqlite3 angeben.',
    };
  }
  try {
    fs.mkdirSync(path.dirname(candidate), { recursive: true });
    const alt = openDatabase(candidate);
    try {
      migrate(alt);
      alt.prepare('SELECT 1 AS ok').get();
    } finally {
      alt.close();
    }
    return {
      ok: true,
      current: false,
      path: candidate,
      message: 'Verbindung zum gewählten Pfad erfolgreich. Hinweis: Die laufende App nutzt weiterhin DATABASE_PATH aus der .env; für einen dauerhaften Wechsel dort eintragen und den Dienst neu starten.',
    };
  } catch {
    return {
      ok: false,
      current: false,
      path: candidate,
      message: 'Die Verbindung zum gewählten Pfad ist fehlgeschlagen. Bitte Pfad und Schreibrechte prüfen.',
    };
  }
}

function runMigrations(db, config, rawPath) {
  const candidate = (rawPath || '').trim();
  const current = !candidate || candidate === config.dbPath;
  if (current) {
    try {
      migrate(db);
      return {
        ok: true,
        current: true,
        message: `Migrationen ausgeführt. Die Datenbank ist auf Schema-Version ${data.getSetting(db, 'schema_version')}.`,
      };
    } catch {
      return { ok: false, current: true, message: 'Die Migrationen konnten nicht ausgeführt werden.' };
    }
  }
  const test = testConnection(db, config, candidate);
  if (!test.ok) return test;
  return {
    ok: true,
    current: false,
    message: 'Migrationen für den gewählten Pfad ausgeführt. Hinweis: Die laufende App nutzt weiterhin DATABASE_PATH aus der .env.',
  };
}

function teamRowsFromDb(db) {
  return data.listTeam(db).map((member) => ({
    id: String(member.id),
    name: member.name,
    role: member.role,
    area: member.area || '',
    avatar: '',
    hasAvatar: Boolean(member.avatar),
  }));
}

function serviceRowsFromDb(db) {
  return data.listServices(db).map((service) => ({
    id: String(service.id),
    name: service.name,
    url: service.url || '',
    sort_order: String(service.sort_order),
  }));
}

module.exports = function setupRoutes({ db, config, limiters }) {
  const router = express.Router();

  // Serverseitige Sperre: jede Setup-Route prüft das Flag in der Datenbank.
  router.use((req, res, next) => {
    if (data.getSetting(db, 'setup_complete') === '1') {
      return res.status(403).render('error', {
        pageTitle: 'Setup bereits abgeschlossen',
        code: 403,
        title: 'Setup bereits abgeschlossen',
        message: 'Die Installation ist bereits eingerichtet. Änderungen sind nur noch im Adminbereich unter „Einstellungen“ möglich.',
        bodyClass: 'error-page',
      });
    }
    res.locals.extraScript = '/js/setup.js';
    res.locals.setupSteps = STEPS;
    res.locals.bodyClass = 'setup-page';
    return next();
  });

  router.use((req, res, next) => {
    if (req.method === 'POST') return limiters.setup(req, res, next);
    return next();
  });

  function getDraft(req) {
    return (req.session && req.session.setupDraft) || {};
  }

  function saveDraft(req, draft) {
    req.session.setupDraft = draft;
  }

  function renderSetup(req, res, view, stepKey, locals = {}, status = 200) {
    return res.status(status).render(`setup/${view}`, {
      setupStep: stepKey,
      ...locals,
    });
  }

  function stepNumber(key) {
    const step = STEPS.find((item) => item.key === key);
    return step ? step.no : '01';
  }

  // ---------------------------------------------------------------------------
  // 01 Willkommen
  // ---------------------------------------------------------------------------
  router.get('/', (req, res) => {
    const draft = getDraft(req);
    const resumeStep = draft.lastStep && STEP_KEYS.has(draft.lastStep) && draft.lastStep !== 'willkommen'
      ? draft.lastStep
      : '';
    const resumeTitle = resumeStep ? STEPS.find((step) => step.key === resumeStep).title : '';
    return renderSetup(req, res, 'welcome', 'willkommen', {
      resumeStep,
      resumeTitle,
      hasProgress: Boolean(draft.adminCreated || draft.website || draft.inhalte),
    });
  });

  router.post('/willkommen', (req, res) => {
    const draft = getDraft(req);
    draft.lastStep = 'system';
    saveDraft(req, draft);
    return res.redirect('/setup/system');
  });

  // ---------------------------------------------------------------------------
  // 02 Systemprüfung
  // ---------------------------------------------------------------------------
  router.get('/system', (req, res) => {
    const result = systemChecks(config, req);
    return renderSetup(req, res, 'system', 'system', {
      checks: result.checks,
      hasErrors: result.hasErrors,
      stepNo: stepNumber('system'),
    });
  });

  router.post('/system', (req, res) => {
    const result = systemChecks(config, req);
    if (result.hasErrors) {
      return renderSetup(req, res, 'system', 'system', {
        checks: result.checks,
        hasErrors: true,
        stepNo: stepNumber('system'),
        formError: 'Bitte behebe zuerst die rot markierten Punkte, bevor du fortfährst.',
      }, 422);
    }
    const draft = getDraft(req);
    draft.lastStep = 'database';
    saveDraft(req, draft);
    return res.redirect('/setup/datenbank');
  });

  // ---------------------------------------------------------------------------
  // 03 Datenbank
  // ---------------------------------------------------------------------------
  function databaseLocals(req, extra = {}) {
    const draft = getDraft(req);
    return {
      stepNo: stepNumber('database'),
      dbPath: config.dbPath,
      schemaVersion: data.getSetting(db, 'schema_version') || '–',
      draft,
      ...extra,
    };
  }

  router.get('/datenbank', (req, res) => {
    const connection = testConnection(db, config, '');
    return renderSetup(req, res, 'database', 'database', databaseLocals(req, { connection }));
  });

  router.post('/datenbank', (req, res) => {
    const action = bodyText(req.body, 'action');
    const candidatePath = bodyText(req.body, 'database_path');
    const draft = getDraft(req);

    if (action === 'test') {
      const result = testConnection(db, config, candidatePath);
      if (result.ok) draft.dbTested = true;
      saveDraft(req, draft);
      return renderSetup(req, res, 'database', 'database', databaseLocals(req, {
        connection: result,
        formPath: candidatePath,
      }), result.ok ? 200 : 422);
    }

    if (action === 'migrate') {
      const result = runMigrations(db, config, candidatePath);
      if (result.ok) draft.migrated = true;
      draft.lastStep = 'database';
      saveDraft(req, draft);
      return renderSetup(req, res, 'database', 'database', databaseLocals(req, {
        migration: result,
        connection: testConnection(db, config, ''),
        formPath: candidatePath,
      }), result.ok ? 200 : 422);
    }

    // Weiter
    draft.lastStep = 'admin';
    saveDraft(req, draft);
    return res.redirect('/setup/admin');
  });

  // ---------------------------------------------------------------------------
  // 04 Admin-Konto
  // ---------------------------------------------------------------------------
  function adminLocals(req, extra = {}) {
    const draft = getDraft(req);
    return {
      stepNo: stepNumber('admin'),
      values: extra.values || { name: draft.adminName || '', email: draft.adminEmail || '' },
      errors: extra.errors || {},
      ...extra.rest,
    };
  }

  router.get('/admin', (req, res) => {
    const draft = getDraft(req);
    if (draft.adminCreated) {
      return res.redirect('/setup/website');
    }
    return renderSetup(req, res, 'admin', 'admin', {
      stepNo: stepNumber('admin'),
      values: { name: draft.adminName || '', email: draft.adminEmail || '' },
      errors: {},
    });
  });

  router.post('/admin', async (req, res, next) => {
    try {
      const name = bodyText(req.body, 'name');
      const email = normalizeEmail(bodyText(req.body, 'email'));
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const passwordConfirm = typeof req.body.password_confirm === 'string' ? req.body.password_confirm : '';
      const errors = {};

      const nameError = validateName(name, { min: 2, max: 60, label: 'Name' });
      if (nameError) errors.name = nameError;
      if (!email) errors.email = 'Bitte gib eine E-Mail-Adresse ein.';
      else if (!isEmail(email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
      else {
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (existing) errors.email = 'Diese E-Mail-Adresse wird bereits verwendet. Bitte wähle eine andere.';
      }

      const passwordError = validatePassword(password);
      if (passwordError) errors.password = passwordError;
      else if (password === DEV_ADMIN_PASSWORD || password === 'NitroNode-Admin-2026!') {
        errors.password = 'Das bekannte Entwicklungs-Passwort ist nicht erlaubt. Bitte wähle ein eigenes, starkes Passwort.';
      }
      if (!passwordConfirm) errors.password_confirm = 'Bitte wiederhole dein Passwort.';
      else if (password !== passwordConfirm) errors.password_confirm = 'Die Passwörter stimmen nicht überein.';

      if (Object.keys(errors).length) {
        return renderSetup(req, res, 'admin', 'admin', {
          stepNo: stepNumber('admin'),
          values: { name, email },
          errors,
        }, 422);
      }

      const now = nowIso();
      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      const existingDraftAdmin = getDraft(req).adminUserId
        ? db.prepare('SELECT id FROM users WHERE id = ?').get(getDraft(req).adminUserId)
        : null;
      if (existingDraftAdmin) {
        db.prepare('DELETE FROM users WHERE id = ?').run(existingDraftAdmin.id);
      }
      const result = db
        .prepare(
          `INSERT INTO users (name, email, password_hash, role, is_blocked, email_verified_at, created_at, updated_at)
           VALUES (?, ?, ?, 'admin', 0, ?, ?, ?)`
        )
        .run(name, email, passwordHash, now, now, now);
      data.writeAudit(
        db,
        null,
        'setup.admin.create',
        'user',
        result.lastInsertRowid,
        `Admin-Konto ${email} im Setup angelegt`
      );

      const draft = getDraft(req);
      draft.adminUserId = Number(result.lastInsertRowid);
      draft.adminName = name;
      draft.adminEmail = email;
      draft.adminCreated = true;
      draft.lastStep = 'website';
      saveDraft(req, draft);
      return res.redirect('/setup/website');
    } catch (error) {
      return next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // 05 Website
  // ---------------------------------------------------------------------------
  function defaultWebsiteValues(db) {
    const settings = data.readSettings(db);
    return {
      ...siteSettings.readSiteValues(db, data).website,
      featherpanel_url: settings.featherpanel_url || '',
      featherpanel_api_key: settings.featherpanel_api_key || '',
    };
  }

  function websiteLocals(req, extra = {}) {
    const draft = getDraft(req);
    return {
      stepNo: stepNumber('website'),
      values: extra.values || draft.website || defaultWebsiteValues(db),
      errors: extra.errors || {},
    };
  }

  function requireAdminStep(req, res) {
    const draft = getDraft(req);
    if (!draft.adminCreated || !draft.adminUserId) {
      res.redirect('/setup/admin');
      return false;
    }
    const admin = db.prepare('SELECT id FROM users WHERE id = ?').get(draft.adminUserId);
    if (!admin) {
      res.redirect('/setup/admin');
      return false;
    }
    return true;
  }

  router.get('/website', (req, res) => {
    if (!requireAdminStep(req, res)) return undefined;
    return renderSetup(req, res, 'website', 'website', websiteLocals(req));
  });

  router.post('/website', (req, res) => {
    if (!requireAdminStep(req, res)) return undefined;
    const current = getDraft(req).website || defaultWebsiteValues(db);
    const websiteResult = siteSettings.validateWebsite(req.body, current);
    const panelResult = featherpanel.validateSettings(req.body, {
      url: current.featherpanel_url || '',
      apiKey: current.featherpanel_api_key || '',
    });
    const values = {
      ...websiteResult.values,
      featherpanel_url: panelResult.values.url,
      featherpanel_api_key: panelResult.values.apiKey,
    };
    const errors = { ...websiteResult.errors, ...panelResult.errors };
    if (Object.keys(errors).length) {
      return renderSetup(req, res, 'website', 'website', websiteLocals(req, { values, errors }), 422);
    }
    const draft = getDraft(req);
    draft.website = values;
    draft.lastStep = 'inhalte';
    saveDraft(req, draft);
    return res.redirect('/setup/inhalte');
  });

  // ---------------------------------------------------------------------------
  // 06 Inhalte
  // ---------------------------------------------------------------------------
  function defaultContentValues(db) {
    const current = siteSettings.readSiteValues(db, data).content;
    return {
      ...current,
      team: current.team.map((member) => ({
        id: String(member.id),
        name: member.name,
        role: member.role,
        area: member.area || '',
        avatar: '',
        hasAvatar: Boolean(member.avatar),
      })),
      services: current.services.map((service) => ({
        id: String(service.id),
        name: service.name,
        url: service.url || '',
        sort_order: String(service.sort_order),
      })),
    };
  }

  function contentLocals(req, extra = {}) {
    const draft = getDraft(req);
    return {
      stepNo: stepNumber('inhalte'),
      values: extra.values || draft.inhalte || defaultContentValues(db),
      errors: extra.errors || {},
    };
  }

  router.get('/inhalte', (req, res) => {
    if (!requireAdminStep(req, res)) return undefined;
    if (!getDraft(req).website) return res.redirect('/setup/website');
    return renderSetup(req, res, 'inhalte', 'inhalte', contentLocals(req));
  });

  router.post('/inhalte', (req, res) => {
    if (!requireAdminStep(req, res)) return undefined;
    const { values, errors } = siteSettings.validateContent(req.body);
    if (Object.keys(errors).length) {
      // hasAvatar erhalten, damit die Vorschau nur echte Avatare als Bild lädt.
      const currentTeam = siteSettings.readSiteValues(db, data).content.team;
      values.team = (values.team || []).map((member) => {
        const current = currentTeam.find((entry) => String(entry.id) === String(member.id));
        return {
          ...member,
          hasAvatar: Boolean(member.avatar && member.avatar !== 'keep') || Boolean(current && current.avatar),
        };
      });
      return renderSetup(req, res, 'inhalte', 'inhalte', contentLocals(req, { values, errors }), 422);
    }
    const draft = getDraft(req);
    draft.inhalte = values;
    draft.lastStep = 'abschluss';
    saveDraft(req, draft);
    return res.redirect('/setup/abschluss');
  });

  // ---------------------------------------------------------------------------
  // 07 Abschluss
  // ---------------------------------------------------------------------------
  function summaryLocals(req) {
    const draft = getDraft(req);
    const website = draft.website || defaultWebsiteValues(db);
    const inhalte = draft.inhalte || defaultContentValues(db);
    return {
      stepNo: stepNumber('abschluss'),
      website,
      inhalte,
      adminEmail: draft.adminEmail,
      adminName: draft.adminName,
      featherpanelConfigured: featherpanel.isConfigured(website),
      teamCount: (inhalte.team || []).length,
      serviceCount: (inhalte.services || []).length,
      colors: siteSettings.COLOR_KEYS.map((key) => ({
        key,
        label: {
          color_bg: 'Hintergrund',
          color_panel: 'Flächen',
          color_blue: 'Primärfarbe',
          color_cyan: 'Akzentfarbe',
          color_white: 'Text',
          color_muted: 'Gedämpfter Text',
        }[key],
        value: website[key],
      })),
    };
  }

  router.get('/abschluss', (req, res) => {
    if (!requireAdminStep(req, res)) return undefined;
    const draft = getDraft(req);
    if (!draft.website) return res.redirect('/setup/website');
    if (!draft.inhalte) return res.redirect('/setup/inhalte');
    return renderSetup(req, res, 'summary', 'abschluss', summaryLocals(req));
  });

  router.post('/abschluss', (req, res) => {
    if (!requireAdminStep(req, res)) return undefined;
    const draft = getDraft(req);
    if (!draft.website || !draft.inhalte) return res.redirect('/setup/abschluss');

    const website = draft.website;
    const inhalte = draft.inhalte;

    const finish = db.transaction(() => {
      migrate(db);
      siteSettings.applyWebsiteSettings(db, website);
      siteSettings.applyContentSettings(db, inhalte);
      data.setSetting(db, 'featherpanel_url', website.featherpanel_url || '');
      data.setSetting(db, 'featherpanel_api_key', website.featherpanel_api_key || '');
      data.setSetting(db, 'support_email', website.site_contact_email);
      data.setSetting(db, 'setup_complete', '1');
      data.writeAudit(
        db,
        null,
        'setup.complete',
        'settings',
        null,
        `Setup abgeschlossen für „${website.site_name}“ (Admin: ${draft.adminEmail})`
      );
    });
    finish();

    const summary = {
      siteName: website.site_name,
      adminEmail: draft.adminEmail,
      adminUrl: '/admin',
      loginUrl: '/login',
    };
    delete req.session.setupDraft;
    setFlash(req, 'success', 'Setup abgeschlossen. Die Seite ist jetzt eingerichtet.');
    res.locals.setupComplete = true;
    res.locals.isDemo = false;
    return res.render('setup/done', {
      pageTitle: 'Setup abgeschlossen',
      bodyClass: 'setup-page',
      setupStep: 'abschluss',
      setupSteps: STEPS,
      summary,
      schemaVersion: data.getSetting(db, 'schema_version'),
    });
  });

  return router;
};
