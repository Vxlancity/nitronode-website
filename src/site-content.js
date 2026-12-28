'use strict';

/**
 * Öffentlicher Website-Inhalt für den statischen Export.
 *
 * Der Snapshot `site-content.json` enthält nur, was auf den öffentlichen Seiten
 * zu sehen ist: Einstellungen (Name, Farben, Kontakt, Rechtstexte, Logo/Favicon),
 * Team, Statusdienste und veröffentlichte Meldungen. Nutzerkonten, Sitzungen,
 * Kontaktnachrichten und Protokolle gehören bewusst nicht hinein.
 *
 * Der statische Export liest zuerst die lokale Datenbank (falls eingerichtet)
 * und sonst diesen Snapshot – so bauen auch CI und Git-Builds der Hoster die
 * echte Website, ohne dass eine Datenbank im Repository liegen muss.
 */

const data = require('./data');

const SNAPSHOT_FORMAT = 1;

// Nur öffentliche Website-Einstellungen (aus DEFAULT_SETTINGS) wandern in den
// Snapshot. Interne Merker wie schema_version, *_seeded oder update_last_check
// bleiben in der Datenbank.
const PUBLIC_SETTING_KEYS = new Set(Object.keys(data.DEFAULT_SETTINGS));

function collectSiteContent(db) {
  const settings = {};
  const rows = db.prepare('SELECT key, value FROM settings ORDER BY key ASC').all();
  for (const row of rows) {
    if (!PUBLIC_SETTING_KEYS.has(row.key)) continue;
    settings[row.key] = String(row.value);
  }

  const team = db
    .prepare('SELECT id, name, role, area, avatar, sort_order FROM team_members ORDER BY sort_order ASC, id ASC')
    .all()
    .map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      area: member.area || '',
      avatar: member.avatar || '',
      sort_order: member.sort_order,
    }));

  const services = db
    .prepare(
      `SELECT id, name, category, description, status, note, url, sort_order, created_at, updated_at
       FROM services ORDER BY sort_order ASC, id ASC`
    )
    .all()
    .map((service) => ({
      id: service.id,
      name: service.name,
      category: service.category,
      description: service.description || '',
      status: service.status,
      note: service.note || '',
      url: service.url || '',
      sort_order: service.sort_order,
      created_at: service.created_at,
      updated_at: service.updated_at,
    }));

  const { active, resolved } = data.getPublishedIncidents(db);
  const incidents = [...active, ...resolved].map((incident) => ({
    id: incident.id,
    title: incident.title,
    body: incident.body || '',
    severity: incident.severity,
    status: incident.status,
    created_at: incident.created_at,
    updated_at: incident.updated_at,
    resolved_at: incident.resolved_at || null,
  }));

  return { format: SNAPSHOT_FORMAT, settings, team, services, incidents };
}

function invalid(message) {
  throw new Error(`Der Inhaltssnapshot ist ungültig: ${message}`);
}

function validateSiteContent(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) invalid('Objekt erwartet.');
  if (snapshot.format !== SNAPSHOT_FORMAT) invalid(`Format ${SNAPSHOT_FORMAT} erwartet.`);
  if (!snapshot.settings || typeof snapshot.settings !== 'object' || Array.isArray(snapshot.settings)) {
    invalid('settings fehlt.');
  }
  for (const [key, value] of Object.entries(snapshot.settings)) {
    if (typeof value !== 'string') invalid(`Einstellung ${key} muss ein Text sein.`);
  }
  if (snapshot.settings.setup_complete !== '1') {
    invalid('Die Website ist nicht eingerichtet (setup_complete fehlt).');
  }
  for (const name of ['team', 'services', 'incidents']) {
    if (!Array.isArray(snapshot[name])) invalid(`${name} muss eine Liste sein.`);
  }
  for (const member of snapshot.team) {
    if (!Number.isInteger(member.id) || typeof member.name !== 'string' || typeof member.role !== 'string') {
      invalid('Teammitglied ohne id, name oder role.');
    }
  }
  for (const service of snapshot.services) {
    if (!Number.isInteger(service.id) || typeof service.name !== 'string' || typeof service.status !== 'string') {
      invalid('Statusdienst ohne id, name oder status.');
    }
  }
  for (const incident of snapshot.incidents) {
    if (!Number.isInteger(incident.id) || typeof incident.title !== 'string' || typeof incident.status !== 'string') {
      invalid('Meldung ohne id, title oder status.');
    }
  }
  return snapshot;
}

// Schreibt den Inhaltssnapshot in eine frische Datenbank (In-Memory nach seedDefaults).
function applySiteContent(db, snapshot) {
  validateSiteContent(snapshot);
  const now = new Date().toISOString();

  const upsertSetting = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );
  for (const key of Object.keys(snapshot.settings).sort()) {
    upsertSetting.run(key, snapshot.settings[key], now);
  }

  db.prepare('DELETE FROM team_members').run();
  const insertMember = db.prepare(
    `INSERT INTO team_members (id, name, role, area, avatar, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const member of snapshot.team) {
    insertMember.run(
      member.id,
      member.name,
      member.role,
      String(member.area || ''),
      String(member.avatar || ''),
      Number.isInteger(member.sort_order) ? member.sort_order : 0,
      now,
      now
    );
  }

  db.prepare('DELETE FROM services').run();
  const insertService = db.prepare(
    `INSERT INTO services (id, name, category, description, status, note, url, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const service of snapshot.services) {
    insertService.run(
      service.id,
      service.name,
      String(service.category || 'Plattform'),
      String(service.description || ''),
      service.status,
      String(service.note || ''),
      String(service.url || ''),
      Number.isInteger(service.sort_order) ? service.sort_order : 0,
      String(service.created_at || now),
      String(service.updated_at || now)
    );
  }

  db.prepare('DELETE FROM incidents').run();
  const insertIncident = db.prepare(
    `INSERT INTO incidents (id, title, body, severity, status, is_published, created_at, updated_at, resolved_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
  );
  for (const incident of snapshot.incidents) {
    insertIncident.run(
      incident.id,
      incident.title,
      String(incident.body || ''),
      String(incident.severity || 'minor'),
      incident.status,
      String(incident.created_at || now),
      String(incident.updated_at || now),
      incident.resolved_at ? String(incident.resolved_at) : null
    );
  }

  return snapshot;
}

module.exports = {
  SNAPSHOT_FORMAT,
  collectSiteContent,
  validateSiteContent,
  applySiteContent,
};
