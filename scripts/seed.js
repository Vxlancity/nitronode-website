'use strict';

require('dotenv').config({ quiet: true });

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin } = require('../src/seed');

function main() {
  const config = loadConfig(process.env);
  const db = openDatabase(config.dbPath);
  seedDefaults(db);

  const resetPassword = process.env.RESET_ADMIN_PASSWORD === '1' || process.env.RESET_ADMIN_PASSWORD === 'true';
  const result = ensureAdmin(db, config, { resetPassword, actorName: 'Seed-Skript' });

  console.log(`Datenbank: ${config.dbPath}`);
  console.log(`Admin-Konto: ${result.email}`);
  if (result.created) console.log('Status: neu angelegt.');
  else if (result.reset) console.log('Status: Admin-Rolle bestätigt und Passwort zurückgesetzt.');
  else console.log('Status: bestand bereits – Passwort nicht verändert. Für einen Reset RESET_ADMIN_PASSWORD=1 setzen.');
  if (config.allowDevAdminDefaults && !config.adminPassword && (result.created || result.reset)) {
    console.log(`Lokales Standard-Passwort: ${config.devAdminPassword}`);
  }
  db.close();
}

try {
  main();
} catch (error) {
  console.error('Seed fehlgeschlagen:', error.message);
  process.exit(1);
}
