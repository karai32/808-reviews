import './setup.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

process.env.PORT = '3987';
const BASE = 'http://127.0.0.1:3987';

const { saveProject } = await import('../src/logic/projects.js');
const { newAdminKey, newAdminPassword, newProjectKey } = await import('../src/logic/auth.js');
const { getReviews } = await import('../src/db/reviews.js');
const { saveSync } = await import('../src/db/syncs.js');

const clinics = {};
let cookie = '';

function addClinic(login) {
  const password = `${login}-password`;
  const id = saveProject(null, { name: login, url: 'https://example.com', login, password });
  const reviews = ['1', '2', '3'].map((externalId) => ({
    externalId, author: `<b>${login}</b>`, text: `Отзыв ${externalId}`, rating: 5, date: `2026-12-0${externalId} 10:00:00`,
  }));
  saveSync({ projectId: id, source: 'yandex', error: null, total: 3, reviews });
  clinics[login] = { id, password, key: newProjectKey(id), ids: getReviews(id, {}, 'new', 10).map((review) => review.id) };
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
  newAdminPassword('boss');
  clinics.admin = { key: newAdminKey() };
  await import('../src/server.js');
});
after(() => setImmediate(() => process.exit()));

test('без ключа и без входа ничего не видно', async () => {
  assert.equal((await api('nobody', 'GET', '/reviews')).status, 401);
  for (const path of ['/project', '/project/reviews', '/projects', '/projects/new', `/projects/${clinics.one.id}/settings`, '/settings']) {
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
  assert.equal((await api('one', 'GET', '/reviews/abc')).status, 404);
});

test('площадки и данные клиники через API меняет только админ', async () => {
  const base = `/projects/${clinics.two.id}`;
  const saved = await api('admin', 'PUT', `${base}/sources/2gis`, { branch: '123' });
  assert.deepEqual([saved.data.isConnected, saved.data.params], [true, { branch: '123' }]);
  assert.equal((await api('admin', 'PUT', `${base}/sources/yandex`, { org: 'abc' })).status, 400);
  assert.equal((await api('admin', 'PUT', `${base}/sources/unknown`, {})).status, 404);

  for (const [method, path, body] of [['PUT', '/sources/2gis', { branch: '9' }], ['DELETE', '/sources/2gis'], ['PATCH', '/project', { name: 'x', login: 'x' }]]) {
    assert.equal((await api('two', method, path, body)).status, 404, `${method} ${path}`);
  }
  assert.deepEqual((await api('two', 'GET', '/sources')).data.find((source) => source.id === '2gis').params, { branch: '123' });
  const { project } = (await api('two', 'GET', '/project')).data;
  assert.deepEqual([project.name, project.login], ['two', undefined]);

  assert.equal((await api('admin', 'DELETE', `${base}/sources/2gis`)).data.isConnected, false);
  assert.equal((await api('admin', 'DELETE', `${base}/sources/2gis`)).status, 404);
});

async function logInAs(login, password) {
  const response = await page('/login', { login, password });
  assert.equal(response.status, 302);
  cookie = response.headers.get('set-cookie').split(';')[0];
}

test('клиника: вход, страницы и модерация', async () => {
  assert.equal((await page('/login', { login: 'one', password: 'нет' })).status, 401);
  await logInAs('one', clinics.one.password);

  for (const path of ['/project', '/project/reviews', '/project/reviews?status=all&rating=5&source=yandex&q=отзыв&sort=old', '/project/syncs']) {
    const response = await page(path);
    const html = await response.text();
    assert.equal(response.status, 200, path);
    assert.ok(!html.includes('<b>one</b>'), `${path}: имя автора не экранировано`);
  }

  const [, second, third] = clinics.one.ids;
  assert.equal((await page(`/project/reviews/${second}`)).status, 200);
  await page(`/project/reviews/${second}`, { author: 'Анна', text: 'Правка', rating: '4', action: 'published' });
  const { data } = await api('one', 'GET', `/reviews/${second}`);
  assert.deepEqual([data.status, data.author, data.text, data.rating], ['published', 'Анна', 'Правка', 4]);

  const bulk = await page('/project/reviews/status', { ids: String(third), to: 'rejected', status: 'draft' });
  assert.equal(bulk.headers.get('location'), '/project/reviews?status=draft&done=1');
  assert.equal((await api('one', 'GET', `/reviews/${third}`)).data.status, 'rejected');

  const foreign = clinics.two.ids[0];
  const missing = await page(`/project/reviews/${foreign}`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /Страница не найдена/);
  assert.equal((await page(`/project/reviews/${foreign}`, { author: 'x', text: 'x', action: 'published' })).status, 404);
  await page('/project/reviews/status', { ids: String(foreign), to: 'published' });
  assert.equal((await api('two', 'GET', '/reviews')).data.length, 0);
});

test('клинике разделы админа недоступны', async () => {
  for (const path of ['/projects', '/projects/new', `/projects/${clinics.one.id}`, `/projects/${clinics.one.id}/settings`, '/settings', '/settings/api']) {
    assert.equal((await page(path)).status, 404, path);
  }
  const { id } = clinics.one;
  assert.equal((await page('/projects/new', { name: 'x' })).status, 404);
  assert.equal((await page(`/projects/${id}/settings`, { name: 'x', url: 'https://x.ru', login: 'x' })).status, 404);
  assert.equal((await page(`/projects/${id}/settings/api-key`, {})).status, 404);
  assert.equal((await api('one', 'GET', '/project')).data.project.name, 'one');
});

test('админ создаёт проект и настраивает площадки', async () => {
  await logInAs('boss', newAdminPassword('boss'));
  assert.equal((await page('/')).headers.get('location'), '/projects');
  assert.equal((await page('/project')).status, 404);

  const form = { name: 'Новая', url: 'https://new.ru', login: 'new', password: 'new-password', sources: 'yandex' };
  for (const wrong of [{ login: 'one' }, { login: 'boss' }, { password: '' }, { password: 'short' }, { 'yandex.org': 'https://ya.ru' }]) {
    const response = await page('/projects/new', { ...form, 'yandex.org': '1', ...wrong });
    assert.equal(response.status, 400, JSON.stringify(wrong));
  }

  const created = await page('/projects/new', { ...form, 'yandex.org': 'https://yandex.ru/maps/org/klinika/125763787782/reviews/?ll=1' });
  const location = created.headers.get('location');
  const base = location.replace(/\/settings.*/, '');
  assert.match(location, /^\/projects\/\d+\/settings\?done=created$/);
  assert.match(await (await page(location)).text(), /value="125763787782"/);

  const key = (await (await page(`${base}/settings/api-key`, {})).text()).match(/808rv_[\w-]{20,}/)[0];
  clinics.new = { key };
  const connected = async () => (await api('new', 'GET', '/sources')).data.filter((source) => source.isConnected).map((source) => [source.id, source.params]);
  assert.deepEqual(await connected(), [['yandex', { org: '125763787782' }]]);

  // Площадка меняется на другую, пустой пароль оставляет прежний.
  await page(`${base}/settings`, { ...form, password: '', sources: '2gis', '2gis.branch': '2gis.ru/moscow/firm/70000001099692142/tab/reviews' });
  assert.deepEqual(await connected(), [['2gis', { branch: '70000001099692142' }]]);

  for (const path of ['/projects', '/projects/new', base, `${base}/reviews`, `${base}/syncs`, '/settings', '/settings/api']) {
    assert.equal((await page(path)).status, 200, path);
  }
  await logInAs('new', 'new-password');
  assert.equal((await page('/')).headers.get('location'), '/project');
});

test('админ модерирует отзывы любого проекта, но только внутри него', async () => {
  await logInAs('boss', newAdminPassword('boss'));
  const [id] = clinics.two.ids;
  const url = `/projects/${clinics.two.id}/reviews/${id}`;
  assert.equal((await page(url)).status, 200);
  assert.equal((await page(url, { author: 'Анна', text: 'Правка', rating: '5', action: 'published' })).headers.get('location'), `${url}?done=published`);
  assert.equal((await api('two', 'GET', `/reviews/${id}`)).data.status, 'published');
  assert.equal((await page(`/projects/${clinics.one.id}/reviews/${id}`)).status, 404);
  assert.equal((await page('/projects/999')).status, 404);
});

test('ключ админа управляет проектами через API', async () => {
  const admin = (method, path, body) => api('admin', method, path, body);

  const form = { name: 'Из API', url: 'https://api.ru', login: 'from-api', password: 'api-password', sources: { yandex: { org: 'https://yandex.ru/maps/org/x/42/' } } };
  const wrong = await admin('POST', '/projects', { ...form, login: 'one', password: '', sources: { avito: {}, '2gis': { branch: 'x' } } });
  assert.equal(wrong.status, 400);
  assert.deepEqual(Object.keys(wrong.error.fields).sort(), ['login', 'password', 'sources.2gis.branch', 'sources.avito']);

  const { data: created } = await admin('POST', '/projects', form);
  const path = `/projects/${created.id}`;
  assert.deepEqual([created.login, created.apiKey], ['from-api', null]);
  const listed = (await admin('GET', '/projects')).data.find((project) => project.id === created.id);
  assert.deepEqual(listed.sources.map((source) => source.params), [{ org: '42' }]);

  // Меняется только переданное, площадки остаются.
  const { data: patched } = await admin('PATCH', path, { login: 'renamed' });
  assert.deepEqual([patched.name, patched.login], ['Из API', 'renamed']);
  assert.equal((await admin('GET', `${path}/sources`)).data.filter((source) => source.isConnected).length, 1);
  await logInAs('renamed', 'api-password');

  clinics.created = { key: (await admin('POST', `${path}/api-key`)).data.key };
  assert.equal((await api('created', 'GET', '/project')).data.project.name, 'Из API');
  assert.equal((await admin('DELETE', path)).data.id, created.id);
  assert.equal((await admin('GET', path)).status, 404);
  assert.equal((await api('created', 'GET', '/project')).status, 401);
});

test('внутри проекта ключ админа умеет то же, что ключ клиники', async () => {
  const [id] = clinics.two.ids;
  const base = `/projects/${clinics.two.id}`;
  assert.equal((await api('admin', 'PATCH', `${base}/reviews/${id}`, { status: 'rejected' })).data.status, 'rejected');
  assert.equal((await api('admin', 'GET', `${base}/reviews?status=all`)).data.length, 3);
  assert.equal((await api('admin', 'GET', `/projects/${clinics.one.id}/reviews/${id}`)).status, 404);
  assert.equal((await api('admin', 'GET', '/reviews')).status, 403);
  assert.equal((await api('admin', 'GET', '/catalog')).status, 200);
});

test('ключ клиники к управлению проектами не подходит', async () => {
  const own = `/projects/${clinics.one.id}`;
  for (const [method, path] of [['GET', '/projects'], ['POST', '/projects'], ['GET', own], ['DELETE', own], ['POST', `${own}/api-key`], ['GET', `${own}/reviews`]]) {
    assert.equal((await api('one', method, path)).status, 403, `${method} ${path}`);
  }
});

test('админ выпускает свой ключ и удаляет проект в админке', async () => {
  await logInAs('boss', newAdminPassword('boss'));
  clinics.admin.key = (await (await page('/settings/api-key', {})).text()).match(/808rv_[\w-]{20,}/)[0];
  assert.equal((await api('admin', 'GET', '/projects')).status, 200);

  const base = `/projects/${clinics.two.id}`;
  assert.equal((await page(`${base}/settings/delete`, {})).headers.get('location'), '/projects?done=deleted');
  assert.equal((await page(base)).status, 404);
  assert.equal((await api('two', 'GET', '/reviews')).status, 401);
});
