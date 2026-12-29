'use strict';

const crypto = require('node:crypto');
const { normalizeIp } = require('./helpers');

function timingSafeEqualText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function newCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

function setFlash(req, type, message) {
  if (!req.session) return;
  req.session.flash = { type, message };
}

// Legt pro Session ein CSRF-Token an und stellt es den Views bereit.
function attachCsrf(req, res, next) {
  if (req.session && !req.session.csrfToken) {
    req.session.csrfToken = newCsrfToken();
  }
  res.locals.csrfToken = req.session ? req.session.csrfToken : '';
  next();
}

// Prüft alle schreibenden Anfragen (Synchronizer-Token-Verfahren).
function verifyCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const supplied = (req.body && typeof req.body._csrf === 'string' && req.body._csrf)
    || req.get('x-csrf-token')
    || '';
  const expected = req.session && req.session.csrfToken ? req.session.csrfToken : '';
  if (!expected || !supplied || !timingSafeEqualText(supplied, expected)) {
    if (req.path.startsWith('/api') || req.is('application/json')) {
      return res.status(403).json({ error: 'Ungültige oder fehlende CSRF-Prüfung.' });
    }
    return res.status(403).render('error', {
      pageTitle: 'Anfrage abgelehnt',
      code: 403,
      title: 'Anfrage abgelehnt',
      message: 'Die Anfrage konnte nicht sicher zugeordnet werden. Bitte lade die Seite neu und versuche es erneut.',
      bodyClass: 'error-page',
    });
  }
  return next();
}

function loadUser(db, config) {
  return (req, res, next) => {
    res.locals.currentUser = null;
    res.locals.currentPath = req.path;
    if (!req.session || !req.session.userId) return next();

    const user = db
      .prepare(
        'SELECT id, name, email, role, is_blocked, created_at, last_login_at, panel_username, panel_created_at FROM users WHERE id = ?'
      )
      .get(req.session.userId);

    if (!user || user.is_blocked) {
      return req.session.destroy(() => {
        res.clearCookie(config.cookieName, {
          httpOnly: true,
          sameSite: 'lax',
          secure: config.cookieSecure,
          path: '/',
        });
        next();
      });
    }

    req.user = user;
    res.locals.currentUser = user;
    return next();
  };
}

function flashMiddleware(req, res, next) {
  res.locals.flash = null;
  if (req.session && req.session.flash) {
    res.locals.flash = req.session.flash;
    delete req.session.flash;
  }
  next();
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  }
  setFlash(req, 'error', 'Bitte melde dich an, um fortzufahren.');
  return res.redirect('/login');
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      if (req.method === 'GET') {
        return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
      }
      return res.redirect('/login');
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).render('error', {
        pageTitle: 'Kein Zugriff',
        code: 403,
        title: 'Kein Zugriff',
        message: 'Du hast keine Berechtigung für diesen Bereich.',
        bodyClass: 'error-page',
      });
    }
    return next();
  };
}

// Optionale zusätzliche Härtung: Adminbereich nur für bestimmte IP-Adressen.
// Ohne ADMIN_ALLOWED_IPS bleibt der Bereich für alle erreichbar, ist aber durch
// Anmeldung, Rolle und CSRF geschützt.
function adminIpGate(config) {
  const allowed = new Set(config.adminAllowedIps.map(normalizeIp));
  return (req, res, next) => {
    if (!allowed.size) return next();
    const ip = normalizeIp(req.ip);
    if (allowed.has(ip)) return next();
    return res.status(404).render('error', {
      pageTitle: 'Seite nicht gefunden',
      code: 404,
      title: 'Seite nicht gefunden',
      message: 'Die angeforderte Seite existiert nicht.',
      bodyClass: 'error-page',
    });
  };
}

module.exports = {
  newCsrfToken,
  setFlash,
  attachCsrf,
  verifyCsrf,
  loadUser,
  flashMiddleware,
  requireAuth,
  requireRole,
  adminIpGate,
};
