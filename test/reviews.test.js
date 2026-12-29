import './setup.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { saveProject } = await import('../src/logic/projects.js');
const { findReviewById, getReviews, setReviewsStatus, takeSourceVersion, updateReview } = await import('../src/db/reviews.js');
const { getDueSources, saveSource } = await import('../src/db/sources.js');
const { saveSync } = await import('../src/db/syncs.js');
const { lastPlannedSync } = await import('../src/sync/queue.js');
const { parseProdoctorovDate } = await import('../src/sync/sources.js');
const { plainText } = await import('../src/sync/text.js');
const { listReviews, cleanFilters } = await import('../src/logic/reviews.js');

let number = 0;
function newProject() {
  number += 1;
  return saveProject(null, { name: 'Клиника', url: 'https://example.com', login: `clinic${number}` });
}
const item = (changes) => ({ externalId: '1', author: 'Анна', text: 'Хорошо', rating: 5, date: '2026-12-01 10:00:00', ...changes });
const sync = (projectId, ...reviews) => saveSync({ projectId, source: 'yandex', error: null, total: reviews.length, reviews });
const only = (projectId) => getReviews(projectId, {}, 'new', 10)[0];

test('собранный отзыв попадает в черновики один раз', () => {
  const project = newProject();
  assert.equal(sync(project, item()), 1);
  assert.equal(sync(project, item()), 0);
  assert.equal(only(project).status, 'draft');
});

test('нетронутый черновик обновляется с площадки сам', () => {
  const project = newProject();
  sync(project, item());
  sync(project, item({ text: 'Отлично', rating: 4 }));
  const review = only(project);
  assert.deepEqual([review.text, review.rating, review.source_changed], ['Отлично', 4, 0]);
});

test('опубликованный отзыв сбор не меняет, только помечает', () => {
  const project = newProject();
  sync(project, item());
  setReviewsStatus(project, [only(project).id], 'published');
  sync(project, item({ text: 'Ужасно', rating: 1 }));

  let review = only(project);
  assert.deepEqual([review.status, review.text, review.rating, review.source_changed], ['published', 'Хорошо', 5, 1]);
  assert.equal(review.source_text, 'Ужасно');

  takeSourceVersion(review.id);
  review = only(project);
  assert.deepEqual([review.text, review.rating, review.source_changed], ['Ужасно', 1, 0]);
});

test('отредактированный черновик сбор не затирает', () => {
  const project = newProject();
  sync(project, item());
  updateReview(only(project).id, { author: 'Анна', text: 'Хорошо!', rating: 5 });
  sync(project, item({ text: 'Другое' }));
  assert.equal(only(project).text, 'Хорошо!');
});

test('изменённую оценку сбор не затирает, исходная сохраняется', () => {
  const project = newProject();
  sync(project, item());
  updateReview(only(project).id, { author: 'Анна', text: 'Хорошо', rating: 4 });
  sync(project, item({ rating: 3 }));
  const review = only(project);
  assert.deepEqual([review.rating, review.source_rating, review.source_changed], [4, 3, 1]);
});

test('статус чужого отзыва изменить нельзя', () => {
  const owner = newProject();
  sync(owner, item());
  const { id } = only(owner);
  assert.equal(setReviewsStatus(newProject(), [id], 'published'), 0);
  assert.equal(findReviewById(id).status, 'draft');
});

test('дата публикации ставится и снимается', () => {
  const project = newProject();
  sync(project, item());
  const { id } = only(project);
  setReviewsStatus(project, [id], 'published');
  assert.ok(findReviewById(id).published_at);
  setReviewsStatus(project, [id], 'rejected');
  assert.equal(findReviewById(id).published_at, null);
});

test('поиск не зависит от регистра кириллицы, фильтры складываются', () => {
  const project = newProject();
  sync(project, item(), item({ externalId: '2', text: 'ВРАЧ опоздал', rating: 2 }));
  const find = (filters) => listReviews(project, cleanFilters({ sources: [], ratings: [], ...filters }), 'new', 1, 10).reviews.length;
  assert.equal(find({ search: 'врач' }), 1);
  assert.equal(find({ search: 'врач', ratings: ['5'] }), 0);
  assert.equal(find({ sources: ['2gis'] }), 0);
});

test('площадка ждёт сбора, пока её не обошли после последней правки', () => {
  const project = newProject();
  saveSource(project, 'yandex', { org: '1' });
  const due = () => getDueSources('2026-01-01 00:00:00').some((source) => source.project_id === project);
  assert.equal(due(), true);
  sync(project);
  assert.equal(due(), false);
});

test('последний плановый сбор: 02:00 МСК', () => {
  assert.equal(lastPlannedSync(new Date('2026-12-24T22:59:00Z')).toISOString(), '2026-12-23T23:00:00.000Z');
  assert.equal(lastPlannedSync(new Date('2026-12-24T23:00:00Z')).toISOString(), '2026-12-24T23:00:00.000Z');
});

test('дата ПроДокторов без года', () => {
  const january = new Date('2027-01-02T09:00:00Z');
  assert.equal(parseProdoctorovDate('30 декабря в 16:43', january).toISOString(), '2026-12-30T13:43:00.000Z');
  assert.equal(parseProdoctorovDate('1 января в 10:00', january).toISOString(), '2027-01-01T07:00:00.000Z');
  assert.equal(parseProdoctorovDate('5 мая 2024 в 01:00', january).toISOString(), '2024-05-04T22:00:00.000Z');
});

test('HTML площадок превращается в текст', () => {
  assert.equal(plainText('<p>Раз&nbsp;&laquo;два&raquo;</p><p>три<br/>4 < 5</p>'), 'Раз\u00a0«два»\n\nтри\n4 < 5');
});
