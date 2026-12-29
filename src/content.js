'use strict';

const site = {
  name: 'NitroNode',
  domain: 'nitronode.de',
  url: 'https://nitronode.de',
  tagline: 'Hosting, das Klarheit schafft.',
  description:
    'NitroNode verbindet einen klaren Anspruch an Performance mit einer übersichtlichen Plattform und persönlichem Support.',
  supportEmail: 'support@nitronode.de',
  github: 'https://github.com/Vxlancity',
  owner: 'Vxlancity',
};

// Angaben aus dem bisherigen Impressum und der bisherigen Datenschutzerklärung.
const provider = {
  name: 'Jason Hattel',
  street: 'Bachstraße 10',
  city: '96123 Litzendorf',
  country: 'Deutschland',
  phoneDisplay: '0151 58403681',
  phoneHref: '+4915158403681',
  email: 'jasonhattel2011@yahoo.com',
  centralContactEmail: 'support@nitronode.de',
};

const team = [
  {
    no: '01',
    name: 'Jason',
    initials: 'JA',
    role: 'Inhaber',
    area: 'NitroNode Leitung',
    pattern: 1,
  },
  {
    no: '02',
    name: 'Nico',
    initials: 'NI',
    role: 'Inhaber',
    area: 'NitroNode Leitung',
    pattern: 2,
  },
  {
    no: '03',
    name: 'Jonas',
    initials: 'JO',
    role: 'Mit-Inhaber',
    area: 'Projektleitung',
    pattern: 3,
  },
  {
    no: '04',
    name: 'Blockheater',
    initials: 'BH',
    role: 'Mit-Inhaber',
    area: 'Projektleitung',
    pattern: 4,
  },
  {
    no: '05',
    name: 'redberry',
    initials: 'RB',
    role: 'Supporter',
    area: 'Support-Team',
    pattern: 5,
  },
];

const features = [
  {
    no: '01',
    icon: 'speed',
    title: 'Performance im Fokus',
    text: 'Eine moderne technische Grundlage und der Anspruch, Hosting möglichst schnell und angenehm zu gestalten.',
  },
  {
    no: '02',
    icon: 'shield',
    title: 'Stabilität & Sicherheit',
    text: 'Zuverlässigkeit und ein verantwortungsvoller Umgang mit deiner Hosting-Umgebung stehen im Mittelpunkt.',
  },
  {
    no: '03',
    icon: 'grid',
    title: 'Übersichtliche Plattform',
    text: 'Eine klare und moderne Darstellung, damit du dich schnell zurechtfindest.',
  },
  {
    no: '04',
    icon: 'support',
    title: 'Support',
    text: 'Bei Fragen und Anliegen kannst du dich direkt an unseren Support wenden.',
  },
  {
    no: '05',
    icon: 'design',
    title: 'Modernes Design',
    text: 'Ein zeitgemäßer Auftritt mit einer klaren Struktur und einer angenehmen Bedienung.',
  },
  {
    no: '06',
    icon: 'evolve',
    title: 'Weiterentwicklung',
    text: 'NitroNode wird als Projekt kontinuierlich weiterentwickelt und verbessert.',
  },
];

const principles = [
  { no: '01', title: 'Performance', text: 'Technik mit Anspruch' },
  { no: '02', title: 'Zuverlässigkeit', text: 'Stabilität im Fokus' },
  { no: '03', title: 'Support', text: 'Hilfe bei deinen Fragen' },
];

const partnerModels = [
  {
    no: '01',
    title: 'Technologie & Infrastruktur',
    text: 'Anbieter und Entwickler, deren Dienste unsere Plattform sinnvoll ergänzen und unserem Anspruch an Stabilität gerecht werden.',
  },
  {
    no: '02',
    title: 'Community & Projekte',
    text: 'Communities, Vereine und Projekte, die Hosting für ihre Vorhaben suchen und gemeinsam mit uns wachsen möchten.',
  },
  {
    no: '03',
    title: 'Empfehlung & Zusammenarbeit',
    text: 'Agenturen, Freelancer und Partner, die ihren Kunden eine übersichtliche und verlässliche Hosting-Plattform empfehlen möchten.',
  },
];

const partnerSteps = [
  {
    no: '01',
    title: 'Kennenlernen',
    text: 'Du schilderst uns kurz, wer du bist und was du gemeinsam mit NitroNode aufbauen möchtest.',
  },
  {
    no: '02',
    title: 'Prüfen',
    text: 'Wir schauen, ob Anspruch, Leistung und Zusammenarbeit wirklich zusammenpassen.',
  },
  {
    no: '03',
    title: 'Vereinbaren',
    text: 'Rollen, Schnittstellen und Erwartungen halten wir vor dem Start klar und schriftlich fest.',
  },
  {
    no: '04',
    title: 'Starten',
    text: 'Nach der Vereinbarung starten wir gemeinsam – und stellen die Partnerschaft erst dann öffentlich vor.',
  },
];

const SERVICE_STATUSES = {
  operational: { key: 'operational', label: 'Betriebsbereit', tone: 'ok' },
  maintenance: { key: 'maintenance', label: 'Wartung', tone: 'info' },
  degraded: { key: 'degraded', label: 'Beeinträchtigt', tone: 'warn' },
  outage: { key: 'outage', label: 'Störung', tone: 'danger' },
};

const INCIDENT_SEVERITIES = {
  maintenance: { key: 'maintenance', label: 'Wartung', tone: 'info' },
  minor: { key: 'minor', label: 'Gering', tone: 'warn' },
  major: { key: 'major', label: 'Größer', tone: 'warn' },
  critical: { key: 'critical', label: 'Kritisch', tone: 'danger' },
};

const INCIDENT_STATUSES = {
  scheduled: { key: 'scheduled', label: 'Geplant', tone: 'info' },
  investigating: { key: 'investigating', label: 'In Untersuchung', tone: 'warn' },
  identified: { key: 'identified', label: 'Ursache gefunden', tone: 'warn' },
  monitoring: { key: 'monitoring', label: 'In Überwachung', tone: 'info' },
  resolved: { key: 'resolved', label: 'Behoben', tone: 'ok' },
};

const ROLES = {
  admin: { key: 'admin', label: 'Administrator', short: 'Admin' },
  moderator: { key: 'moderator', label: 'Moderator', short: 'Mod' },
  user: { key: 'user', label: 'Mitglied', short: 'Mitglied' },
};

const AUDIT_ACTIONS = {
  'auth.login': 'Anmeldung',
  'auth.register': 'Registrierung',
  'auth.password_change': 'Passwort geändert',
  'admin.user.create': 'Konto angelegt',
  'admin.user.update': 'Konto bearbeitet',
  'admin.user.role': 'Rolle geändert',
  'admin.user.block': 'Konto gesperrt',
  'admin.user.unblock': 'Konto entsperrt',
  'admin.user.delete': 'Konto gelöscht',
  'admin.service.create': 'Dienst angelegt',
  'admin.service.update': 'Dienst bearbeitet',
  'admin.service.delete': 'Dienst gelöscht',
  'admin.incident.create': 'Meldung angelegt',
  'admin.incident.update': 'Meldung bearbeitet',
  'admin.incident.status': 'Meldungsstatus geändert',
  'admin.incident.delete': 'Meldung gelöscht',
  'admin.message.done': 'Nachricht erledigt',
  'admin.message.reopen': 'Nachricht wieder geöffnet',
  'admin.message.delete': 'Nachricht gelöscht',
  'admin.settings.update': 'Einstellungen geändert',
  'admin.mail.test': 'Testmail gesendet',
  'admin.update.install': 'Update installiert',
  'admin.update.failed': 'Update fehlgeschlagen',
  'setup.complete': 'Setup abgeschlossen',
  'setup.admin.create': 'Admin-Konto im Setup angelegt',
};

const legalUpdated = '26. Dezember 2026';

module.exports = {
  site,
  provider,
  team,
  features,
  principles,
  partnerModels,
  partnerSteps,
  SERVICE_STATUSES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  ROLES,
  AUDIT_ACTIONS,
  legalUpdated,
};
