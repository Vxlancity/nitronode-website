'use strict';

/**
 * E-Mail-Versand ohne externe Abhängigkeiten.
 *
 * Unterstützt SMTP mit STARTTLS (meist Port 587) und implizitem SSL/TLS
 * (meist Port 465), optional mit AUTH PLAIN oder AUTH LOGIN. Die SMTP-Daten
 * liegen in der Einstellungstabelle der Datenbank; das Passwort wird nie an
 * Gäste, ins Protokoll oder in den statischen Export gegeben.
 */

const net = require('node:net');
const tls = require('node:tls');
const os = require('node:os');
const crypto = require('node:crypto');
const { isEmail, normalizeEmail } = require('./validation');

const SMTP_ENCRYPTIONS = {
  starttls: 'STARTTLS',
  ssl: 'SSL/TLS',
};

const DEFAULT_TIMEOUT_MS = 15000;
const MAX_PASSWORD_LENGTH = 512;

const MESSAGES = {
  not_configured:
    'Der Mailversand ist nicht eingerichtet. Bitte zuerst SMTP-Host, Port, Verschlüsselung und Absenderadresse speichern.',
  unreachable:
    'Der Mailserver ist nicht erreichbar oder hat nicht rechtzeitig geantwortet. Bitte SMTP-Host, Port und Verschlüsselung prüfen.',
  tls_failed:
    'Die verschlüsselte Verbindung zum Mailserver ist fehlgeschlagen. Bitte Verschlüsselung (STARTTLS/SSL) und Port prüfen.',
  auth_failed:
    'Die Anmeldung am Mailserver ist fehlgeschlagen. Bitte SMTP-Benutzername und Passwort prüfen.',
  rejected: 'Der Mailserver hat die Absender- oder Empfängeradresse abgelehnt.',
  send_failed: 'Der Mailserver hat die Nachricht nicht angenommen. Bitte die SMTP-Einstellungen prüfen.',
  protocol: 'Der Mailserver hat unerwartet geantwortet. Bitte die SMTP-Einstellungen prüfen.',
};

const MAIL_FORM_KEYS = [
  'smtp_host',
  'smtp_port',
  'smtp_encryption',
  'smtp_username',
  'smtp_password',
  'smtp_remove_password',
  'mail_from_email',
  'mail_from_name',
  'email_verification',
];

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').trim();
}

function cleanSecret(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
}

function isValidHost(value) {
  if (!value || value.length > 253) return false;
  if (/\s/.test(value) || /[/\\@]/.test(value)) return false;
  if (net.isIP(value)) return true;
  return /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(value) && !value.includes('..');
}

function parsePort(value) {
  const raw = cleanText(String(value === undefined || value === null ? '' : value));
  if (!/^\d{1,5}$/.test(raw)) return 0;
  const port = Number.parseInt(raw, 10);
  return port >= 1 && port <= 65535 ? port : 0;
}

function isValidPassword(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_PASSWORD_LENGTH && !/[\u0000-\u001f\u007f]/.test(value);
}

function isValidFromName(value) {
  return value.length <= 100 && !/[\u0000-\u001f\u007f<>]/.test(value);
}

function valuesFromSettings(settings = {}) {
  const rawEncryption = cleanText(settings.smtp_encryption).toLowerCase();
  const port = parsePort(settings.smtp_port);
  return {
    host: cleanText(settings.smtp_host),
    port: port ? String(port) : '',
    encryption: Object.prototype.hasOwnProperty.call(SMTP_ENCRYPTIONS, rawEncryption) ? rawEncryption : '',
    username: cleanText(settings.smtp_username),
    password: cleanSecret(settings.smtp_password),
    fromEmail: normalizeEmail(cleanText(settings.mail_from_email)),
    fromName: cleanText(settings.mail_from_name),
    verificationEnabled: settings.email_verification === '1' ? '1' : '0',
  };
}

function configFromSettings(settings = {}) {
  const values = valuesFromSettings(settings);
  const port = parsePort(values.port);
  const hostOk = isValidHost(values.host);
  const encryptionOk = Object.prototype.hasOwnProperty.call(SMTP_ENCRYPTIONS, values.encryption);
  const fromOk = isEmail(values.fromEmail);
  const authOk = values.username ? Boolean(values.password) : !values.password;
  const configured = Boolean(hostOk && port && encryptionOk && fromOk && authOk);
  return {
    host: values.host,
    port,
    encryption: encryptionOk ? values.encryption : 'starttls',
    username: values.username,
    password: values.password,
    fromEmail: values.fromEmail,
    fromName: values.fromName || cleanText(settings.site_name) || 'NitroNode',
    configured,
  };
}

function isConfigured(settings = {}) {
  return configFromSettings(settings).configured;
}

function valuesFromCurrent(current = {}) {
  const port = parsePort(current.port);
  const rawEncryption = cleanText(current.encryption).toLowerCase();
  return {
    host: cleanText(current.host),
    port: port ? String(port) : cleanText(current.port),
    encryption: Object.prototype.hasOwnProperty.call(SMTP_ENCRYPTIONS, rawEncryption) ? rawEncryption : '',
    username: cleanText(current.username),
    password: cleanSecret(current.password),
    fromEmail: normalizeEmail(cleanText(current.fromEmail)),
    fromName: cleanText(current.fromName),
    verificationEnabled: current.verificationEnabled === '1' ? '1' : '0',
  };
}

/**
 * Prüft die Formularfelder für SMTP und E-Mail-Bestätigung. Ohne neue
 * Passwort-Eingabe bleibt das gespeicherte SMTP-Passwort erhalten; zum
 * Entfernen muss smtp_remove_password=1 gesendet werden. Fehlen alle
 * Mail-Felder (ältere Formulare), bleibt der gespeicherte Stand erhalten.
 */
function validateSettings(body, current = {}) {
  const currentValues = valuesFromCurrent(current);
  const hasMailFields = Boolean(body) && MAIL_FORM_KEYS.some((key) => typeof body[key] === 'string');
  if (!hasMailFields) {
    return { values: { ...currentValues }, errors: {} };
  }

  const errors = {};
  const rawHost = cleanText(body.smtp_host);
  const rawPort = cleanText(body.smtp_port);
  const rawEncryption = cleanText(body.smtp_encryption).toLowerCase();
  const encryption = rawEncryption || 'starttls';
  if (!Object.prototype.hasOwnProperty.call(SMTP_ENCRYPTIONS, encryption)) {
    errors.smtp_encryption = 'Bitte wähle STARTTLS oder SSL/TLS als Verschlüsselung.';
  }
  const rawUsername = cleanText(body.smtp_username);
  const rawPassword = cleanSecret(body.smtp_password);
  const removePassword = cleanText(body.smtp_remove_password) === '1';
  const fromEmail = normalizeEmail(cleanText(body.mail_from_email));
  const fromName = cleanText(body.mail_from_name);
  const verificationEnabled = cleanText(body.email_verification) === '1' ? '1' : '0';

  let host = rawHost;
  if (host && !isValidHost(host)) {
    errors.smtp_host =
      'Bitte gib einen gültigen SMTP-Host an (ohne http:// und ohne Port, z. B. smtp.example.de).';
  }
  if (fromName && !isValidFromName(fromName)) {
    errors.mail_from_name = 'Der Absendername darf höchstens 100 Zeichen enthalten und keine Steuerzeichen oder spitzen Klammern.';
  }

  let password = currentValues.password;
  if (removePassword) {
    password = '';
  } else if (rawPassword) {
    if (!isValidPassword(rawPassword)) {
      errors.smtp_password = 'Das SMTP-Passwort ist ungültig (1 bis 512 Zeichen, keine Steuerzeichen).';
    } else {
      password = rawPassword;
    }
  }

  let port = rawPort || (encryption === 'ssl' ? '465' : '587');
  const hostProvided = Boolean(host);
  const hostUsable = hostProvided && !errors.smtp_host;

  if (hostUsable) {
    const portNumber = parsePort(port);
    if (!portNumber) {
      errors.smtp_port = 'Bitte gib einen gültigen SMTP-Port an (1 bis 65535).';
    } else {
      port = String(portNumber);
    }

    if (!fromEmail) {
      errors.mail_from_email = 'Bitte gib eine Absenderadresse an (z. B. noreply@nitronode.de).';
    } else if (!isEmail(fromEmail)) {
      errors.mail_from_email = 'Bitte gib eine gültige Absenderadresse an.';
    }

    if (rawUsername && !password && !errors.smtp_password) {
      errors.smtp_password = 'Bitte gib das SMTP-Passwort ein oder entferne den SMTP-Benutzernamen.';
    }
    if (!rawUsername && password) {
      errors.smtp_username =
        'Bitte gib den SMTP-Benutzernamen ein oder entferne das gespeicherte SMTP-Passwort.';
    }
  } else if (fromEmail && !isEmail(fromEmail)) {
    errors.mail_from_email = 'Bitte gib eine gültige Absenderadresse an.';
  } else if (!hostProvided && fromEmail && !errors.smtp_host) {
    errors.smtp_host = 'Bitte gib einen SMTP-Host an, damit die Absenderadresse verwendet werden kann.';
  }

  const wouldBeConfigured = Boolean(
    validMailSetup({
      host: rawHost,
      port: rawPort || (encryption === 'ssl' ? '465' : '587'),
      encryption,
      username: rawUsername,
      password,
      fromEmail,
    })
  );
  if (verificationEnabled === '1' && !wouldBeConfigured) {
    errors.email_verification =
      'Zum Einschalten der E-Mail-Bestätigung muss der Mailversand vollständig eingerichtet sein (SMTP-Host, Port, Verschlüsselung und Absenderadresse).';
  }

  return {
    values: {
      host,
      port,
      encryption: Object.prototype.hasOwnProperty.call(SMTP_ENCRYPTIONS, encryption) ? encryption : 'starttls',
      username: rawUsername,
      password,
      fromEmail: isEmail(fromEmail) ? fromEmail : cleanText(body.mail_from_email),
      fromName,
      verificationEnabled,
    },
    errors,
  };
}

function validMailSetup({ host, port, encryption, username, password, fromEmail }) {
  if (!isValidHost(cleanText(host))) return false;
  if (!parsePort(port)) return false;
  if (!Object.prototype.hasOwnProperty.call(SMTP_ENCRYPTIONS, cleanText(encryption))) return false;
  if (!isEmail(normalizeEmail(fromEmail))) return false;
  const user = cleanText(username);
  const pass = typeof password === 'string' ? password : '';
  if (user && !isValidPassword(pass)) return false;
  if (!user && pass) return false;
  return true;
}

function errorMessage(resultOrCode) {
  const code = typeof resultOrCode === 'string' ? resultOrCode : resultOrCode && resultOrCode.code;
  return MESSAGES[code] || MESSAGES.send_failed;
}

// ---------------------------------------------------------------------------
// Nachrichtenaufbau
// ---------------------------------------------------------------------------

function sanitizeHeaderText(value, maxLength = 1000) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/\u0000/g, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\u0001-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function encodeMimeHeader(value) {
  const clean = sanitizeHeaderText(value, 1000);
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  const bytes = Buffer.from(clean, 'utf8');
  const words = [];
  for (let i = 0; i < bytes.length; i += 36) {
    words.push(`=?UTF-8?B?${bytes.subarray(i, i + 36).toString('base64')}?=`);
  }
  return words.join('\r\n ');
}

function formatMailbox(name, email) {
  const display = sanitizeHeaderText(name, 100);
  if (!display) return `<${email}>`;
  if (/^[\x20-\x7e]*$/.test(display)) {
    return `"${display.replace(/[\\"]/g, '\\$&')}" <${email}>`;
  }
  return `${encodeMimeHeader(display)} <${email}>`;
}

function buildMessage({ fromEmail, fromName, to, subject, text }) {
  const recipient = normalizeEmail(cleanText(to));
  const sender = normalizeEmail(cleanText(fromEmail));
  const domain = (sender.split('@')[1] || 'localhost').replace(/[^A-Za-z0-9.-]/g, '') || 'localhost';
  const bodyText = String(text === undefined || text === null ? '' : text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .join('\r\n');
  const encodedBody = Buffer.from(bodyText, 'utf8').toString('base64');
  const bodyLines = encodedBody.match(/.{1,76}/g) || [''];
  const headers = [
    `From: ${formatMailbox(fromName, sender)}`,
    `To: <${recipient}>`,
    `Subject: ${encodeMimeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${bodyLines.join('\r\n')}`;
}

function buildTestMessage({ to, siteName }) {
  const site = sanitizeHeaderText(siteName, 80) || 'NitroNode';
  return {
    to: normalizeEmail(cleanText(to)),
    subject: `Testmail von ${site}`,
    text: [
      'Hallo,',
      '',
      `dies ist eine Testmail von ${site}.`,
      'Wenn du diese Nachricht erhältst, funktioniert der SMTP-Versand.',
      '',
      site,
    ].join('\r\n'),
  };
}

function buildVerificationMessage({ to, name, code, siteName, ttlMinutes = 15 }) {
  const site = sanitizeHeaderText(siteName, 80) || 'NitroNode';
  const greeting = sanitizeHeaderText(name, 80) || 'Hallo';
  return {
    to: normalizeEmail(cleanText(to)),
    subject: `Bestätigungscode für ${site}`,
    text: [
      `Hallo ${greeting},`,
      '',
      `dein Bestätigungscode für ${site} lautet:`,
      '',
      `    ${code}`,
      '',
      `Der Code ist ${ttlMinutes} Minuten gültig und nur für diese E-Mail-Adresse bestimmt.`,
      'Wenn du dich nicht registriert hast, ignoriere diese Nachricht.',
      '',
      site,
    ].join('\r\n'),
  };
}

// ---------------------------------------------------------------------------
// SMTP-Client (STARTTLS / SSL, AUTH PLAIN / LOGIN)
// ---------------------------------------------------------------------------

function taggedError(code, message) {
  const error = new Error(message || code);
  error.failCode = code;
  return error;
}

function openPlainSocket(host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port });
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeListener('error', onError);
      fn(value);
    };
    const timer = setTimeout(() => {
      socket.destroy();
      finish(reject, taggedError('unreachable', 'timeout'));
    }, timeoutMs);
    const onError = () => {
      socket.destroy();
      finish(reject, taggedError('unreachable', 'connect'));
    };
    socket.once('error', onError);
    socket.once('connect', () => finish(resolve, socket));
  });
}

function openTlsSocket(host, port, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    const tlsOptions = {
      host,
      port,
      servername: net.isIP(host) ? undefined : host,
      minVersion: 'TLSv1.2',
      ...(options.tlsOptions || {}),
      rejectUnauthorized: true,
    };
    const socket = tls.connect(tlsOptions);
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeListener('error', onError);
      fn(value);
    };
    const timer = setTimeout(() => {
      socket.destroy();
      finish(reject, taggedError('unreachable', 'timeout'));
    }, timeoutMs);
    const onError = () => {
      socket.destroy();
      finish(reject, taggedError('tls_failed', 'tls'));
    };
    socket.once('error', onError);
    socket.once('secureConnect', () => finish(resolve, socket));
  });
}

function upgradeToTls(socket, host, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    const tlsOptions = {
      socket,
      host,
      servername: net.isIP(host) ? undefined : host,
      minVersion: 'TLSv1.2',
      ...(options.tlsOptions || {}),
      rejectUnauthorized: true,
    };
    const tlsSocket = tls.connect(tlsOptions);
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tlsSocket.removeListener('error', onError);
      fn(value);
    };
    const timer = setTimeout(() => {
      tlsSocket.destroy();
      finish(reject, taggedError('unreachable', 'timeout'));
    }, timeoutMs);
    const onError = () => {
      tlsSocket.destroy();
      finish(reject, taggedError('tls_failed', 'tls'));
    };
    tlsSocket.once('error', onError);
    tlsSocket.once('secureConnect', () => finish(resolve, tlsSocket));
  });
}

function createLineReader(socket) {
  let buffer = '';
  const lines = [];
  let ended = false;
  let failure = null;
  let notify = null;

  const wake = () => {
    if (notify) {
      const fn = notify;
      notify = null;
      fn();
    }
  };
  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    if (buffer.length > 1024 * 1024) {
      failure = taggedError('protocol', 'line too long');
      socket.destroy();
      wake();
      return;
    }
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      let line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      lines.push(line);
    }
    wake();
  };
  const onError = () => {
    if (!failure) failure = taggedError('unreachable', 'socket');
    wake();
  };
  const onClose = () => {
    ended = true;
    wake();
  };
  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);

  return {
    readResponse() {
      return new Promise((resolve, reject) => {
        const collected = [];
        const step = () => {
          if (failure) {
            reject(failure);
            return false;
          }
          while (lines.length) {
            const line = lines.shift();
            collected.push(line);
            const match = /^(\d{3})([ -]|$)/.exec(line);
            if (match && match[2] !== '-') {
              resolve({ code: Number(match[1]), lines: collected, text: collected.join('\n') });
              return false;
            }
            if (collected.length > 200) {
              reject(taggedError('protocol', 'too many lines'));
              return false;
            }
          }
          if (ended) {
            reject(taggedError('unreachable', 'closed'));
            return false;
          }
          notify = step;
          return true;
        };
        if (step()) {
          // Warten auf weitere Daten; step wird über notify erneut aufgerufen.
        }
      });
    },
    detach() {
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('close', onClose);
    },
  };
}

function parseCapabilities(replyText) {
  const caps = { starttls: false, auth: [] };
  const lines = String(replyText || '').split('\n').slice(1);
  for (const line of lines) {
    const text = line.replace(/^\d{3}[- ]/, '').trim();
    if (!text) continue;
    if (/^STARTTLS$/i.test(text)) {
      caps.starttls = true;
    } else if (/^AUTH[ =]/i.test(text)) {
      const mechanisms = text
        .replace(/^AUTH[ =]/i, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      for (const mechanism of mechanisms) caps.auth.push(mechanism.toUpperCase());
    }
  }
  return caps;
}

function writeLine(socket, line) {
  socket.write(`${line}\r\n`);
}

async function expectCode(reader, expected, failCode) {
  const response = await reader.readResponse();
  const allowed = Array.isArray(expected) ? expected : [expected];
  if (!allowed.includes(response.code)) throw taggedError(failCode, `smtp ${response.code}`);
  return response;
}

async function authenticate(config, caps, reader, socket) {
  if (!config.username) return;
  let method = '';
  if (!caps.auth.length || caps.auth.includes('PLAIN')) method = 'PLAIN';
  else if (caps.auth.includes('LOGIN')) method = 'LOGIN';
  else throw taggedError('auth_failed', 'no auth method');

  if (method === 'PLAIN') {
    const token = Buffer.from(`\u0000${config.username}\u0000${config.password}`, 'utf8').toString('base64');
    writeLine(socket, `AUTH PLAIN ${token}`);
    let response = await reader.readResponse();
    if (response.code === 334) {
      writeLine(socket, token);
      response = await reader.readResponse();
    }
    if (response.code !== 235) throw taggedError('auth_failed', `smtp ${response.code}`);
    return;
  }

  writeLine(socket, 'AUTH LOGIN');
  let response = await reader.readResponse();
  if (response.code !== 334) throw taggedError('auth_failed', `smtp ${response.code}`);
  writeLine(socket, Buffer.from(config.username, 'utf8').toString('base64'));
  response = await reader.readResponse();
  if (response.code !== 334) throw taggedError('auth_failed', `smtp ${response.code}`);
  writeLine(socket, Buffer.from(config.password, 'utf8').toString('base64'));
  response = await reader.readResponse();
  if (response.code !== 235) throw taggedError('auth_failed', `smtp ${response.code}`);
}

function normalizeSendConfig(raw = {}) {
  const host = cleanText(raw.host);
  const port = parsePort(raw.port);
  const encryption = raw.encryption === 'ssl' ? 'ssl' : raw.encryption === 'starttls' ? 'starttls' : '';
  const username = cleanText(raw.username);
  const password = typeof raw.password === 'string' ? raw.password : '';
  const fromEmail = normalizeEmail(cleanText(raw.fromEmail));
  const fromName = cleanText(raw.fromName) || 'NitroNode';
  const configured = validMailSetup({ host, port, encryption, username, password, fromEmail });
  return { host, port, encryption, username, password, fromEmail, fromName, configured };
}

/**
 * Sendet eine E-Mail über SMTP. Gibt { ok: true } oder { ok: false, code }
 * zurück und wirft keine Fehler nach außen. Fehlermeldungen enthalten niemals
 * Zugangsdaten.
 */
async function sendMail(rawConfig, message, options = {}) {
  const config = normalizeSendConfig(rawConfig);
  if (!config.configured) return { ok: false, code: 'not_configured' };
  const to = normalizeEmail(cleanText(message && message.to));
  if (!isEmail(to)) return { ok: false, code: 'rejected' };

  const timeoutMs =
    Number.isInteger(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const allowPlain = options.allowPlain === true && config.encryption === 'starttls';
  let socket = null;
  let reader = null;

  try {
    if (config.encryption === 'ssl') {
      socket = await openTlsSocket(config.host, config.port, options, timeoutMs);
    } else {
      socket = await openPlainSocket(config.host, config.port, timeoutMs);
    }
    if (typeof socket.setTimeout === 'function') {
      socket.setTimeout(timeoutMs, () => {
        socket.destroy(taggedError('unreachable', 'timeout'));
      });
    }
    reader = createLineReader(socket);

    await expectCode(reader, 220, 'protocol');
    const ehloName = (os.hostname() || 'localhost').replace(/[^A-Za-z0-9.-]/g, '').slice(0, 60) || 'localhost';
    writeLine(socket, `EHLO ${ehloName}`);
    let ehloReply = await expectCode(reader, 250, 'protocol');
    let caps = parseCapabilities(ehloReply.text);

    if (config.encryption === 'starttls' && !allowPlain) {
      if (!caps.starttls) throw taggedError('tls_failed', 'starttls not offered');
      writeLine(socket, 'STARTTLS');
      await expectCode(reader, 220, 'tls_failed');
      reader.detach();
      socket = await upgradeToTls(socket, config.host, options, timeoutMs);
      socket.setTimeout(timeoutMs, () => {
        socket.destroy(taggedError('unreachable', 'timeout'));
      });
      reader = createLineReader(socket);
      writeLine(socket, `EHLO ${ehloName}`);
      ehloReply = await expectCode(reader, 250, 'protocol');
      caps = parseCapabilities(ehloReply.text);
    }

    await authenticate(config, caps, reader, socket);

    writeLine(socket, `MAIL FROM:<${config.fromEmail}>`);
    await expectCode(reader, 250, 'rejected');

    writeLine(socket, `RCPT TO:<${to}>`);
    await expectCode(reader, [250, 251], 'rejected');

    writeLine(socket, 'DATA');
    await expectCode(reader, 354, 'send_failed');

    const rawMessage = buildMessage({
      fromEmail: config.fromEmail,
      fromName: config.fromName,
      to,
      subject: message.subject,
      text: message.text,
    });
    const stuffed = rawMessage
      .split('\r\n')
      .map((line) => (line.startsWith('.') ? `.${line}` : line))
      .join('\r\n');
    socket.write(`${stuffed}\r\n.\r\n`);
    await expectCode(reader, 250, 'send_failed');

    try {
      writeLine(socket, 'QUIT');
    } catch {
      // QUIT ist optional; die Nachricht wurde bereits angenommen.
    }
    try {
      socket.end();
    } catch {
      // Verbindung wird unten ohnehin geschlossen.
    }
    return { ok: true };
  } catch (error) {
    if (error && error.failCode) return { ok: false, code: error.failCode };
    return { ok: false, code: 'unreachable' };
  } finally {
    if (reader) {
      try {
        reader.detach();
      } catch {
        // ignorieren
      }
    }
    if (socket && !socket.destroyed) {
      try {
        socket.destroy();
      } catch {
        // ignorieren
      }
    }
  }
}

function sendTestMail(config, { to, siteName }, options = {}) {
  return sendMail(config, buildTestMessage({ to, siteName }), options);
}

module.exports = {
  SMTP_ENCRYPTIONS,
  DEFAULT_TIMEOUT_MS,
  MESSAGES,
  valuesFromSettings,
  configFromSettings,
  isConfigured,
  validateSettings,
  errorMessage,
  buildMessage,
  buildTestMessage,
  buildVerificationMessage,
  sendMail,
  sendTestMail,
};
