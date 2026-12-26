'use strict';

const path = require('node:path');
const pkg = require('../package.json');

const DEV_ADMIN_PASSWORD = 'NitroNode-Admin-2026!';
const DEV_SESSION_SECRET = 'nitronode-lokales-entwicklungs-geheimnis-nicht-fuer-produktion-nutzen';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function parseTrustProxy(raw) {
  if (raw === undefined || raw === '' || raw === 'false' || raw === '0') return false;
  if (raw === 'true') return 1;
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return raw;
}

function isTruthyFlag(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value === undefined ? '' : value).trim().toLowerCase());
}

function validateProductionSessionSecret(secret) {
  if (secret.length < 32) {
    throw new Error('SESSION_SECRET fehlt oder ist zu kurz (mindestens 32 Zeichen in Produktion).');
  }
  if (secret === DEV_SESSION_SECRET) {
    throw new Error(
      'SESSION_SECRET ist der bekannte Entwicklungswert und in Produktion nicht erlaubt. Bitte mit "openssl rand -hex 48" einen neuen Wert erzeugen.'
    );
  }
  if (new Set(secret).size < 10) {
    throw new Error(
      'SESSION_SECRET ist zu schwach (zu wenige verschiedene Zeichen). Bitte mit "openssl rand -hex 48" einen zufälligen Wert erzeugen.'
    );
  }
}

function validateProductionAdminPassword(password) {
  if (!password) return;
  if (password === DEV_ADMIN_PASSWORD) {
    throw new Error(
      'ADMIN_PASSWORD ist das bekannte Entwicklungs-Passwort und in Produktion nicht erlaubt. Bitte ein eigenes, starkes Passwort setzen.'
    );
  }
  if (password.length < 10 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD muss in Produktion mindestens 10 und höchstens 72 Byte lang sein.');
  }
}

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const port = Number.parseInt(env.PORT || '3000', 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT muss eine gültige Portnummer sein.');
  }

  const sessionSecret = (env.SESSION_SECRET || '').trim();
  if (isProd) validateProductionSessionSecret(sessionSecret);

  const adminEmail = (env.ADMIN_EMAIL || 'admin@nitronode.de').trim().toLowerCase();
  if (isProd && !EMAIL_PATTERN.test(adminEmail)) {
    throw new Error('ADMIN_EMAIL muss in Produktion eine gültige E-Mail-Adresse sein.');
  }

  const adminPassword = env.ADMIN_PASSWORD || '';
  if (isProd) validateProductionAdminPassword(adminPassword);

  const rounds = Number.parseInt(env.BCRYPT_ROUNDS || '12', 10);
  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 15) {
    throw new Error('BCRYPT_ROUNDS muss zwischen 4 und 15 liegen.');
  }

  const cookieSecure = env.COOKIE_SECURE === undefined
    ? isProd
    : env.COOKIE_SECURE === 'true' || env.COOKIE_SECURE === '1';

  const adminAllowedIps = (env.ADMIN_ALLOWED_IPS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    isProd,
    appVersion: pkg.version,
    host: env.HOST || '0.0.0.0',
    port,
    dbPath: env.DATABASE_PATH || path.join(process.cwd(), 'data', 'nitronode.db'),
    sessionSecret: sessionSecret || DEV_SESSION_SECRET,
    cookieName: 'nitronode.sid',
    cookieSecure,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    sessionMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
    bcryptRounds: rounds,
    adminEmail,
    adminPassword,
    allowDevAdminDefaults: !isProd,
    devAdminPassword: DEV_ADMIN_PASSWORD,
    adminAllowedIps,
    disableRateLimit: nodeEnv === 'test',
    // Update-Quelle und Verifikation (Adminbereich „Updates“)
    appRoot: path.resolve(env.UPDATE_APP_ROOT || path.join(__dirname, '..')),
    updateSource: (env.UPDATE_SOURCE || 'https://github.com/Vxlancity/nitronode-website').trim(),
    updateApiBase: (env.UPDATE_API_BASE || '').trim(),
    updateSigningPublicKey: (env.UPDATE_SIGNING_PUBLIC_KEY || '').trim(),
    updateAllowUnverified: isTruthyFlag(env.UPDATE_ALLOW_UNVERIFIED),
    updateSkipInstall: isTruthyFlag(env.UPDATE_SKIP_INSTALL),
    updateCheckTtlMs: 10 * 60 * 1000,
  };
}

module.exports = { loadConfig, DEV_ADMIN_PASSWORD, DEV_SESSION_SECRET };
