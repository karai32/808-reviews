import { isEdited } from '../db/reviews.js';
import { isoDate } from '../logic/format.js';
import { sourceTitle } from '../sync/sources.js';

export function sendData(reply, data, meta) {
  const body = { ok: true, data };
  if (meta) body.meta = meta;
  return reply.send(body);
}

export function sendError(reply, statusCode, code, message, fields) {
  const error = { code, message };
  if (fields) error.fields = fields;
  return reply.code(statusCode).send({ ok: false, error });
}

export function sendValidationErrors(reply, errors) {
  return sendError(reply, 400, 'validation_failed', Object.values(errors).join('. '), errors);
}

export function hasErrors(errors) {
  return Object.keys(errors).length > 0;
}

const DEFAULT_PER_PAGE = 10;
const MAX_PER_PAGE = 100;

export function perPageOf(query) {
  const perPage = Math.trunc(Number(query.perPage)) || DEFAULT_PER_PAGE;
  return perPage < 1 ? DEFAULT_PER_PAGE : Math.min(perPage, MAX_PER_PAGE);
}

export function pageMeta({ page, perPage, total, pagesCount }) {
  return { page, perPage, total, pagesCount };
}

// Логин и ключ клиники видит только админ.
export function formatProject(project, isAdmin) {
  const result = {
    id: project.id,
    name: project.name,
    url: project.url,
    logoUrl: project.logo ? `/api/media/${project.logo}` : null,
    createdAt: isoDate(project.created_at),
  };
  if (!isAdmin) return result;

  const apiKey = project.key_start && {
    start: project.key_start,
    createdAt: isoDate(project.key_created_at),
    usedAt: isoDate(project.key_used_at),
  };
  return { ...result, login: project.login, apiKey };
}

export function formatReview(review) {
  return {
    id: review.id,
    source: review.source,
    sourceTitle: sourceTitle(review.source),
    externalId: review.external_id,
    status: review.status,
    author: review.author,
    text: review.text,
    rating: review.rating,
    date: isoDate(review.date),
    isEdited: isEdited(review),
    sourceChanged: Boolean(review.source_changed),
    createdAt: isoDate(review.created_at),
    updatedAt: isoDate(review.updated_at),
    publishedAt: isoDate(review.published_at),
  };
}

export function formatFullReview(review) {
  return {
    ...formatReview(review),
    original: { author: review.source_author, text: review.source_text, rating: review.source_rating },
  };
}

export function formatSync(sync) {
  return {
    id: sync.id,
    source: sync.source,
    sourceTitle: sourceTitle(sync.source),
    createdAt: isoDate(sync.created_at),
    error: sync.error,
    total: sync.total,
    newCount: sync.new_count,
  };
}

export function formatSource(source) {
  return {
    id: source.id,
    title: source.title,
    isConnected: source.isConnected,
    params: source.params,
    rating: source.rating,
    reviewsCount: source.count,
    draftCount: source.draft,
    publishedCount: source.published,
    rejectedCount: source.rejected,
    sourceTotal: source.total,
    lastReviewAt: isoDate(source.lastDate),
    lastSync: source.lastSync && formatSync(source.lastSync),
  };
}
