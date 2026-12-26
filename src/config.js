'use strict';

const path = require('node:path');

const DEV_ADMIN_PASSWORD = 'NitroNode-Admin-2026!';
const DEV_SESSION_SECRET = 'nitronode-lokales-entwicklungs-geheimnis-nicht-fuer-produktion-nutzen';

function parseTrustProxy(raw) {
  if (raw === undefined || raw === '' || raw === 'false' || raw === '0') return false;
  if (raw === 'true') return 1;
  if (/^\d+$/.test(raw)) return Number.parseInt(raw, 10);
  return raw;
}

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const port = Number.parseInt(env.PORT || '3000', 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT muss eine gültige Portnummer sein.');
  }

  const sessionSecret = (env.SESSION_SECRET || '').trim();
  if (isProd && sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET fehlt oder ist zu kurz (mindestens 32 Zeichen in Produktion).');
  }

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
    host: env.HOST || '0.0.0.0',
    port,
    dbPath: env.DATABASE_PATH || path.join(process.cwd(), 'data', 'nitronode.db'),
    sessionSecret: sessionSecret || DEV_SESSION_SECRET,
    cookieName: 'nitronode.sid',
    cookieSecure,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    sessionMaxAgeMs: 7 * 24 * 60 * 60 * 1000,
    bcryptRounds: rounds,
    adminEmail: (env.ADMIN_EMAIL || 'admin@nitronode.de').trim().toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD || '',
    allowDevAdminDefaults: !isProd,
    devAdminPassword: DEV_ADMIN_PASSWORD,
    adminAllowedIps,
    disableRateLimit: nodeEnv === 'test',
  };
}

module.exports = { loadConfig, DEV_ADMIN_PASSWORD };
