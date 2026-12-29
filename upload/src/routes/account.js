'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { nowIso } = require('../helpers');
const data = require('../data');
const { validatePasswordChange } = require('../validation');
const { requireAuth, newCsrfToken, setFlash } = require('../middleware');
const { regenerateSession, saveSession } = require('./auth');

module.exports = function accountRoutes({ db, config, limiters }) {
  const router = express.Router();
  const passwordLimiter = limiters && limiters.account ? limiters.account : (req, res, next) => next();

  function activeSessionCount(userId) {
    return db
      .prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id = ? AND expires > ?')
      .get(userId, Date.now()).count;
  }

  function renderAccount(req, res, { passwordErrors = {}, formError = '', status = 200, panelSecret = null } = {}) {
    const settings = data.readSettings(db);
    return res.status(status).render('konto', {
      pageTitle: 'Mein Konto | NitroNode',
      metaDescription: 'Dein NitroNode-Konto.',
      bodyClass: 'account-page',
      activeNav: 'account',
      passwordErrors,
      formError,
      activeSessions: activeSessionCount(req.user.id),
      panelSecret,
      featherpanelConfigured: res.locals.featherpanelConfigured,
      supportEmail: settings.site_contact_email || settings.support_email || '',
    });
  }

  router.get('/konto', requireAuth, (req, res) => {
    // Einmal-Passwort genau einmal ausliefern und danach aus der Sitzung löschen.
    let panelSecret = null;
    if (req.session && req.session.featherpanelSecret) {
      panelSecret = req.session.featherpanelSecret;
      delete req.session.featherpanelSecret;
    }
    return renderAccount(req, res, { panelSecret });
  });

  router.post('/konto/password', passwordLimiter, requireAuth, async (req, res) => {
    const { currentPassword, newPassword, errors } = validatePasswordChange(req.body);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);

    if (!user) {
      return req.session.destroy(() => res.redirect('/login'));
    }

    if (!errors.current_password) {
      const currentOk = await bcrypt.compare(currentPassword, user.password_hash);
      if (!currentOk) {
        errors.current_password = 'Das aktuelle Passwort ist nicht korrekt.';
      } else if (!errors.new_password && currentPassword === newPassword) {
        errors.new_password = 'Das neue Passwort muss sich vom aktuellen unterscheiden.';
      }
    }

    if (Object.keys(errors).length) {
      return renderAccount(req, res, { passwordErrors: errors, status: 422 });
    }

    const passwordHash = await bcrypt.hash(newPassword, config.bcryptRounds);
    const now = nowIso();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      passwordHash,
      now,
      user.id
    );

    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.csrfToken = newCsrfToken();
    // Alle weiteren Sitzungen dieses Kontos beenden.
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND sid <> ?').run(user.id, req.sessionID);
    setFlash(req, 'success', 'Dein Passwort wurde geändert. Andere Sitzungen wurden abgemeldet.');
    await saveSession(req);

    data.writeAudit(
      db,
      { id: user.id, name: user.name },
      'auth.password_change',
      'user',
      user.id,
      'Passwort im Konto geändert'
    );
    return res.redirect('/konto');
  });

  return router;
};
