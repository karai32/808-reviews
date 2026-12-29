import { findNextDraft, findReviewById } from '../db/reviews.js';
import { listUrl, toList } from '../logic/lists.js';
import {
  cleanFilters,
  cleanReview,
  isSort,
  listReviews,
  RATING_CHOICES,
  RATINGS,
  saveReview,
  setReviewsStatus,
  SORTS,
  statusById,
  STATUSES,
  takeSourceVersion,
} from '../logic/reviews.js';
import { SOURCES } from '../sync/sources.js';

const REVIEWS_PER_PAGE = 20;

const NOTICES = {
  saved: 'Изменения сохранены',
  published: 'Отзыв опубликован',
  rejected: 'Отзыв отклонён',
  draft: 'Отзыв возвращён в черновики',
  original: 'Взята версия с площадки',
};

function readFilters(query) {
  return cleanFilters({
    status: query.status === 'all' ? '' : query.status || 'draft',
    sources: toList(query.source),
    ratings: toList(query.rating),
    search: query.q,
    changed: query.changed === 'yes',
  });
}

function showReview(request, reply, review, options) {
  if (options.errors?.length > 0) reply.code(400);
  return reply.view('reviews/show.ejs', {
    title: `Отзыв #${review.id} - ${request.project.name}`,
    review,
    form: { author: review.author, text: review.text, rating: review.rating },
    ratingChoices: [...new Set([...RATING_CHOICES, review.rating])].filter((rating) => rating !== null).sort((a, b) => b - a),
    errors: [],
    notice: '',
    nextDraft: findNextDraft(request.project.id, review.id),
    ...options,
  }, { layout: 'layouts/app.ejs' });
}

export default async function reviewPages(app) {
  app.get('/reviews', async (request, reply) => {
    const filters = readFilters(request.query);
    const sort = isSort(request.query.sort) ? request.query.sort : 'new';
    const { reviews, pagination, counts } = listReviews(request.project.id, filters, sort, request.query.page, REVIEWS_PER_PAGE);

    const current = {
      status: filters.status || 'all',
      source: filters.sources,
      rating: filters.ratings.map(String),
      q: filters.search,
      changed: filters.changed ? 'yes' : '',
      sort: sort === 'new' ? '' : sort,
    };
    const reviewsUrl = (changes) => listUrl(`${request.base}/reviews`, { ...current, ...changes });

    return reply.view('reviews/list.ejs', {
      title: `Отзывы - ${request.project.name}`,
      filters,
      current,
      sort,
      sorts: SORTS,
      statuses: STATUSES,
      sources: SOURCES,
      ratings: RATINGS,
      counts,
      allCount: counts.draft + counts.published + counts.rejected,
      reviews,
      pagination,
      reviewsUrl,
      changedCount: /^\d+$/.test(request.query.done) ? Number(request.query.done) : null,
    }, { layout: 'layouts/app.ejs' });
  });

  app.post('/reviews/status', async (request, reply) => {
    const body = request.body || {};
    const ids = toList(body.ids).map(Number).filter(Number.isInteger);
    let done = 0;
    if (statusById(body.to)) done = setReviewsStatus(request.project.id, ids, body.to);

    const { status, source, rating, q, changed, sort, page } = body;
    return reply.redirect(listUrl(`${request.base}/reviews`, { status, source, rating, q, changed, sort, page, done: String(done) }));
  });

  app.get('/reviews/:id', async (request, reply) => {
    return showReview(request, reply, findReviewById(request.params.id), { notice: NOTICES[request.query.done] || '' });
  });

  app.post('/reviews/:id', async (request, reply) => {
    const current = findReviewById(request.params.id);
    const body = request.body || {};
    const url = `${request.base}/reviews/${current.id}`;

    if (body.action === 'original') {
      takeSourceVersion(current.id);
      return reply.redirect(`${url}?done=original`);
    }

    const { review, errors } = cleanReview(body, current);
    if (Object.keys(errors).length > 0) {
      return showReview(request, reply, current, { form: review, errors: Object.values(errors) });
    }

    saveReview(current.id, review);
    if (!statusById(body.action)) return reply.redirect(`${url}?done=saved`);

    setReviewsStatus(request.project.id, [current.id], body.action);
    return reply.redirect(`${url}?done=${body.action}`);
  });
}
