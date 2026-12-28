'use strict';

/**
 * Schreibt den öffentlichen Website-Inhalt aus der lokalen Datenbank in
 * `site-content.json`. Dieser Snapshot wird von `scripts/export-static.js`
 * verwendet, wenn keine lokale Datenbank vorhanden ist (z. B. in CI oder bei
 * Git-Builds der Hoster). So zeigen GitHub Pages und jeder andere Build die
 * echten Inhalte statt Demo-Daten.
 *
 * Aufruf: npm run content:export (oder node scripts/export-content.js)
 * DATABASE_PATH überschreibt die Datenbank (Standard: data/nitronode.db).
 * SITE_CONTENT_PATH überschreibt die Zieldatei (Standard: site-content.json).
 */

const fs = require('node:fs');
const path = require('node:path');

const { openDatabase } = require('../src/db');
const { seedDefaults } = require('../src/seed');
const data = require('../src/data');
const { collectSiteContent } = require('../src/site-content');

const ROOT = path.join(__dirname, '..');
const DEFAULT_DB = path.join(ROOT, 'data', 'nitronode.db');
const DEFAULT_SNAPSHOT = path.join(ROOT, 'site-content.json');

function exportSiteContent({ dbPath = DEFAULT_DB, snapshotFile = DEFAULT_SNAPSHOT, log = console.log } = {}) {
  const resolvedDb = path.resolve(dbPath);
  const resolvedSnapshot = path.resolve(snapshotFile);

  if (!fs.existsSync(resolvedDb) || !fs.statSync(resolvedDb).isFile()) {
    log(`Inhaltsexport: Keine lokale Datenbank (${path.relative(ROOT, resolvedDb) || resolvedDb}) – ${path.relative(ROOT, resolvedSnapshot) || resolvedSnapshot} bleibt unverändert.`);
    return { updated: false, reason: 'no-database', snapshot: null, file: resolvedSnapshot };
  }

  const db = openDatabase(resolvedDb);
  try {
    seedDefaults(db);
    if (data.getSetting(db, 'setup_complete') !== '1') {
      throw new Error(
        'Die lokale Datenbank ist noch nicht eingerichtet. Bitte zuerst das Setup abschließen (/setup) – der statische Export braucht echte Website-Inhalte.'
      );
    }
    const snapshot = collectSiteContent(db);
    const text = `${JSON.stringify(snapshot, null, 2)}\n`;
    let previous = null;
    try {
      previous = fs.readFileSync(resolvedSnapshot, 'utf8');
    } catch {
      previous = null;
    }
    const updated = previous !== text;
    if (updated) {
      fs.mkdirSync(path.dirname(resolvedSnapshot), { recursive: true });
      fs.writeFileSync(resolvedSnapshot, text, 'utf8');
    }
    log(
      `Inhaltsexport: ${path.relative(ROOT, resolvedSnapshot) || resolvedSnapshot} ` +
        `(${snapshot.team.length} Teammitglieder, ${snapshot.services.length} Statusdienste, ` +
        `${snapshot.incidents.length} Meldungen)${updated ? '' : ' – unverändert'}`
    );
    return { updated, reason: updated ? 'updated' : 'unchanged', snapshot, file: resolvedSnapshot };
  } finally {
    db.close();
  }
}

function main() {
  try {
    exportSiteContent({
      dbPath: process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : DEFAULT_DB,
      snapshotFile: process.env.SITE_CONTENT_PATH ? path.resolve(process.env.SITE_CONTENT_PATH) : DEFAULT_SNAPSHOT,
    });
  } catch (error) {
    console.error('Inhaltsexport fehlgeschlagen:', error.message);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { exportSiteContent, DEFAULT_DB, DEFAULT_SNAPSHOT };
