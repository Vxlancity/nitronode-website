'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { site } = require('../content');
const { nowIso, safeLocalPath } = require('../helpers');
const data = require('../data');
const featherpanel = require('../featherpanel');
const {
  validateLogin,
  validateRegistration,
} = require('../validation');
const {
  newCsrfToken,
  setFlash,
} = require('../middleware');

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

module.exports = function authRoutes({ db, config, limiters }) {
  const router = express.Router();
  const dummyHash = bcrypt.hashSync('nitronode-dummy-password-for-timing', config.bcryptRounds);

  function homeFor(user) {
    return user.role === 'user' ? '/konto' : '/admin';
  }

  function renderLogin(req, res, { values = { email: '' }, errors = {}, formError = '', status = 200, next = '' } = {}) {
    return res.status(status).render('login', {
      pageTitle: 'Anmelden | NitroNode',
      metaDescription: 'Melde dich bei deinem NitroNode-Konto an.',
      bodyClass: 'auth-page',
      activeNav: '',
      values,
      errors,
      formError,
      next: safeLocalPath(next, ''),
      supportEmail: res.locals.siteSettings.support_email,
    });
  }

  function renderRegister(req, res, { values = { name: '', email: '' }, errors = {}, formError = '', status = 200 } = {}) {
    const registrationOpen = data.getSetting(db, 'registration_open') === '1';
    return res.status(status).render('register', {
      pageTitle: 'Konto erstellen | NitroNode',
      metaDescription: 'Erstelle dein NitroNode-Konto.',
      bodyClass: 'auth-page',
      activeNav: '',
      values,
      errors,
      formError,
      registrationOpen,
      supportEmail: res.locals.siteSettings.support_email,
    });
  }

  // Beim statischen Export für GitHub Pages gibt es kein Backend.
  // Statt eines kaputten Formulars erklären wir, wo Anmeldung und Konto laufen.
  function renderStaticExportNotice(res) {
    return res.render('static-login', {
      pageTitle: 'Anmeldung & Konto | NitroNode',
      metaDescription: 'Anmeldung und Nutzerkonto bei NitroNode – diese Bereiche laufen auf dem NitroNode-Server.',
      bodyClass: 'static-login-page',
      activeNav: '',
    });
  }

  router.get('/login', (req, res) => {
    if (config.staticExport) return renderStaticExportNotice(res);
    const next = safeLocalPath(req.query.next, '');
    if (req.user) return res.redirect(next || homeFor(req.user));
    return renderLogin(req, res, { next });
  });

  router.post('/login', limiters.login, async (req, res) => {
    const next = safeLocalPath(req.body.next, '');
    const { values, password, errors } = validateLogin(req.body);

    if (Object.keys(errors).length) {
      return renderLogin(req, res, { values, errors, next, status: 422 });
    }
    if (password.length > 256) {
      return renderLogin(req, res, {
        values,
        formError: 'E-Mail-Adresse oder Passwort ist nicht korrekt.',
        next,
        status: 401,
      });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(values.email);

    if (user && user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      return renderLogin(req, res, {
        values,
        formError: 'Zu viele Fehlversuche. Bitte warte 15 Minuten und versuche es dann erneut.',
        next,
        status: 429,
      });
    }

    const passwordOk = user
      ? await bcrypt.compare(password, user.password_hash)
      : await bcrypt.compare(password, dummyHash);

    if (!user || !passwordOk) {
      if (user) {
        const attempts = user.failed_login_attempts + 1;
        const shouldLock = attempts >= 10;
        const lockedUntil = shouldLock ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        db.prepare(
          `UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?`
        ).run(shouldLock ? 0 : attempts, lockedUntil, nowIso(), user.id);
      }
      return renderLogin(req, res, {
        values,
        formError: 'E-Mail-Adresse oder Passwort ist nicht korrekt.',
        next,
        status: 401,
      });
    }

    if (user.is_blocked) {
      return renderLogin(req, res, {
        values,
        formError: `Dieses Konto ist gesperrt. Bitte wende dich an ${res.locals.siteSettings.support_email}.`,
        next,
        status: 403,
      });
    }

    const loginTime = nowIso();
    db.prepare(
      `UPDATE users
       SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(loginTime, loginTime, user.id);

    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.csrfToken = newCsrfToken();
    setFlash(req, 'success', `Willkommen zurück, ${user.name}.`);
    await saveSession(req);

    data.writeAudit(db, { id: user.id, name: user.name }, 'auth.login', 'user', user.id, 'Erfolgreiche Anmeldung');
    return res.redirect(next || homeFor(user));
  });

  router.get('/register', (req, res) => {
    if (config.staticExport) return renderStaticExportNotice(res);
    if (req.user) return res.redirect(homeFor(req.user));
    return renderRegister(req, res);
  });

  router.post('/register', limiters.register, async (req, res) => {
    if (data.getSetting(db, 'registration_open') !== '1') {
      return renderRegister(req, res, {
        formError: 'Die Registrierung ist derzeit geschlossen.',
        status: 403,
      });
    }

    // Spam-Falle
    if (typeof req.body.website === 'string' && req.body.website.trim() !== '') {
      return res.redirect('/register');
    }

    const { values, password, errors } = validateRegistration(req.body);
    if (Object.keys(errors).length) {
      return renderRegister(req, res, { values, errors, status: 422 });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(values.email);
    if (existing) {
      errors.email = 'Für diese E-Mail-Adresse existiert bereits ein Konto.';
      return renderRegister(req, res, { values, errors, status: 409 });
    }

    const panel = featherpanel.configFromSettings(data.readSettings(db));
    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    const now = nowIso();
    let userId;

    try {
      const result = db
        .prepare(
          `INSERT INTO users (name, email, password_hash, role, is_blocked, created_at, updated_at)
           VALUES (?, ?, ?, 'user', 0, ?, ?)`
        )
        .run(values.name, values.email, passwordHash, now, now);
      userId = Number(result.lastInsertRowid);
    } catch (error) {
      if (error && typeof error.code === 'string' && error.code.startsWith('SQLITE_CONSTRAINT')) {
        errors.email = 'Für diese E-Mail-Adresse existiert bereits ein Konto.';
        return renderRegister(req, res, { values, errors, status: 409 });
      }
      throw error;
    }

    // FeatherPanel-Anbindung: Konto im Panel mit zufälligem Passwort anlegen.
    // Schlägt das fehl, wird das eben angelegte lokale Konto wieder entfernt,
    // damit kein halber Account zurückbleibt.
    let panelAccount = null;
    if (panel.configured) {
      const panelPassword = featherpanel.generateRandomPassword();
      const panelUsername = featherpanel.generateUsername(values.name, values.email);
      const { firstName, lastName } = featherpanel.splitName(values.name);
      const panelResult = await featherpanel.createPanelUser(panel, {
        username: panelUsername,
        email: values.email,
        firstName,
        lastName,
        password: panelPassword,
      });

      if (!panelResult.ok) {
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        return renderRegister(req, res, {
          values,
          formError: featherpanel.userMessage(panelResult),
          status: 502,
        });
      }

      try {
        db.prepare(
          `UPDATE users
           SET panel_username = ?, panel_user_id = ?, panel_user_uuid = ?, panel_created_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(panelUsername, panelResult.userId || '', panelResult.uuid || '', now, now, userId);
      } catch (error) {
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        await featherpanel.deletePanelUser(panel, panelResult.uuid);
        return renderRegister(req, res, {
          values,
          formError: featherpanel.userMessage({ code: 'panel_error' }),
          status: 502,
        });
      }

      panelAccount = { username: panelUsername, password: panelPassword, url: panel.url };
    }

    await regenerateSession(req);
    req.session.userId = userId;
    req.session.csrfToken = newCsrfToken();
    if (panelAccount) req.session.featherpanelSecret = panelAccount;
    setFlash(
      req,
      'success',
      panelAccount
        ? 'Dein Konto wurde erstellt. Bitte speichere jetzt dein FeatherPanel-Passwort – es wird nur einmal angezeigt.'
        : 'Dein Konto wurde erstellt. Willkommen bei NitroNode.'
    );
    await saveSession(req);

    data.writeAudit(
      db,
      { id: userId, name: values.name },
      'auth.register',
      'user',
      userId,
      panelAccount
        ? `Konto für ${values.email} erstellt; FeatherPanel-Konto ${panelAccount.username} angelegt`
        : `Konto für ${values.email} erstellt`
    );
    return res.redirect('/konto');
  });

  router.post('/logout', (req, res, next) => {
    if (!req.session) return res.redirect('/');
    return req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie(config.cookieName, {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        path: '/',
      });
      return res.redirect('/');
    });
  });

  return router;
};

module.exports.regenerateSession = regenerateSession;
module.exports.saveSession = saveSession;
