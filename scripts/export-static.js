'use strict';

/**
 * Statischer Export der öffentlichen Seiten für GitHub Pages, Netlify und
 * andere reine Upload-Hoster.
 *
 * Die Node-App bleibt die Quelle der Wahrheit: Der Export startet sie mit
 * `staticExport: true`, ruft die öffentlichen Seiten ab und schreibt sie als
 * eigenständige HTML-Dateien in `dist/`. Als Datenquelle dient die lokale
 * eingerichtete Datenbank (`DATABASE_PATH` bzw. `data/nitronode.db`) – so
 * wandern Einstellungen, Farben, Team, Statusdienste, Logo/Favicon und
 * Team-Avatare aus dem Setup in den Export. Ohne lokale Datenbank wird der
 * versionierte Inhaltssnapshot `site-content.json` geladen. Demo-Daten werden
 * nie exportiert: Fehlt beides oder ist die Website nicht eingerichtet, bricht
 * der Export mit einer klaren Meldung ab.
 *
 * Alle internen Links und Assets werden relativ umgeschrieben, damit der
 * Export unter einem Unterpfad (GitHub Pages) genauso wie auf der Wurzel
 * eines Upload-Ordners funktioniert. Zusätzlich entsteht außerhalb von `dist/`
 * das Upload-Archiv `nitronode-static.zip` mit demselben Inhalt.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults } = require('../src/seed');
const { createApp } = require('../src/app');
const data = require('../src/data');
const siteSettings = require('../src/site-settings');
const { applySiteContent } = require('../src/site-content');

const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUT_DIR = path.resolve(process.env.EXPORT_OUT_DIR || path.join(ROOT, 'dist'));
const ZIP_FILE = path.resolve(
  process.env.EXPORT_ZIP_PATH || path.join(path.dirname(OUT_DIR), 'nitronode-static.zip')
);
const SITE_CONTENT_FILE = path.resolve(process.env.SITE_CONTENT_PATH || path.join(ROOT, 'site-content.json'));

// Der Export löscht das Zielverzeichnis vor dem Schreiben. Deshalb darf das Ziel
// weder das Wurzelverzeichnis noch das Projekt selbst oder ein Quellordner sein.
function assertSafeOutDir(outDir) {
  const rawResolved = path.resolve(outDir);
  const resolved = fs.existsSync(rawResolved) ? fs.realpathSync(rawResolved) : rawResolved;
  const rootReal = fs.realpathSync(ROOT);
  const publicReal = fs.realpathSync(PUBLIC_DIR);
  const defaultDist = path.join(rootReal, 'dist');

  if (resolved === path.parse(resolved).root) {
    throw new Error('EXPORT_OUT_DIR darf nicht das Wurzelverzeichnis sein.');
  }
  const relToRoot = path.relative(rootReal, resolved);
  if (relToRoot === '') {
    throw new Error('EXPORT_OUT_DIR darf nicht das Projektverzeichnis selbst sein.');
  }
  if (resolved === defaultDist) return;
  const relToPublic = path.relative(publicReal, resolved);
  if (relToPublic === '' || (!relToPublic.startsWith('..') && !path.isAbsolute(relToPublic))) {
    throw new Error('EXPORT_OUT_DIR darf nicht im Ordner public/ liegen.');
  }
  if (!relToRoot.startsWith('..') && !path.isAbsolute(relToRoot)) {
    throw new Error('EXPORT_OUT_DIR darf innerhalb des Projekts nur der Ordner dist/ sein.');
  }
}

// Das ZIP darf nicht im Exportordner selbst liegen, sonst würde es sich selbst enthalten.
function assertSafeZipPath(zipFile, outDir) {
  const rel = path.relative(path.resolve(outDir), path.resolve(zipFile));
  if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
    throw new Error('EXPORT_ZIP_PATH darf nicht innerhalb des Exportordners liegen.');
  }
}

const PAGES = [
  { route: '/', file: 'index.html', depth: 0 },
  { route: '/team', file: 'team/index.html', depth: 1 },
  { route: '/partner', file: 'partner/index.html', depth: 1 },
  { route: '/status', file: 'status/index.html', depth: 1 },
  { route: '/kontakt', file: 'kontakt/index.html', depth: 1 },
  { route: '/impressum', file: 'impressum/index.html', depth: 1 },
  { route: '/datenschutz', file: 'datenschutz/index.html', depth: 1 },
  { route: '/login', file: 'login/index.html', depth: 1 },
  // 404-Seite: von Netlify & Co. über netlify.toml als Fallback ausgeliefert.
  { route: '/__nitronode-404__', file: '404.html', depth: 0, status: 404 },
];

const KNOWN_DIRECTORIES = new Set([
  'team',
  'partner',
  'status',
  'kontakt',
  'impressum',
  'datenschutz',
  'login',
]);

const MIME_EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

// Assets, die nur zur Server-App (Admin/Setup) gehören, kommen nicht in den Upload-Ordner.
const EXCLUDED_PUBLIC_FILES = new Set(['css/admin.css', 'css/setup.css', 'js/setup.js']);

function prefixFor(depth) {
  return depth === 0 ? './' : '../'.repeat(depth);
}

// Wandelt einen internen Root-Pfad in eine relative URL um.
function staticUrl(rawValue, depth, assetMap) {
  if (typeof rawValue !== 'string') return rawValue;
  if (!rawValue.startsWith('/') || rawValue.startsWith('//')) return rawValue;

  const match = rawValue.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  const pathname = match ? match[1] : rawValue;
  let query = match && match[2] ? match[2] : '';
  let hash = match && match[3] ? match[3] : '';
  let mapped = '';

  // Aus der Datenbank exportierte Bilder (Logo, Favicon, Team-Avatare) tragen
  // eine Dateiendung, damit jeder Webhost den richtigen Content-Type liefert.
  if (assetMap && assetMap.has(pathname)) {
    return `${prefixFor(depth)}${assetMap.get(pathname)}${query}${hash}`;
  }

  if (pathname === '/' || pathname === '') {
    mapped = '';
  } else if (/^\/(login|register|konto|admin)(\/?$)/.test(pathname)) {
    mapped = 'login/';
    query = '';
    if (pathname.startsWith('/register') && !hash) hash = '#konto';
  } else {
    const clean = pathname.replace(/^\/+/, '');
    const first = clean.split('/')[0];
    if (KNOWN_DIRECTORIES.has(first) && !clean.endsWith('/')) {
      mapped = `${clean}/`;
    } else {
      mapped = clean;
    }
  }

  return `${prefixFor(depth)}${mapped}${query}${hash}`;
}

// Die 404-Seite wird von statischen Hosten unter beliebigen verschachtelten
// Pfaden ausgeliefert (z. B. /foo/bar oder /nitronode-website/foo/bar). Relative
// Assets wie ./css/site.css würden dann unter /foo/css/... gesucht und mit 404
// scheitern. Deshalb entfernt der Export die relativen Asset-Tags aus dem HTML
// (sonst lädt der Browser sie schon beim Vorauslesen falsch) und lädt sie per
// Skript erst nach Ermittlung der echten Website-Wurzel nach.
function buildNotFoundScript(assets) {
  return [
    '(function () {',
    `  var assets = ${JSON.stringify(assets)};`,
    '  var base = "/";',
    '  try {',
    '    var parts = location.pathname.split("/").filter(Boolean);',
    '    for (var i = 0; i <= parts.length; i += 1) {',
    '      var candidate = "/" + parts.slice(0, i).join("/") + (i ? "/" : "");',
    '      var xhr = new XMLHttpRequest();',
    '      xhr.open("GET", candidate + "404.html", false);',
    '      xhr.send(null);',
    '      if (xhr.status === 200 && xhr.responseText.indexOf("error-page") !== -1) {',
    '        base = candidate;',
    '        break;',
    '      }',
    '    }',
    '  } catch (error) {}',
    '  try {',
    '    var baseTag = document.createElement("base");',
    '    baseTag.setAttribute("href", base);',
    '    document.head.appendChild(baseTag);',
    '    if (assets.favicon) {',
    '      var icon = document.createElement("link");',
    '      icon.setAttribute("rel", "icon");',
    '      icon.setAttribute("href", assets.favicon.href);',
    '      icon.setAttribute("type", assets.favicon.type);',
    '      document.head.appendChild(icon);',
    '    }',
    '    (assets.stylesheets || []).forEach(function (href) {',
    '      var link = document.createElement("link");',
    '      link.setAttribute("rel", "stylesheet");',
    '      link.setAttribute("href", href);',
    '      document.head.appendChild(link);',
    '    });',
    '    if (assets.script) {',
    '      var script = document.createElement("script");',
    '      script.setAttribute("src", assets.script);',
    '      script.setAttribute("defer", "");',
    '      document.head.appendChild(script);',
    '    }',
    '  } catch (error) {}',
    '})();',
  ].join('\n');
}

// Schreibt href/src/action für interne Root-URLs relativ um.
function rewriteHtml(html, depth, assetMap) {
  return html.replace(/\b(href|src|action)="(\/[^"]*)"/g, function (full, attribute, value) {
    return `${attribute}="${staticUrl(value, depth, assetMap)}"`;
  });
}

// Entfernt die relativen Asset-Tags aus der 404-Seite und fügt das Skript ein,
// das sie nach der Wurzel-Erkennung dynamisch nachlädt.
function prepareNotFoundHtml(html) {
  const assets = { stylesheets: [], favicon: null, script: null };
  let out = html;
  out = out.replace(/[ \t]*<link rel="stylesheet" href="([^"]+)">\r?\n?/g, function (match, href) {
    assets.stylesheets.push(href);
    return '';
  });
  out = out.replace(/[ \t]*<link rel="preload" [^>]*>\r?\n?/g, '');
  out = out.replace(/[ \t]*<link rel="icon" href="([^"]+)" type="([^"]+)">\r?\n?/g, function (match, href, type) {
    assets.favicon = { href, type };
    return '';
  });
  out = out.replace(/[ \t]*<script src="([^"]+)" defer><\/script>\r?\n?/g, function (match, src) {
    assets.script = src;
    return '';
  });
  if (!assets.stylesheets.length || !assets.script || !out.includes('</head>')) {
    throw new Error('404-Seite konnte nicht für verschachtelte Pfade vorbereitet werden.');
  }
  const script = buildNotFoundScript(assets);
  out = out.replace('</head>', `  <script>${script}</script>\n</head>`);
  return { html: out, script };
}

function addNotFoundCspHash(headersText, script) {
  if (!headersText.includes("script-src 'self'")) {
    throw new Error("_headers enthält keine script-src-Regel für den 404-CSP-Hash.");
  }
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  return headersText.replace("script-src 'self'", `script-src 'self' 'sha256-${hash}'`);
}

// Öffnet die Datenquelle für den Export: die lokale, eingerichtete SQLite-Datenbank
// oder den versionierten Inhaltssnapshot site-content.json. Demo-Daten werden nie
// exportiert. Es werden nur öffentliche Inhalte gelesen; Nutzer, Sitzungen und
// Kontaktnachrichten werden nicht exportiert.
function openExportDatabase(config) {
  const dbPath = config.dbPath;
  if (dbPath && dbPath !== ':memory:' && fs.existsSync(dbPath) && fs.statSync(dbPath).isFile()) {
    const db = openDatabase(dbPath);
    seedDefaults(db);
    if (data.getSetting(db, 'setup_complete') === '1') {
      return { db, source: 'database', label: `${path.relative(ROOT, dbPath) || dbPath} (Datenbank)` };
    }
    db.close();
    console.log(`  Hinweis        -> ${path.relative(ROOT, dbPath) || dbPath} ist nicht eingerichtet und wird nicht exportiert.`);
  }

  if (fs.existsSync(SITE_CONTENT_FILE) && fs.statSync(SITE_CONTENT_FILE).isFile()) {
    const snapshot = JSON.parse(fs.readFileSync(SITE_CONTENT_FILE, 'utf8'));
    const db = openDatabase(':memory:');
    seedDefaults(db);
    applySiteContent(db, snapshot);
    return {
      db,
      source: 'snapshot',
      label: `${path.relative(ROOT, SITE_CONTENT_FILE) || SITE_CONTENT_FILE} (Inhaltssnapshot)`,
    };
  }

  throw new Error(
    'Keine echte Datenquelle für den statischen Export gefunden: Die lokale Datenbank ist nicht eingerichtet oder fehlt, und site-content.json fehlt. Bitte das Setup abschließen und "npm run content:export" ausführen.'
  );
}

// Sammelt Theme-CSS und Bilder aus der Datenbank für den statischen Export.
function collectBranding(db) {
  const settings = data.readSettings(db);
  const assetMap = new Map();
  const files = [];

  function addImage(url, targetBase, dataUri) {
    const decoded = siteSettings.decodeImageDataUri(dataUri);
    if (!decoded) return;
    const ext = MIME_EXTENSIONS[decoded.mime];
    if (!ext) return;
    const target = `${targetBase}.${ext}`;
    assetMap.set(url, target);
    files.push({ file: target, buffer: decoded.buffer });
  }

  addImage('/branding/logo', 'branding/logo', settings.logo_data);
  addImage('/branding/favicon', 'branding/favicon', settings.favicon_data);
  for (const member of data.listTeam(db)) {
    addImage(`/media/team/${member.id}`, `media/team/${member.id}`, member.avatar);
  }

  const themeCss = siteSettings.themeCss(settings);
  return {
    assetMap,
    files,
    themeCss,
  };
}

function startServer(app) {
  return new Promise(function (resolve, reject) {
    const server = http.createServer(app);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', function () {
      resolve(server);
    });
  });
}

// --- Kleiner ZIP-Writer (DEFLATE, ohne externe Abhängigkeit) -----------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time: time & 0xffff, date: day & 0xffff };
}

function listFiles(dir) {
  const result = [];
  (function walk(current, relative) {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) result.push({ name: rel, full });
    }
  })(dir, '');
  return result;
}

// Schreibt alle Dateien aus sourceDir als ZIP (Dateinamen mit relativen Pfaden).
function writeZip(sourceDir, zipFile) {
  const files = listFiles(sourceDir);
  const chunks = [];
  const central = [];
  const { time, date } = dosDateTime(new Date());
  let offset = 0;

  for (const file of files) {
    const nameBuffer = Buffer.from(file.name, 'utf8');
    const content = fs.readFileSync(file.full);
    const compressed = zlib.deflateRawSync(content, { level: 9 });
    const useDeflate = compressed.length < content.length;
    const payload = useDeflate ? compressed : content;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(content);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 Dateinamen
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt16LE(time, 12);
    entry.writeUInt16LE(date, 14);
    entry.writeUInt32LE(checksum, 16);
    entry.writeUInt32LE(payload.length, 20);
    entry.writeUInt32LE(content.length, 24);
    entry.writeUInt16LE(nameBuffer.length, 28);
    entry.writeUInt16LE(0, 30);
    entry.writeUInt16LE(0, 32);
    entry.writeUInt16LE(0, 34);
    entry.writeUInt16LE(0, 36);
    entry.writeUInt32LE(0, 38);
    entry.writeUInt32LE(offset, 42);

    chunks.push(local, nameBuffer, payload);
    central.push(entry, nameBuffer);
    offset += local.length + nameBuffer.length + payload.length;
  }

  const centralBuffer = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(zipFile), { recursive: true });
  fs.writeFileSync(zipFile, Buffer.concat([...chunks, centralBuffer, eocd]));
  return files.length;
}

async function exportStatic() {
  assertSafeOutDir(OUT_DIR);
  assertSafeZipPath(ZIP_FILE, OUT_DIR);

  // Der Export braucht keine Produktions-Secrets; die In-Memory-Datenbank wird frisch befüllt.
  const env = { ...process.env, NODE_ENV: 'development' };
  if (!env.DATABASE_PATH) env.DATABASE_PATH = path.join(ROOT, 'data', 'nitronode.db');
  const baseConfig = loadConfig(env);
  const config = { ...baseConfig, staticExport: true, cookieSecure: false };

  const { db, label: sourceLabel } = openExportDatabase(config);
  const { assetMap, files: brandFiles, themeCss } = collectBranding(db);
  const app = createApp({ db, config });
  const server = await startServer(app);

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    fs.rmSync(OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.cpSync(PUBLIC_DIR, OUT_DIR, {
      recursive: true,
      filter(source) {
        const rel = path.relative(PUBLIC_DIR, source).split(path.sep).join('/');
        return !EXCLUDED_PUBLIC_FILES.has(rel);
      },
    });
    fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '');
    // Die proprietäre Lizenz gehört auch in den statischen Export (und in den ZIP-Upload).
    const licenseFile = path.join(ROOT, 'LICENSE.md');
    if (!fs.existsSync(licenseFile)) {
      throw new Error('LICENSE.md fehlt im Projektwurzelverzeichnis.');
    }
    fs.copyFileSync(licenseFile, path.join(OUT_DIR, 'LICENSE.md'));
    // Theme-CSS und Bilder aus der Datenbank mitschreiben, damit die Links im Export auflösen.
    fs.mkdirSync(path.join(OUT_DIR, 'branding'), { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, 'branding', 'theme.css'), themeCss, 'utf8');
    for (const asset of brandFiles) {
      const target = path.join(OUT_DIR, asset.file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, asset.buffer);
      console.log(`  Asset          -> ${asset.file}`);
    }

    let notFoundScript = '';
    for (const page of PAGES) {
      const response = await fetch(`${baseUrl}${page.route}`, { redirect: 'manual' });
      const expectedStatus = page.status || 200;
      if (response.status !== expectedStatus) {
        throw new Error(`Export von ${page.route} fehlgeschlagen: HTTP ${response.status}`);
      }
      let html = await response.text();
      html = rewriteHtml(html, page.depth, assetMap);
      if (page.file === '404.html') {
        const prepared = prepareNotFoundHtml(html);
        html = prepared.html;
        notFoundScript = prepared.script;
      }
      const target = path.join(OUT_DIR, page.file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, html, 'utf8');
      console.log(`  ${page.route.replace('/__nitronode-404__', '/404').padEnd(14)} -> ${page.file}`);
    }
    // 404-Assets funktionieren auch unter verschachtelten Pfaden: CSP-Hash für das Wurzel-Skript eintragen.
    if (!notFoundScript) throw new Error('404-Seite wurde nicht exportiert.');
    const headersPath = path.join(OUT_DIR, '_headers');
    const headersText = fs.readFileSync(headersPath, 'utf8');
    fs.writeFileSync(headersPath, addNotFoundCspHash(headersText, notFoundScript), 'utf8');
  } finally {
    await new Promise(function (resolve) {
      server.close(resolve);
    });
    db.close();
  }

  const zipEntries = writeZip(OUT_DIR, ZIP_FILE);
  console.log(`Datenquelle: ${sourceLabel}`);
  const relativeOut = path.relative(ROOT, OUT_DIR) || '.';
  const relativeZip = path.relative(ROOT, ZIP_FILE) || path.basename(ZIP_FILE);
  console.log(`Statischer ZIP-Export: ${relativeZip} (${zipEntries} Dateien)`);
  console.log(`Statischer Export abgeschlossen: ${relativeOut}`);
}

module.exports = { buildNotFoundScript, prepareNotFoundHtml, addNotFoundCspHash };

if (require.main === module) {
  exportStatic().catch(function (error) {
    console.error('Statischer Export fehlgeschlagen:', error.message);
    process.exit(1);
  });
}
