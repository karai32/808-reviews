import { findReviewById } from '../db/reviews.js';
import {
  cleanFilters,
  cleanReviewText,
  isSort,
  listReviews,
  saveReviewText,
  setReviewsStatus,
  statusById,
  STATUSES,
  takeSourceVersion,
} from '../logic/reviews.js';
import { formatFullReview, formatReview, hasErrors, pageMeta, perPageOf, sendData, sendValidationErrors } from './json.js';

const STATUS_ERROR = `Статус: ${STATUSES.map((status) => status.id).join(', ')}`;
const MAX_IDS = 500;

function listOf(value) {
  return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
}

export default async function reviewsApi(app) {
  app.get('/reviews', async (request, reply) => {
    const { query } = request;
    // Без параметра status отдаются только опубликованные: сайт не должен случайно показать черновик.
    const status = query.status || 'published';

    const errors = {};
    if (status !== 'all' && !statusById(status)) errors.status = `${STATUS_ERROR} или all`;
    if (query.sort && !isSort(query.sort)) errors.sort = 'Неизвестная сортировка, варианты: /api/catalog';
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    const filters = cleanFilters({
      status,
      sources: listOf(query.sources),
      ratings: listOf(query.ratings),
      search: query.q,
      changed: query.changed === 'yes',
    });
    const { reviews, pagination, counts } = listReviews(request.project.id, filters, query.sort, query.page, perPageOf(query));
    return sendData(reply, reviews.map(formatReview), { ...pageMeta(pagination), counts });
  });

  app.get('/reviews/:id', async (request, reply) => sendData(reply, formatFullReview(findReviewById(request.params.id))));

  app.patch('/reviews/:id', async (request, reply) => {
    const current = findReviewById(request.params.id);
    const body = request.body || {};
    const { review, errors } = cleanReviewText({ author: body.author ?? current.author, text: body.text ?? current.text });
    if (body.status !== undefined && !statusById(body.status)) errors.status = STATUS_ERROR;
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    if (body.author !== undefined || body.text !== undefined) saveReviewText(current.id, review);
    if (body.status !== undefined) setReviewsStatus(request.project.id, [current.id], body.status);
    return sendData(reply, formatFullReview(findReviewById(current.id)));
  });

  app.post('/reviews/:id/original', async (request, reply) => {
    takeSourceVersion(request.params.id);
    return sendData(reply, formatFullReview(findReviewById(request.params.id)));
  });

  app.post('/reviews/status', async (request, reply) => {
    const { ids, status } = request.body || {};
    const errors = {};
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS || !ids.every(Number.isInteger)) {
      errors.ids = `ids: от 1 до ${MAX_IDS} числовых ID отзывов`;
    }
    if (!statusById(status)) errors.status = STATUS_ERROR;
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    return sendData(reply, { changedCount: setReviewsStatus(request.project.id, ids, status) });
  });
}
