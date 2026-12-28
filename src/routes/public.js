'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const {
  site: defaultSite,
  features,
  principles,
  partnerModels,
  partnerSteps,
  legalUpdated,
} = require('../content');
const {
  aggregateStatus,
  getInitials,
} = require('../helpers');
const data = require('../data');
const { validateContact } = require('../validation');
const { setFlash } = require('../middleware');
const siteSettings = require('../site-settings');

function groupServices(services) {
  const groups = new Map();
  for (const service of services) {
    if (!groups.has(service.category)) groups.set(service.category, []);
    groups.get(service.category).push(service);
  }
  return Array.from(groups, ([category, items]) => ({ category, services: items }));
}

function teamFromDb(db) {
  return data.listTeam(db).map((member, index) => ({
    id: member.id,
    no: String(index + 1).padStart(2, '0'),
    name: member.name,
    initials: getInitials(member.name),
    role: member.role,
    area: member.area,
    avatar: member.avatar || '',
    pattern: (index % 5) + 1,
  }));
}

function sendImage(res, dataUri, maxAge) {
  const decoded = siteSettings.decodeImageDataUri(dataUri);
  if (!decoded) {
    return res.status(404).type('text/plain').send('Nicht gefunden');
  }
  res.set('Cache-Control', maxAge || 'no-cache');
  res.set('X-Content-Type-Options', 'nosniff');
  return res.type(decoded.mime).send(decoded.buffer);
}

const LICENSE_FILE = path.join(__dirname, '..', '..', 'LICENSE.md');

module.exports = function publicRoutes({ db, limiters }) {
  const router = express.Router();

  // Die proprietäre Lizenz ist auf der Website verlinkt und direkt abrufbar.
  router.get('/LICENSE.md', (req, res, next) => {
    fs.readFile(LICENSE_FILE, 'utf8', (error, text) => {
      if (error) return next(error);
      res.set('Content-Type', 'text/markdown; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=300');
      return res.send(text);
    });
  });

  // Dynamisches Branding aus der Datenbank: Theme-CSS, Logo, Favicon, Team-Avatare.
  router.get('/branding/theme.css', (req, res) => {
    const settings = data.readSettings(db);
    res.type('text/css');
    res.set('Cache-Control', 'no-cache');
    res.send(siteSettings.themeCss(settings));
  });

  router.get('/branding/logo', (req, res) => {
    const settings = data.readSettings(db);
    return sendImage(res, settings.logo_data);
  });

  router.get('/branding/favicon', (req, res) => {
    const settings = data.readSettings(db);
    return sendImage(res, settings.favicon_data, 'public, max-age=3600');
  });

  router.get('/media/team/:id', (req, res) => {
    if (!/^\d{1,10}$/.test(req.params.id)) {
      return res.status(404).type('text/plain').send('Nicht gefunden');
    }
    const member = db.prepare('SELECT avatar FROM team_members WHERE id = ?').get(Number(req.params.id));
    if (!member || !member.avatar) {
      return res.status(404).type('text/plain').send('Nicht gefunden');
    }
    return sendImage(res, member.avatar, 'public, max-age=300');
  });

  router.get('/', (req, res) => {
    const site = res.locals.site;
    const services = data.listServices(db);
    const { active } = data.getPublishedIncidents(db);
    res.render('home', {
      pageTitle: `${site.name} – Hosting, das Klarheit schafft.`,
      metaDescription: site.description,
      activeNav: 'home',
      bodyClass: 'home-page',
      services: services.slice(0, 4),
      serviceCount: services.length,
      systemStatus: aggregateStatus(services),
      activeIncidentCount: active.length,
      latestServiceUpdate: services.reduce(
        (latest, service) => (!latest || service.updated_at > latest ? service.updated_at : latest),
        null
      ),
      features,
      principles,
      team: teamFromDb(db),
    });
  });

  router.get('/status', (req, res) => {
    const site = res.locals.site;
    const services = data.listServices(db);
    const incidents = data.getPublishedIncidents(db);
    const latestUpdate = services.reduce(
      (latest, service) => (!latest || service.updated_at > latest ? service.updated_at : latest),
      null
    );
    res.render('status', {
      pageTitle: `Status | ${site.name}`,
      metaDescription: `Aktueller Betriebsstatus der ${site.name}-Dienste und Hinweise zu Wartungen und Störungen.`,
      activeNav: 'status',
      bodyClass: 'status-page',
      services,
      serviceGroups: groupServices(services),
      systemStatus: aggregateStatus(services),
      incidents,
      latestUpdate,
    });
  });

  router.get('/team', (req, res) => {
    const site = res.locals.site;
    res.render('team', {
      pageTitle: `Unser Team | ${site.name}`,
      metaDescription: `Lerne die Menschen kennen, die hinter ${site.name} stehen.`,
      activeNav: 'team',
      bodyClass: 'team-page',
      team: teamFromDb(db),
    });
  });

  router.get('/partner', (req, res) => {
    const site = res.locals.site;
    res.render('partner', {
      pageTitle: `Partner | ${site.name}`,
      metaDescription: `Partnerschaften mit ${site.name}: Zusammenarbeit auf klaren Grundlagen.`,
      activeNav: 'partner',
      bodyClass: 'partner-page',
      partnerModels,
      partnerSteps,
    });
  });

  function renderContact(req, res, { values, errors, status = 200 } = {}) {
    const site = res.locals.site;
    const settings = res.locals.siteSettings;
    const topic = req.query.topic === 'partner' ? 'partner' : '';
    const defaults = {
      name: req.user ? req.user.name : '',
      email: req.user ? req.user.email : '',
      subject: topic === 'partner' ? 'Partnerschaftsanfrage' : '',
      message: '',
      privacy: false,
    };
    return res.status(status).render('kontakt', {
      pageTitle: `Kontakt | ${site.name}`,
      metaDescription: `Kontakt zu ${site.name}: Support, zentrale Kontaktstelle und Kontaktformular.`,
      activeNav: 'kontakt',
      bodyClass: 'contact-page',
      values: values || defaults,
      errors: errors || {},
      supportEmail: settings.site_contact_email || settings.support_email,
    });
  }

  router.get('/kontakt', (req, res) => renderContact(req, res));

  router.post('/kontakt', limiters.contact, (req, res) => {
    // Einfache Spam-Falle: Das unsichtbare Feld darf nicht ausgefüllt werden.
    if (typeof req.body.website === 'string' && req.body.website.trim() !== '') {
      return res.redirect('/kontakt');
    }

    const { values, errors } = validateContact(req.body);
    if (Object.keys(errors).length) {
      return renderContact(req, res, {
        values: { ...values, privacy: req.body.privacy === '1' },
        errors,
        status: 422,
      });
    }

    db.prepare(
      `INSERT INTO contact_messages (name, email, subject, message, status, created_at)
       VALUES (?, ?, ?, ?, 'new', ?)`
    ).run(values.name, values.email, values.subject, values.message, new Date().toISOString());

    setFlash(req, 'success', 'Danke für deine Nachricht. Wir melden uns per E-Mail bei dir.');
    return res.redirect('/kontakt');
  });

  router.get('/impressum', (req, res) => {
    const site = res.locals.site;
    res.render('impressum', {
      pageTitle: `Impressum | ${site.name}`,
      metaDescription: `Impressum und Anbieterangaben der Website ${site.domain}.`,
      activeNav: 'impressum',
      bodyClass: 'legal-page',
      provider: res.locals.provider,
      legalUpdated,
    });
  });

  router.get('/datenschutz', (req, res) => {
    const site = res.locals.site;
    res.render('datenschutz', {
      pageTitle: `Datenschutzerklärung | ${site.name}`,
      metaDescription: `Informationen zur Verarbeitung personenbezogener Daten bei der Nutzung von ${site.domain}.`,
      activeNav: 'datenschutz',
      bodyClass: 'legal-page',
      provider: res.locals.provider,
      supportEmail: res.locals.siteSettings.site_contact_email || res.locals.siteSettings.support_email,
      legalUpdated,
      imprintDate: '10.12.2026',
    });
  });

  // Fallback, falls die öffentliche Startseite über die Standard-Route hinaus gebraucht wird.
  router.use((req, res, next) => {
    if (!res.locals.site) res.locals.site = defaultSite;
    next();
  });

  return router;
};
