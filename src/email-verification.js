'use strict';

/**
 * E-Mail-Bestätigung: 6-stelliger Code, 15 Minuten gültig, an die E-Mail-
 * Adresse gebunden und höchstens 5 Fehlversuche. Der Code wird nur als
 * HMAC-Hash mit dem Server-Geheimnis gespeichert, nie im Klartext.
 */

const crypto = require('node:crypto');

const CODE_TTL_MINUTES = 15;
const CODE_TTL_MS = CODE_TTL_MINUTES * 60 * 1000;
const MAX_ATTEMPTS = 5;

function generateCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function hashCode(secret, email, code) {
  return crypto
    .createHmac('sha256', String(secret || ''))
    .update(`${String(email || '').trim().toLowerCase()}:${String(code || '')}`)
    .digest('hex');
}

function hashesMatch(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

/**
 * Speichert einen neuen Code für das Konto. Ein zuvor gesendeter Code wird
 * dabei ungültig.
 */
function storeVerification(db, { userId, email, code, secret, now = new Date() }) {
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS).toISOString();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const codeHash = hashCode(secret, normalizedEmail, code);
  const save = db.transaction(() => {
    db.prepare('DELETE FROM email_verifications WHERE user_id = ?').run(userId);
    db.prepare(
      `INSERT INTO email_verifications (user_id, email, code_hash, expires_at, attempts, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(userId, normalizedEmail, codeHash, expiresAt, createdAt);
  });
  save();
  return { expiresAt, createdAt };
}

function latestVerification(db, userId) {
  return db
    .prepare('SELECT * FROM email_verifications WHERE user_id = ? ORDER BY id DESC LIMIT 1')
    .get(userId);
}

/**
 * Prüft einen Code. Gibt zurück:
 *   { ok: true, verificationId }
 *   { ok: false, reason: 'missing' | 'expired' | 'too_many' | 'wrong', attempts, remaining }
 */
function verifyCode(db, { userId, email, code, secret, now = new Date() }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const row = latestVerification(db, userId);
  if (!row || row.email !== normalizedEmail) {
    return { ok: false, reason: 'missing', attempts: 0, remaining: 0 };
  }
  const nowIso = now.toISOString();
  if (row.expires_at <= nowIso) {
    return { ok: false, reason: 'expired', attempts: row.attempts, remaining: 0 };
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    return { ok: false, reason: 'too_many', attempts: row.attempts, remaining: 0 };
  }
  const expected = hashCode(secret, normalizedEmail, code);
  if (!hashesMatch(row.code_hash, expected)) {
    const attempts = row.attempts + 1;
    db.prepare('UPDATE email_verifications SET attempts = ? WHERE id = ?').run(attempts, row.id);
    if (attempts >= MAX_ATTEMPTS) {
      return { ok: false, reason: 'too_many', attempts, remaining: 0 };
    }
    return { ok: false, reason: 'wrong', attempts, remaining: MAX_ATTEMPTS - attempts };
  }
  return { ok: true, verificationId: row.id };
}

function clearVerifications(db, userId) {
  db.prepare('DELETE FROM email_verifications WHERE user_id = ?').run(userId);
}

function clearAllVerifications(db) {
  db.prepare('DELETE FROM email_verifications').run();
}

module.exports = {
  CODE_TTL_MINUTES,
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  generateCode,
  hashCode,
  storeVerification,
  latestVerification,
  verifyCode,
  clearVerifications,
  clearAllVerifications,
};
