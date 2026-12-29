import { db } from './database.js';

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
