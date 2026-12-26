'use strict';

/**
 * Updater für den Adminbereich.
 *
 * Ablauf eines Updates:
 *   1. Release-Informationen von der Update-Quelle holen (Standard: GitHub-Repo).
 *   2. Update-Archiv (nitronode-<version>.tar.gz) herunterladen und prüfen
 *      (SHA-256 aus GitHub-Digest oder checksums.txt, optional Ed25519-Signatur).
 *   3. SQLite-Datenbank sichern (backup-API von better-sqlite3).
 *   4. App-Dateien sichern und das Archiv sicher entpacken und einspielen.
 *   5. Abhängigkeiten installieren (npm ci --omit=dev) und Migrationen ausführen.
 *   6. Neustart durch die Prozessverwaltung anstoßen (systemd, PM2, Pterodactyl).
 *
 * Bei einem Fehler werden die vorherigen App-Dateien wiederhergestellt; das
 * Datenbank-Backup bleibt erhalten.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const { migrate } = require('./db');

const PROTECTED_NAMES = new Set(['node_modules', '.git', 'data', 'dist', 'backups', '.qa', 'shots']);
const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

class UpdateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UpdateError';
  }
}

let updateRunning = false;

function isUpdateRunning() {
  return updateRunning;
}

function normalizeVersion(value) {
  return String(value || '').trim().replace(/^v/i, '');
}

function compareVersions(a, b) {
  const parse = (value) =>
    normalizeVersion(value)
      .split(/[.+-]/)
      .slice(0, 3)
      .map((part) => {
        const number = Number.parseInt(part, 10);
        return Number.isFinite(number) ? number : 0;
      });
  const left = parse(a);
  const right = parse(b);
  for (let index = 0; index < 3; index += 1) {
    const l = left[index] || 0;
    const r = right[index] || 0;
    if (l > r) return 1;
    if (l < r) return -1;
  }
  return 0;
}

// Erkennt, wie die App betrieben wird, und ob ein Neustart automatisch klappt.
function getRuntimeInfo(env = process.env) {
  if (env.P_SERVER_UUID || env.P_SERVER_LOCATION || env.PTERODACTYL) {
    return {
      kind: 'pterodactyl',
      label: 'Pterodactyl (Wings)',
      autoRestart: true,
      hint: 'Pterodactyl startet den Server-Prozess automatisch neu. Falls der Server nicht von allein hochkommt, im Panel unter „Konsole“ auf „Start“ klicken.',
    };
  }
  if (env.pm_id !== undefined || env.PM2_HOME || env.pm_exec_path) {
    return {
      kind: 'pm2',
      label: 'PM2',
      autoRestart: true,
      hint: 'PM2 startet den Prozess neu. Falls nicht: „pm2 restart nitronode“ ausführen.',
    };
  }
  if (env.INVOCATION_ID || env.JOURNAL_STREAM || env.SYSTEMD_EXEC_PID) {
    return {
      kind: 'systemd',
      label: 'systemd',
      autoRestart: true,
      hint: 'systemd startet den Dienst neu. Falls nicht: „systemctl restart nitronode“ ausführen.',
    };
  }
  return {
    kind: 'direct',
    label: 'Direkter Prozess (ohne Prozessverwaltung)',
    autoRestart: false,
    hint: 'Der Prozess wird nicht überwacht. Bitte den Server nach dem Update neu starten: „systemctl restart nitronode“, „pm2 restart nitronode“ oder den Prozess neu starten.',
  };
}

function parseSource(source) {
  const raw = String(source || '').trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  if (!raw) throw new UpdateError('UPDATE_SOURCE ist nicht gesetzt.');
  let match = raw.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/i);
  if (match) return { owner: match[1], repo: match[2] };
  match = raw.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (match) return { owner: match[1], repo: match[2] };
  throw new UpdateError(
    'UPDATE_SOURCE muss ein GitHub-Repository sein (https://github.com/owner/repo oder owner/repo).'
  );
}

function releaseEndpoint(source, apiBase) {
  if (apiBase) return `${String(apiBase).replace(/\/+$/, '')}/releases/latest`;
  const { owner, repo } = parseSource(source);
  return `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
}

function describeVerification(config) {
  const parts = ['SHA-256 (GitHub-Digest oder checksums.txt)'];
  if (config.updateSigningPublicKey) parts.push('Ed25519-Signatur (Pflicht)');
  let text = parts.join(' + ');
  if (config.updateAllowUnverified) text += ' · ungeprüfte Archive nur als Notfall erlaubt';
  return text;
}

function backupDirectory(config) {
  if (!config.dbPath || config.dbPath === ':memory:') return '';
  return path.join(path.dirname(path.resolve(config.dbPath)), 'backups');
}

async function checkForUpdate(config, { fetchImpl = fetch } = {}) {
  const url = releaseEndpoint(config.updateSource, config.updateApiBase);
  let response;
  try {
    response = await fetchImpl(url, {
      headers: {
        'User-Agent': `NitroNode/${config.appVersion}`,
        Accept: 'application/vnd.github+json',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new UpdateError(`Update-Quelle nicht erreichbar: ${error.message}`);
  }

  if (response.status === 404) {
    return {
      currentVersion: config.appVersion,
      latestVersion: config.appVersion,
      updateAvailable: false,
      noRelease: true,
      release: null,
    };
  }
  if (!response.ok) {
    throw new UpdateError(`Update-Quelle antwortet mit HTTP ${response.status}.`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new UpdateError('Antwort der Update-Quelle ist kein gültiges JSON.');
  }

  const latestVersion = normalizeVersion(payload.tag_name || payload.name || '');
  if (!/^\d+\.\d+\.\d+/.test(latestVersion)) {
    throw new UpdateError('Das neueste Release hat keine gültige Versionsnummer (erwartet z. B. v1.2.0).');
  }

  const assets = (Array.isArray(payload.assets) ? payload.assets : []).map((asset) => ({
    name: String(asset.name || ''),
    size: Number(asset.size) || 0,
    url: String(asset.browser_download_url || asset.url || ''),
    digest: typeof asset.digest === 'string' ? asset.digest : '',
  }));
  const archive =
    assets.find((asset) => /^nitronode-.*\.(tar\.gz|tgz)$/i.test(asset.name)) ||
    assets.find((asset) => /\.(tar\.gz|tgz)$/i.test(asset.name)) ||
    null;

  return {
    currentVersion: config.appVersion,
    latestVersion,
    updateAvailable: compareVersions(latestVersion, config.appVersion) > 0,
    noRelease: false,
    release: {
      version: latestVersion,
      tag: String(payload.tag_name || ''),
      name: String(payload.name || payload.tag_name || ''),
      notes: String(payload.body || '').slice(0, 20000),
      url: String(payload.html_url || ''),
      publishedAt: payload.published_at || null,
      prerelease: Boolean(payload.prerelease),
      archive: archive
        ? { name: archive.name, size: archive.size, url: archive.url, digest: archive.digest }
        : null,
      assets: assets.map((asset) => ({ name: asset.name, size: asset.size, url: asset.url })),
    },
  };
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function loadPublicKey(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (value.includes('BEGIN PUBLIC KEY')) return crypto.createPublicKey(value);
  let keyBytes;
  if (/^[0-9a-fA-F]{64}$/.test(value)) keyBytes = Buffer.from(value, 'hex');
  else keyBytes = Buffer.from(value, 'base64');
  if (keyBytes.length !== 32) {
    throw new UpdateError(
      'UPDATE_SIGNING_PUBLIC_KEY ist ungültig (Ed25519-Schlüssel mit 32 Byte als Hex/Base64 oder PEM erwartet).'
    );
  }
  return crypto.createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, keyBytes]),
    format: 'der',
    type: 'spki',
  });
}

async function downloadAsset(url, { fetchImpl = fetch, maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'User-Agent': 'nitronode-updater' },
      redirect: 'follow',
      signal: AbortSignal.timeout(60000),
    });
  } catch (error) {
    throw new UpdateError(`Download fehlgeschlagen: ${error.message}`);
  }
  if (!response.ok) throw new UpdateError(`Download fehlgeschlagen (HTTP ${response.status}).`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new UpdateError('Update-Datei ist unerwartet groß.');
  return buffer;
}

async function verifyDownload({ buffer, archiveName, release, config, fetchImpl }) {
  const publicKey = loadPublicKey(config.updateSigningPublicKey);
  const assets = release.assets || [];
  let method = '';

  let checksum = '';
  let checksumSource = '';
  if (release.archive && /^sha256:[0-9a-f]{64}$/i.test(release.archive.digest || '')) {
    checksum = release.archive.digest.slice(7).toLowerCase();
    checksumSource = 'GitHub-Digest';
  }
  if (!checksum) {
    const sumsAsset = assets.find((asset) =>
      /^(?:checksums?\.(?:txt|sha256)|sha256sums(?:\.txt)?)$/i.test(asset.name)
    );
    if (sumsAsset) {
      const text = (await downloadAsset(sumsAsset.url, { fetchImpl, maxBytes: 1024 * 1024 })).toString('utf8');
      for (const line of text.split(/\r?\n/)) {
        const match = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
        if (match && match[2].trim() === archiveName) {
          checksum = match[1].toLowerCase();
          checksumSource = sumsAsset.name;
          break;
        }
      }
    }
  }

  if (checksum) {
    if (sha256Hex(buffer) !== checksum) {
      throw new UpdateError(
        'Die Prüfsumme der Update-Datei stimmt nicht überein. Das Update wurde abgebrochen und nichts verändert.'
      );
    }
    method = `SHA-256 (${checksumSource})`;
  }

  if (publicKey) {
    const sigAsset = assets.find((asset) => asset.name === `${archiveName}.sig`);
    if (!sigAsset) {
      throw new UpdateError(
        'Für die Update-Datei fehlt die Signatur (.sig), obwohl UPDATE_SIGNING_PUBLIC_KEY gesetzt ist. Das Update wurde abgebrochen.'
      );
    }
    const signature = Buffer.from(
      (await downloadAsset(sigAsset.url, { fetchImpl, maxBytes: 64 * 1024 })).toString('utf8').trim(),
      'base64'
    );
    let valid = false;
    try {
      valid = crypto.verify(null, buffer, publicKey, signature);
    } catch {
      valid = false;
    }
    if (!valid) {
      throw new UpdateError(
        'Die Signatur der Update-Datei ist ungültig. Das Update wurde abgebrochen und nichts verändert.'
      );
    }
    method = method ? `${method} + Ed25519-Signatur` : 'Ed25519-Signatur';
  }

  if (!method) {
    if (config.updateAllowUnverified) return { ok: true, method: 'ungeprüft (UPDATE_ALLOW_UNVERIFIED=1)' };
    throw new UpdateError(
      'Für dieses Release gibt es weder eine SHA-256-Prüfsumme noch eine Signatur. Bitte im Release eine checksums.txt oder ein Asset mit Digest veröffentlichen (oder UPDATE_SIGNING_PUBLIC_KEY setzen). Nur im Notfall UPDATE_ALLOW_UNVERIFIED=1 erlauben.'
    );
  }
  return { ok: true, method };
}

function isProtectedPath(relativePath, name) {
  const top = String(relativePath).split(path.sep)[0];
  if (PROTECTED_NAMES.has(top)) return true;
  if (name === '.env' || name.startsWith('.env.')) return true;
  return false;
}

function copyTree(sourceRoot, destRoot, { skipProtected = false } = {}) {
  fs.mkdirSync(destRoot, { recursive: true });
  for (const entry of fs.readdirSync(sourceRoot, { withFileTypes: true })) {
    const sourcePath = path.join(sourceRoot, entry.name);
    const relative = path.relative(sourceRoot, sourcePath);
    if (skipProtected && isProtectedPath(relative, entry.name)) continue;
    if (entry.isSymbolicLink()) continue;
    const destPath = path.join(destRoot, entry.name);
    if (entry.isDirectory()) {
      copyTree(sourcePath, destPath, { skipProtected });
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(sourcePath, destPath);
    }
  }
}

// Entfernt alle App-Dateien (außer geschützten wie data/, .env, node_modules/),
// damit ein Rollback exakt den vorherigen Stand wiederherstellt.
function clearAppFiles(appRoot) {
  for (const entry of fs.readdirSync(appRoot, { withFileTypes: true })) {
    if (isProtectedPath(entry.name, entry.name)) continue;
    fs.rmSync(path.join(appRoot, entry.name), { recursive: true, force: true });
  }
}

function extractTarGz(archivePath, destDir) {
  const result = spawnSync(
    'tar',
    ['-xzf', archivePath, '-C', destDir, '--no-same-owner', '--no-same-permissions'],
    { encoding: 'utf8' }
  );
  if (result.error) {
    throw new UpdateError(`Archiv konnte nicht entpackt werden (tar nicht verfügbar?): ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new UpdateError(
      `Archiv konnte nicht entpackt werden: ${String(result.stderr || '').trim().slice(0, 300)}`
    );
  }

  const realDest = fs.realpathSync(destDir);
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        throw new UpdateError('Update-Archiv enthält symbolische Links. Das Update wurde abgebrochen.');
      }
      let real;
      try {
        real = fs.realpathSync(full);
      } catch {
        throw new UpdateError('Update-Archiv enthält ungültige Pfade. Das Update wurde abgebrochen.');
      }
      if (real !== realDest && !real.startsWith(realDest + path.sep)) {
        throw new UpdateError('Update-Archiv enthält ungültige Pfade. Das Update wurde abgebrochen.');
      }
      if (entry.isDirectory()) walk(full);
    }
  })(destDir);
}

function resolveArchiveRoot(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  if (entries.length === 1 && entries[0].isDirectory()) return path.join(dir, entries[0].name);
  return dir;
}

async function backupDatabase(db, dir, stamp) {
  if (!dir) return '';
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `nitronode-${stamp}.db`);
  if (typeof db.backup === 'function') {
    await db.backup(dest);
  } else {
    fs.copyFileSync(db.name, dest);
  }
  return dest;
}

function runNpmInstall(appRoot) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npm, ['ci', '--omit=dev', '--no-audit', '--no-fund'], {
    cwd: appRoot,
    encoding: 'utf8',
    timeout: 300000,
    env: process.env,
  });
  if (result.error) {
    throw new UpdateError(
      'npm ci konnte nicht gestartet werden (npm nicht im PATH?). Die vorherigen Dateien wurden automatisch wiederhergestellt.'
    );
  }
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || '')
      .trim()
      .split('\n')
      .slice(-3)
      .join(' ')
      .slice(0, 300);
    throw new UpdateError(
      `npm ci ist fehlgeschlagen: ${detail || 'unbekannter Fehler'}. Die vorherigen Dateien wurden automatisch wiederhergestellt.`
    );
  }
}

function runMigrations({ db, config, appRoot }) {
  if (config.dbPath === ':memory:') {
    migrate(db);
    return;
  }
  const script = path.join(appRoot, 'scripts', 'migrate.js');
  if (!fs.existsSync(script)) {
    throw new UpdateError(
      'Migrationsskript scripts/migrate.js fehlt im Update. Die vorherigen Dateien wurden automatisch wiederhergestellt.'
    );
  }
  const result = spawnSync(process.execPath, [script], {
    cwd: appRoot,
    encoding: 'utf8',
    timeout: 120000,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_PATH: path.resolve(config.dbPath),
      ADMIN_EMAIL: '',
      ADMIN_PASSWORD: '',
      SESSION_SECRET: '',
    },
  });
  if (result.error || result.status !== 0) {
    const detail = String((result && (result.stderr || result.stdout)) || '')
      .trim()
      .split('\n')
      .slice(-3)
      .join(' ')
      .slice(0, 300);
    throw new UpdateError(
      `Datenbank-Migration ist fehlgeschlagen: ${detail || 'unbekannter Fehler'}. Die vorherigen Dateien wurden automatisch wiederhergestellt; das Datenbank-Backup bleibt erhalten.`
    );
  }
}

async function applyRelease({
  db,
  config,
  release,
  fetchImpl = fetch,
  runInstall = !config.updateSkipInstall,
  appRoot = config.appRoot,
}) {
  if (updateRunning) {
    throw new UpdateError('Es läuft bereits ein Update. Bitte warte, bis es abgeschlossen ist.');
  }
  if (!release || !release.version) {
    throw new UpdateError('Keine Update-Informationen vorhanden.');
  }
  if (compareVersions(release.version, config.appVersion) <= 0) {
    throw new UpdateError(
      `Version ${release.version} ist nicht neuer als die installierte Version ${config.appVersion}.`
    );
  }
  if (!release.archive || !release.archive.url) {
    throw new UpdateError('Das Release enthält kein Update-Archiv (erwartet: nitronode-<version>.tar.gz).');
  }

  updateRunning = true;
  const runtime = getRuntimeInfo(process.env);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  let tmpDir = null;
  let backupPath = '';
  let appBackupPath = '';
  let copied = false;

  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-update-'));
    const archivePath = path.join(tmpDir, release.archive.name);
    const buffer = await downloadAsset(release.archive.url, { fetchImpl });
    fs.writeFileSync(archivePath, buffer);
    const verification = await verifyDownload({
      buffer,
      archiveName: release.archive.name,
      release,
      config,
      fetchImpl,
    });

    // 1. Datenbank sichern, bevor irgendetwas verändert wird.
    backupPath = await backupDatabase(db, backupDirectory(config), stamp);

    // 2. Archiv entpacken und prüfen.
    const extractDir = path.join(tmpDir, 'extract');
    fs.mkdirSync(extractDir);
    extractTarGz(archivePath, extractDir);
    const sourceRoot = resolveArchiveRoot(extractDir);
    const pkgPath = path.join(sourceRoot, 'package.json');
    if (!fs.existsSync(pkgPath) || !fs.existsSync(path.join(sourceRoot, 'server.js'))) {
      throw new UpdateError('Update-Archiv ist unvollständig (package.json oder server.js fehlt).');
    }
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    } catch {
      throw new UpdateError('package.json im Update-Archiv ist ungültig.');
    }
    if (pkg.name !== 'nitronode-website') {
      throw new UpdateError('Update-Archiv gehört nicht zu NitroNode (package.json name passt nicht).');
    }
    if (compareVersions(pkg.version, release.version) !== 0) {
      throw new UpdateError(
        `Versionskonflikt: Release ${release.version}, Archiv enthält ${pkg.version}.`
      );
    }

    // 3. App-Dateien sichern und neues Archiv einspielen.
    if (backupDirectory(config)) {
      appBackupPath = path.join(backupDirectory(config), `app-${stamp}`);
      fs.mkdirSync(appBackupPath, { recursive: true });
      copyTree(appRoot, appBackupPath, { skipProtected: true });
    }
    copied = true;
    clearAppFiles(appRoot);
    copyTree(sourceRoot, appRoot, { skipProtected: true });

    // 4. Abhängigkeiten installieren und Migrationen mit dem neuen Code ausführen.
    if (runInstall) runNpmInstall(appRoot);
    runMigrations({ db, config, appRoot });

    return {
      previousVersion: config.appVersion,
      version: normalizeVersion(pkg.version),
      verification: verification.method,
      backupPath,
      appBackupPath,
      migrated: config.dbPath !== ':memory:',
      restart: runtime.autoRestart,
      restartHint: runtime.hint,
      runtime: runtime.kind,
    };
  } catch (error) {
    if (copied && appBackupPath) {
      try {
        clearAppFiles(appRoot);
        copyTree(appBackupPath, appRoot, { skipProtected: false });
      } catch {
        // Wiederherstellung nicht möglich; der Rollback-Hinweis nennt die Backups.
      }
    }
    if (error instanceof UpdateError) {
      const restored = copied && appBackupPath ? ' Die vorherigen App-Dateien wurden wiederhergestellt.' : '';
      const backup = backupPath ? ` Datenbank-Backup: ${backupPath}.` : '';
      throw new UpdateError(`${error.message}${restored}${backup}`);
    }
    throw error;
  } finally {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    updateRunning = false;
  }
}

module.exports = {
  UpdateError,
  compareVersions,
  normalizeVersion,
  getRuntimeInfo,
  parseSource,
  releaseEndpoint,
  describeVerification,
  backupDirectory,
  checkForUpdate,
  verifyDownload,
  applyRelease,
  isUpdateRunning,
  loadPublicKey,
  sha256Hex,
};
