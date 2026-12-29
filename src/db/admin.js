import { db } from './database.js';

export function findAdmin() {
  return db.prepare('SELECT * FROM admin').get();
}

export function findAdminByKey(keyHash) {
  return db.prepare('SELECT * FROM admin WHERE key_hash = ?').get(keyHash);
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

export function setAdminKey({ keyHash, keyStart }) {
  db.prepare(`UPDATE admin SET key_hash = ?, key_start = ?, key_created_at = datetime('now'), key_used_at = NULL`).run(keyHash, keyStart);
}

export function markAdminKeyUsed() {
  db.prepare(`UPDATE admin SET key_used_at = datetime('now')`).run();
}
