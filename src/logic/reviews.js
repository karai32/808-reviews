import {
  countByStatus,
  countReviews,
  findReviewById,
  getReviews,
  setReviewsStatus,
  takeSourceVersion,
  updateReview,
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

export const RATING_CHOICES = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1];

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

function readRating(value) {
  if (value === null || value === '') return null;
  return ['string', 'number'].includes(typeof value) ? Number(value) : NaN;
}

// Поля, которых нет в input, берутся из текущей версии отзыва.
export function cleanReview(input, current) {
  const review = {
    author: String(input.author ?? current.author).trim(),
    text: String(input.text ?? current.text).replace(/\r\n?/g, '\n').trim(),
    rating: input.rating === undefined ? current.rating : readRating(input.rating),
  };

  const errors = {};
  if (review.author.length > MAX_AUTHOR) errors.author = `Имя автора длиннее ${MAX_AUTHOR} символов`;
  if (review.text.length > MAX_TEXT) errors.text = `Текст длиннее ${MAX_TEXT} символов`;
  // Оценку, которую не меняли, не проверяем: у площадок бывают и другие значения.
  if (review.rating !== null && review.rating !== current.rating && !RATING_CHOICES.includes(review.rating)) {
    errors.rating = 'Оценка: от 1 до 5 с шагом 0,5 или без оценки';
  }
  return { review, errors };
}

export function saveReview(id, { author, text, rating }) {
  const current = findReviewById(id);
  if (current.author === author && current.text === text && current.rating === rating && !current.source_changed) return;
  updateReview(id, { author, text, rating });
}

export { setReviewsStatus, takeSourceVersion };
