import { db } from './database.js';

const ORDERS = {
  new: 'date DESC, id DESC',
  old: 'date, id',
  'rating-desc': 'rating DESC, date DESC, id DESC',
  'rating-asc': 'rating IS NULL, rating, date DESC, id DESC',
  published: 'published_at DESC, id DESC',
};

export function saveReviews(projectId, source, reviews) {
  const find = db.prepare('SELECT * FROM reviews WHERE project_id = ? AND source = ? AND external_id = ?');
  const insert = db.prepare(`
    INSERT INTO reviews (project_id, source, external_id, author, text, rating, date, source_author, source_text, source_rating)
    VALUES (@projectId, @source, @externalId, @author, @text, @rating, @date, @author, @text, @rating)
  `);
  const updateBoth = db.prepare(`
    UPDATE reviews SET author = @author, text = @text, rating = @rating,
      source_author = @author, source_text = @text, source_rating = @rating, updated_at = datetime('now')
    WHERE id = @id
  `);
  const updateSource = db.prepare(`
    UPDATE reviews SET source_author = @author, source_text = @text, source_rating = @rating, source_changed = 1
    WHERE id = @id
  `);

  let newCount = 0;
  for (const { externalId, author, text, rating, date } of reviews) {
    const current = find.get(projectId, source, externalId);
    if (!current) {
      insert.run({ projectId, source, externalId, author, text, rating, date });
      newCount += 1;
      continue;
    }

    if (current.source_author === author && current.source_text === text && current.source_rating === rating) continue;

    // Нетронутый черновик обновляется сам. Всё, чего касался модератор, меняется только вручную.
    const untouched = current.status === 'draft' && !isEdited(current);
    (untouched ? updateBoth : updateSource).run({ id: current.id, author, text, rating });
  }
  return newCount;
}

export function isEdited(review) {
  return review.text !== review.source_text || review.author !== review.source_author || review.rating !== review.source_rating;
}

function conditions(projectId, { status, sources, ratings, search, changed }) {
  const where = ['project_id = ?'];
  const values = [projectId];

  if (status) {
    where.push('status = ?');
    values.push(status);
  }
  if (sources?.length > 0) {
    where.push(`source IN (${sources.map(() => '?').join(', ')})`);
    values.push(...sources);
  }
  if (ratings?.length > 0) {
    where.push(`CAST(ROUND(rating) AS INTEGER) IN (${ratings.map(() => '?').join(', ')})`);
    values.push(...ratings);
  }
  if (search) {
    where.push(`instr(lower_ru(author || ' ' || text), ?) > 0`);
    values.push(search.toLowerCase());
  }
  if (changed) where.push('source_changed = 1');
  return { where: where.join(' AND '), values };
}

export function countReviews(projectId, filters = {}) {
  const { where, values } = conditions(projectId, filters);
  return db.prepare(`SELECT COUNT(*) FROM reviews WHERE ${where}`).pluck().get(...values);
}

export function getReviews(projectId, filters, sort, limit, offset = 0) {
  const { where, values } = conditions(projectId, filters);
  return db.prepare(`SELECT * FROM reviews WHERE ${where} ORDER BY ${ORDERS[sort]} LIMIT ? OFFSET ?`).all(...values, limit, offset);
}

export function countByStatus(projectId, filters = {}) {
  const { where, values } = conditions(projectId, { ...filters, status: '' });
  const counts = { draft: 0, published: 0, rejected: 0 };
  for (const row of db.prepare(`SELECT status, COUNT(*) AS count FROM reviews WHERE ${where} GROUP BY status`).all(...values)) {
    counts[row.status] = row.count;
  }
  return counts;
}

export function getSourceStats(projectId) {
  return db.prepare(`
    SELECT source, COUNT(*) AS count, ROUND(AVG(source_rating), 2) AS rating, MAX(date) AS last_date,
      SUM(status = 'draft') AS draft, SUM(status = 'published') AS published, SUM(status = 'rejected') AS rejected
    FROM reviews WHERE project_id = ? GROUP BY source
  `).all(projectId);
}

export function findReviewById(id) {
  return db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
}

export function findNextDraft(projectId, exceptId) {
  return db.prepare(`SELECT id FROM reviews WHERE project_id = ? AND status = 'draft' AND id <> ? ORDER BY date DESC, id DESC LIMIT 1`)
    .get(projectId, exceptId);
}

export function updateReview(id, { author, text, rating }) {
  db.prepare(`UPDATE reviews SET author = ?, text = ?, rating = ?, source_changed = 0, updated_at = datetime('now') WHERE id = ?`)
    .run(author, text, rating, id);
}

export function takeSourceVersion(id) {
  db.prepare(`
    UPDATE reviews SET author = source_author, text = source_text, rating = source_rating,
      source_changed = 0, updated_at = datetime('now')
    WHERE id = ?
  `).run(id);
}

export function setReviewsStatus(projectId, ids, status) {
  const update = db.prepare(`
    UPDATE reviews SET status = @status, updated_at = datetime('now'),
      published_at = CASE WHEN @status = 'published' THEN datetime('now') END
    WHERE id = @id AND project_id = @projectId AND status <> @status
  `);
  return db.transaction(() => {
    let changed = 0;
    for (const id of ids) changed += update.run({ id, projectId, status }).changes;
    return changed;
  })();
}
