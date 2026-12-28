'use strict';

const {
  SERVICE_STATUSES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  ROLES,
} = require('./content');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function text(body, key) {
  const value = body && typeof body[key] === 'string' ? body[key] : '';
  return value.replace(/\u0000/g, '').trim();
}

function raw(body, key) {
  const value = body && typeof body[key] === 'string' ? body[key] : '';
  return value.replace(/\u0000/g, '');
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isEmail(value) {
  return typeof value === 'string' && value.length <= 254 && EMAIL_PATTERN.test(value);
}

function validateName(name, { min = 2, max = 40, label = 'Anzeigename' } = {}) {
  if (name.length < min) return `${label} muss mindestens ${min} Zeichen lang sein.`;
  if (name.length > max) return `${label} darf höchstens ${max} Zeichen lang sein.`;
  if (/[\u0000-\u001f\u007f<>]/.test(name)) return `${label} enthält nicht erlaubte Zeichen.`;
  return '';
}

function validatePassword(password) {
  if (!password) return 'Bitte gib ein Passwort ein.';
  if (password.trim().length < 10) return 'Das Passwort muss mindestens 10 Zeichen lang sein.';
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return 'Das Passwort ist zu lang (maximal 72 Byte, in der Regel 72 Zeichen).';
  }
  if (password.length > 128) return 'Das Passwort ist zu lang.';
  return '';
}

function validateLogin(body) {
  const values = { email: normalizeEmail(text(body, 'email')) };
  const password = raw(body, 'password');
  const errors = {};
  if (!values.email) errors.email = 'Bitte gib deine E-Mail-Adresse ein.';
  else if (!isEmail(values.email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
  if (!password) errors.password = 'Bitte gib dein Passwort ein.';
  return { values, password, errors };
}

function validateRegistration(body) {
  const values = {
    name: text(body, 'name'),
    email: normalizeEmail(text(body, 'email')),
  };
  const password = raw(body, 'password');
  const passwordConfirm = raw(body, 'password_confirm');
  const errors = {};

  const nameError = validateName(values.name);
  if (nameError) errors.name = nameError;
  if (!values.email) errors.email = 'Bitte gib deine E-Mail-Adresse ein.';
  else if (!isEmail(values.email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';

  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  if (!passwordConfirm) errors.password_confirm = 'Bitte wiederhole dein Passwort.';
  else if (password !== passwordConfirm) errors.password_confirm = 'Die Passwörter stimmen nicht überein.';
  if (text(body, 'privacy') !== '1') {
    errors.privacy = 'Bitte stimme der Datenschutzerklärung zu.';
  }

  return { values, password, errors };
}

function validatePasswordChange(body) {
  const currentPassword = raw(body, 'current_password');
  const newPassword = raw(body, 'new_password');
  const newPasswordConfirm = raw(body, 'new_password_confirm');
  const errors = {};

  if (!currentPassword) errors.current_password = 'Bitte gib dein aktuelles Passwort ein.';
  const newError = validatePassword(newPassword);
  if (newError) errors.new_password = newError;
  if (!newPasswordConfirm) errors.new_password_confirm = 'Bitte wiederhole das neue Passwort.';
  else if (newPassword !== newPasswordConfirm) {
    errors.new_password_confirm = 'Die neuen Passwörter stimmen nicht überein.';
  }

  return { currentPassword, newPassword, errors };
}

function validateContact(body) {
  const values = {
    name: text(body, 'name'),
    email: normalizeEmail(text(body, 'email')),
    subject: text(body, 'subject'),
    message: text(body, 'message'),
  };
  const errors = {};

  const nameError = validateName(values.name, { min: 2, max: 80, label: 'Name' });
  if (nameError) errors.name = nameError;
  if (!values.email) errors.email = 'Bitte gib deine E-Mail-Adresse ein.';
  else if (!isEmail(values.email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
  if (values.subject.length < 3) errors.subject = 'Bitte gib einen Betreff mit mindestens 3 Zeichen an.';
  else if (values.subject.length > 120) errors.subject = 'Der Betreff darf höchstens 120 Zeichen lang sein.';
  if (values.message.length < 10) errors.message = 'Deine Nachricht muss mindestens 10 Zeichen lang sein.';
  else if (values.message.length > 3000) errors.message = 'Deine Nachricht darf höchstens 3000 Zeichen lang sein.';
  if (text(body, 'privacy') !== '1') {
    errors.privacy = 'Bitte stimme der Verarbeitung deiner Angaben laut Datenschutzerklärung zu.';
  }

  return { values, errors };
}

function validateService(body) {
  const values = {
    name: text(body, 'name'),
    category: text(body, 'category') || 'Plattform',
    description: text(body, 'description'),
    status: text(body, 'status'),
    note: text(body, 'note'),
    url: text(body, 'url'),
    sort_order: text(body, 'sort_order') === '' ? '0' : text(body, 'sort_order'),
  };
  const errors = {};

  const nameError = validateName(values.name, { min: 2, max: 80, label: 'Name des Dienstes' });
  if (nameError) errors.name = nameError;
  const categoryError = validateName(values.category, { min: 2, max: 40, label: 'Kategorie' });
  if (categoryError) errors.category = categoryError;
  if (values.description.length > 400) errors.description = 'Beschreibung darf höchstens 400 Zeichen lang sein.';
  if (values.note.length > 200) errors.note = 'Hinweis darf höchstens 200 Zeichen lang sein.';
  if (values.url) {
    let valid = false;
    try {
      const parsed = new URL(values.url);
      valid = values.url.length <= 300 && (parsed.protocol === 'http:' || parsed.protocol === 'https:');
    } catch {
      valid = false;
    }
    if (!valid) errors.url = 'Bitte einen vollständigen Link mit http:// oder https:// angeben (höchstens 300 Zeichen).';
  }
  if (!SERVICE_STATUSES[values.status]) errors.status = 'Bitte wähle einen gültigen Status.';
  if (!/^\d{1,4}$/.test(values.sort_order)) errors.sort_order = 'Reihenfolge muss eine Zahl zwischen 0 und 9999 sein.';

  return { values, errors };
}

function validateIncident(body) {
  const values = {
    title: text(body, 'title'),
    body: text(body, 'body'),
    severity: text(body, 'severity'),
    status: text(body, 'status'),
    is_published: text(body, 'is_published') === '1' ? '1' : '0',
  };
  const errors = {};

  const titleError = validateName(values.title, { min: 3, max: 140, label: 'Titel' });
  if (titleError) errors.title = titleError;
  if (values.body.length < 10) errors.body = 'Der Text muss mindestens 10 Zeichen lang sein.';
  else if (values.body.length > 4000) errors.body = 'Der Text darf höchstens 4000 Zeichen lang sein.';
  if (!INCIDENT_SEVERITIES[values.severity]) errors.severity = 'Bitte wähle eine gültige Einstufung.';
  if (!INCIDENT_STATUSES[values.status]) errors.status = 'Bitte wähle einen gültigen Status.';

  return { values, errors };
}

function validateSettings(body) {
  const values = {
    support_email: normalizeEmail(text(body, 'support_email')),
    announcement: text(body, 'announcement'),
    registration_open: text(body, 'registration_open') === '1' ? '1' : '0',
  };
  const errors = {};

  if (!isEmail(values.support_email)) errors.support_email = 'Bitte gib eine gültige Support-E-Mail-Adresse an.';
  if (values.announcement.length > 240) errors.announcement = 'Der Hinweis darf höchstens 240 Zeichen lang sein.';

  return { values, errors };
}

function isValidRole(role) {
  return Boolean(ROLES[role]);
}

// Nutzerverwaltung im Adminbereich: Konto anlegen (Passwort Pflicht).
function validateAdminUserCreate(body) {
  const values = {
    name: text(body, 'name'),
    email: normalizeEmail(text(body, 'email')),
    role: text(body, 'role'),
  };
  const password = raw(body, 'password');
  const passwordConfirm = raw(body, 'password_confirm');
  const errors = {};

  const nameError = validateName(values.name, { min: 2, max: 60, label: 'Name' });
  if (nameError) errors.name = nameError;
  if (!values.email) errors.email = 'Bitte gib eine E-Mail-Adresse ein.';
  else if (!isEmail(values.email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
  if (!isValidRole(values.role)) errors.role = 'Bitte wähle eine gültige Rolle.';

  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  if (!passwordConfirm) errors.password_confirm = 'Bitte wiederhole das Passwort.';
  else if (password !== passwordConfirm) errors.password_confirm = 'Die Passwörter stimmen nicht überein.';

  return { values, password, errors };
}

// Nutzerverwaltung im Adminbereich: Konto bearbeiten (neues Passwort optional).
function validateAdminUserUpdate(body) {
  const values = {
    name: text(body, 'name'),
    email: normalizeEmail(text(body, 'email')),
    role: text(body, 'role'),
  };
  const password = raw(body, 'password');
  const passwordConfirm = raw(body, 'password_confirm');
  const errors = {};

  const nameError = validateName(values.name, { min: 2, max: 60, label: 'Name' });
  if (nameError) errors.name = nameError;
  if (!values.email) errors.email = 'Bitte gib eine E-Mail-Adresse ein.';
  else if (!isEmail(values.email)) errors.email = 'Bitte gib eine gültige E-Mail-Adresse ein.';
  if (!isValidRole(values.role)) errors.role = 'Bitte wähle eine gültige Rolle.';

  if (password || passwordConfirm) {
    const passwordError = validatePassword(password);
    if (passwordError) errors.password = passwordError;
    if (!passwordConfirm) errors.password_confirm = 'Bitte wiederhole das Passwort.';
    else if (password !== passwordConfirm) errors.password_confirm = 'Die Passwörter stimmen nicht überein.';
  }

  return { values, password, errors };
}

module.exports = {
  isEmail,
  normalizeEmail,
  validateName,
  validatePassword,
  validateLogin,
  validateRegistration,
  validatePasswordChange,
  validateContact,
  validateService,
  validateIncident,
  validateSettings,
  validateAdminUserCreate,
  validateAdminUserUpdate,
  isValidRole,
};
