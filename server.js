'use strict';

require('dotenv').config({ quiet: true });

const { loadConfig } = require('./src/config');
const { openDatabase } = require('./src/db');
const { seedDefaults, ensureInitialAdmin } = require('./src/seed');
const { createApp } = require('./src/app');

function main() {
  const config = loadConfig(process.env);
  const db = openDatabase(config.dbPath);
  seedDefaults(db);
  const adminInfo = ensureInitialAdmin(db, config);

  const app = createApp({ db, config });

  const server = app.listen(config.port, config.host, () => {
    console.log(`NitroNode läuft auf http://${config.host}:${config.port} (${config.nodeEnv}).`);
    console.log(`Datenbank: ${config.dbPath}`);
    if (adminInfo && adminInfo.created) {
      console.log(`Admin-Konto angelegt: ${adminInfo.email}`);
      if (!config.isProd && !config.adminPassword) {
        console.log('Lokales Standard-Passwort verwendet – siehe README, Abschnitt „Lokaler Start“.');
      }
    }
  });

  if (config.isProd && config.trustProxy === false) {
    console.warn(
      'Hinweis: TRUST_PROXY ist in Produktion nicht gesetzt. Hinter nginx/Caddy bitte TRUST_PROXY=1 setzen, sonst teilen sich alle Nutzer dieselbe Rate-Limit-Adresse.'
    );
  }

  const cleanupTimer = setInterval(() => app.locals.sessionStore.cleanup(), 15 * 60 * 1000);
  cleanupTimer.unref();

  // Wird vom Adminbereich „Updates“ nach einem Update gerufen: Prozess sauber beenden,
  // damit systemd, PM2, Pterodactyl oder das Panel die App mit dem neuen Code neu startet.
  app.locals.requestRestart = () => {
    console.log('Neustart nach Update wird angestoßen …');
    setTimeout(() => shutdown('UPDATE'), 300);
  };

  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(cleanupTimer);
    console.log(`\n${signal} empfangen, Server wird beendet …`);
    server.close(() => {
      try {
        db.close();
      } catch {
        // Datenbank war bereits geschlossen.
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

try {
  main();
} catch (error) {
  console.error('Start fehlgeschlagen:', error.message);
  process.exit(1);
}
