'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

const EXPORTED_PAGES = new Map([
  ['index.html', '/'],
  ['team/index.html', '/team'],
  ['partner/index.html', '/partner'],
  ['status/index.html', '/status'],
  ['kontakt/index.html', '/kontakt'],
  ['impressum/index.html', '/impressum'],
  ['datenschutz/index.html', '/datenschutz'],
  ['login/index.html', '/login'],
]);

test('Statischer Export für GitHub Pages', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nitronode-export-'));

  try {
    const log = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'export-static.js')], {
      cwd: ROOT,
      env: { ...process.env, EXPORT_OUT_DIR: outDir, NODE_ENV: 'development' },
      encoding: 'utf8',
      timeout: 60000,
    });
    assert.match(log, /Statischer Export abgeschlossen/);

    for (const file of EXPORTED_PAGES.keys()) {
      assert.ok(fs.existsSync(path.join(outDir, file)), `${file} muss exportiert werden`);
    }

    assert.ok(fs.existsSync(path.join(outDir, '.nojekyll')), '.nojekyll muss vorhanden sein');
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site-sections.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site-pages.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'css', 'site-extra.css')));
    assert.ok(fs.existsSync(path.join(outDir, 'js', 'site.js')));
    assert.ok(fs.existsSync(path.join(outDir, 'fonts', 'archivo-latin-wght-normal.woff2')));
    assert.ok(fs.existsSync(path.join(outDir, 'fonts', 'jetbrains-mono-latin-wght-normal.woff2')));
    assert.ok(fs.existsSync(path.join(outDir, 'favicon.svg')));
    assert.equal(fs.existsSync(path.join(outDir, 'CNAME')), false, 'Custom Domain darf nicht hart erzwungen sein');
    assert.equal(fs.existsSync(path.join(outDir, 'data')), false, 'Keine Datenbank im Export');
    assert.equal(fs.existsSync(path.join(outDir, '.env')), false, 'Keine Secrets im Export');

    const files = [];
    (function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.html')) files.push(full);
      }
    })(outDir);
    assert.equal(files.length, EXPORTED_PAGES.size);

    for (const file of files) {
      const relative = path.relative(outDir, file);
      const html = fs.readFileSync(file, 'utf8');
      const baseDir = path.dirname(file);

      assert.doesNotMatch(html, /<form\b/i, `${relative} darf kein Formular enthalten`);
      assert.doesNotMatch(html, /\b(?:href|src|action)="\//, `${relative} darf keine Root-URLs enthalten`);
      assert.doesNotMatch(html, /<script[^>]+src="https?:/i, `${relative} darf keine externen Skripte laden`);
      assert.doesNotMatch(html, /<link[^>]+href="https?:/i, `${relative} darf keine externen Ressourcen laden`);

      assert.ok(
        html.includes('<span class="made-by">Made By <a href="https://github.com/Vxlancity" target="_blank" rel="noopener noreferrer">Vxlancity</a></span>'),
        `${relative} muss die Watermark mit dem richtigen GitHub-Profil enthalten`
      );

      const urls = [...html.matchAll(/\b(?:href|src|action)="([^"]+)"/g)].map((match) => match[1]);
      const internal = urls.filter(
        (url) => !url.startsWith('http') && !url.startsWith('mailto:') && !url.startsWith('tel:') && !url.startsWith('#') && !url.startsWith('data:')
      );
      assert.ok(internal.length > 10, `${relative} muss interne Links enthalten`);

      for (const url of internal) {
        assert.ok(url.startsWith('./') || url.startsWith('../'), `${relative}: Link ${url} muss relativ sein`);
        const clean = url.split(/[?#]/)[0];
        if (!clean) continue;
        let target = path.resolve(baseDir, clean);
        if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
          target = path.join(target, 'index.html');
        }
        assert.ok(fs.existsSync(target), `${relative}: Linkziel ${url} fehlt`);
      }
    }

    const home = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    assert.match(home, /Hosting,/);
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
    assert.match(kontakt, /Hinweis zur Vorschau/);
    assert.match(kontakt, /Das Kontaktformular ist auf dem Live-Server verfügbar/);
    assert.match(kontakt, /href="mailto:support@nitronode\.de"/);
    assert.doesNotMatch(kontakt, /action="\.\.?\/?kontakt/);

    const login = fs.readFileSync(path.join(outDir, 'login', 'index.html'), 'utf8');
    assert.match(login, /Konten gibt es auf dem/);
    assert.match(login, /statische[n]? Vorschau/i);
    assert.match(login, /Made By/);
    assert.doesNotMatch(login, /name="password"/);
    assert.doesNotMatch(login, /type="password"/);

    const impressum = fs.readFileSync(path.join(outDir, 'impressum', 'index.html'), 'utf8');
    assert.match(impressum, /Jason Hattel/);
    assert.match(impressum, /Bachstraße 10/);
    assert.match(impressum, /support@nitronode\.de/);

    const datenschutz = fs.readFileSync(path.join(outDir, 'datenschutz', 'index.html'), 'utf8');
    assert.match(datenschutz, /Datenschutz-Grundverordnung/);
    assert.match(datenschutz, /nitronode\.sid/);
    assert.match(datenschutz, /lokal eingebundene Schriftarten/);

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
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
