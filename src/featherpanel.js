'use strict';

/**
 * FeatherPanel-Anbindung: legt bei der Registrierung automatisch einen
 * FeatherPanel-Benutzer über die Admin-API an (PUT /api/admin/users mit
 * Bearer-API-Key). Der API-Key liegt nur in der Einstellungstabelle der
 * Datenbank, wird nie an Gäste oder in den statischen Export ausgeliefert und
 * nie im Protokoll gespeichert.
 */

const crypto = require('node:crypto');

const PASSWORD_SETS = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnopqrstuvwxyz',
  '23456789',
  '!#%+-=@_',
];
const PASSWORD_ALPHABET = PASSWORD_SETS.join('');
const USERNAME_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

const USER_MESSAGES = {
  not_configured:
    'Die FeatherPanel-Anbindung ist nicht eingerichtet. Es wurde kein Konto angelegt. Bitte melde dich beim Entwickler Vxlancity.',
  invalid_key:
    'Die FeatherPanel-Anbindung ist nicht korrekt eingerichtet (API-Key ungültig). Es wurde kein Konto angelegt. Bitte melde dich beim Entwickler Vxlancity.',
  forbidden:
    'Die FeatherPanel-Anbindung hat keine Berechtigung, Konten anzulegen. Es wurde kein Konto angelegt. Bitte melde dich beim Entwickler Vxlancity.',
  email_exists:
    'Für diese E-Mail-Adresse existiert im FeatherPanel bereits ein Konto. Es wurde kein NitroNode-Konto angelegt. Bitte melde dich beim Entwickler Vxlancity.',
  username_exists:
    'Der automatisch erzeugte FeatherPanel-Benutzername ist bereits vergeben. Es wurde kein Konto angelegt. Bitte versuche es noch einmal oder melde dich beim Entwickler Vxlancity.',
  validation:
    'Das FeatherPanel hat die Kontodaten nicht akzeptiert. Es wurde kein Konto angelegt. Bitte melde dich beim Entwickler Vxlancity.',
  unreachable:
    'Das FeatherPanel ist derzeit nicht erreichbar. Es wurde kein Konto angelegt. Bitte versuche es später erneut oder melde dich beim Entwickler Vxlancity.',
  not_found:
    'Die FeatherPanel-Anbindung ist nicht korrekt eingerichtet (Schnittstelle nicht gefunden). Es wurde kein Konto angelegt. Bitte melde dich beim Entwickler Vxlancity.',
  panel_error:
    'Das FeatherPanel konnte dein Konto nicht anlegen. Es wurde kein Konto angelegt. Bitte versuche es später erneut oder melde dich beim Entwickler Vxlancity.',
};
const DEFAULT_USER_MESSAGE = USER_MESSAGES.panel_error;

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').trim();
}

// Akzeptiert die Panel-Adresse mit oder ohne abschließenden Schrägstrich bzw. "/api".
function normalizeBaseUrl(raw) {
  let value = cleanText(raw);
  if (!value) return '';
  value = value.replace(/\/+$/, '');
  if (/\/api$/i.test(value)) value = value.slice(0, -4).replace(/\/+$/, '');
  if (!value || value.length > 300) return '';
  if (!/^https?:\/\//i.test(value)) return '';
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  if (!parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) return '';
  return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
}

function isValidApiKey(value) {
  if (typeof value !== 'string') return false;
  if (value.length < 8 || value.length > 512) return false;
  return /^[\x21-\x7e]+$/.test(value);
}

function configFromSettings(settings = {}) {
  const url = normalizeBaseUrl(settings.featherpanel_url || '');
  const rawKey = cleanText(settings.featherpanel_api_key || '');
  const apiKey = rawKey && isValidApiKey(rawKey) ? rawKey : '';
  return { url, apiKey, configured: Boolean(url && apiKey) };
}

function isConfigured(settings = {}) {
  return configFromSettings(settings).configured;
}

/**
 * Prüft die Formularfelder "featherpanel_url", "featherpanel_api_key" und
 * "featherpanel_remove_key". Ohne neue Key-Eingabe bleibt der gespeicherte Key
 * erhalten; zum Entfernen muss featherpanel_remove_key=1 gesendet werden.
 */
function validateSettings(body, current = {}) {
  // Fehlt das URL-Feld ganz (ältere Formulare), bleibt die gespeicherte Adresse erhalten.
  const hasUrlField = Boolean(body && typeof body.featherpanel_url === 'string');
  const rawUrl = hasUrlField ? cleanText(body.featherpanel_url) : cleanText(current.url);
  const rawKey = cleanText(body && body.featherpanel_api_key);
  const removeKey = cleanText(body && body.featherpanel_remove_key) === '1';
  const currentKey = cleanText(current.apiKey);
  const errors = {};

  let url = '';
  if (rawUrl) {
    url = normalizeBaseUrl(rawUrl);
    if (!url) {
      errors.featherpanel_url =
        'Bitte gib eine vollständige FeatherPanel-Adresse mit http:// oder https:// an (z. B. https://panel.nitronode.de).';
    }
  }

  let apiKey = currentKey;
  if (removeKey) {
    apiKey = '';
  } else if (rawKey) {
    if (!isValidApiKey(rawKey)) {
      errors.featherpanel_api_key =
        'Der FeatherPanel-API-Key ist ungültig. Bitte den vollständigen Key ohne Leerzeichen eingeben (8 bis 512 Zeichen).';
    } else {
      apiKey = rawKey;
    }
  }

  if (!errors.featherpanel_url && !url && apiKey) {
    errors.featherpanel_url = 'Bitte gib die FeatherPanel-Adresse an, damit der API-Key verwendet werden kann.';
  }

  return { values: { url, apiKey }, errors };
}

function randomInt(max) {
  return crypto.randomInt(0, max);
}

function randomFrom(alphabet, length) {
  let result = '';
  for (let i = 0; i < length; i += 1) result += alphabet[randomInt(alphabet.length)];
  return result;
}

// Starkes Zufallspasswort mit Groß-/Kleinbuchstaben, Ziffern und Sonderzeichen.
function generateRandomPassword(length = 20) {
  const size = Math.max(16, length);
  const chars = PASSWORD_SETS.map((set) => set[randomInt(set.length)]);
  while (chars.length < size) chars.push(PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function slugifyUsername(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

// FeatherPanel erlaubt Benutzernamen mit 3–32 Buchstaben, Zahlen und Unterstrichen.
function generateUsername(name, email) {
  let base = slugifyUsername(name);
  if (base.length < 3) base = slugifyUsername(String(email || '').split('@')[0]);
  if (base.length < 3) base = 'user';
  if (/^[0-9]/.test(base)) base = `u_${base}`;
  base = base.slice(0, 26).replace(/_+$/g, '') || 'user';
  return `${base}_${randomFrom(USERNAME_ALPHABET, 4)}`;
}

function splitName(name) {
  const parts = String(name || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const first = (parts[0] || 'User').slice(0, 64);
  const last = (parts.length > 1 ? parts.slice(1).join(' ') : first).slice(0, 64);
  return { firstName: first, lastName: last };
}

async function requestPanel(url, apiKey, method, endpoint, payload, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') return { networkError: true };
  const timeoutMs = Number.isInteger(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 10000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
  };
  const init = { method, headers, signal: controller.signal };
  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(payload);
  }

  let response;
  try {
    response = await fetchImpl(`${url}${endpoint}`, init);
  } catch {
    return { networkError: true };
  } finally {
    clearTimeout(timer);
  }

  let text = '';
  try {
    text = await response.text();
  } catch {
    text = '';
  }
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { status: response.status, json };
}

function classifyError(status, json) {
  const data = json && typeof json === 'object' ? json : {};
  const errorCode = String(data.error_code || data.errorCode || '').toUpperCase();
  const message = String(data.message || data.error_message || '').toLowerCase();
  let errorsText = '';
  if (Array.isArray(data.errors)) {
    errorsText = data.errors
      .map((entry) => (entry && typeof entry === 'object' ? `${entry.code || ''} ${entry.detail || ''}` : String(entry)))
      .join(' ')
      .toLowerCase();
  }
  const haystack = `${message} ${errorsText}`;

  if (status === 401) return { ok: false, code: 'invalid_key', status, errorCode };
  if (status === 403) return { ok: false, code: 'forbidden', status, errorCode };
  if (status === 404) return { ok: false, code: 'not_found', status, errorCode };

  if (errorCode.includes('USERNAME') || haystack.includes('username already') || haystack.includes('username')) {
    if (status === 409 || status === 400 || status === 422) {
      return { ok: false, code: 'username_exists', status, errorCode };
    }
  }
  if (errorCode.includes('EMAIL') || haystack.includes('email already') || haystack.includes('email')) {
    if (status === 409 || status === 400 || status === 422) {
      return { ok: false, code: 'email_exists', status, errorCode };
    }
  }
  if (status === 409) return { ok: false, code: 'conflict', status, errorCode };
  if (status === 400 || status === 422) return { ok: false, code: 'validation', status, errorCode };
  if (status >= 500) return { ok: false, code: 'panel_error', status, errorCode };
  return { ok: false, code: 'panel_error', status, errorCode };
}

/**
 * Legt einen Benutzer im FeatherPanel an. Gibt { ok: true, userId, uuid } oder
 * { ok: false, code, status } zurück; wirft keine Fehler nach außen.
 */
async function createPanelUser(config, user, options = {}) {
  if (!config || !config.url || !config.apiKey) return { ok: false, code: 'not_configured', status: 0 };
  const payload = {
    username: user.username,
    first_name: user.firstName,
    last_name: user.lastName,
    email: user.email,
    password: user.password,
  };
  const result = await requestPanel(config.url, config.apiKey, 'PUT', '/api/admin/users', payload, options);
  if (result.networkError) return { ok: false, code: 'unreachable', status: 0 };

  const { status, json } = result;
  const data = json && typeof json === 'object' ? json : null;
  if (status >= 200 && status < 300 && data && data.success !== false) {
    const inner = data.data && typeof data.data === 'object' ? data.data : {};
    return {
      ok: true,
      status,
      userId: inner.user_id !== undefined && inner.user_id !== null ? String(inner.user_id) : '',
      uuid: typeof inner.uuid === 'string' ? inner.uuid : '',
      username: user.username,
    };
  }
  if (!data && status >= 200 && status < 300) {
    return { ok: false, code: 'panel_error', status };
  }
  return classifyError(status, data);
}

// Best-effort-Aufräumen, falls das lokale Konto nach dem Panel-Erfolg nicht gespeichert werden kann.
async function deletePanelUser(config, uuid, options = {}) {
  if (!config || !config.url || !config.apiKey || !uuid) return false;
  const result = await requestPanel(
    config.url,
    config.apiKey,
    'DELETE',
    `/api/admin/users/${encodeURIComponent(uuid)}`,
    undefined,
    options
  );
  if (result.networkError) return false;
  return result.status >= 200 && result.status < 300;
}

function userMessage(result) {
  if (!result || !result.code) return DEFAULT_USER_MESSAGE;
  return USER_MESSAGES[result.code] || DEFAULT_USER_MESSAGE;
}

module.exports = {
  normalizeBaseUrl,
  isValidApiKey,
  configFromSettings,
  isConfigured,
  validateSettings,
  generateRandomPassword,
  generateUsername,
  splitName,
  createPanelUser,
  deletePanelUser,
  userMessage,
  USER_MESSAGES,
};
