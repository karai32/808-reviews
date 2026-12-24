import {
  countByStatus,
  countReviews,
  findReviewById,
  getReviews,
  setReviewsStatus,
  takeSourceVersion,
  updateReviewText,
} from '../db/reviews.js';
import { sourceById } from '../sync/sources.js';
import { paginate } from './lists.js';

export const STATUSES = [
  { id: 'draft', title: 'Черновик', listTitle: 'Черновики', color: 'orange' },
  { id: 'published', title: 'Опубликован', listTitle: 'Опубликованные', color: 'green' },
  { id: 'rejected', title: 'Отклонён', listTitle: 'Отклонённые', color: 'grey' },
];

export const SORTS = [
  { id: 'new', title: 'Сначала новые' },
  { id: 'old', title: 'Сначала старые' },
  { id: 'rating-desc', title: 'Высокая оценка' },
  { id: 'rating-asc', title: 'Низкая оценка' },
  { id: 'published', title: 'По дате публикации' },
];

export const RATINGS = [5, 4, 3, 2, 1];

const MAX_AUTHOR = 200;
const MAX_TEXT = 20_000;

export function statusById(id) {
  return STATUSES.find((status) => status.id === id);
}

export function isSort(id) {
  return SORTS.some((sort) => sort.id === id);
}

export function cleanFilters({ status, sources, ratings, search, changed }) {
  return {
    status: statusById(status) ? status : '',
    sources: sources.filter(sourceById),
    ratings: ratings.map(Number).filter((rating) => RATINGS.includes(rating)),
    search: String(search || '').trim(),
    changed: Boolean(changed),
  };
}

export function listReviews(projectId, filters, sort, page, perPage) {
  const pagination = paginate(countReviews(projectId, filters), page, perPage);
  return {
    pagination,
    reviews: getReviews(projectId, filters, isSort(sort) ? sort : 'new', perPage, pagination.offset),
    counts: countByStatus(projectId, filters),
  };
}

export function cleanReviewText(input) {
  const review = {
    author: String(input.author ?? '').trim(),
    text: String(input.text ?? '').replace(/\r\n?/g, '\n').trim(),
  };

  const errors = {};
  if (review.author.length > MAX_AUTHOR) errors.author = `Имя автора длиннее ${MAX_AUTHOR} символов`;
  if (review.text.length > MAX_TEXT) errors.text = `Текст длиннее ${MAX_TEXT} символов`;
  return { review, errors };
}

export function saveReviewText(id, { author, text }) {
  const current = findReviewById(id);
  if (current.author === author && current.text === text && !current.source_changed) return;
  updateReviewText(id, { author, text });
}

export { setReviewsStatus, takeSourceVersion };
