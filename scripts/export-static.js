'use strict';

/**
 * Statischer Export der öffentlichen Seiten für GitHub Pages.
 *
 * Die Node-App bleibt die Quelle der Wahrheit: Der Export startet sie mit
 * einer frischen In-Memory-Datenbank, ruft die öffentlichen Seiten ab und
 * schreibt sie als eigenständige HTML-Dateien in `dist/`.
 *
 * Alle internen Links und Assets werden relativ umgeschrieben, damit der
 * Export sowohl unter `https://<user>.github.io/<repo>/` als auch unter einer
 * eigenen Domain (z. B. nitronode.de) funktioniert.
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { loadConfig } = require('../src/config');
const { openDatabase } = require('../src/db');
const { seedDefaults } = require('../src/seed');
const { createApp } = require('../src/app');
const data = require('../src/data');
const siteSettings = require('../src/site-settings');

const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUT_DIR = path.resolve(process.env.EXPORT_OUT_DIR || path.join(ROOT, 'dist'));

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

const PAGES = [
  { route: '/', file: 'index.html', depth: 0 },
  { route: '/team', file: 'team/index.html', depth: 1 },
  { route: '/partner', file: 'partner/index.html', depth: 1 },
  { route: '/status', file: 'status/index.html', depth: 1 },
  { route: '/kontakt', file: 'kontakt/index.html', depth: 1 },
  { route: '/impressum', file: 'impressum/index.html', depth: 1 },
  { route: '/datenschutz', file: 'datenschutz/index.html', depth: 1 },
  { route: '/login', file: 'login/index.html', depth: 1 },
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

function prefixFor(depth) {
  return depth === 0 ? './' : '../'.repeat(depth);
}

// Wandelt einen internen Root-Pfad in eine relative URL um.
function staticUrl(rawValue, depth) {
  if (typeof rawValue !== 'string') return rawValue;
  if (!rawValue.startsWith('/') || rawValue.startsWith('//')) return rawValue;

  const match = rawValue.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  const pathname = match ? match[1] : rawValue;
  let query = match && match[2] ? match[2] : '';
  let hash = match && match[3] ? match[3] : '';
  let mapped = '';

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

// Schreibt href/src/action für interne Root-URLs relativ um.
function rewriteHtml(html, depth) {
  return html.replace(/\b(href|src|action)="(\/[^"]*)"/g, function (full, attribute, value) {
    return `${attribute}="${staticUrl(value, depth)}"`;
  });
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

async function exportStatic() {
  assertSafeOutDir(OUT_DIR);
  // Der Export braucht keine Produktions-Secrets; die In-Memory-Datenbank wird frisch befüllt.
  const baseConfig = loadConfig({ ...process.env, NODE_ENV: 'development' });
  const config = { ...baseConfig, staticExport: true, cookieSecure: false };

  const db = openDatabase(':memory:');
  seedDefaults(db);
  const app = createApp({ db, config });
  const server = await startServer(app);

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    fs.rmSync(OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.cpSync(PUBLIC_DIR, OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '');
    // Standard-Theme-CSS aus der Datenbank mitschreiben, damit die Links im Export auflösen.
    fs.mkdirSync(path.join(OUT_DIR, 'branding'), { recursive: true });
    fs.writeFileSync(
      path.join(OUT_DIR, 'branding', 'theme.css'),
      siteSettings.themeCss(data.readSettings(db)),
      'utf8'
    );

    for (const page of PAGES) {
      const response = await fetch(`${baseUrl}${page.route}`, { redirect: 'manual' });
      if (response.status !== 200) {
        throw new Error(`Export von ${page.route} fehlgeschlagen: HTTP ${response.status}`);
      }
      const html = rewriteHtml(await response.text(), page.depth);
      const target = path.join(OUT_DIR, page.file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, html, 'utf8');
      console.log(`  ${page.route.padEnd(14)} -> ${page.file}`);
    }
  } finally {
    await new Promise(function (resolve) {
      server.close(resolve);
    });
    db.close();
  }

  const relativeOut = path.relative(ROOT, OUT_DIR) || '.';
  console.log(`Statischer Export abgeschlossen: ${relativeOut}`);
}

exportStatic().catch(function (error) {
  console.error('Statischer Export fehlgeschlagen:', error.message);
  process.exit(1);
});
