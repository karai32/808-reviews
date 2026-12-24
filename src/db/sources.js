import { db } from './database.js';

function withParams(row) {
  return row && { ...row, params: JSON.parse(row.params) };
}

export function getProjectSources(projectId) {
  return db.prepare('SELECT * FROM sources WHERE project_id = ?').all(projectId).map(withParams);
}

export function findSource(projectId, source) {
  return withParams(db.prepare('SELECT * FROM sources WHERE project_id = ? AND source = ?').get(projectId, source));
}

export function saveSource(projectId, source, params) {
  db.prepare(`
    INSERT INTO sources (project_id, source, params) VALUES (?, ?, ?)
    ON CONFLICT (project_id, source) DO UPDATE SET params = excluded.params, updated_at = datetime('now')
    WHERE params <> excluded.params
  `).run(projectId, source, JSON.stringify(params));
}

export function deleteSource(projectId, source) {
  db.prepare('DELETE FROM sources WHERE project_id = ? AND source = ?').run(projectId, source);
}

// Площадки, которые не обходили с указанного времени или с последней правки их настроек.
export function getDueSources(sinceUtcText) {
  return db.prepare(`
    SELECT project_id, source FROM sources
    WHERE NOT EXISTS (
      SELECT 1 FROM syncs
      WHERE syncs.project_id = sources.project_id AND syncs.source = sources.source
        AND syncs.created_at >= MAX(?, sources.updated_at)
    )
    ORDER BY project_id, source
  `).all(sinceUtcText);
}
