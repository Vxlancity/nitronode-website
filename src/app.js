'use strict';

const path = require('node:path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const compression = require('compression');
const { rateLimit } = require('express-rate-limit');

const content = require('./content');
const data = require('./data');
const helpers = require('./helpers');
const { SQLiteSessionStore } = require('./session-store');
const {
  attachCsrf,
  verifyCsrf,
  loadUser,
  flashMiddleware,
} = require('./middleware');
const publicRoutes = require('./routes/public');
const authRoutes = require('./routes/auth');
const accountRoutes = require('./routes/account');
const adminRoutes = require('./routes/admin');
const setupRoutes = require('./routes/setup');
const siteSettings = require('./site-settings');
const featherpanel = require('./featherpanel');
const mailer = require('./mailer');

function createApp({ db, config, mail }) {
  const app = express();
  const mailService = mail || mailer;

  app.disable('x-powered-by');
  if (config.trustProxy !== false) app.set('trust proxy', config.trustProxy);
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('view engine', 'ejs');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'"],
          upgradeInsecureRequests: config.isProd ? [] : null,
        },
      },
      hsts: config.isProd ? { maxAge: 15552000, includeSubDomains: false } : false,
      xFrameOptions: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    })
  );
  app.use(compression());

  const publicDir = path.join(__dirname, '..', 'public');
  app.use(
    express.static(publicDir, {
      index: false,
      redirect: false,
      maxAge: config.isProd ? '30d' : 0,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.woff2')) {
          res.setHeader('Cache-Control', config.isProd ? 'public, max-age=31536000, immutable' : 'no-cache');
        }
      },
    })
  );

  // Dynamische Seiten sollen nicht veraltet aus dem Cache kommen.
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.accepts('html')) {
      res.set('Cache-Control', 'no-cache');
    }
    next();
  });

  // Standard-Limit 24 KB; nur Setup und Einstellungen dürfen Bilder als Base64 tragen.
  const smallBody = express.urlencoded({ extended: false, limit: '24kb' });
  const uploadBody = express.urlencoded({ extended: false, limit: '4mb' });
  app.use((req, res, next) => {
    if (req.path === '/admin/einstellungen' || req.path === '/setup' || req.path.startsWith('/setup/')) {
      return uploadBody(req, res, next);
    }
    return smallBody(req, res, next);
  });

  const sessionStore = new SQLiteSessionStore(db);
  app.locals.sessionStore = sessionStore;
  app.locals.appVersion = config.appVersion;

  app.use(
    session({
      name: config.cookieName,
      secret: config.sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.cookieSecure,
        maxAge: config.sessionMaxAgeMs,
        path: '/',
      },
    })
  );

  app.use(attachCsrf);
  app.use(loadUser(db, config));
  app.use(flashMiddleware);

  app.use((req, res, next) => {
    const settings = data.readSettings(db);
    res.locals.site = siteSettings.buildSite(settings);
    res.locals.provider = siteSettings.buildProvider(settings);
    res.locals.ROLES = content.ROLES;
    res.locals.SERVICE_STATUSES = content.SERVICE_STATUSES;
    res.locals.INCIDENT_SEVERITIES = content.INCIDENT_SEVERITIES;
    res.locals.INCIDENT_STATUSES = content.INCIDENT_STATUSES;
    res.locals.AUDIT_ACTIONS = content.AUDIT_ACTIONS;
    res.locals.siteSettings = settings;
    // Der Favicon-Typ muss zur gespeicherten Bildart (PNG, JPEG oder WebP) passen.
    const faviconMatch = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(String(settings.favicon_data || ''));
    res.locals.faviconMime = faviconMatch ? faviconMatch[1] : 'image/svg+xml';
    res.locals.setupComplete = settings.setup_complete === '1';
    // Nur solange das Setup nicht abgeschlossen ist, zeigen die Seiten die Demo-Vorschau.
    // Der statische Export wird ausschließlich aus eingerichteten Inhalten erzeugt.
    res.locals.isDemo = settings.setup_complete !== '1';
    res.locals.extraScript = '';
    res.locals.registrationOpen = settings.registration_open === '1';
    res.locals.featherpanelConfigured = featherpanel.isConfigured(settings);
    res.locals.mailConfigured = mailer.isConfigured(settings);
    res.locals.emailVerificationEnabled = settings.email_verification === '1';
    res.locals.staticExport = Boolean(config.staticExport);
    res.locals.currentYear = new Date().getFullYear();
    res.locals.metaDescription = res.locals.site.description;
    res.locals.setupStep = '';
    res.locals.activeNav = '';
    res.locals.adminSection = '';
    res.locals.adminNewMessages = 0;
    res.locals.formatDateTime = helpers.formatDateTime;
    res.locals.formatDate = helpers.formatDate;
    res.locals.formatRelative = helpers.formatRelative;
    res.locals.statusMeta = helpers.statusMeta;
    res.locals.severityMeta = helpers.severityMeta;
    res.locals.incidentStatusMeta = helpers.incidentStatusMeta;
    res.locals.roleMeta = helpers.roleMeta;
    res.locals.aggregateStatus = helpers.aggregateStatus;
    res.locals.getInitials = helpers.getInitials;
    next();
  });

  app.use(verifyCsrf);

  // Setup-Schranke: Solange nicht eingerichtet, führt / ins Setup, Demo-Seiten bleiben sichtbar.
  if (!config.staticExport) {
    app.use((req, res, next) => {
      if (res.locals.setupComplete) return next();
      const urlPath = req.path;
      if (urlPath === '/setup' || urlPath.startsWith('/setup/')) return next();
      if (urlPath.startsWith('/branding/') || urlPath.startsWith('/media/')) return next();
      if (urlPath === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
        return res.redirect('/setup');
      }
      if (/^\/(login|register|konto|logout|admin)(\/|$)/.test(urlPath)) {
        return res.redirect('/setup');
      }
      return next();
    });
  }

  // Interne Bereiche: kein Caching, keine Indexierung.
  app.use(['/admin', '/konto', '/login', '/register', '/setup'], (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  function makeLimiter({ windowMs, limit, title, message }) {
    return rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => config.disableRateLimit,
      handler(req, res, next, options) {
        if (req.path.startsWith('/api') || req.is('application/json')) {
          return res.status(options.statusCode).json({ error: message });
        }
        return res.status(options.statusCode).render('error', {
          pageTitle: title,
          code: 429,
          title,
          message,
          bodyClass: 'error-page',
        });
      },
    });
  }

  const limiters = {
    login: makeLimiter({
      windowMs: 15 * 60 * 1000,
      limit: 30,
      title: 'Zu viele Anmeldeversuche',
      message: 'Bitte warte einen Moment und versuche es dann erneut.',
    }),
    register: makeLimiter({
      windowMs: 60 * 60 * 1000,
      limit: 10,
      title: 'Zu viele Registrierungen',
      message: 'Von dieser Adresse wurden zu viele Konten angelegt. Bitte versuche es später erneut.',
    }),
    contact: makeLimiter({
      windowMs: 15 * 60 * 1000,
      limit: 5,
      title: 'Zu viele Nachrichten',
      message: 'Du hast in kurzer Zeit mehrere Nachrichten gesendet. Bitte warte einen Moment.',
    }),
    account: makeLimiter({
      windowMs: 15 * 60 * 1000,
      limit: 15,
      title: 'Zu viele Versuche',
      message: 'Zu viele Passwortänderungen in kurzer Zeit. Bitte warte einen Moment.',
    }),
    setup: makeLimiter({
      windowMs: 15 * 60 * 1000,
      limit: 60,
      title: 'Zu viele Setup-Anfragen',
      message: 'Bitte warte einen Moment und versuche es dann erneut.',
    }),
    verify: makeLimiter({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      title: 'Zu viele Bestätigungsversuche',
      message: 'Zu viele Bestätigungscodes in kurzer Zeit. Bitte warte einen Moment und versuche es dann erneut.',
    }),
    mail: makeLimiter({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      title: 'Zu viele Testmails',
      message: 'Es wurden zu viele Testmails angefordert. Bitte warte einen Moment und versuche es dann erneut.',
    }),
  };

  app.use('/setup', setupRoutes({ db, config, limiters }));
  app.use(publicRoutes({ db, config, limiters }));
  app.use(authRoutes({ db, config, limiters, mail: mailService }));
  app.use(accountRoutes({ db, config, limiters }));
  app.use('/admin', adminRoutes({ db, config, limiters, mail: mailService }));

  app.use((req, res) => {
    res.status(404).render('error', {
      pageTitle: 'Seite nicht gefunden',
      code: 404,
      title: 'Seite nicht gefunden',
      message: 'Die angeforderte Seite existiert nicht oder wurde verschoben.',
      bodyClass: 'error-page',
    });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    const isTooLarge = error && error.type === 'entity.too.large';
    const isBadRequest =
      !isTooLarge && error && (error.type === 'entity.parse.failed' || (error.status >= 400 && error.status < 500 && error.expose));
    const status = isTooLarge ? 413 : isBadRequest ? 400 : 500;
    if (status === 500) console.error('[nitronode] Anfrage fehlgeschlagen:', error);
    if (res.headersSent) return next(error);

    res.locals.site = res.locals.site || siteSettings.buildSite(data.readSettings(db));
    res.locals.provider = res.locals.provider || siteSettings.buildProvider(data.readSettings(db));
    res.locals.isDemo = res.locals.isDemo || false;
    res.locals.setupComplete = res.locals.setupComplete || false;
    res.locals.extraScript = res.locals.extraScript || '';
    res.locals.currentUser = res.locals.currentUser || null;
    res.locals.currentPath = res.locals.currentPath || req.path;
    res.locals.siteSettings = res.locals.siteSettings || data.readSettings(db);
    res.locals.registrationOpen = res.locals.siteSettings.registration_open === '1';
    res.locals.featherpanelConfigured = res.locals.featherpanelConfigured || false;
    res.locals.mailConfigured = res.locals.mailConfigured || mailer.isConfigured(res.locals.siteSettings);
    res.locals.emailVerificationEnabled = res.locals.emailVerificationEnabled || res.locals.siteSettings.email_verification === '1';
    res.locals.currentYear = res.locals.currentYear || new Date().getFullYear();
    res.locals.flash = null;
    res.locals.csrfToken = res.locals.csrfToken || '';
    res.locals.adminSection = '';
    res.locals.activeNav = '';
    res.locals.adminNewMessages = 0;

    return res.status(status).render('error', {
      pageTitle: isTooLarge ? 'Anfrage zu groß' : isBadRequest ? 'Ungültige Anfrage' : 'Interner Fehler',
      code: status,
      title: isTooLarge ? 'Anfrage zu groß' : isBadRequest ? 'Ungültige Anfrage' : 'Da ist etwas schiefgelaufen',
      message: isTooLarge
        ? 'Die übermittelten Daten sind zu umfangreich. Bitte kürze deine Eingaben.'
        : isBadRequest
          ? 'Die Anfrage konnte nicht verarbeitet werden. Bitte prüfe deine Eingaben und versuche es erneut.'
          : 'Der Server konnte die Anfrage nicht verarbeiten. Bitte versuche es später erneut.',
      bodyClass: 'error-page',
    });
  });

  return app;
}

module.exports = { createApp };
