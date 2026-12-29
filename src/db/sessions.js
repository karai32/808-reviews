import { db } from './database.js';

export function findAdmin() {
  return db.prepare('SELECT * FROM admin').get();
}

export function saveAdmin({ login, passwordHash }) {
  db.transaction(() => {
    db.prepare(`
      INSERT INTO admin (id, login, password_hash) VALUES (1, ?, ?)
      ON CONFLICT (id) DO UPDATE SET login = excluded.login, password_hash = excluded.password_hash
    `).run(login, passwordHash);
    db.prepare('DELETE FROM sessions WHERE is_admin = 1').run();
  })();
}

export function findSession(tokenHash) {
  return db.prepare(`SELECT * FROM sessions WHERE token_hash = ? AND expires_at > datetime('now')`).get(tokenHash);
}

// projectId: null у админа.
export function createSession({ tokenHash, projectId, days }) {
  db.prepare(`INSERT INTO sessions (token_hash, is_admin, project_id, expires_at) VALUES (?, ?, ?, datetime('now', ?))`)
    .run(tokenHash, projectId === null ? 1 : 0, projectId, `+${days} days`);
}

export function deleteSession(tokenHash) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function deleteExpiredSessions() {
  db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run();
}
