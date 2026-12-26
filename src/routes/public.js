'use strict';

const express = require('express');
const {
  site,
  provider,
  team,
  features,
  principles,
  partnerModels,
  partnerSteps,
  legalUpdated,
} = require('../content');
const {
  aggregateStatus,
  formatDateTime,
} = require('../helpers');
const data = require('../data');
const { validateContact } = require('../validation');
const { setFlash } = require('../middleware');

function groupServices(services) {
  const groups = new Map();
  for (const service of services) {
    if (!groups.has(service.category)) groups.set(service.category, []);
    groups.get(service.category).push(service);
  }
  return Array.from(groups, ([category, items]) => ({ category, services: items }));
}

module.exports = function publicRoutes({ db, limiters }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const services = data.listServices(db);
    const { active } = data.getPublishedIncidents(db);
    res.render('home', {
      pageTitle: 'NitroNode – Hosting, das Klarheit schafft.',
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
      team,
    });
  });

  router.get('/status', (req, res) => {
    const services = data.listServices(db);
    const incidents = data.getPublishedIncidents(db);
    const latestUpdate = services.reduce(
      (latest, service) => (!latest || service.updated_at > latest ? service.updated_at : latest),
      null
    );
    res.render('status', {
      pageTitle: 'Status | NitroNode',
      metaDescription: 'Aktueller Betriebsstatus der NitroNode-Dienste und Hinweise zu Wartungen und Störungen.',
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
    res.render('team', {
      pageTitle: 'Unser Team | NitroNode',
      metaDescription: 'Lerne die Menschen kennen, die hinter NitroNode stehen.',
      activeNav: 'team',
      bodyClass: 'team-page',
      team,
    });
  });

  router.get('/partner', (req, res) => {
    res.render('partner', {
      pageTitle: 'Partner | NitroNode',
      metaDescription: 'Partnerschaften mit NitroNode: Zusammenarbeit auf klaren Grundlagen.',
      activeNav: 'partner',
      bodyClass: 'partner-page',
      partnerModels,
      partnerSteps,
    });
  });

  function renderContact(req, res, { values, errors, status = 200 } = {}) {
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
      pageTitle: 'Kontakt | NitroNode',
      metaDescription: 'Kontakt zu NitroNode: Support, zentrale Kontaktstelle und Kontaktformular.',
      activeNav: 'kontakt',
      bodyClass: 'contact-page',
      values: values || defaults,
      errors: errors || {},
      supportEmail: settings.support_email,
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
    res.render('impressum', {
      pageTitle: 'Impressum | NitroNode',
      metaDescription: 'Impressum und Anbieterangaben der Website nitronode.de.',
      activeNav: 'impressum',
      bodyClass: 'legal-page',
      provider,
      legalUpdated,
    });
  });

  router.get('/datenschutz', (req, res) => {
    res.render('datenschutz', {
      pageTitle: 'Datenschutzerklärung | NitroNode',
      metaDescription: 'Informationen zur Verarbeitung personenbezogener Daten bei der Nutzung von nitronode.de.',
      activeNav: 'datenschutz',
      bodyClass: 'legal-page',
      provider,
      supportEmail: res.locals.siteSettings.support_email,
      legalUpdated,
      imprintDate: '10.12.2026',
    });
  });

  return router;
};
