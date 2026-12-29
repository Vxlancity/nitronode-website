'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { nowIso, safeLocalPath } = require('../helpers');
const data = require('../data');
const featherpanel = require('../featherpanel');
const mailer = require('../mailer');
const emailVerification = require('../email-verification');
const {
  isEmail,
  normalizeEmail,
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

async function safeSend(mailService, mailConfig, message) {
  try {
    const result = await mailService.sendMail(mailConfig, message);
    if (result && typeof result === 'object') return result;
    return { ok: false, code: 'send_failed' };
  } catch {
    return { ok: false, code: 'send_failed' };
  }
}

module.exports = function authRoutes({ db, config, limiters, mail }) {
  const router = express.Router();
  const mailService = mail || mailer;
  const dummyHash = bcrypt.hashSync('nitronode-dummy-password-for-timing', config.bcryptRounds);
  const verifyLimiter = limiters && limiters.verify ? limiters.verify : (req, res, next) => next();

  function homeFor(user) {
    return user.role === 'user' ? '/konto' : '/admin';
  }

  function renderLogin(
    req,
    res,
    { values = { email: '' }, errors = {}, formError = '', status = 200, next = '', verifyLink = '' } = {}
  ) {
    return res.status(status).render('login', {
      pageTitle: 'Anmelden | NitroNode',
      metaDescription: 'Melde dich bei deinem NitroNode-Konto an.',
      bodyClass: 'auth-page',
      activeNav: '',
      values,
      errors,
      formError,
      verifyLink,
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
      emailVerificationEnabled: Boolean(res.locals.emailVerificationEnabled),
      mailConfigured: Boolean(res.locals.mailConfigured),
      supportEmail: res.locals.siteSettings.support_email,
    });
  }

  function renderVerifyEmail(req, res, { values = { email: '' }, errors = {}, formError = '', status = 200 } = {}) {
    return res.status(status).render('verify-email', {
      pageTitle: 'E-Mail bestätigen | NitroNode',
      metaDescription: 'Bestätige deine E-Mail-Adresse für dein NitroNode-Konto.',
      bodyClass: 'auth-page',
      activeNav: '',
      values,
      errors,
      formError,
      emailVerificationEnabled: Boolean(res.locals.emailVerificationEnabled),
      mailConfigured: Boolean(res.locals.mailConfigured),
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

    if (!user.email_verified_at) {
      const verificationEnabled = data.getSetting(db, 'email_verification') === '1';
      if (verificationEnabled) {
        return renderLogin(req, res, {
          values,
          next,
          status: 403,
          formError:
            'Deine E-Mail-Adresse ist noch nicht bestätigt. Bitte gib den 6-stelligen Code aus der Bestätigungsmail ein oder fordere einen neuen Code an.',
          verifyLink: `/register/bestaetigen?email=${encodeURIComponent(user.email)}`,
        });
      }
      // Die E-Mail-Bestätigung ist ausgeschaltet: vorhandenes Konto ohne Bestätigung freigeben.
      const verifiedAt = nowIso();
      db.prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?').run(
        verifiedAt,
        verifiedAt,
        user.id
      );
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

    const settings = data.readSettings(db);
    const panel = featherpanel.configFromSettings(settings);
    const verificationEnabled = settings.email_verification === '1';
    const mailConfig = mailService.configFromSettings(settings);

    // E-Mail-Bestätigung eingeschaltet, aber SMTP fehlt: kein Konto anlegen,
    // damit keine hängenden oder unbestätigten Konten entstehen.
    if (verificationEnabled && !mailConfig.configured) {
      return renderRegister(req, res, {
        values,
        formError:
          'Die E-Mail-Bestätigung ist eingeschaltet, aber der Mailversand ist nicht eingerichtet. Es wurde kein Konto angelegt. Bitte wende dich an den Support.',
        status: 503,
      });
    }

    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    const now = nowIso();
    let userId;

    try {
      const result = db
        .prepare(
          `INSERT INTO users (name, email, password_hash, role, is_blocked, email_verified_at, created_at, updated_at)
           VALUES (?, ?, ?, 'user', 0, ?, ?, ?)`
        )
        .run(values.name, values.email, passwordHash, verificationEnabled ? null : now, now, now);
      userId = Number(result.lastInsertRowid);
    } catch (error) {
      if (error && typeof error.code === 'string' && error.code.startsWith('SQLITE_CONSTRAINT')) {
        errors.email = 'Für diese E-Mail-Adresse existiert bereits ein Konto.';
        return renderRegister(req, res, { values, errors, status: 409 });
      }
      throw error;
    }

    if (verificationEnabled) {
      // Konto bleibt bis zur Code-Eingabe unbestätigt. FeatherPanel-Konto und
      // Sitzung entstehen erst nach erfolgreicher Bestätigung.
      const code = emailVerification.generateCode();
      const verificationMessage = mailService.buildVerificationMessage({
        to: values.email,
        name: values.name,
        code,
        siteName: settings.site_name || 'NitroNode',
        ttlMinutes: emailVerification.CODE_TTL_MINUTES,
      });
      const sendResult = await safeSend(mailService, mailConfig, verificationMessage);
      if (!sendResult.ok) {
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        return renderRegister(req, res, {
          values,
          formError:
            'Die Bestätigungsmail konnte nicht gesendet werden. Es wurde kein Konto angelegt. Bitte versuche es später erneut oder wende dich an den Support.',
          status: 502,
        });
      }
      try {
        emailVerification.storeVerification(db, {
          userId,
          email: values.email,
          code,
          secret: config.sessionSecret,
        });
      } catch {
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        return renderRegister(req, res, {
          values,
          formError:
            'Die Bestätigungsmail konnte nicht gesendet werden. Es wurde kein Konto angelegt. Bitte versuche es später erneut oder wende dich an den Support.',
          status: 502,
        });
      }
      setFlash(
        req,
        'success',
        `Wir haben dir einen 6-stelligen Bestätigungscode an ${values.email} gesendet. Der Code ist ${emailVerification.CODE_TTL_MINUTES} Minuten gültig.`
      );
      return res.redirect(`/register/bestaetigen?email=${encodeURIComponent(values.email)}`);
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

  router.get('/register/bestaetigen', (req, res) => {
    if (config.staticExport) return renderStaticExportNotice(res);
    if (req.user) return res.redirect(homeFor(req.user));
    const rawEmail = typeof req.query.email === 'string' ? normalizeEmail(req.query.email) : '';
    return renderVerifyEmail(req, res, { values: { email: isEmail(rawEmail) ? rawEmail : '' } });
  });

  router.post('/register/bestaetigen', verifyLimiter, async (req, res, next) => {
    try {
      const email = normalizeEmail(typeof req.body.email === 'string' ? req.body.email : '');
      const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
      const errors = {};
      if (!email) errors.email = 'Bitte gib deine E-Mail-Adresse ein.';
      else if (!isEmail(email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
      if (!/^\d{6}$/.test(code)) errors.code = 'Bitte gib den 6-stelligen Code aus der Bestätigungsmail ein.';
      if (Object.keys(errors).length) {
        return renderVerifyEmail(req, res, { values: { email }, errors, status: 422 });
      }

      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (!user) {
        return renderVerifyEmail(req, res, {
          values: { email },
          formError:
            'Der Bestätigungscode ist ungültig oder abgelaufen. Bitte prüfe deine Eingaben oder fordere einen neuen Code an.',
          status: 422,
        });
      }
      if (user.email_verified_at) {
        setFlash(req, 'success', 'Deine E-Mail-Adresse ist bereits bestätigt. Du kannst dich jetzt anmelden.');
        return res.redirect('/login');
      }

      const result = emailVerification.verifyCode(db, {
        userId: user.id,
        email,
        code,
        secret: config.sessionSecret,
      });
      if (!result.ok) {
        let formError = 'Der Bestätigungscode ist ungültig oder abgelaufen. Bitte fordere einen neuen Code an.';
        if (result.reason === 'expired') {
          formError =
            'Der Bestätigungscode ist abgelaufen. Bitte fordere einen neuen Code an und gib ihn dann ein.';
        } else if (result.reason === 'too_many') {
          formError = 'Zu viele Fehlversuche. Bitte fordere einen neuen Code an.';
        } else if (result.reason === 'wrong') {
          formError = `Der Bestätigungscode ist nicht korrekt. Noch ${result.remaining} Versuch${result.remaining === 1 ? '' : 'e'}.`;
        }
        return renderVerifyEmail(req, res, { values: { email }, formError, status: 422 });
      }

      const settings = data.readSettings(db);
      const panel = featherpanel.configFromSettings(settings);
      const now = nowIso();
      let panelAccount = null;

      if (panel.configured) {
        const panelPassword = featherpanel.generateRandomPassword();
        const panelUsername = featherpanel.generateUsername(user.name, user.email);
        const { firstName, lastName } = featherpanel.splitName(user.name);
        const panelResult = await featherpanel.createPanelUser(panel, {
          username: panelUsername,
          email: user.email,
          firstName,
          lastName,
          password: panelPassword,
        });

        if (!panelResult.ok) {
          // Kein halber Account: lokales, noch unbestätigtes Konto entfernen.
          db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
          return renderVerifyEmail(req, res, {
            values: { email },
            formError: featherpanel.userMessage(panelResult),
            status: 502,
          });
        }

        try {
          db.prepare(
            `UPDATE users
             SET email_verified_at = ?, panel_username = ?, panel_user_id = ?, panel_user_uuid = ?,
                 panel_created_at = ?, updated_at = ?
             WHERE id = ?`
          ).run(now, panelUsername, panelResult.userId || '', panelResult.uuid || '', now, now, user.id);
          emailVerification.clearVerifications(db, user.id);
        } catch {
          db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
          await featherpanel.deletePanelUser(panel, panelResult.uuid);
          return renderVerifyEmail(req, res, {
            values: { email },
            formError: featherpanel.userMessage({ code: 'panel_error' }),
            status: 502,
          });
        }
        panelAccount = { username: panelUsername, password: panelPassword, url: panel.url };
      } else {
        db.prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?').run(
          now,
          now,
          user.id
        );
        emailVerification.clearVerifications(db, user.id);
      }

      await regenerateSession(req);
      req.session.userId = user.id;
      req.session.csrfToken = newCsrfToken();
      if (panelAccount) req.session.featherpanelSecret = panelAccount;
      setFlash(
        req,
        'success',
        panelAccount
          ? 'Dein Konto wurde erstellt und deine E-Mail-Adresse bestätigt. Bitte speichere jetzt dein FeatherPanel-Passwort – es wird nur einmal angezeigt.'
          : 'Dein Konto wurde erstellt und deine E-Mail-Adresse bestätigt. Willkommen bei NitroNode.'
      );
      await saveSession(req);

      data.writeAudit(
        db,
        { id: user.id, name: user.name },
        'auth.register',
        'user',
        user.id,
        panelAccount
          ? `Konto für ${user.email} erstellt (E-Mail-Adresse bestätigt); FeatherPanel-Konto ${panelAccount.username} angelegt`
          : `Konto für ${user.email} erstellt (E-Mail-Adresse bestätigt)`
      );
      return res.redirect('/konto');
    } catch (error) {
      return next(error);
    }
  });

  router.post('/register/bestaetigen/neu', verifyLimiter, async (req, res, next) => {
    try {
      const email = normalizeEmail(typeof req.body.email === 'string' ? req.body.email : '');
      if (!isEmail(email)) {
        return renderVerifyEmail(req, res, {
          values: { email },
          errors: { email: 'Bitte gib eine gültige E-Mail-Adresse ein.' },
          status: 422,
        });
      }
      const verifyUrl = `/register/bestaetigen?email=${encodeURIComponent(email)}`;
      const settings = data.readSettings(db);
      if (settings.email_verification !== '1') {
        setFlash(req, 'error', 'Die E-Mail-Bestätigung ist derzeit ausgeschaltet.');
        return res.redirect(verifyUrl);
      }
      const mailConfig = mailService.configFromSettings(settings);
      if (!mailConfig.configured) {
        setFlash(
          req,
          'error',
          'Der Mailversand ist nicht eingerichtet. Bitte wende dich an den Support.'
        );
        return res.redirect(verifyUrl);
      }
      const genericSuccess =
        'Falls für diese Adresse ein unbestätigtes Konto existiert, wurde ein neuer Bestätigungscode gesendet.';
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (!user || user.email_verified_at) {
        setFlash(req, 'success', genericSuccess);
        return res.redirect(verifyUrl);
      }

      const code = emailVerification.generateCode();
      const message = mailService.buildVerificationMessage({
        to: email,
        name: user.name,
        code,
        siteName: settings.site_name || 'NitroNode',
        ttlMinutes: emailVerification.CODE_TTL_MINUTES,
      });
      const sendResult = await safeSend(mailService, mailConfig, message);
      if (!sendResult.ok) {
        setFlash(
          req,
          'error',
          'Die Bestätigungsmail konnte nicht gesendet werden. Bitte versuche es später erneut oder wende dich an den Support.'
        );
        return res.redirect(verifyUrl);
      }
      emailVerification.storeVerification(db, {
        userId: user.id,
        email,
        code,
        secret: config.sessionSecret,
      });
      setFlash(req, 'success', genericSuccess);
      return res.redirect(verifyUrl);
    } catch (error) {
      return next(error);
    }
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
