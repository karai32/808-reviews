import './setup.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

process.env.PORT = '3987';
const BASE = 'http://127.0.0.1:3987';

const { addProject } = await import('../src/logic/projects.js');
const { newApiKey } = await import('../src/logic/auth.js');
const { getReviews } = await import('../src/db/reviews.js');
const { saveSync } = await import('../src/db/syncs.js');

const clinics = {};
let cookie = '';

function addClinic(login) {
  const { id, password } = addProject({ name: login, url: 'https://example.com', login });
  const reviews = ['1', '2', '3'].map((externalId) => ({
    externalId, author: `<b>${login}</b>`, text: `Отзыв ${externalId}`, rating: 5, date: `2026-12-0${externalId} 10:00:00`,
  }));
  saveSync({ projectId: id, source: 'yandex', error: null, total: 3, reviews });
  clinics[login] = { id, password, key: newApiKey(id), ids: getReviews(id, {}, 'new', 10).map((review) => review.id) };
}

async function api(login, method, path, body) {
  const headers = { Authorization: `Bearer ${clinics[login]?.key || 'wrong'}` };
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${BASE}/api${path}`, { method, headers, body: body && JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
}

function page(path, form) {
  return fetch(BASE + path, { method: form ? 'POST' : 'GET', headers: { cookie }, body: form && new URLSearchParams(form), redirect: 'manual' });
}

before(async () => {
  addClinic('one');
  addClinic('two');
  await import('../src/server.js');
});
after(() => setImmediate(() => process.exit()));

test('без ключа и без входа ничего не видно', async () => {
  assert.equal((await api('nobody', 'GET', '/reviews')).status, 401);
  for (const path of ['/project', '/reviews', '/settings', `/reviews/${clinics.one.ids[0]}`]) {
    const response = await page(path);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/login');
  }
});

test('API по умолчанию отдаёт только опубликованные', async () => {
  assert.equal((await api('one', 'GET', '/reviews')).data.length, 0);
  const [id] = clinics.one.ids;
  const published = await api('one', 'PATCH', `/reviews/${id}`, { text: 'Новый текст', status: 'published' });
  assert.deepEqual([published.data.status, published.data.isEdited, published.data.original.text], ['published', true, 'Отзыв 3']);

  const list = await api('one', 'GET', '/reviews');
  assert.deepEqual(list.data.map((review) => review.text), ['Новый текст']);
  assert.deepEqual(list.meta.counts, { draft: 2, published: 1, rejected: 0 });
  assert.equal((await api('one', 'GET', '/reviews?status=all')).data.length, 3);
});

test('оценка меняется через API и проверяется', async () => {
  const id = clinics.two.ids[0];
  const patch = async (rating) => api('two', 'PATCH', `/reviews/${id}`, { rating });
  assert.deepEqual([(await patch(3.5)).data.rating, (await patch(null)).data.rating], [3.5, null]);
  for (const rating of [0, 6, 4.2, 'пять', [5], true]) {
    assert.equal((await patch(rating)).error?.fields.rating !== undefined, true, String(rating));
  }
  const { data } = await api('two', 'PATCH', `/reviews/${id}`, { text: 'Только текст' });
  assert.deepEqual([data.rating, data.original.rating, data.isEdited], [null, 5, true]);
});

test('чужой проект через API недоступен', async () => {
  const [id] = clinics.one.ids;
  assert.equal((await api('two', 'GET', `/reviews/${id}`)).status, 404);
  assert.equal((await api('two', 'PATCH', `/reviews/${id}`, { status: 'rejected' })).status, 404);
  assert.equal((await api('two', 'POST', '/reviews/status', { ids: [id], status: 'rejected' })).data.changedCount, 0);
  assert.equal((await api('one', 'GET', `/reviews/${id}`)).data.status, 'published');
});

test('неверные данные API отклоняет', async () => {
  const [id] = clinics.one.ids;
  assert.equal((await api('one', 'PATCH', `/reviews/${id}`, { status: 'live' })).error.code, 'validation_failed');
  assert.equal((await api('one', 'GET', '/reviews?status=live')).status, 400);
  assert.equal((await api('one', 'POST', '/reviews/status', { ids: ['1'], status: 'draft' })).status, 400);
  assert.equal((await api('one', 'PUT', '/sources/yandex', { org: 'abc' })).status, 400);
  assert.equal((await api('one', 'PUT', '/sources/unknown', {})).status, 404);
  assert.equal((await api('one', 'GET', '/reviews/abc')).status, 404);
});

test('площадка подключается и отключается через API', async () => {
  const saved = await api('two', 'PUT', '/sources/2gis', { branch: '123' });
  assert.deepEqual([saved.data.isConnected, saved.data.params], [true, { branch: '123' }]);
  assert.equal((await api('two', 'DELETE', '/sources/2gis')).data.isConnected, false);
  assert.equal((await api('two', 'DELETE', '/sources/2gis')).status, 404);
});

test('вход, страницы и модерация в админке', async () => {
  assert.equal((await page('/login', { login: 'one', password: 'нет' })).status, 401);
  const login = await page('/login', { login: 'one', password: clinics.one.password });
  assert.equal(login.status, 302);
  cookie = login.headers.get('set-cookie').split(';')[0];

  for (const path of ['/project', '/reviews', '/reviews?status=all&rating=5&source=yandex&q=отзыв&sort=old', '/syncs', '/settings', '/settings/api', '/profile']) {
    const response = await page(path);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.ok(!html.includes('<b>one</b>'), `${path}: имя автора не экранировано`);
  }

  const [, second, third] = clinics.one.ids;
  assert.equal((await page(`/reviews/${second}`)).status, 200);
  await page(`/reviews/${second}`, { author: 'Анна', text: 'Правка', rating: '4', action: 'published' });
  const { data } = await api('one', 'GET', `/reviews/${second}`);
  assert.deepEqual([data.status, data.author, data.text, data.rating], ['published', 'Анна', 'Правка', 4]);

  const bulk = await page('/reviews/status', { ids: String(third), to: 'rejected', status: 'draft' });
  assert.equal(bulk.headers.get('location'), '/reviews?status=draft&done=1');
  assert.equal((await api('one', 'GET', `/reviews/${third}`)).data.status, 'rejected');

  const foreign = clinics.two.ids[0];
  const missing = await page(`/reviews/${foreign}`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /Страница не найдена/);
  assert.equal((await page(`/reviews/${foreign}`, { author: 'x', text: 'x', action: 'published' })).status, 404);
  await page('/reviews/status', { ids: String(foreign), to: 'published' });
  assert.equal((await api('two', 'GET', '/reviews')).data.length, 0);
});
