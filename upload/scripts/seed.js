'use strict';

require('dotenv').config({ quiet: true });

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults, ensureAdmin } = require('../src/seed');
const { getSetting } = require('../src/data');

function main() {
  const config = loadConfig(process.env);
  const db = openDatabase(config.dbPath);
  seedDefaults(db);

  // Standardweg: Demo-Daten anlegen, Admin-Konto entsteht im Browser-Setup unter /setup.
  // Optional (Altweg/Kompatibilität): SEED_ADMIN=1 legt den Admin per Umgebung an.
  const seedAdmin = ['1', 'true', 'yes', 'on'].includes(String(process.env.SEED_ADMIN || '').trim().toLowerCase());
  console.log(`Datenbank: ${config.dbPath}`);
  if (seedAdmin) {
    const resetPassword =
      process.env.RESET_ADMIN_PASSWORD === '1' || process.env.RESET_ADMIN_PASSWORD === 'true';
    const result = ensureAdmin(db, config, { resetPassword, actorName: 'Seed-Skript' });
    console.log(`Admin-Konto: ${result.email}`);
    if (result.created) console.log('Status: neu angelegt.');
    else if (result.reset) console.log('Status: Admin-Rolle bestätigt und Passwort zurückgesetzt.');
    else console.log('Status: bestand bereits – Passwort nicht verändert. Für einen Reset RESET_ADMIN_PASSWORD=1 setzen.');
    if (config.allowDevAdminDefaults && !config.adminPassword && (result.created || result.reset)) {
      console.log(`Lokales Standard-Passwort: ${config.devAdminPassword}`);
    }
  } else if (getSetting(db, 'setup_complete') !== '1') {
    console.log('Demo-Daten angelegt. Nächster Schritt: Setup im Browser unter /setup abschließen.');
  } else {
    console.log('Datenbank ist bereits eingerichtet.');
  }
  db.close();
}

try {
  main();
} catch (error) {
  console.error('Seed fehlgeschlagen:', error.message);
  process.exit(1);
}
