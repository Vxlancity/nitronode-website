'use strict';

const session = require('express-session');

/**
 * Kleiner SQLite-Session-Store für express-session.
 * Sessions liegen in derselben Datenbank wie die Anwendung und überleben Neustarts.
 */
class SQLiteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.getStmt = db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?');
    this.upsertStmt = db.prepare(
      `INSERT INTO sessions (sid, expires, sess, user_id) VALUES (?, ?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET
         expires = excluded.expires,
         sess = excluded.sess,
         user_id = excluded.user_id`
    );
    this.touchStmt = db.prepare('UPDATE sessions SET expires = ? WHERE sid = ?');
    this.destroyStmt = db.prepare('DELETE FROM sessions WHERE sid = ?');
    this.clearStmt = db.prepare('DELETE FROM sessions');
    this.lengthStmt = db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE expires > ?');
    this.cleanupStmt = db.prepare('DELETE FROM sessions WHERE expires <= ?');
  }

  static expiryFor(sess) {
    const cookie = sess && sess.cookie ? sess.cookie : {};
    if (cookie.expires) {
      const time = new Date(cookie.expires).getTime();
      if (!Number.isNaN(time)) return time;
    }
    const maxAge = typeof cookie.maxAge === 'number' && cookie.maxAge > 0
      ? cookie.maxAge
      : 7 * 24 * 60 * 60 * 1000;
    return Date.now() + maxAge;
  }

  get(sid, callback) {
    try {
      const row = this.getStmt.get(sid);
      if (!row) return callback(null, null);
      if (row.expires <= Date.now()) {
        this.destroyStmt.run(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(row.sess));
    } catch (error) {
      return callback(error);
    }
  }

  set(sid, sess, callback = () => {}) {
    try {
      const expires = SQLiteSessionStore.expiryFor(sess);
      const userId = sess && Number.isInteger(sess.userId) ? sess.userId : null;
      this.upsertStmt.run(sid, expires, JSON.stringify(sess), userId);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, sess, callback = () => {}) {
    try {
      const expires = SQLiteSessionStore.expiryFor(sess);
      const info = this.touchStmt.run(expires, sid);
      if (info.changes === 0) return this.set(sid, sess, callback);
      return callback(null);
    } catch (error) {
      return callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.destroyStmt.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  clear(callback = () => {}) {
    try {
      this.clearStmt.run();
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  length(callback) {
    try {
      const row = this.lengthStmt.get(Date.now());
      callback(null, row ? row.count : 0);
    } catch (error) {
      callback(error);
    }
  }

  cleanup() {
    try {
      return this.cleanupStmt.run(Date.now()).changes;
    } catch {
      return 0;
    }
  }
}

module.exports = { SQLiteSessionStore };
