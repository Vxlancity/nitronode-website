'use strict';

require('dotenv').config({ quiet: true });

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');

// Öffnet die Datenbank und führt alle ausstehenden Migrationen aus.
// Wird vom Updater nach dem Austausch der Dateien als eigener Prozess gestartet,
// damit die Migrationen immer mit dem neuen Code laufen.
function main() {
  const config = loadConfig(process.env);
  const db = openDatabase(config.dbPath);
  const version = db.prepare('SELECT value FROM settings WHERE key = ?').get('schema_version');
  db.close();
  console.log(`Datenbank: ${config.dbPath}`);
  console.log(`Migrationen abgeschlossen (Schema-Version ${version ? version.value : '1'}).`);
}

try {
  main();
} catch (error) {
  console.error('Migration fehlgeschlagen:', error.message);
  process.exit(1);
}
