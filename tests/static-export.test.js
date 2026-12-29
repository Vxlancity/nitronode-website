'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { execFileSync, spawnSync } = require('node:child_process');

const { openDatabase } = require('../src/db');
const { seedDefaults } = require('../src/seed');
const { prepareNotFoundHtml } = require('../scripts/export-static');

const ROOT = path.join(__dirname, '..');
const SNAPSHOT_FILE = path.join(ROOT, 'site-content.json');

const EXPORTED_PAGES = new Map([
  ['index.html', '/'],
  ['team/index.html', '/team'],
  ['partner/index.html', '/partner'],
  ['status/index.html', '/status'],
  ['kontakt/index.html', '/kontakt'],
  ['impressum/index.html', '/impressum'],
  ['datenschutz/index.html', '/datenschutz'],
  ['login/index.html', '/login'],
  ['404.html', '/404'],
]);

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
  'base64'
);
const PNG_DATA_URI = `data:image/png;base64,${PNG_BYTES.toString('base64')}`;
const JPEG_DATA_URI = `data:image/jpeg;base64,${PNG_BYTES.toString('base64')}`;

// Führt das Wurzel-Skript der 404-Seite mit einer simulierten Website aus und
// liefert die ermittelte <base>-URL zurück.
function runNotFoundBaseScript(pathname, available404Paths) {
  const appended = [];
  const sandbox = {
    location: { pathname },
    XMLHttpRequest: function FakeXhr() {
      this.open = function (method, url) {
        this.url = url;
      };
      this.send = function () {
        this.status = available404Paths.has(this.url) ? 200 : 404;
        this.responseText = this.status === 200 ? '<body class="error-page"></body>' : '';
      };
    },
    document: {
      createElement: function () {
        return {
          setAttribute: function (name, value) {
            this[name] = value;
          },
        };
      },
      head: {
        appendChild: function (tag) {
          appended.push(tag);
        },
      },
    },
  };
  const sample = [
    '<head>',
    '  <link rel="icon" href="./favicon.svg" type="image/svg+xml">',
    '  <link rel="stylesheet" href="./css/site.css">',
    '  <script src="./js/site.js" defer></script>',
    '</head>',
  ].join('\n');
  const { script } = prepareNotFoundHtml(sample);
  vm.runInNewContext(script, sandbox);
  const baseTag = appended.find((tag) => tag.href && !tag.rel && !tag.src);
  assert.ok(baseTag, 'Skript muss ein <base>-Element einfügen');
  return baseTag.href;
}

function listDistFiles(dir) {
  const files = [];
  (function walk(current, relative) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      const rel = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) files.push(rel);
    }
  })(dir, '');
  return files;
}

// Liest ein ZIP über das zentrale Verzeichnis (ohne externe Werkzeuge) ein.
function readZipEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  assert.ok(eocd >= 0, 'ZIP-Enddatensatz fehlt');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  assert.equal(cdOffset + cdSize, eocd, 'ZIP-Zentralverzeichnis muss direkt vor dem Enddatensatz liegen');

  const entries = new Map();
  let pos = cdOffset;
  for (let i = 0; i < count; i += 1) {
    assert.equal(buf.readUInt32LE(pos), 0x02014b50, 'ZIP-Eintrag im Zentralverzeichnis erwartet');
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    assert.equal(buf.readUInt32LE(localOffset), 0x04034b50, `Lokaler ZIP-Kopf fehlt: ${name}`);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    const content = method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw);
    assert.equal(content.length, uncompSize, `ZIP-Größe stimmt nicht: ${name}`);
    if (typeof zlib.crc32 === 'function') {
      assert.equal(zlib.crc32(content) >>> 0, crc, `ZIP-PRÜFSUMME stimmt nicht: ${name}`);
    }
    assert.equal(entries.has(name), false, `ZIP-Eintrag doppelt: ${name}`);
    entries.set(name, content);
  }
  assert.equal(pos, eocd, 'ZIP-Zentralverzeichnis muss vollständig gelesen sein');
  return entries;
}

function assertZipMatchesDist(zipPath, distDir) {
  const entries = readZipEntries(zipPath);
  const distFiles = listDistFiles(distDir);
  assert.deepEqual([...entries.keys()].sort(), [...distFiles].sort(), 'ZIP muss dieselben Dateien wie dist/ enthalten');
  for (const file of distFiles) {
    assert.ok(entries.get(file).equals(fs.readFileSync(path.join(distDir, file))), `ZIP-Inhalt weicht ab: ${file}`);
  }
  assert.equal(fs.existsSync(path.join(distDir, 'nitronode-static.zip')), false, 'ZIP darf nicht in dist/ liegen');
}

function exportEnv({ outDir, zipPath, dbPath, siteContentPath }) {
  return {
    ...process.env,
    EXPORT_OUT_DIR: outDir,
    EXPORT_ZIP_PATH: zipPath,
    DATABASE_PATH: dbPath,
    SITE_CONTENT_PATH: siteContentPath || SNAPSHOT_FILE,
    NODE_ENV: 'development',
  };
}

function runExport({ outDir, zipPath, dbPath, siteContentPath }) {
  return execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'export-static.js')], {
    cwd: ROOT,
    env: exportEnv({ outDir, zipPath, dbPath, siteContentPath }),
    encoding: 'utf8',
    timeout: 60000,
  });
}

function runExportRaw({ outDir, zipPath, dbPath, siteContentPath }) {
  return spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'export-static.js')], {
    cwd: ROOT,
    env: exportEnv({ outDir, zipPath, dbPath, siteContentPath }),
    encoding: 'utf8',
    timeout: 60000,
  });
}

function runContentExport({ dbPath, snapshotFile }) {
  return execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'export-content.js')], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_PATH: dbPath, SITE_CONTENT_PATH: snapshotFile, NODE_ENV: 'development' },
    encoding: 'utf8',
    timeout: 60000,
  });
}

// Kleiner statischer Server wie GitHub Pages: liefert dist/ nur unter /nitronode-website/,
// unbekannte Pfade bekommen 404.html mit Status 404. So wird geprüft, dass der Server-Ordner
// upload/ nicht Teil der Demo ist und unter der Demo-URL nicht erreichbar ist.
function startDemoServer(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const { pathname } = new URL(req.url, 'http://127.0.0.1');
      const send = (status, file, type) => {
        const body = fs.readFileSync(file);
        res.writeHead(status, { 'content-type': type, 'content-length': body.length });
        res.end(body);
      };
      const notFound = () => send(404, path.join(distDir, '404.html'), 'text/html; charset=utf-8');
      if (pathname !== '/nitronode-website' && !pathname.startsWith('/nitronode-website/')) return notFound();
      let rel = pathname.slice('/nitronode-website/'.length);
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const target = path.resolve(distDir, rel);
      const realDist = fs.realpathSync(distDir);
      if (target !== realDist && !target.startsWith(realDist + path.sep)) return notFound();
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return notFound();
      const ext = path.extname(target);
      const type = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.css' ? 'text/css' : ext === '.md' ? 'text/markdown; charset=utf-8' : 'application/octet-stream';
      return send(200, target, type);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}/nitronode-website/` });
    });
  });
}

test('Statischer Export für statische Hoster: echte Inhalte, sauberer Ordner, ZIP und 404', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-export-'));
  const outDir = path.join(tmpRoot, 'dist');
  const zipPath = path.join(tmpRoot, 'nitronode-static.zip');
  const dbPath = path.join(tmpRoot, 'keine-datenbank', 'nitronode.db');

  try {
    const log = runExport({ outDir, zipPath, dbPath });
    assert.match(log, /Statischer Export abgeschlossen/);
    assert.match(log, /Statischer ZIP-Export: .*nitronode-static\.zip/);
    assert.match(log, /Datenquelle: .*site-content\.json \(Inhaltssnapshot\)/);
    assert.equal(fs.existsSync(dbPath), false, 'Ohne lokale Datenbank darf keine DB-Datei angelegt werden');

    for (const file of EXPORTED_PAGES.keys()) {
      assert.ok(fs.existsSync(path.join(outDir, file)), `${file} muss exportiert werden`);
    }

    assert.ok(fs.existsSync(path.join(outDir, '.nojekyll')), '.nojekyll muss vorhanden sein');
    assert.ok(fs.existsSync(path.join(outDir, '_headers')), '_headers muss vorhanden sein');
    assert.ok(fs.existsSync(path.join(outDir, 'LICENSE.md')), 'LICENSE.md muss im statischen Export liegen');
    assert.equal(
      fs.readFileSync(path.join(outDir, 'LICENSE.md'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'LICENSE.md'), 'utf8'),
      'LICENSE.md im Export muss mit der Repo-Lizenz identisch sein'
    );
    assert.match(fs.readFileSync(path.join(outDir, 'LICENSE.md'), 'utf8'), /NitroNode Lizenz/);
    assert.match(fs.readFileSync(path.join(outDir, 'LICENSE.md'), 'utf8'), /Copyright \(c\) 2026 Vxlancity/);
    assert.equal(fs.existsSync(path.join(outDir, 'upload')), false, 'upload/ darf nicht in dist/ sein');
    assert.ok(fs.existsSync(path.join(outDir, 'robots.txt')), 'robots.txt muss vorhanden sein');
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site-sections.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site-pages.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site-extra.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'js', 'site.js')));
    assert.ok(fs.existsSync(path.join(outDir, 'fonts', 'archivo-latin-wght-normal.woff2')));
    assert.ok(fs.existsSync(path.join(outDir, 'fonts', 'jetbrains-mono-latin-wght-normal.woff2')));
    assert.ok(fs.existsSync(path.join(outDir, 'favicon.svg')));
    assert.ok(fs.existsSync(path.join(outDir, 'branding', 'theme.css')));

    // Weder Server-Code noch Setup-/Admin-Dateien oder Datenbank/Secrets im Upload-Ordner.
    for (const forbidden of [
      'server.js',
      'package.json',
      'package-lock.json',
      'netlify.toml',
      '.env',
      '.env.example',
      'views',
      'src',
      'scripts',
      'tests',
      'data',
      'setup',
      'css/setup.css',
      'css/admin.css',
      'js/setup.js',
      'CNAME',
    ]) {
      assert.equal(fs.existsSync(path.join(outDir, forbidden)), false, `${forbidden} darf nicht in dist/ sein`);
    }
    const distFiles = listDistFiles(outDir);
    for (const file of distFiles) {
      assert.doesNotMatch(file, /\.(ejs|db|sqlite|zip)$/, `Unpassende Datei in dist/: ${file}`);
      assert.doesNotMatch(file, /(^|\/)(server\.js|setup\.js|setup\.css|admin\.css)$/);
    }

    // Genau diese Dateien liegen im Demo-Export: nichts Hosterspezifisches, das fremde Hoster stören könnte.
    assert.deepEqual(
      [...distFiles].sort(),
      [
        '.nojekyll',
        '404.html',
        'LICENSE.md',
        '_headers',
        'branding/theme.css',
        'css/site-extra.css',
        'css/site-pages.css',
        'css/site-sections.css',
        'css/site.css',
        'datenschutz/index.html',
        'favicon.svg',
        'fonts/OFL-Archivo.txt',
        'fonts/OFL-JetBrainsMono.txt',
        'fonts/archivo-latin-wght-normal.woff2',
        'fonts/jetbrains-mono-latin-wght-normal.woff2',
        'impressum/index.html',
        'index.html',
        'js/site.js',
        'kontakt/index.html',
        'login/index.html',
        'partner/index.html',
        'robots.txt',
        'status/index.html',
        'team/index.html',
      ].sort()
    );
    assert.equal(fs.existsSync(path.join(outDir, '_redirects')), false, 'Cloudflare/Vercel brauchen keine _redirects; 404.html genügt');

    const htmlFiles = distFiles.filter((file) => file.endsWith('.html'));
    assert.equal(htmlFiles.length, EXPORTED_PAGES.size);

    const idsByFile = new Map();
    for (const relative of htmlFiles) {
      const html = fs.readFileSync(path.join(outDir, relative), 'utf8');
      idsByFile.set(relative, new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])));
    }

    for (const relative of htmlFiles) {
      const file = path.join(outDir, relative);
      const html = fs.readFileSync(file, 'utf8');
      const baseDir = path.dirname(file);

      assert.doesNotMatch(html, /<form\b/i, `${relative} darf kein Formular enthalten`);
      assert.doesNotMatch(html, /\b(?:href|src|action)="\//, `${relative} darf keine Root-URLs enthalten`);
      assert.doesNotMatch(html, /<script[^>]+src="https?:/i, `${relative} darf keine externen Skripte laden`);
      assert.doesNotMatch(html, /<link[^>]+href="https?:/i, `${relative} darf keine externen Ressourcen laden`);
      assert.doesNotMatch(
        html,
        /class="demo-bar"|Demo-Vorschau|Beispieldaten/,
        `${relative} darf keinen Demo-Hinweis enthalten`
      );
      assert.doesNotMatch(html, /statische[n]? Vorschau/i, `${relative} darf nicht als Vorschau bezeichnet werden`);
      assert.doesNotMatch(html, /href="[^"]*setup/i, `${relative} darf nicht auf eine Setup-Route verlinken`);

      assert.ok(
        html.includes('<span class="made-by">Made By <a href="https://github.com/Vxlancity" target="_blank" rel="noopener noreferrer">Vxlancity</a></span>'),
        `${relative} muss die Watermark mit dem richtigen GitHub-Profil enthalten`
      );

      // Die Lizenz ist auf jeder Seite verlinkt und der relative Link löst auf.
      const licenseHref = relative.includes('/') ? '../LICENSE.md' : './LICENSE.md';
      assert.ok(
        html.includes(`<a href="${licenseHref}">Lizenz</a>`),
        `${relative} muss die Lizenz mit ${licenseHref} verlinken`
      );

      const urls = [...html.matchAll(/\b(?:href|src|action)="([^"]+)"/g)].map((match) => match[1]);
      const internal = urls.filter(
        (url) => !url.startsWith('http') && !url.startsWith('mailto:') && !url.startsWith('tel:') && !url.startsWith('#') && !url.startsWith('data:')
      );
      const minInternal = relative === '404.html' ? 3 : 10;
      assert.ok(internal.length > minInternal, `${relative} muss interne Links enthalten`);

      for (const url of internal) {
        assert.ok(url.startsWith('./') || url.startsWith('../'), `${relative}: Link ${url} muss relativ sein`);
        const clean = url.split(/[?#]/)[0];
        if (!clean) continue;
        let target = path.resolve(baseDir, clean);
        if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
          target = path.join(target, 'index.html');
        }
        assert.ok(fs.existsSync(target), `${relative}: Linkziel ${url} fehlt`);
        const hash = url.split('#')[1];
        if (hash && target.endsWith('.html')) {
          const targetRel = path.relative(outDir, target).split(path.sep).join('/');
          assert.ok(
            idsByFile.get(targetRel).has(hash),
            `${relative}: Anker #${hash} fehlt in ${targetRel}`
          );
        }
      }
    }

    const home = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.match(home, /NitroNode/);
    assert.match(home, /Hosting,/);
    assert.doesNotMatch(home, /Demo-Vorschau|Beispieldaten/);
    assert.match(home, /console-scan/);
    assert.match(home, /data-reveal/);
    assert.match(home, /data-count/);
    assert.match(home, /href="\.\/login\/"/, 'Login-Link muss auf die statische Info-Seite zeigen');
    assert.match(home, /href="\.\/login\/#konto"/, 'Registrierungs-CTA muss auf die statische Info-Seite zeigen');
    assert.match(home, /href="\.\/status\/"/);
    assert.doesNotMatch(home, /href="\.\/register/);
    assert.match(home, /Projekt von Vxlancity/);
    assert.match(home, /href="https:\/\/github\.com\/Vxlancity"/);

    const team = fs.readFileSync(path.join(outDir, 'team', 'index.html'), 'utf8');
    for (const name of ['Jason', 'Nico', 'Jonas', 'Blockheater', 'redberry']) {
      assert.ok(team.includes(name), `Teamseite muss ${name} enthalten`);
    }
    assert.match(team, /href="\.\.\/kontakt\/"/);
    assert.match(team, /href="\.\.\/#features"/);

    const partner = fs.readFileSync(path.join(outDir, 'partner', 'index.html'), 'utf8');
    assert.match(partner, /Partnerschaft/);
    assert.match(partner, /href="\.\.\/kontakt\/\?topic=partner"/);

    const status = fs.readFileSync(path.join(outDir, 'status', 'index.html'), 'utf8');
    assert.match(status, /Alle Systeme betriebsbereit/);
    assert.match(status, /Hosting-Plattform/);
    assert.match(status, /data-reveal/);
    assert.match(status, /data-count="3"/);

    const kontakt = fs.readFileSync(path.join(outDir, 'kontakt', 'index.html'), 'utf8');
    assert.match(kontakt, /Diese statische Website hat kein Kontaktformular/);
    assert.match(kontakt, /läuft nur auf dem NitroNode-Server/);
    assert.match(kontakt, /href="mailto:support@nitronode\.de"/);
    assert.doesNotMatch(kontakt, /action="\.\.?\/?kontakt/);
    assert.doesNotMatch(kontakt, /Vorschau|Demo/);

    const login = fs.readFileSync(path.join(outDir, 'login', 'index.html'), 'utf8');
    assert.match(login, /Konten gibt es auf dem/);
    assert.match(login, /NitroNode-Server/);
    assert.match(login, /Netlify/);
    assert.match(login, /Cloudflare Pages/);
    assert.match(login, /Vercel/);
    assert.match(login, /Made By/);
    assert.doesNotMatch(login, /name="password"/);
    assert.doesNotMatch(login, /type="password"/);
    assert.doesNotMatch(login, /Vorschau|Demo/);
    assert.doesNotMatch(login, /class="demo-bar"/);

    const impressum = fs.readFileSync(path.join(outDir, 'impressum', 'index.html'), 'utf8');
    assert.match(impressum, /Jason Hattel/);
    assert.match(impressum, /Bachstraße 10/);
    assert.match(impressum, /support@nitronode\.de/);

    const datenschutz = fs.readFileSync(path.join(outDir, 'datenschutz', 'index.html'), 'utf8');
    assert.match(datenschutz, /Datenschutz-Grundverordnung/);
    assert.match(datenschutz, /nitronode\.sid/);
    assert.match(datenschutz, /lokal eingebundene Schriftarten/);

    const notFound = fs.readFileSync(path.join(outDir, '404.html'), 'utf8');
    assert.match(notFound, /Seite nicht gefunden/);
    assert.match(notFound, /href="\.\/"/);
    assert.match(notFound, /href="\.\/kontakt\/"/);
    const notFoundScript = notFound.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(notFoundScript, '404.html muss das Wurzel-Skript enthalten');
    assert.ok(notFound.indexOf('<script>') < notFound.indexOf('</head>'), 'Wurzel-Skript muss im <head> stehen');
    assert.doesNotMatch(notFound, /<link rel="stylesheet" href="\.\//, '404 darf keine relativen Stylesheets fest im HTML tragen');
    assert.doesNotMatch(notFound, /<script src="\.\//, '404 darf kein relatives Skript fest im HTML tragen');
    assert.match(notFoundScript[1], /"stylesheets":\["\.\/css\/site\.css"/);
    assert.match(notFoundScript[1], /"script":"\.\/js\/site\.js"/);
    const notFoundHash = crypto.createHash('sha256').update(notFoundScript[1]).digest('base64');

    const headers = fs.readFileSync(path.join(outDir, '_headers'), 'utf8');
    assert.match(headers, /X-Frame-Options: DENY/);
    assert.match(headers, /X-Content-Type-Options: nosniff/);
    assert.match(headers, /Content-Security-Policy: default-src 'self'/);
    assert.ok(
      headers.includes(`script-src 'self' 'sha256-${notFoundHash}'`),
      'CSP in _headers muss den Hash des 404-Wurzel-Skripts erlauben'
    );
    assert.match(headers, /Cache-Control: public, max-age=3600/);
    assert.match(headers, /Cache-Control: public, max-age=86400/);

    const css = [
      fs.readFileSync(path.join(outDir, 'css', 'site.css'), 'utf8'),
      fs.readFileSync(path.join(outDir, 'css', 'site-sections.css'), 'utf8'),
      fs.readFileSync(path.join(outDir, 'css', 'site-pages.css'), 'utf8'),
      fs.readFileSync(path.join(outDir, 'css', 'site-extra.css'), 'utf8'),
    ].join('\n');
    assert.match(css, /url\("\.\.\/fonts\/archivo-latin-wght-normal\.woff2"\)/);
    assert.match(css, /url\("\.\.\/fonts\/jetbrains-mono-latin-wght-normal\.woff2"\)/);
    assert.doesNotMatch(css, /url\("\/fonts\//);
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.match(css, /@keyframes console-scan/);
    assert.match(css, /\.made-by a/);

    const js = fs.readFileSync(path.join(outDir, 'js', 'site.js'), 'utf8');
    assert.match(js, /IntersectionObserver/);
    assert.match(js, /prefers-reduced-motion: reduce/);
    assert.match(js, /data-count/);
    assert.match(js, /reveal-in/);

    assert.ok(fs.existsSync(zipPath), 'nitronode-static.zip muss erzeugt werden');
    assertZipMatchesDist(zipPath, outDir);

    // netlify.toml: Build, Publish, Node 22, 404-Fallback und Cache-Header.
    const netlify = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
    assert.match(netlify, /command = "npm run export"/);
    assert.match(netlify, /publish = "dist"/);
    assert.match(netlify, /NODE_VERSION = "22"/);
    assert.match(netlify, /from = "\/\*"[\s\S]*to = "\/404\.html"[\s\S]*status = 404/);
    assert.match(netlify, /for = "\/fonts\/\*"[\s\S]*immutable/);
    assert.match(netlify, /for = "\/css\/\*"/);
    assert.match(netlify, /for = "\/js\/\*"/);

    // GitHub-Pages-Workflow deployt nur dist/, nie den Server-Ordner upload/.
    const pagesWorkflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8');
    assert.match(pagesWorkflow, /path: dist/);
    assert.doesNotMatch(pagesWorkflow, /\bupload\//);

    // Demo-Selbsttest unter der Pages-URL: upload/ ist weder verlinkt noch erreichbar.
    for (const relative of htmlFiles) {
      const html = fs.readFileSync(path.join(outDir, relative), 'utf8');
      assert.doesNotMatch(html, /upload\//i, `${relative} darf nicht auf upload/ verlinken`);
    }
    const demo = await startDemoServer(outDir);
    try {
      const root = await fetch(demo.base);
      assert.equal(root.status, 200);
      const license = await fetch(`${demo.base}LICENSE.md`);
      assert.equal(license.status, 200);
      assert.match(await license.text(), /NitroNode Lizenz/);
      for (const forbidden of ['upload/', 'upload/server.js', 'upload/package.json', 'upload/.env', 'server.js', 'package.json', 'src/app.js']) {
        const response = await fetch(`${demo.base}${forbidden}`);
        assert.equal(response.status, 404, `${forbidden} darf unter der Demo-URL nicht erreichbar sein`);
        const body = await response.text();
        assert.doesNotMatch(body, /require\('express'\)|nitronode-website/);
      }
      const outside = await fetch(`${demo.base.replace(/nitronode-website\/$/, '')}upload/`);
      assert.equal(outside.status, 404, 'upload/ darf auch außerhalb des Unterpfads nicht erreichbar sein');
    } finally {
      demo.server.closeAllConnections();
      demo.server.close();
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Statischer Export übernimmt Einstellungen, Team, Status und Bilder aus der lokalen Datenbank', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-export-db-'));
  const outDir = path.join(tmpRoot, 'dist');
  const zipPath = path.join(tmpRoot, 'nitronode-static.zip');
  const dbPath = path.join(tmpRoot, 'nitronode.db');

  try {
    const db = openDatabase(dbPath);
    seedDefaults(db);
    const now = new Date().toISOString();
    const setSetting = db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    setSetting.run('setup_complete', '1', now);
    setSetting.run('site_name', 'Export Hosting', now);
    setSetting.run('site_description', 'Beschreibung aus der lokalen Datenbank.', now);
    setSetting.run('color_blue', '#3377ff', now);
    setSetting.run('color_bg', '#101820', now);
    setSetting.run('logo_data', PNG_DATA_URI, now);
    setSetting.run('favicon_data', JPEG_DATA_URI, now);
    setSetting.run('site_contact_email', 'export@example.test', now);
    setSetting.run('support_email', 'export@example.test', now);
    setSetting.run('announcement', 'Hinweis aus dem lokalen Setup', now);
    setSetting.run('announcement_on', '1', now);
    setSetting.run('featherpanel_url', 'https://panel.example.test', now);
    setSetting.run('featherpanel_api_key', 'fp_export_secret_123456', now);
    setSetting.run('smtp_host', 'smtp.example.test', now);
    setSetting.run('smtp_port', '587', now);
    setSetting.run('smtp_encryption', 'starttls', now);
    setSetting.run('smtp_username', 'smtp_export_user', now);
    setSetting.run('smtp_password', 'smtp_export_secret_987654', now);
    setSetting.run('mail_from_email', 'noreply-export@example.test', now);
    setSetting.run('mail_from_name', 'Export Mailer', now);
    setSetting.run('email_verification', '1', now);

    const member = db.prepare('SELECT id FROM team_members ORDER BY sort_order ASC, id ASC LIMIT 1').get();
    db.prepare('UPDATE team_members SET name = ?, role = ?, area = ?, avatar = ? WHERE id = ?').run(
      'Export Team',
      'Export Rolle',
      'Export Aufgabe',
      PNG_DATA_URI,
      member.id
    );
    db.prepare('UPDATE services SET name = ?, description = ?, url = ?, status = ? WHERE id = (SELECT id FROM services ORDER BY sort_order ASC, id ASC LIMIT 1)').run(
      'Export Dienst',
      'Dienst aus der lokalen Datenbank.',
      'https://example.test/status',
      'operational'
    );
    db.close();

    const log = runExport({ outDir, zipPath, dbPath });
    assert.match(log, /Datenquelle: .*nitronode\.db \(Datenbank\)/);
    assert.match(log, /Statischer Export abgeschlossen/);

    const home = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.match(home, /Export Hosting/);
    assert.match(home, /Beschreibung aus der lokalen Datenbank\./);
    assert.match(home, /Hinweis aus dem lokalen Setup/);
    assert.match(home, /Branding-Logo|brand-logo/);
    assert.match(home, /src="\.\/branding\/logo\.png"/);
    assert.match(home, /<link rel="icon" href="\.\/branding\/favicon\.jpg" type="image\/jpeg">/);
    // Echte Inhalte aus der Datenbank: kein Demo-Hinweisbalken, kein Setup-Link.
    assert.doesNotMatch(home, /class="demo-bar"|Demo-Vorschau|Beispieldaten/);
    assert.doesNotMatch(home, /href="[^"]*setup/i);

    const theme = fs.readFileSync(path.join(outDir, 'branding', 'theme.css'), 'utf8');
    assert.match(theme, /--blue:#3377ff/);
    assert.match(theme, /--bg:#101820/);

    assert.ok(fs.readFileSync(path.join(outDir, 'branding', 'logo.png')).equals(PNG_BYTES));
    assert.ok(fs.readFileSync(path.join(outDir, 'branding', 'favicon.jpg')).equals(PNG_BYTES));
    assert.equal(fs.existsSync(path.join(outDir, 'branding', 'favicon.png')), false, 'JPEG-Favicon darf nicht als PNG exportiert werden');

    const team = fs.readFileSync(path.join(outDir, 'team', 'index.html'), 'utf8');
    assert.match(team, /Export Team/);
    assert.match(team, /Export Rolle/);
    assert.match(team, /Export Aufgabe/);
    assert.match(team, new RegExp(`src="\\.\\.\\/media\\/team\\/${member.id}\\.png"`));
    assert.ok(fs.readFileSync(path.join(outDir, 'media', 'team', `${member.id}.png`)).equals(PNG_BYTES));

    const status = fs.readFileSync(path.join(outDir, 'status', 'index.html'), 'utf8');
    assert.match(status, /Export Dienst/);
    assert.match(status, /Dienst aus der lokalen Datenbank\./);
    assert.match(status, /href="https:\/\/example\.test\/status"/);

    const kontakt = fs.readFileSync(path.join(outDir, 'kontakt', 'index.html'), 'utf8');
    assert.match(kontakt, /mailto:export@example\.test/);

    const notFound = fs.readFileSync(path.join(outDir, '404.html'), 'utf8');
    assert.doesNotMatch(notFound, /class="demo-bar"|Demo-Vorschau|Beispieldaten/);
    assert.match(notFound, /Seite nicht gefunden/);

    // Keine Datenbank, keine Nutzer- oder Serverdateien im Upload-Ordner.
    const distFiles = listDistFiles(outDir);
    for (const file of distFiles) {
      assert.doesNotMatch(file, /\.(ejs|db|sqlite|zip|env)$/i, `Unpassende Datei in dist/: ${file}`);
      assert.doesNotMatch(file, /(^|\/)(server\.js|views|src|scripts|tests|data\/|setup\.js|setup\.css|admin\.css)/);
    }
    assert.equal(distFiles.some((file) => file.includes('nitronode.db')), false);

    // FeatherPanel-API-Key, Adresse und SMTP-Zugangsdaten dürfen nie im statischen Export landen.
    for (const file of distFiles) {
      const content = fs.readFileSync(path.join(outDir, file), 'utf8');
      for (const secret of [
        'fp_export_secret_123456',
        'panel.example.test',
        'smtp_export_secret_987654',
        'smtp.example.test',
        'smtp_export_user',
        'noreply-export@example.test',
      ]) {
        assert.equal(content.includes(secret), false, `${file} darf ${secret} nicht enthalten`);
      }
    }

    assertZipMatchesDist(zipPath, outDir);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Inhaltssnapshot site-content.json enthält echte öffentliche Inhalte und keine sensiblen Daten', () => {
  const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
  const snapshot = JSON.parse(raw);
  assert.equal(snapshot.format, 1);
  assert.equal(snapshot.settings.setup_complete, '1');
  assert.equal(snapshot.settings.site_name, 'NitroNode');
  assert.equal(snapshot.settings.legal_company, 'Jason Hattel');
  assert.equal(snapshot.settings.legal_street, 'Bachstraße 10');
  assert.ok(snapshot.team.length >= 5, 'Team muss im Snapshot stehen');
  assert.ok(snapshot.team.some((member) => member.name === 'Jason'));
  assert.ok(snapshot.services.length >= 3, 'Statusdienste müssen im Snapshot stehen');
  assert.ok(snapshot.services.some((service) => service.name === 'Hosting-Plattform'));
  assert.ok(Array.isArray(snapshot.incidents));
  for (const forbidden of ['users', 'sessions', 'contact_messages', 'audit_log']) {
    assert.equal(forbidden in snapshot, false, `${forbidden} gehört nicht in den Snapshot`);
  }
  assert.doesNotMatch(raw, /password_hash|nitronode\.sid|admin@nitronode\.de/i, 'Keine Zugangsdaten im Snapshot');
  assert.equal('update_last_check' in snapshot.settings, false, 'Interne Einstellungen gehören nicht in den Snapshot');
  assert.equal('featherpanel_api_key' in snapshot.settings, false, 'FeatherPanel-API-Key gehört nicht in den Snapshot');
  assert.equal('featherpanel_url' in snapshot.settings, false, 'FeatherPanel-Adresse gehört nicht in den Snapshot');
  assert.equal('smtp_password' in snapshot.settings, false, 'SMTP-Passwort gehört nicht in den Snapshot');
  assert.equal('smtp_host' in snapshot.settings, false, 'SMTP-Host gehört nicht in den Snapshot');
  assert.equal('smtp_username' in snapshot.settings, false, 'SMTP-Benutzername gehört nicht in den Snapshot');
  assert.equal('mail_from_email' in snapshot.settings, false, 'Absenderadresse gehört nicht in den Snapshot');
  assert.equal('email_verification' in snapshot.settings, false, 'Bestätigungseinstellung gehört nicht in den Snapshot');
  for (const key of Object.keys(snapshot.settings)) {
    assert.doesNotMatch(
      key,
      /^(update_|featherpanel_|smtp_|mail_from_|email_verification$|schema_version$|.*_seeded$)/,
      `Interne Einstellung im Snapshot: ${key}`
    );
  }
});

test('Inhaltsexport erzeugt den Snapshot aus der lokalen Datenbank; Export ohne Datenbank nutzt ihn', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-content-'));
  const dbPath = path.join(tmpRoot, 'nitronode.db');
  const snapshotPath = path.join(tmpRoot, 'site-content.json');
  const outDir = path.join(tmpRoot, 'dist');
  const zipPath = path.join(tmpRoot, 'nitronode-static.zip');

  try {
    const db = openDatabase(dbPath);
    seedDefaults(db);
    const now = new Date().toISOString();
    const setSetting = db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    );
    setSetting.run('setup_complete', '1', now);
    setSetting.run('site_name', 'Snapshot Hosting', now);
    setSetting.run('site_description', 'Echte Inhalte aus dem Snapshot.', now);
    setSetting.run('update_last_check', JSON.stringify({ ok: true, latestVersion: '9.9.9', notes: 'Interner Zwischenspeicher' }), now);
    db.prepare("UPDATE team_members SET name = 'Snapshot Team' WHERE id = (SELECT id FROM team_members ORDER BY sort_order ASC, id ASC LIMIT 1)").run();
    db.prepare("UPDATE services SET name = 'Snapshot Dienst' WHERE id = (SELECT id FROM services ORDER BY sort_order ASC, id ASC LIMIT 1)").run();
    db.prepare(
      `INSERT INTO incidents (title, body, severity, status, is_published, created_at, updated_at)
       VALUES ('Geplante Wartung', 'Kurze Wartung am Snapshot-Dienst.', 'maintenance', 'scheduled', 1, ?, ?)`
    ).run(now, now);
    db.close();

    const first = runContentExport({ dbPath, snapshotFile: snapshotPath });
    assert.match(first, /Inhaltsexport: .*3 Statusdienste, 1 Meldungen/);
    const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    assert.equal(snapshot.settings.site_name, 'Snapshot Hosting');
    assert.equal('update_last_check' in snapshot.settings, false, 'update_last_check darf nicht in den Snapshot');
    assert.doesNotMatch(fs.readFileSync(snapshotPath, 'utf8'), /Interner Zwischenspeicher|9\.9\.9/);
    assert.equal(snapshot.incidents.length, 1);
    assert.equal(snapshot.incidents[0].title, 'Geplante Wartung');

    const second = runContentExport({ dbPath, snapshotFile: snapshotPath });
    assert.match(second, /unverändert/);

    const log = runExport({ outDir, zipPath, dbPath: path.join(tmpRoot, 'keine.db'), siteContentPath: snapshotPath });
    assert.match(log, /Datenquelle: .*site-content\.json \(Inhaltssnapshot\)/);
    const home = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.match(home, /Snapshot Hosting/);
    assert.match(home, /Echte Inhalte aus dem Snapshot\./);
    assert.match(home, /Snapshot Dienst/);
    assert.doesNotMatch(home, /Demo-Vorschau|Beispieldaten|class="demo-bar"/);
    const status = fs.readFileSync(path.join(outDir, 'status', 'index.html'), 'utf8');
    assert.match(status, /Geplante Wartung/);
    const team = fs.readFileSync(path.join(outDir, 'team', 'index.html'), 'utf8');
    assert.match(team, /Snapshot Team/);

    const untouched = path.join(tmpRoot, 'unberuehrt.json');
    const skip = runContentExport({ dbPath: path.join(tmpRoot, 'fehlt.db'), snapshotFile: untouched });
    assert.match(skip, /bleibt unverändert/);
    assert.equal(fs.existsSync(untouched), false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Statischer Export verweigert Demo-Daten ohne eingerichtete Quelle', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-nodemo-'));
  const dbPath = path.join(tmpRoot, 'nitronode.db');
  const outDir = path.join(tmpRoot, 'dist');
  const zipPath = path.join(tmpRoot, 'nitronode-static.zip');

  try {
    // Frisch geseedete Datenbank: Setup nicht abgeschlossen (Demo-Vorschau).
    const db = openDatabase(dbPath);
    seedDefaults(db);
    db.close();

    const noSource = runExportRaw({ outDir, zipPath, dbPath, siteContentPath: path.join(tmpRoot, 'fehlt.json') });
    assert.notEqual(noSource.status, 0, 'Export ohne echte Quelle muss fehlschlagen');
    assert.match(noSource.stderr, /Keine echte Datenquelle für den statischen Export/);
    assert.equal(fs.existsSync(path.join(outDir, 'index.html')), false, 'Es darf kein Demo-Export entstehen');

    // Snapshot ohne abgeschlossenes Setup wird abgelehnt.
    const badSnapshot = path.join(tmpRoot, 'site-content.json');
    fs.writeFileSync(
      badSnapshot,
      JSON.stringify({ format: 1, settings: { setup_complete: '0' }, team: [], services: [], incidents: [] })
    );
    const badSource = runExportRaw({ outDir, zipPath, dbPath: path.join(tmpRoot, 'fehlt.db'), siteContentPath: badSnapshot });
    assert.notEqual(badSource.status, 0, 'Nicht eingerichteter Snapshot muss abgelehnt werden');
    assert.match(badSource.stderr, /nicht eingerichtet/);
    assert.equal(fs.existsSync(path.join(outDir, 'index.html')), false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('404-Wurzelskript löst Assets und Links auch unter verschachtelten Pfaden korrekt auf', () => {
  // Wurzel-Host: /foo/bar -> /404.html ist die Website-Wurzel.
  assert.equal(runNotFoundBaseScript('/foo/bar', new Set(['/404.html'])), '/');
  assert.equal(runNotFoundBaseScript('/foo/bar/baz/', new Set(['/404.html'])), '/');
  assert.equal(runNotFoundBaseScript('/404.html', new Set(['/404.html'])), '/');
  // GitHub Pages im Unterpfad /nitronode-website/: Wurzel ist /nitronode-website/.
  assert.equal(runNotFoundBaseScript('/nitronode-website/foo/bar', new Set(['/nitronode-website/404.html'])), '/nitronode-website/');
  assert.equal(runNotFoundBaseScript('/nitronode-website/foo', new Set(['/nitronode-website/404.html'])), '/nitronode-website/');
  // Auch wenn ein Hoster für unbekannte Pfade 200 liefert, zählt nur unsere 404-Seite.
  assert.equal(runNotFoundBaseScript('/foo/404.html/x', new Set(['/404.html'])), '/');
});

test('Hosting-Konfigurationen (Vercel, Cloudflare, Node 22, _headers) sind valide und deploy-ftp.sh bleibt ohne Passwort im Skript', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-hosting-'));
  const dist = path.join(tmpRoot, 'dist');
  const fakeBin = path.join(tmpRoot, 'bin');

  try {
    // Vercel: Build, Output, Framework Other, 404-Route.
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    assert.equal(vercel.$schema, 'https://openapi.vercel.sh/vercel.json');
    assert.equal(vercel.framework, null);
    assert.equal(vercel.buildCommand, 'npm run export');
    assert.equal(vercel.outputDirectory, 'dist');
    assert.deepEqual(vercel.routes, [
      { handle: 'filesystem' },
      { src: '/(.*)', dest: '/404.html', status: 404 },
    ]);
    assert.equal('builds' in vercel, false, 'vercel.json soll keine veralteten builds-Einträge mischen');

    // Cloudflare Pages: wrangler.toml mit Output-Ordner ./dist und Namen.
    const wrangler = fs.readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8');
    assert.match(wrangler, /^name = "nitronode-website"$/m);
    assert.match(wrangler, /^pages_build_output_dir = "\.\/dist"$/m);
    assert.match(wrangler, /^compatibility_date = "\d{4}-\d{2}-\d{2}"$/m);

    // Node 22 für Cloudflare/Netlify (.nvmrc) und Vercel (engines.node in package.json + Lockfile-Wurzel).
    assert.equal(fs.readFileSync(path.join(ROOT, '.nvmrc'), 'utf8').trim(), '22');
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.engines.node, '22.x');
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
    assert.equal(lock.packages[''].engines.node, '22.x');

    // _headers: unterstütztes Format für Netlify/Cloudflare Pages, keine _redirects mit 404-Rewrite.
    assert.equal(fs.existsSync(path.join(ROOT, 'public', '_redirects')), false);
    const headerLines = fs.readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8').split(/\r?\n/);
    let headerRules = 0;
    for (const line of headerLines) {
      if (!line.trim() || line.trim().startsWith('#')) continue;
      if (/^\s/.test(line)) {
        assert.match(line, /^\s+[A-Za-z0-9-]+:\s+\S/, `Ungültige Header-Zeile: ${line}`);
        assert.ok(line.length <= 2000, 'Cloudflare Pages erlaubt max. 2000 Zeichen pro Header-Zeile');
      } else {
        assert.match(line, /^\/\S*$/, `Ungültige Pfad-Zeile in _headers: ${line}`);
        assert.ok(line.length <= 2000);
        headerRules += 1;
      }
    }
    assert.ok(headerRules >= 3 && headerRules <= 100, 'Cloudflare Pages erlaubt max. 100 Regeln in _headers');

    // FTP-Deploy-Skript: ausführbar, Syntax ok, keine Zugangsdaten fest verdrahtet.
    const deployScript = path.join(ROOT, 'scripts', 'deploy-ftp.sh');
    assert.ok(fs.statSync(deployScript).mode & 0o111, 'scripts/deploy-ftp.sh muss ausführbar sein');
    execFileSync('bash', ['-n', deployScript], { encoding: 'utf8' });

    fs.mkdirSync(path.join(dist, 'css'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Test</title>');
    fs.writeFileSync(path.join(dist, '404.html'), '<!doctype html><title>Nicht gefunden</title>');
    fs.writeFileSync(path.join(dist, 'css', 'site.css'), 'body{}');

    const secret = 'S3cr3t-Passwort-123';
    const baseEnv = {
      ...process.env,
      NITRONODE_DEPLOY_DIST: dist,
      NITRONODE_DEPLOY_HOST: 'ftp.example.test',
      NITRONODE_DEPLOY_USER: 'demo',
      NITRONODE_DEPLOY_PASSWORD: secret,
      NITRONODE_DEPLOY_PROTOCOL: '',
      NITRONODE_DEPLOY_PORT: '',
      NITRONODE_DEPLOY_REMOTE_DIR: '',
    };

    const dryRun = execFileSync(
      'bash',
      [deployScript, '--dry-run', '--protocol', 'ftps', '--remote-dir', '/htdocs', '--no-delete'],
      { cwd: ROOT, env: baseEnv, encoding: 'utf8' }
    );
    assert.match(dryRun, /\[dry-run\] Keine Verbindung, keine Änderungen/);
    assert.match(dryRun, /set ftp:ssl-force true/);
    assert.match(dryRun, /ftp:\/\/ftp\.example\.test:21/);
    assert.match(dryRun, /mirror --reverse --verbose/);
    assert.doesNotMatch(dryRun, /--delete/);
    assert.ok(dryRun.includes('/htdocs'));
    assert.equal(dryRun.includes(secret), false, 'Dry-Run darf das Passwort nicht ausgeben');

    // Ohne Zugangsdaten zeigt der Dry-Run Platzhalter und verbindet nicht.
    const dryRunNoEnv = execFileSync('bash', [deployScript, '--dry-run'], {
      cwd: ROOT,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, NITRONODE_DEPLOY_DIST: dist },
      encoding: 'utf8',
    });
    assert.match(dryRunNoEnv, /<user>@<host>:21\/public_html/);
    assert.match(dryRunNoEnv, /LFTP_PASSWORD=<Passwort>/);
    assert.match(dryRunNoEnv, /\(3 Dateien\)/);

    // Echter Aufruf mit Fake-lftp: Argumente, Protokoll und Passwortübergabe nur über die Umgebung.
    fs.mkdirSync(fakeBin, { recursive: true });
    const fakeLftp = path.join(fakeBin, 'lftp');
    const logPath = path.join(tmpRoot, 'lftp-args.log');
    const pwPath = path.join(tmpRoot, 'lftp-env.log');
    fs.writeFileSync(
      fakeLftp,
      '#!/bin/sh\nprintf "%s\\n" "$@" > "$FAKE_LOG"\nprintf "%s" "${LFTP_PASSWORD:-}" > "$FAKE_PW"\nexit 0\n'
    );
    fs.chmodSync(fakeLftp, 0o755);
    const upload = execFileSync('bash', [deployScript, '--protocol', 'sftp', '--remote-dir', '/htdocs'], {
      cwd: ROOT,
      env: { ...baseEnv, PATH: `${fakeBin}:${process.env.PATH}`, FAKE_LOG: logPath, FAKE_PW: pwPath },
      encoding: 'utf8',
    });
    assert.match(upload, /Upload abgeschlossen/);
    const lftpLog = fs.readFileSync(logPath, 'utf8');
    assert.match(lftpLog, /-c\nset net:timeout 20; set net:max-retries 2; set sftp:auto-confirm yes; open -u "demo" --env-password "sftp:\/\/ftp\.example\.test:22"; mirror --reverse --delete --verbose=1 --parallel=4 /);
    assert.ok(lftpLog.includes(`"${dist}" "/htdocs"`), 'Spiegelt dist/ in den Zielordner');
    assert.equal(lftpLog.includes(secret), false, 'Passwort darf nicht als Argument erscheinen');
    assert.equal(fs.readFileSync(pwPath, 'utf8'), secret, 'Passwort wird lftp nur über LFTP_PASSWORD übergeben');

    // Fehlerfälle: unbekanntes Protokoll und fehlender Export.
    assert.throws(
      () => execFileSync('bash', [deployScript, '--dry-run', '--protocol', 'xyz'], { cwd: ROOT, env: baseEnv, encoding: 'utf8', stdio: 'pipe' }),
      (err) => err.status === 1 && /Unbekanntes Protokoll/.test(String(err.stderr))
    );
    assert.throws(
      () =>
        execFileSync('bash', [deployScript, '--dry-run'], {
          cwd: ROOT,
          env: { ...baseEnv, NITRONODE_DEPLOY_DIST: path.join(tmpRoot, 'fehlt') },
          encoding: 'utf8',
          stdio: 'pipe',
        }),
      (err) => err.status === 1 && /Kein fertiger Export/.test(String(err.stderr))
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
