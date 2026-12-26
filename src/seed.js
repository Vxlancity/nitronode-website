'use strict';

const bcrypt = require('bcryptjs');
const { DEFAULT_SETTINGS } = require('./data');
const { nowIso } = require('./helpers');

const DEFAULT_SERVICES = [
  {
    name: 'Hosting-Plattform',
    category: 'Kernsysteme',
    description: 'Bereitstellung und Erreichbarkeit der Hosting-Umgebung.',
    sort_order: 10,
  },
  {
    name: 'Netzwerk & Konnektivität',
    category: 'Kernsysteme',
    description: 'Anbindung und Datenübertragung unserer Dienste.',
    sort_order: 20,
  },
  {
    name: 'Support & Erreichbarkeit',
    category: 'Service',
    description: 'Annahme und Bearbeitung von Anfragen über unsere Support-Kanäle.',
    sort_order: 30,
  },
];

function seedDefaults(db) {
  const now = nowIso();
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, value, now);
  }

  const seeded = db.prepare("SELECT value FROM settings WHERE key = 'services_seeded'").get();
  if (!seeded) {
    const serviceCount = db.prepare('SELECT COUNT(*) AS count FROM services').get().count;
    if (serviceCount === 0) {
      const insertService = db.prepare(
        `INSERT INTO services (name, category, description, status, note, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, 'operational', '', ?, ?, ?)`
      );
      for (const service of DEFAULT_SERVICES) {
        insertService.run(
          service.name,
          service.category,
          service.description,
          service.sort_order,
          now,
          now
        );
      }
    }
    db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      'services_seeded',
      '1',
      now
    );
  }

  // Schema-Version festhalten, damit Migrationen und Updater den Stand erkennen.
  db.prepare('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
    'schema_version',
    '1',
    now
  );
}

function resolveAdminPassword(config) {
  const password = config.adminPassword || (config.allowDevAdminDefaults ? config.devAdminPassword : '');
  if (!password) {
    throw new Error(
      'ADMIN_PASSWORD fehlt. Bitte ADMIN_EMAIL und ADMIN_PASSWORD setzen und "npm run seed" ausführen.'
    );
  }
  if (!config.allowDevAdminDefaults && config.devAdminPassword && password === config.devAdminPassword) {
    throw new Error(
      'ADMIN_PASSWORD darf in Produktion nicht das bekannte Entwicklungs-Passwort sein. Bitte ein eigenes, starkes Passwort setzen.'
    );
  }
  if (password.length < 10 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD muss mindestens 10 und höchstens 72 Zeichen lang sein.');
  }
  return password;
}

function ensureAdmin(db, config, { resetPassword = false, actorName = 'System' } = {}) {
  const email = config.adminEmail;
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const now = nowIso();

  if (existing && !resetPassword) {
    if (existing.role !== 'admin') {
      throw new Error(
        `Die Adresse ${email} gehört bereits zu einem Konto ohne Admin-Rolle. Bitte eine andere ADMIN_EMAIL wählen.`
      );
    }
    return { email, created: false, reset: false };
  }

  const password = resolveAdminPassword(config);
  const passwordHash = bcrypt.hashSync(password, config.bcryptRounds);

  if (existing) {
    db.prepare(
      `UPDATE users
       SET password_hash = ?, role = 'admin', is_blocked = 0, failed_login_attempts = 0,
           locked_until = NULL, updated_at = ?
       WHERE id = ?`
    ).run(passwordHash, now, existing.id);
    // Nach einem Passwort-Reset dürfen alte Sitzungen nicht weiter gültig bleiben.
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
    db.prepare(
      `INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, details, created_at)
       VALUES (NULL, ?, 'admin.user.role', 'user', ?, ?, ?)`
    ).run(actorName, String(existing.id), `Admin-Passwort für ${email} zurückgesetzt`, now);
    return { email, created: false, reset: true };
  }

  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, is_blocked, created_at, updated_at)
       VALUES (?, ?, ?, 'admin', 0, ?, ?)`
    )
    .run('Vxlancity', email, passwordHash, now, now);

  db.prepare(
    `INSERT INTO audit_log (actor_id, actor_name, action, target_type, target_id, details, created_at)
     VALUES (NULL, ?, 'admin.user.role', 'user', ?, ?, ?)`
  ).run(actorName, String(result.lastInsertRowid), `Admin-Konto ${email} angelegt`, now);

  return { email, created: true, reset: false };
}

// Beim ersten Start: Admin nur anlegen, wenn noch gar keine Nutzer existieren.
function ensureInitialAdmin(db, config) {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return null;
  return ensureAdmin(db, config);
}

module.exports = { seedDefaults, ensureAdmin, ensureInitialAdmin, resolveAdminPassword, DEFAULT_SERVICES };
