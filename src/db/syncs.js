import { db } from './database.js';
import { saveReviews } from './reviews.js';

export function saveSync({ projectId, source, error, total, reviews }) {
  return db.transaction(() => {
    const newCount = saveReviews(projectId, source, reviews);
    db.prepare('INSERT INTO syncs (project_id, source, error, total, new_count) VALUES (?, ?, ?, ?, ?)')
      .run(projectId, source, error, total, newCount);
    return newCount;
  })();
}

export function countSyncs(projectId) {
  return db.prepare('SELECT COUNT(*) FROM syncs WHERE project_id = ?').pluck().get(projectId);
}

export function getSyncs(projectId, limit, offset = 0) {
  return db.prepare('SELECT * FROM syncs WHERE project_id = ? ORDER BY id DESC LIMIT ? OFFSET ?').all(projectId, limit, offset);
}

export function findLastSync(projectId, source) {
  return db.prepare('SELECT * FROM syncs WHERE project_id = ? AND source = ? ORDER BY id DESC LIMIT 1').get(projectId, source);
}

export function findLastTotal(projectId, source) {
  return db.prepare('SELECT total FROM syncs WHERE project_id = ? AND source = ? AND error IS NULL ORDER BY id DESC LIMIT 1')
    .pluck().get(projectId, source) ?? null;
}
