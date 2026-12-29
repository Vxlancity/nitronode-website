'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const data = require('../data');
const updater = require('../updater');
const { ROLES, SERVICE_STATUSES, INCIDENT_STATUSES } = require('../content');
const {
  aggregateStatus,
  nowIso,
  safeAdminReturn,
} = require('../helpers');
const {
  adminIpGate,
  requireRole,
  setFlash,
} = require('../middleware');
const {
  validateService,
  validateIncident,
  validateSettings,
  validateAdminUserCreate,
  validateAdminUserUpdate,
  isValidRole,
  isEmail,
  normalizeEmail,
} = require('../validation');
const siteSettings = require('../site-settings');
const featherpanel = require('../featherpanel');
const mailer = require('../mailer');

function parseId(value) {
  if (!/^\d{1,10}$/.test(String(value))) return null;
  const id = Number.parseInt(String(value), 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function notFound(res) {
  return res.status(404).render('error', {
    pageTitle: 'Nicht gefunden',
    code: 404,
    title: 'Eintrag nicht gefunden',
    message: 'Der gesuchte Eintrag existiert nicht oder wurde bereits gelöscht.',
    bodyClass: 'error-page',
  });
}

function redirectBack(req, res, fallback) {
  return res.redirect(safeAdminReturn(req.body.return_to, fallback));
}

module.exports = function adminRoutes({ db, config, limiters, mail }) {
  const router = express.Router();
  const mailService = mail || mailer;
  const mailLimiter = limiters && limiters.mail ? limiters.mail : (req, res, next) => next();

  router.use(adminIpGate(config), requireRole('admin', 'moderator'));
  router.use((req, res, next) => {
    res.locals.adminNewMessages = data.countNewMessages(db);
    next();
  });

  // ---------------------------------------------------------------------------
  // Übersicht
  // ---------------------------------------------------------------------------
  router.get('/', (req, res) => {
    const services = data.listServices(db);
    const allIncidents = data.listAllIncidents(db);
    const isAdmin = req.user.role === 'admin';
    const newMessages = data.countNewMessages(db);

    let userStats = null;
    let recentAudit = [];
    if (isAdmin) {
      const rows = db.prepare('SELECT role, is_blocked, COUNT(*) AS count FROM users GROUP BY role, is_blocked').all();
      userStats = { total: 0, active: 0, blocked: 0, admins: 0, moderators: 0, members: 0 };
      for (const row of rows) {
        userStats.total += row.count;
        if (row.is_blocked) userStats.blocked += row.count;
        else userStats.active += row.count;
        if (row.role === 'admin') userStats.admins += row.count;
        if (row.role === 'moderator') userStats.moderators += row.count;
        if (row.role === 'user') userStats.members += row.count;
      }
      recentAudit = db
        .prepare('SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT 7')
        .all();
    }

    res.render('admin/dashboard', {
      pageTitle: 'Übersicht | Admin',
      bodyClass: 'admin-page',
      adminSection: 'dashboard',
      dashboard: {
        isAdmin,
        userStats,
        serviceCount: services.length,
        serviceIssues: services.filter((service) => service.status !== 'operational').length,
        services: services.slice(0, 5),
        systemStatus: aggregateStatus(services),
        activeIncidents: allIncidents.filter((incident) => incident.status !== 'resolved').slice(0, 5),
        activeIncidentCount: allIncidents.filter((incident) => incident.status !== 'resolved').length,
        publishedIncidentCount: allIncidents.filter((incident) => incident.is_published).length,
        newMessages,
        recentMessages: data.listMessages(db, 'new').slice(0, 4),
        recentAudit,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Nutzerverwaltung (nur Administrator)
  // ---------------------------------------------------------------------------
  const usersRouter = express.Router();
  usersRouter.use(requireRole('admin'));
  usersRouter.use((req, res, next) => {
    res.locals.adminSection = 'users';
    next();
  });

  usersRouter.get('/', (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const role = isValidRole(req.query.role) ? req.query.role : '';
    const state = ['active', 'blocked'].includes(req.query.state) ? req.query.state : '';
    const perPage = 20;

    const where = [];
    const args = [];
    if (q) {
      where.push('(instr(lower(name), lower(?)) > 0 OR instr(lower(email), lower(?)) > 0)');
      args.push(q, q);
    }
    if (role) {
      where.push('role = ?');
      args.push(role);
    }
    if (state === 'active') where.push('is_blocked = 0');
    if (state === 'blocked') where.push('is_blocked = 1');
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = db.prepare(`SELECT COUNT(*) AS count FROM users ${whereSql}`).get(...args).count;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    let page = Number.parseInt(req.query.page, 10);
    if (!Number.isInteger(page) || page < 1) page = 1;
    if (page > totalPages) page = totalPages;

    const users = db
      .prepare(
        `SELECT id, name, email, role, is_blocked, failed_login_attempts, locked_until,
                last_login_at, created_at
         FROM users ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...args, perPage, (page - 1) * perPage);

    const pages = [];
    for (let p = 1; p <= totalPages; p += 1) {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (role) params.set('role', role);
      if (state) params.set('state', state);
      if (p > 1) params.set('page', String(p));
      const query = params.toString();
      pages.push({ page: p, href: `/admin/nutzer${query ? `?${query}` : ''}`, current: p === page });
    }

    const counts = {
      total: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
      blocked: db.prepare('SELECT COUNT(*) AS count FROM users WHERE is_blocked = 1').get().count,
      admins: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get().count,
      moderators: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'moderator'").get().count,
    };

    res.render('admin/users', {
      pageTitle: 'Nutzer | Admin',
      bodyClass: 'admin-page',
      adminSection: 'users',
      users,
      filters: { q, role, state },
      pagination: { page, total, totalPages, pages },
      counts,
      activeAdminCount: data.countActiveAdmins(db),
      currentUrl: req.originalUrl,
    });
  });

  function renderUserForm(req, res, { mode, target = null, values, errors = {}, status = 200 }) {
    return res.status(status).render('admin/user-edit', {
      pageTitle: mode === 'create' ? 'Nutzer anlegen | Admin' : 'Nutzer bearbeiten | Admin',
      bodyClass: 'admin-page',
      adminSection: 'users',
      mode,
      target,
      values,
      errors,
      actionUrl: mode === 'create' ? '/admin/nutzer/neu' : `/admin/nutzer/${target.id}/bearbeiten`,
    });
  }

  usersRouter.get('/neu', (req, res) => {
    return renderUserForm(req, res, {
      mode: 'create',
      values: { name: '', email: '', role: 'user' },
    });
  });

  usersRouter.post('/neu', async (req, res, next) => {
    try {
      const { values, password, errors } = validateAdminUserCreate(req.body);
      if (password && password === config.devAdminPassword) {
        errors.password = 'Das bekannte Entwicklungs-Passwort ist nicht erlaubt. Bitte wähle ein eigenes, starkes Passwort.';
      }
      if (!errors.email) {
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(values.email);
        if (existing) errors.email = 'Für diese E-Mail-Adresse existiert bereits ein Konto.';
      }
      if (Object.keys(errors).length) {
        return renderUserForm(req, res, { mode: 'create', values, errors, status: 422 });
      }

      const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
      const now = nowIso();
      let userId;
      try {
        const result = db
          .prepare(
            `INSERT INTO users (name, email, password_hash, role, is_blocked, email_verified_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
          )
          .run(values.name, values.email, passwordHash, values.role, now, now, now);
        userId = Number(result.lastInsertRowid);
      } catch (error) {
        if (error && typeof error.code === 'string' && error.code.startsWith('SQLITE_CONSTRAINT')) {
          errors.email = 'Für diese E-Mail-Adresse existiert bereits ein Konto.';
          return renderUserForm(req, res, { mode: 'create', values, errors, status: 409 });
        }
        throw error;
      }

      data.writeAudit(
        db,
        req.user,
        'admin.user.create',
        'user',
        userId,
        `Konto ${values.email} angelegt (${ROLES[values.role].label})`
      );
      setFlash(req, 'success', `${values.name} wurde angelegt.`);
      return res.redirect('/admin/nutzer');
    } catch (error) {
      return next(error);
    }
  });

  usersRouter.get('/:id/bearbeiten', (req, res) => {
    const id = parseId(req.params.id);
    const target = id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
    if (!target) return notFound(res);
    return renderUserForm(req, res, {
      mode: 'edit',
      target,
      values: { name: target.name, email: target.email, role: target.role },
    });
  });

  usersRouter.post('/:id/bearbeiten', async (req, res, next) => {
    try {
      const id = parseId(req.params.id);
      const target = id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
      if (!target) return notFound(res);

      const { values, password, errors } = validateAdminUserUpdate(req.body);
      if (password && password === config.devAdminPassword) {
        errors.password = 'Das bekannte Entwicklungs-Passwort ist nicht erlaubt. Bitte wähle ein eigenes, starkes Passwort.';
      }
      if (!errors.email) {
        const existing = db.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').get(values.email, target.id);
        if (existing) errors.email = 'Für diese E-Mail-Adresse existiert bereits ein Konto.';
      }
      if (target.id === req.user.id && values.role !== target.role) {
        errors.role = 'Du kannst deine eigene Rolle nicht ändern.';
      }
      if (
        target.role === 'admin' &&
        values.role !== 'admin' &&
        !target.is_blocked &&
        data.countActiveAdmins(db) <= 1
      ) {
        errors.role = 'Der letzte aktive Administrator kann nicht herabgestuft werden.';
      }
      if (Object.keys(errors).length) {
        return renderUserForm(req, res, { mode: 'edit', target, values, errors, status: 422 });
      }

      const now = nowIso();
      const changes = [];
      if (values.name !== target.name) changes.push('Name');
      if (values.email !== target.email) changes.push('E-Mail');
      if (values.role !== target.role) changes.push(`Rolle: ${ROLES[target.role].label} → ${ROLES[values.role].label}`);

      if (password) {
        const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
        db.prepare(
          'UPDATE users SET name = ?, email = ?, role = ?, password_hash = ?, updated_at = ? WHERE id = ?'
        ).run(values.name, values.email, values.role, passwordHash, now, target.id);
        if (target.id === req.user.id) {
          db.prepare('DELETE FROM sessions WHERE user_id = ? AND sid <> ?').run(target.id, req.sessionID);
        } else {
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
        }
        changes.push('Passwort zurückgesetzt');
      } else {
        db.prepare('UPDATE users SET name = ?, email = ?, role = ?, updated_at = ? WHERE id = ?').run(
          values.name,
          values.email,
          values.role,
          now,
          target.id
        );
      }

      data.writeAudit(
        db,
        req.user,
        'admin.user.update',
        'user',
        target.id,
        `Konto ${values.email} bearbeitet${changes.length ? `: ${changes.join(', ')}` : ''}`
      );
      setFlash(req, 'success', `${values.name} wurde gespeichert.`);
      return res.redirect('/admin/nutzer');
    } catch (error) {
      return next(error);
    }
  });

  usersRouter.post('/:id/role', (req, res) => {
    const id = parseId(req.params.id);
    const target = id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
    const newRole = String(req.body.role || '');

    if (!target) {
      setFlash(req, 'error', 'Der Nutzer existiert nicht.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (!isValidRole(newRole)) {
      setFlash(req, 'error', 'Ungültige Rolle.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.id === req.user.id) {
      setFlash(req, 'error', 'Du kannst deine eigene Rolle nicht ändern.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.role === newRole) {
      setFlash(req, 'error', 'Diese Rolle ist bereits gesetzt.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (
      target.role === 'admin' &&
      newRole !== 'admin' &&
      !target.is_blocked &&
      data.countActiveAdmins(db) <= 1
    ) {
      setFlash(req, 'error', 'Der letzte aktive Administrator kann nicht herabgestuft werden.');
      return redirectBack(req, res, '/admin/nutzer');
    }

    db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(newRole, nowIso(), target.id);
    data.writeAudit(
      db,
      req.user,
      'admin.user.role',
      'user',
      target.id,
      `Rolle von ${target.email}: ${ROLES[target.role].label} → ${ROLES[newRole].label}`
    );
    setFlash(req, 'success', `Rolle von ${target.name} wurde auf „${ROLES[newRole].label}“ geändert.`);
    return redirectBack(req, res, '/admin/nutzer');
  });

  usersRouter.post('/:id/block', (req, res) => {
    const id = parseId(req.params.id);
    const target = id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
    if (!target) {
      setFlash(req, 'error', 'Der Nutzer existiert nicht.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.id === req.user.id) {
      setFlash(req, 'error', 'Du kannst dein eigenes Konto nicht sperren.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.is_blocked) {
      setFlash(req, 'error', `${target.name} ist bereits gesperrt.`);
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.role === 'admin' && data.countActiveAdmins(db) <= 1) {
      setFlash(req, 'error', 'Der letzte aktive Administrator kann nicht gesperrt werden.');
      return redirectBack(req, res, '/admin/nutzer');
    }

    db.prepare(
      'UPDATE users SET is_blocked = 1, failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?'
    ).run(nowIso(), target.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
    data.writeAudit(db, req.user, 'admin.user.block', 'user', target.id, `Konto ${target.email} gesperrt`);
    setFlash(req, 'success', `${target.name} wurde gesperrt und abgemeldet.`);
    return redirectBack(req, res, '/admin/nutzer');
  });

  usersRouter.post('/:id/unblock', (req, res) => {
    const id = parseId(req.params.id);
    const target = id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
    if (!target) {
      setFlash(req, 'error', 'Der Nutzer existiert nicht.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (!target.is_blocked) {
      setFlash(req, 'error', `${target.name} ist nicht gesperrt.`);
      return redirectBack(req, res, '/admin/nutzer');
    }

    db.prepare(
      'UPDATE users SET is_blocked = 0, failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?'
    ).run(nowIso(), target.id);
    data.writeAudit(db, req.user, 'admin.user.unblock', 'user', target.id, `Konto ${target.email} entsperrt`);
    setFlash(req, 'success', `${target.name} wurde entsperrt.`);
    return redirectBack(req, res, '/admin/nutzer');
  });

  usersRouter.post('/:id/delete', (req, res) => {
    const id = parseId(req.params.id);
    const target = id ? db.prepare('SELECT * FROM users WHERE id = ?').get(id) : null;
    if (!target) {
      setFlash(req, 'error', 'Der Nutzer existiert nicht.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.id === req.user.id) {
      setFlash(req, 'error', 'Du kannst dein eigenes Konto nicht löschen.');
      return redirectBack(req, res, '/admin/nutzer');
    }
    if (target.role === 'admin' && !target.is_blocked && data.countActiveAdmins(db) <= 1) {
      setFlash(req, 'error', 'Der letzte aktive Administrator kann nicht gelöscht werden.');
      return redirectBack(req, res, '/admin/nutzer');
    }

    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
    data.writeAudit(
      db,
      req.user,
      'admin.user.delete',
      'user',
      target.id,
      `Konto ${target.email} (${ROLES[target.role].label}) gelöscht`
    );
    setFlash(req, 'success', `${target.name} wurde dauerhaft gelöscht.`);
    return redirectBack(req, res, '/admin/nutzer');
  });

  router.use('/nutzer', usersRouter);

  // ---------------------------------------------------------------------------
  // Statusdienste (Administrator und Moderator)
  // ---------------------------------------------------------------------------
  const statusRouter = express.Router();
  statusRouter.use((req, res, next) => {
    res.locals.adminSection = 'status';
    next();
  });

  function renderStatusAdmin(req, res, options = {}) {
    const services = data.listServices(db);
    const maxSort = services.reduce((max, service) => Math.max(max, service.sort_order), 0);
    return res.status(options.status || 200).render('admin/status', {
      pageTitle: 'Statusdienste | Admin',
      bodyClass: 'admin-page',
      adminSection: 'status',
      services,
      addValues: options.addValues || {
        name: '',
        category: 'Plattform',
        description: '',
        status: 'operational',
        note: '',
        url: '',
        sort_order: String(maxSort + 10),
      },
      addErrors: options.addErrors || {},
      editErrors: options.editErrors || null,
      editValues: options.editValues || null,
    });
  }

  statusRouter.get('/', (req, res) => renderStatusAdmin(req, res));

  statusRouter.post('/services', (req, res) => {
    const { values, errors } = validateService(req.body);
    if (Object.keys(errors).length) {
      return renderStatusAdmin(req, res, { status: 422, addValues: values, addErrors: errors });
    }
    const now = nowIso();
    const result = db
      .prepare(
        `INSERT INTO services (name, category, description, status, note, url, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        values.name,
        values.category,
        values.description,
        values.status,
        values.note,
        values.url || '',
        Number(values.sort_order),
        now,
        now
      );
    data.writeAudit(
      db,
      req.user,
      'admin.service.create',
      'service',
      result.lastInsertRowid,
      `Dienst „${values.name}“ angelegt (${SERVICE_STATUSES[values.status].label})`
    );
    setFlash(req, 'success', `Dienst „${values.name}“ wurde angelegt.`);
    return res.redirect('/admin/status');
  });

  statusRouter.post('/services/:id', (req, res) => {
    const id = parseId(req.params.id);
    const existing = id ? data.getService(db, id) : null;
    if (!existing) return notFound(res);

    const { values, errors } = validateService(req.body);
    if (Object.keys(errors).length) {
      return renderStatusAdmin(req, res, {
        status: 422,
        editErrors: { id: existing.id, errors },
        editValues: { ...values, id: existing.id },
      });
    }

    db.prepare(
      `UPDATE services
       SET name = ?, category = ?, description = ?, status = ?, note = ?, url = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      values.name,
      values.category,
      values.description,
      values.status,
      values.note,
      values.url || '',
      Number(values.sort_order),
      nowIso(),
      existing.id
    );
    data.writeAudit(
      db,
      req.user,
      'admin.service.update',
      'service',
      existing.id,
      `Dienst „${values.name}“ bearbeitet (${SERVICE_STATUSES[values.status].label})`
    );
    setFlash(req, 'success', `Dienst „${values.name}“ wurde gespeichert.`);
    return res.redirect('/admin/status');
  });

  statusRouter.post('/services/:id/delete', (req, res) => {
    const id = parseId(req.params.id);
    const existing = id ? data.getService(db, id) : null;
    if (!existing) return notFound(res);

    db.prepare('DELETE FROM services WHERE id = ?').run(existing.id);
    data.writeAudit(
      db,
      req.user,
      'admin.service.delete',
      'service',
      existing.id,
      `Dienst „${existing.name}“ gelöscht`
    );
    setFlash(req, 'success', `Dienst „${existing.name}“ wurde gelöscht.`);
    return res.redirect('/admin/status');
  });

  router.use('/status', statusRouter);

  // ---------------------------------------------------------------------------
  // Meldungen / Vorfälle (Administrator und Moderator)
  // ---------------------------------------------------------------------------
  const incidentsRouter = express.Router();
  incidentsRouter.use((req, res, next) => {
    res.locals.adminSection = 'incidents';
    next();
  });

  function renderIncidentsList(req, res, options = {}) {
    return res.status(options.status || 200).render('admin/incidents', {
      pageTitle: 'Meldungen | Admin',
      bodyClass: 'admin-page',
      adminSection: 'incidents',
      incidents: data.listAllIncidents(db),
      values: options.values || {
        title: '',
        body: '',
        severity: 'minor',
        status: 'investigating',
        is_published: '1',
      },
      errors: options.errors || {},
    });
  }

  function renderIncidentEdit(req, res, incident, options = {}) {
    return res.status(options.status || 200).render('admin/incident-edit', {
      pageTitle: 'Meldung bearbeiten | Admin',
      bodyClass: 'admin-page',
      adminSection: 'incidents',
      incident,
      values: options.values || {
        title: incident.title,
        body: incident.body,
        severity: incident.severity,
        status: incident.status,
        is_published: incident.is_published ? '1' : '0',
      },
      errors: options.errors || {},
    });
  }

  incidentsRouter.get('/', (req, res) => renderIncidentsList(req, res));

  incidentsRouter.post('/', (req, res) => {
    const { values, errors } = validateIncident(req.body);
    if (Object.keys(errors).length) {
      return renderIncidentsList(req, res, { status: 422, values, errors });
    }
    const now = nowIso();
    const resolvedAt = values.status === 'resolved' ? now : null;
    const result = db
      .prepare(
        `INSERT INTO incidents (title, body, severity, status, is_published, created_at, updated_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        values.title,
        values.body,
        values.severity,
        values.status,
        values.is_published === '1' ? 1 : 0,
        now,
        now,
        resolvedAt
      );
    data.writeAudit(
      db,
      req.user,
      'admin.incident.create',
      'incident',
      result.lastInsertRowid,
      `Meldung „${values.title}“ angelegt (${INCIDENT_STATUSES[values.status].label})`
    );
    setFlash(req, 'success', 'Die Meldung wurde angelegt.');
    return res.redirect('/admin/meldungen');
  });

  incidentsRouter.get('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const incident = id ? data.getIncident(db, id) : null;
    if (!incident) return notFound(res);
    return renderIncidentEdit(req, res, incident);
  });

  incidentsRouter.post('/:id', (req, res) => {
    const id = parseId(req.params.id);
    const incident = id ? data.getIncident(db, id) : null;
    if (!incident) return notFound(res);

    const { values, errors } = validateIncident(req.body);
    if (Object.keys(errors).length) {
      return renderIncidentEdit(req, res, incident, { status: 422, values, errors });
    }

    const now = nowIso();
    let resolvedAt = incident.resolved_at;
    if (values.status === 'resolved') {
      if (!resolvedAt) resolvedAt = now;
    } else {
      resolvedAt = null;
    }

    db.prepare(
      `UPDATE incidents
       SET title = ?, body = ?, severity = ?, status = ?, is_published = ?,
           updated_at = ?, resolved_at = ?
       WHERE id = ?`
    ).run(
      values.title,
      values.body,
      values.severity,
      values.status,
      values.is_published === '1' ? 1 : 0,
      now,
      resolvedAt,
      incident.id
    );
    data.writeAudit(
      db,
      req.user,
      'admin.incident.update',
      'incident',
      incident.id,
      `Meldung „${values.title}“ bearbeitet (${INCIDENT_STATUSES[values.status].label})`
    );
    setFlash(req, 'success', 'Die Meldung wurde gespeichert.');
    return redirectBack(req, res, '/admin/meldungen');
  });

  incidentsRouter.post('/:id/status', (req, res) => {
    const id = parseId(req.params.id);
    const incident = id ? data.getIncident(db, id) : null;
    if (!incident) {
      setFlash(req, 'error', 'Die Meldung existiert nicht.');
      return redirectBack(req, res, '/admin/meldungen');
    }
    const action = req.body.action === 'resolve' ? 'resolve' : req.body.action === 'reopen' ? 'reopen' : '';
    if (!action) {
      setFlash(req, 'error', 'Unbekannte Aktion.');
      return redirectBack(req, res, '/admin/meldungen');
    }
    const now = nowIso();
    if (action === 'resolve') {
      db.prepare(
        "UPDATE incidents SET status = 'resolved', resolved_at = COALESCE(resolved_at, ?), updated_at = ? WHERE id = ?"
      ).run(now, now, incident.id);
      data.writeAudit(db, req.user, 'admin.incident.status', 'incident', incident.id, `Meldung „${incident.title}“ als behoben markiert`);
      setFlash(req, 'success', 'Die Meldung wurde als behoben markiert.');
    } else {
      db.prepare(
        "UPDATE incidents SET status = 'investigating', resolved_at = NULL, updated_at = ? WHERE id = ?"
      ).run(now, incident.id);
      data.writeAudit(db, req.user, 'admin.incident.status', 'incident', incident.id, `Meldung „${incident.title}“ wieder geöffnet`);
      setFlash(req, 'success', 'Die Meldung wurde wieder geöffnet.');
    }
    return redirectBack(req, res, '/admin/meldungen');
  });

  incidentsRouter.post('/:id/delete', (req, res) => {
    const id = parseId(req.params.id);
    const incident = id ? data.getIncident(db, id) : null;
    if (!incident) {
      setFlash(req, 'error', 'Die Meldung existiert nicht.');
      return redirectBack(req, res, '/admin/meldungen');
    }
    db.prepare('DELETE FROM incidents WHERE id = ?').run(incident.id);
    data.writeAudit(db, req.user, 'admin.incident.delete', 'incident', incident.id, `Meldung „${incident.title}“ gelöscht`);
    setFlash(req, 'success', 'Die Meldung wurde gelöscht.');
    return redirectBack(req, res, '/admin/meldungen');
  });

  router.use('/meldungen', incidentsRouter);

  // ---------------------------------------------------------------------------
  // Kontaktanfragen (Administrator und Moderator)
  // ---------------------------------------------------------------------------
  const messagesRouter = express.Router();
  messagesRouter.use((req, res, next) => {
    res.locals.adminSection = 'messages';
    next();
  });

  messagesRouter.get('/', (req, res) => {
    const filter = ['new', 'done', 'all'].includes(req.query.status) ? req.query.status : 'all';
    const counts = { all: 0, new: 0, done: 0 };
    for (const row of db.prepare('SELECT status, COUNT(*) AS count FROM contact_messages GROUP BY status').all()) {
      counts[row.status] = row.count;
      counts.all += row.count;
    }
    res.render('admin/messages', {
      pageTitle: 'Nachrichten | Admin',
      bodyClass: 'admin-page',
      adminSection: 'messages',
      messages: data.listMessages(db, filter),
      filter,
      counts,
      currentUrl: req.originalUrl,
    });
  });

  messagesRouter.post('/:id/status', (req, res) => {
    const id = parseId(req.params.id);
    const message = id ? db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(id) : null;
    if (!message) {
      setFlash(req, 'error', 'Die Nachricht existiert nicht.');
      return redirectBack(req, res, '/admin/nachrichten');
    }
    const action = req.body.action === 'done' ? 'done' : req.body.action === 'reopen' ? 'reopen' : '';
    if (!action) {
      setFlash(req, 'error', 'Unbekannte Aktion.');
      return redirectBack(req, res, '/admin/nachrichten');
    }
    const now = nowIso();
    if (action === 'done') {
      db.prepare("UPDATE contact_messages SET status = 'done', handled_at = ?, handled_by = ? WHERE id = ?").run(now, req.user.id, message.id);
      data.writeAudit(db, req.user, 'admin.message.done', 'contact_message', message.id, `Nachricht „${message.subject}“ als erledigt markiert`);
      setFlash(req, 'success', 'Die Nachricht wurde als erledigt markiert.');
    } else {
      db.prepare("UPDATE contact_messages SET status = 'new', handled_at = NULL, handled_by = NULL WHERE id = ?").run(message.id);
      data.writeAudit(db, req.user, 'admin.message.reopen', 'contact_message', message.id, `Nachricht „${message.subject}“ wieder geöffnet`);
      setFlash(req, 'success', 'Die Nachricht wurde wieder geöffnet.');
    }
    return redirectBack(req, res, '/admin/nachrichten');
  });

  messagesRouter.post('/:id/delete', (req, res) => {
    const id = parseId(req.params.id);
    const message = id ? db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(id) : null;
    if (!message) {
      setFlash(req, 'error', 'Die Nachricht existiert nicht.');
      return redirectBack(req, res, '/admin/nachrichten');
    }
    db.prepare('DELETE FROM contact_messages WHERE id = ?').run(message.id);
    data.writeAudit(db, req.user, 'admin.message.delete', 'contact_message', message.id, `Nachricht „${message.subject}“ gelöscht`);
    setFlash(req, 'success', 'Die Nachricht wurde gelöscht.');
    return redirectBack(req, res, '/admin/nachrichten');
  });

  router.use('/nachrichten', messagesRouter);

  // ---------------------------------------------------------------------------
  // Website-Einstellungen (nur Administrator)
  // ---------------------------------------------------------------------------
  const settingsRouter = express.Router();
  settingsRouter.use(requireRole('admin'));
  settingsRouter.use((req, res, next) => {
    res.locals.adminSection = 'settings';
    next();
  });

  function settingsFormValues() {
    const base = siteSettings.readSiteValues(db, data);
    return {
      ...base.website,
      ...base.content,
      featherpanel_url: base.settings.featherpanel_url || '',
      featherpanel_key_set: Boolean(base.settings.featherpanel_api_key),
      smtp_host: base.settings.smtp_host || '',
      smtp_port: base.settings.smtp_port || '587',
      smtp_encryption: base.settings.smtp_encryption === 'ssl' ? 'ssl' : 'starttls',
      smtp_username: base.settings.smtp_username || '',
      smtp_password_set: Boolean(base.settings.smtp_password),
      mail_from_email: base.settings.mail_from_email || '',
      mail_from_name: base.settings.mail_from_name || '',
      email_verification: base.settings.email_verification === '1' ? '1' : '0',
      support_email: base.settings.support_email,
      registration_open: base.settings.registration_open,
      announcement: base.settings.announcement,
      announcement_on: base.settings.announcement_on === '1' ? '1' : '0',
      team: base.content.team.map((member) => ({
        id: String(member.id),
        name: member.name,
        role: member.role,
        area: member.area || '',
        avatar: '',
        hasAvatar: Boolean(member.avatar),
      })),
    };
  }

  function renderSettings(req, res, { values, errors = {}, status = 200, saved = false } = {}) {
    return res.status(status).render('admin/settings', {
      pageTitle: 'Einstellungen | Admin',
      bodyClass: 'admin-page',
      adminSection: 'settings',
      extraScript: '/js/setup.js',
      values,
      errors,
      saved,
    });
  }

  settingsRouter.get('/', (req, res) => {
    return renderSettings(req, res, { values: settingsFormValues(), saved: req.query.gespeichert === '1' });
  });

  settingsRouter.post('/', (req, res) => {
    const currentBase = siteSettings.readSiteValues(db, data);

    // Neues Gesamtformular mit Website-, Team-, Recht- und FeatherPanel-Feldern.
    if (typeof req.body.site_name === 'string') {
      const websiteResult = siteSettings.validateWebsite(req.body, currentBase.website);
      const contentResult = siteSettings.validateContent(req.body, { includeServices: false });
      const currentPanel = {
        url: currentBase.settings.featherpanel_url || '',
        apiKey: currentBase.settings.featherpanel_api_key || '',
      };
      const panelResult = featherpanel.validateSettings(req.body, currentPanel);
      const currentMail = mailService.valuesFromSettings(currentBase.settings);
      const mailResult = mailService.validateSettings(req.body, currentMail);
      const errors = {
        ...websiteResult.errors,
        ...contentResult.errors,
        ...panelResult.errors,
        ...mailResult.errors,
      };
      const registrationOpen = req.body.registration_open === '1' ? '1' : '0';
      const mergedValues = {
        ...websiteResult.values,
        ...contentResult.values,
        featherpanel_url: panelResult.values.url,
        featherpanel_key_set: Boolean(currentPanel.apiKey),
        smtp_host: mailResult.values.host,
        smtp_port: mailResult.values.port,
        smtp_encryption: mailResult.values.encryption,
        smtp_username: mailResult.values.username,
        smtp_password_set: Boolean(mailResult.values.password),
        mail_from_email: mailResult.values.fromEmail,
        mail_from_name: mailResult.values.fromName,
        email_verification: mailResult.values.verificationEnabled,
        support_email: websiteResult.values.site_contact_email,
        registration_open: registrationOpen,
      };
      if (Object.keys(errors).length) {
        // hasAvatar erhalten, damit die Vorschau nur echte Avatare als Bild lädt.
        mergedValues.team = (mergedValues.team || []).map((member) => {
          const current = currentBase.content.team.find((entry) => String(entry.id) === String(member.id));
          return {
            ...member,
            hasAvatar: Boolean(member.avatar && member.avatar !== 'keep') || Boolean(current && current.avatar),
          };
        });
        return renderSettings(req, res, { status: 422, values: mergedValues, errors });
      }
      const keyChanged = panelResult.values.apiKey !== currentPanel.apiKey;
      const panelConfigured = Boolean(panelResult.values.url && panelResult.values.apiKey);
      const mailPasswordChanged = mailResult.values.password !== currentMail.password;
      const mailConfigured = mailService.isConfigured({
        smtp_host: mailResult.values.host,
        smtp_port: mailResult.values.port,
        smtp_encryption: mailResult.values.encryption,
        smtp_username: mailResult.values.username,
        smtp_password: mailResult.values.password,
        mail_from_email: mailResult.values.fromEmail,
        mail_from_name: mailResult.values.fromName,
        site_name: websiteResult.values.site_name,
      });
      const verificationEnabled = mailResult.values.verificationEnabled === '1';
      const applyAll = db.transaction(() => {
        siteSettings.applyWebsiteSettings(db, websiteResult.values);
        siteSettings.applyContentSettings(db, contentResult.values);
        data.setSetting(db, 'featherpanel_url', panelResult.values.url || '');
        data.setSetting(db, 'featherpanel_api_key', panelResult.values.apiKey || '');
        data.setSetting(db, 'registration_open', registrationOpen);
        data.setSetting(db, 'smtp_host', mailResult.values.host || '');
        data.setSetting(db, 'smtp_port', mailResult.values.port || '');
        data.setSetting(db, 'smtp_encryption', mailResult.values.encryption || 'starttls');
        data.setSetting(db, 'smtp_username', mailResult.values.username || '');
        data.setSetting(db, 'smtp_password', mailResult.values.password || '');
        data.setSetting(db, 'mail_from_email', mailResult.values.fromEmail || '');
        data.setSetting(db, 'mail_from_name', mailResult.values.fromName || '');
        data.setSetting(db, 'email_verification', verificationEnabled ? '1' : '0');
        let releasedPending = 0;
        if (!verificationEnabled) {
          // Beim Ausschalten offene Bestätigungen freigeben, damit niemand ausgesperrt bleibt.
          releasedPending = db
            .prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE email_verified_at IS NULL')
            .run(nowIso()).changes;
          db.prepare('DELETE FROM email_verifications').run();
        }
        data.writeAudit(
          db,
          req.user,
          'admin.settings.update',
          'settings',
          null,
          `Website: ${websiteResult.values.site_name}; Kontakt: ${websiteResult.values.site_contact_email}; Team: ${(contentResult.values.team || []).length} Mitglieder; Registrierung: ${registrationOpen === '1' ? 'offen' : 'geschlossen'}; Hinweis: ${contentResult.values.announcement_on === '1' ? 'aktiv' : 'aus'}; FeatherPanel: ${panelConfigured ? 'eingerichtet' : 'nicht eingerichtet'}${keyChanged ? ' (API-Key geändert)' : ''}; E-Mail: SMTP ${mailConfigured ? 'eingerichtet' : 'nicht eingerichtet'}${mailPasswordChanged ? ' (SMTP-Passwort geändert)' : ''}; Bestätigung: ${verificationEnabled ? 'an' : 'aus'}${releasedPending ? ` (${releasedPending} offene Bestätigungen freigeschaltet)` : ''}`
        );
      });
      applyAll();
      setFlash(req, 'success', 'Die Einstellungen wurden gespeichert.');
      return res.redirect('/admin/einstellungen');
    }

    // Altformular (nur Support-Adresse, Hinweisbalken, Registrierung) bleibt kompatibel.
    const { values, errors } = validateSettings(req.body);
    if (Object.keys(errors).length) {
      const full = settingsFormValues();
      return renderSettings(req, res, {
        status: 422,
        values: { ...full, ...values, site_contact_email: values.support_email },
        errors,
      });
    }
    data.setSetting(db, 'support_email', values.support_email);
    data.setSetting(db, 'site_contact_email', values.support_email);
    data.setSetting(db, 'announcement', values.announcement);
    data.setSetting(db, 'announcement_on', values.announcement ? '1' : '0');
    data.setSetting(db, 'registration_open', values.registration_open);
    data.writeAudit(
      db,
      req.user,
      'admin.settings.update',
      'settings',
      null,
      `Support-Adresse: ${values.support_email}; Registrierung: ${values.registration_open === '1' ? 'offen' : 'geschlossen'}; Hinweis: ${values.announcement ? 'gesetzt' : 'leer'}`
    );
    setFlash(req, 'success', 'Die Einstellungen wurden gespeichert.');
    return res.redirect('/admin/einstellungen');
  });

  settingsRouter.post('/testmail', mailLimiter, async (req, res, next) => {
    try {
      const to = normalizeEmail(typeof req.body.test_email === 'string' ? req.body.test_email : '');
      if (!isEmail(to)) {
        setFlash(req, 'error', 'Bitte gib eine gültige Empfängeradresse für die Testmail ein.');
        return res.redirect('/admin/einstellungen');
      }
      const settings = data.readSettings(db);
      const mailConfig = mailService.configFromSettings(settings);
      if (!mailConfig.configured) {
        setFlash(
          req,
          'error',
          `Testmail konnte nicht gesendet werden: ${mailService.errorMessage('not_configured')}`
        );
        return res.redirect('/admin/einstellungen');
      }
      const result = await mailService.sendTestMail(mailConfig, {
        to,
        siteName: settings.site_name || 'NitroNode',
      });
      if (result && result.ok) {
        data.writeAudit(db, req.user, 'admin.mail.test', 'settings', null, `Testmail an ${to} versendet`);
        setFlash(req, 'success', `Testmail wurde an ${to} versendet.`);
      } else {
        data.writeAudit(
          db,
          req.user,
          'admin.mail.test',
          'settings',
          null,
          `Testmail an ${to} fehlgeschlagen: ${result && result.code ? result.code : 'send_failed'}`
        );
        setFlash(req, 'error', `Testmail konnte nicht gesendet werden: ${mailService.errorMessage(result)}`);
      }
      return res.redirect('/admin/einstellungen');
    } catch (error) {
      return next(error);
    }
  });

  router.use('/einstellungen', settingsRouter);

  // ---------------------------------------------------------------------------
  // Protokoll (nur Administrator)
  // ---------------------------------------------------------------------------
  const auditRouter = express.Router();
  auditRouter.use(requireRole('admin'));
  auditRouter.use((req, res, next) => {
    res.locals.adminSection = 'audit';
    next();
  });

  auditRouter.get('/', (req, res) => {
    const entries = db
      .prepare('SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT 200')
      .all();
    res.render('admin/audit', {
      pageTitle: 'Protokoll | Admin',
      bodyClass: 'admin-page',
      adminSection: 'audit',
      entries,
    });
  });

  router.use('/protokoll', auditRouter);

  // ---------------------------------------------------------------------------
  // Updates (nur Administrator)
  // ---------------------------------------------------------------------------
  const updatesRouter = express.Router();
  updatesRouter.use(requireRole('admin'));
  updatesRouter.use((req, res, next) => {
    res.locals.adminSection = 'updates';
    next();
  });

  function readJsonSetting(key, fallback = null) {
    const raw = data.getSetting(db, key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  async function runUpdateCheck() {
    let stored;
    try {
      const result = await updater.checkForUpdate(config);
      stored = { ok: true, checked_at: nowIso(), ...result };
    } catch (error) {
      stored = { ok: false, checked_at: nowIso(), error: error.message || 'Update-Prüfung fehlgeschlagen.' };
    }
    data.setSetting(db, 'update_last_check', JSON.stringify(stored));
    return stored;
  }

  function renderUpdates(req, res, { status = 200 } = {}) {
    const check = readJsonSetting('update_last_check');
    const lastResult = readJsonSetting('update_last_result');
    return res.status(status).render('admin/updates', {
      pageTitle: 'Updates | Admin',
      bodyClass: 'admin-page',
      adminSection: 'updates',
      installedVersion: config.appVersion,
      runtime: updater.getRuntimeInfo(process.env),
      source: config.updateSource,
      verification: updater.describeVerification(config),
      signingEnabled: Boolean(config.updateSigningPublicKey),
      check,
      lastResult,
      updateRunning: updater.isUpdateRunning(),
      backupDir: updater.backupDirectory(config),
    });
  }

  updatesRouter.get('/', async (req, res, next) => {
    try {
      if (!updater.isUpdateRunning()) {
        const check = readJsonSetting('update_last_check');
        const age = check && check.checked_at ? Date.now() - new Date(check.checked_at).getTime() : Infinity;
        if (!check || !Number.isFinite(age) || age < 0 || age > config.updateCheckTtlMs) {
          await runUpdateCheck();
        }
      }
      return renderUpdates(req, res);
    } catch (error) {
      return next(error);
    }
  });

  updatesRouter.post('/check', async (req, res) => {
    const result = await runUpdateCheck();
    if (result.ok) {
      if (result.noRelease) setFlash(req, 'success', 'Die Update-Quelle hat noch kein Release veröffentlicht.');
      else if (result.updateAvailable) setFlash(req, 'success', `Neue Version verfügbar: v${result.latestVersion} (installiert: v${result.currentVersion}).`);
      else setFlash(req, 'success', `Du nutzt bereits die neueste Version (v${result.currentVersion}).`);
    } else {
      setFlash(req, 'error', result.error);
    }
    return res.redirect('/admin/updates');
  });

  updatesRouter.post('/install', async (req, res) => {
    if (updater.isUpdateRunning()) {
      setFlash(req, 'error', 'Es läuft bereits ein Update. Bitte warte, bis es abgeschlossen ist.');
      return res.redirect('/admin/updates');
    }
    const check = readJsonSetting('update_last_check');
    if (!check || !check.ok || !check.updateAvailable) {
      setFlash(req, 'error', 'Es ist keine neue Version bekannt. Bitte zuerst nach Updates suchen.');
      return res.redirect('/admin/updates');
    }
    try {
      const result = await updater.applyRelease({ db, config, release: check.release });
      data.setSetting(db, 'update_last_check', '');
      data.setSetting(db, 'update_last_result', JSON.stringify({ ...result, installed_at: nowIso() }));
      data.writeAudit(
        db,
        req.user,
        'admin.update.install',
        'update',
        null,
        `Update von v${result.previousVersion} auf v${result.version} installiert (Prüfung: ${result.verification}; Backup: ${result.backupPath || 'nicht nötig (In-Memory-Datenbank)'})`
      );
      setFlash(req, 'success', `Update auf Version ${result.version} ist installiert. ${result.restartHint}`);
      const requestRestart = req.app.locals.requestRestart;
      if (result.restart && typeof requestRestart === 'function') {
        res.on('finish', () => setTimeout(() => requestRestart(), 500));
      }
      return res.redirect('/admin/updates');
    } catch (error) {
      const message = error && error.message ? error.message : 'Unbekannter Fehler beim Update.';
      data.writeAudit(db, req.user, 'admin.update.failed', 'update', null, `Update fehlgeschlagen: ${message}`.slice(0, 500));
      setFlash(req, 'error', message);
      return res.redirect('/admin/updates');
    }
  });

  router.use('/updates', updatesRouter);

  return router;
};
