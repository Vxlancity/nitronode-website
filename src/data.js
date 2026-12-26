'use strict';

const { site, provider } = require('./content');
const { nowIso } = require('./helpers');

const DEFAULT_SETTINGS = {
  registration_open: '1',
  support_email: site.supportEmail,
  announcement: '',
  announcement_on: '0',
  setup_complete: '0',
  site_name: site.name,
  site_description: site.description,
  site_contact_email: site.supportEmail,
  site_github: site.github,
  color_bg: '#060914',
  color_panel: '#0c1425',
  color_blue: '#438cff',
  color_cyan: '#35e0dc',
  color_white: '#f5f8ff',
  color_muted: '#91a0b8',
  logo_data: '',
  favicon_data: '',
  legal_company: provider.name,
  legal_street: provider.street,
  legal_city: provider.city,
  legal_country: provider.country,
  legal_phone: provider.phoneDisplay,
  legal_email: provider.email,
  legal_contact_email: provider.centralContactEmail,
  legal_hosting: '',
};

function readSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) settings[row.key] = row.value;
  return settings;
}

function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : DEFAULT_SETTINGS[key];
}

function setSetting(db, key, value) {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, String(value), nowIso());
}

function listServices(db) {
  return db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all();
}

function listTeam(db) {
  return db.prepare('SELECT * FROM team_members ORDER BY sort_order ASC, id ASC').all();
}

function getService(db, id) {
  return db.prepare('SELECT * FROM services WHERE id = ?').get(id);
}

function listAllIncidents(db) {
  return db
    .prepare(
      `SELECT * FROM incidents
       ORDER BY CASE WHEN status = 'resolved' THEN 1 ELSE 0 END ASC,
                CASE WHEN status = 'resolved' THEN COALESCE(resolved_at, updated_at) ELSE created_at END DESC,
                id DESC`
    )
    .all();
}

function getIncident(db, id) {
  return db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
}

function getPublishedIncidents(db) {
  const all = db
    .prepare(
      `SELECT * FROM incidents
       WHERE is_published = 1
       ORDER BY CASE WHEN status = 'resolved' THEN COALESCE(resolved_at, updated_at) ELSE created_at END DESC, id DESC`
    )
    .all();
  return {
    active: all.filter((incident) => incident.status !== 'resolved'),
    resolved: all.filter((incident) => incident.status === 'resolved').slice(0, 8),
  };
}

function listMessages(db, filter = 'all') {
  if (filter === 'new' || filter === 'done') {
    return db
      .prepare('SELECT * FROM contact_messages WHERE status = ? ORDER BY created_at DESC, id DESC')
      .all(filter);
  }
  return db.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC, id DESC').all();
}

function countNewMessages(db) {
  return db.prepare("SELECT COUNT(*) AS count FROM contact_messages WHERE status = 'new'").get().count;
}

function countActiveAdmins(db) {
  return db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_blocked = 0")
    .get().count;
}

function writeAudit(db, actor, action, targetType = null, targetId = null, details = '') {
  db.prepare(
    `INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    actor ? actor.id : null,
    actor ? actor.name : 'System',
    action,
    targetType,
    targetId === null || targetId === undefined ? null : String(targetId),
    details,
    nowIso()
  );
}

module.exports = {
  DEFAULT_SETTINGS,
  readSettings,
  getSetting,
  setSetting,
  listServices,
  listTeam,
  getService,
  listAllIncidents,
  getIncident,
  getPublishedIncidents,
  listMessages,
  countNewMessages,
  countActiveAdmins,
  writeAudit,
};
