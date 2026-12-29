'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'moderator', 'user')),
  is_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  panel_username TEXT NOT NULL DEFAULT '',
  panel_user_id TEXT NOT NULL DEFAULT '',
  panel_user_uuid TEXT NOT NULL DEFAULT '',
  panel_created_at TEXT,
  email_verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  sess TEXT NOT NULL,
  user_id INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Plattform',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'maintenance', 'degraded', 'outage')),
  note TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'minor' CHECK (severity IN ('maintenance', 'minor', 'major', 'critical')),
  status TEXT NOT NULL DEFAULT 'investigating' CHECK (status IN ('scheduled', 'investigating', 'identified', 'monitoring', 'resolved')),
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_public ON incidents(is_published, status);

CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'done')),
  created_at TEXT NOT NULL,
  handled_at TEXT,
  handled_by INTEGER
);
CREATE INDEX IF NOT EXISTS idx_contact_messages_status ON contact_messages(status);

CREATE TABLE IF NOT EXISTS email_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_email_verifications_user_id ON email_verifications(user_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at);
`;

function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec(SCHEMA);
  // Bestehende Datenbanken aus Version 1 erhalten die neue Spalte für Dienst-Links.
  const serviceColumns = db.prepare('PRAGMA table_info(services)').all();
  if (!serviceColumns.some((column) => column.name === 'url')) {
    db.exec("ALTER TABLE services ADD COLUMN url TEXT NOT NULL DEFAULT ''");
  }
  // Version 1.4.0: Verknüpfung zum FeatherPanel-Konto (ohne Passwort).
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  const panelColumns = [
    ['panel_username', "ALTER TABLE users ADD COLUMN panel_username TEXT NOT NULL DEFAULT ''"],
    ['panel_user_id', "ALTER TABLE users ADD COLUMN panel_user_id TEXT NOT NULL DEFAULT ''"],
    ['panel_user_uuid', "ALTER TABLE users ADD COLUMN panel_user_uuid TEXT NOT NULL DEFAULT ''"],
    ['panel_created_at', 'ALTER TABLE users ADD COLUMN panel_created_at TEXT'],
  ];
  for (const [name, sql] of panelColumns) {
    if (!userColumns.some((column) => column.name === name)) db.exec(sql);
  }
  // Version 1.5.0: E-Mail-Bestätigung. Bestehende Konten gelten als bestätigt,
  // offene Bestätigungen bleiben bei NULL (nur bei der Erweiterung der Spalte).
  if (!userColumns.some((column) => column.name === 'email_verified_at')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified_at TEXT');
    db.exec('UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL');
  }
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('schema_version', '4', ?)
     ON CONFLICT(key) DO UPDATE SET value = '4', updated_at = excluded.updated_at`
  ).run(new Date().toISOString());
}

module.exports = { openDatabase, migrate };
