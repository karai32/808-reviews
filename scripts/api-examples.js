// Собирает справку по API: описания запросов и настоящие ответы сервиса, поднятого на временной базе с выдуманными отзывами.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'reviews-examples-'));
process.env.AUTO_SYNC = 'off';
process.env.PORT = '3986';
const BASE = 'http://127.0.0.1:3986';

const { saveProject } = await import('../src/logic/projects.js');
const { newAdminKey, newAdminPassword, newProjectKey } = await import('../src/logic/auth.js');
const { saveSync } = await import('../src/db/syncs.js');
const { RATING_CHOICES, RATINGS, SORTS, STATUSES } = await import('../src/logic/reviews.js');
const { SOURCES } = await import('../src/sync/sources.js');

const projectId = saveProject(null, { name: 'Клиника', url: 'https://example.com', login: 'clinic' }, { yandex: { org: '125763787782' } });
const key = newProjectKey(projectId);
newAdminPassword('admin');
const adminKey = newAdminKey();
saveSync({
  projectId,
  source: 'yandex',
  error: null,
  total: 2,
  reviews: [
    { externalId: 'ya-101', author: 'Анна', text: 'На приём пригласили вовремя.', rating: 5, date: '2026-12-20 09:20:39' },
    { externalId: 'ya-102', author: 'Игорь', text: 'Долго ждал , но врач помог', rating: 4, date: '2026-12-21 14:05:10' },
  ],
});
await import('../src/server.js');

// Разделы справки: по одному на сценарий.
const SITE = { title: 'Отзывы на сайт (ключ клиники)', examples: [] };
const REVIEWS = { title: 'Управление отзывами клиники (ключ клиники)', examples: [] };
const ADMIN = { title: 'Администрирование (ключ админа)', examples: [] };

function shorten(value) {
  if (Array.isArray(value)) return value.slice(0, 1).map(shorten);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, shorten(item)]));
  return value;
}

function lines(value) {
  return JSON.stringify(value, null, 2).replace(/808rv_[\w-]{20,}/g, '808rv_...').split('\n');
}

// endpoint: метод и путь с параметрами. options.path: адрес для примера, если он отличается.
async function call(section, endpoint, text, params, options = {}) {
  const [method, template] = endpoint.split(' ');
  const { path = template, body, form } = options;
  const headers = { Authorization: `Bearer ${section === ADMIN ? adminKey : key}` };
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(BASE + path, { method, headers, body: form || (body && JSON.stringify(body)) });
  const json = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(json)}`);

  const request = [`${method} ${path}`];
  if (form) request.push('Content-Type: multipart/form-data', 'logo=@logo.png');
  if (body) request.push(...lines(body));
  section.examples.push({ endpoint, text, params, request, response: lines(shorten(json)) });
}

// note: «обязательный» или пусто. byDefault: значение, если параметр не передан.
const param = (name, type, text, values = [], byDefault = '') => ({ name, type, note: '', text, values: values.map(String), byDefault });
const required = (name, type, text, values) => ({ ...param(name, type, text, values), note: 'обязательный' });

const statuses = STATUSES.map((status) => status.id);
const sourceIds = SOURCES.map((source) => source.id);

const PAGES = [
  param('page', 'integer', 'Номер страницы, от 1 до meta.pagesCount', [], '1'),
  param('perPage', 'integer', 'Записей на странице, от 1 до 100', [], '10'),
];
const FILTERS = [
  param('sources', 'string', 'Площадки через запятую', sourceIds),
  param('ratings', 'string', 'Оценки через запятую, дробные округляются', RATINGS),
  param('sort', 'string', 'Сортировка', SORTS.map((sort) => sort.id), 'new'),
];
const ID = [param('id', 'integer', 'ID отзыва')];
const PROJECT = param('projectId', 'integer', 'ID клиники');
const SOURCE = param('source', 'string', 'Площадка', sourceIds);

await call(REVIEWS, 'GET /api/project', 'Возвращает данные клиники, число отзывов по статусам, площадки, 5 последних черновиков и 5 последних сборов.', {});
await call(REVIEWS, 'GET /api/reviews', 'Возвращает список отзывов с фильтрами. Число отзывов по статусам: meta.counts.', {
  query: [
    param('status', 'string', 'Статус отзывов', [...statuses, 'all'], 'published'),
    ...FILTERS,
    param('q', 'string', 'Поиск по автору и тексту'),
    param('changed', 'string', 'Только отзывы, которые изменились на площадке после модерации', ['yes']),
    ...PAGES,
  ],
}, { path: '/api/reviews?status=draft&sort=new' });
await call(REVIEWS, 'GET /api/reviews/:id', 'Возвращает отзыв и его версию с площадки: original.', { path: ID }, { path: '/api/reviews/2' });
await call(REVIEWS, 'PATCH /api/reviews/:id', 'Изменяет отзыв. Непереданные поля не меняются: чтобы исправить отзыв без публикации, не передавайте status.', {
  path: ID,
  body: [
    param('status', 'string', 'Новый статус', statuses),
    param('author', 'string', 'Имя автора, до 200 символов'),
    param('text', 'string', 'Текст отзыва, до 20000 символов'),
    param('rating', 'number | null', 'Оценка, null: без оценки', [...RATING_CHOICES].reverse()),
  ],
}, { path: '/api/reviews/2', body: { text: 'Долго ждал, но врач помог.', rating: 4.5, status: 'published' } });
await call(REVIEWS, 'POST /api/reviews/status', 'Меняет статус нескольких отзывов. Возвращает число изменённых: changedCount.', {
  body: [required('ids', 'integer[]', 'ID отзывов, от 1 до 500 штук'), required('status', 'string', 'Новый статус', statuses)],
}, { body: { ids: [1, 2], status: 'published' } });
await call(REVIEWS, 'POST /api/reviews/:id/original', 'Заменяет автора, текст и оценку версией с площадки. Статус не меняется.', { path: ID }, { path: '/api/reviews/2/original' });
// Настоящий сбор пошёл бы на площадки, поэтому этот ответ записан вручную.
REVIEWS.examples.push({
  endpoint: 'POST /api/syncs',
  text: 'Запускает сбор отзывов в фоне. Сбор закончен, когда isSyncing в GET /api/project станет false. Если сбор уже идёт, возвращает 409.',
  params: {},
  request: ['POST /api/syncs'],
  response: lines({ ok: true, data: { isSyncing: true } }),
});
await call(REVIEWS, 'GET /api/syncs', 'Возвращает журнал сборов, новые первыми. error: текст ошибки или null.', { query: PAGES });
await call(REVIEWS, 'GET /api/sources', 'Возвращает все площадки. isConnected: подключена ли площадка, sourceTotal: число отзывов по данным самой площадки.', {});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const form = new FormData();
form.append('logo', new Blob([png]), 'logo.png');
await call(REVIEWS, 'POST /api/project/logo', 'Загружает аватарку клиники. Файл доступен по logoUrl с тем же ключом.', {
  body: [required('logo', 'file', 'Картинка до 2 МБ, multipart/form-data', ['PNG', 'JPEG', 'WebP'])],
}, { form });

await call(SITE, 'GET /api/reviews', 'Возвращает опубликованные отзывы.', { query: [...FILTERS, ...PAGES] }, { path: '/api/reviews?perPage=100&page=1' });

const LOGIN = 'Логин клиники: латинские буквы, цифры, точка, дефис, подчёркивание';
const PASSWORD = 'Пароль клиники, от 8 символов';
const URL_TEXT = 'Адрес сайта, начинается с http:// или https://';
await call(ADMIN, 'GET /api/projects', 'Возвращает список клиник с числом отзывов и подключёнными площадками. apiKey: начало ключа и даты или null.', {});
await call(ADMIN, 'POST /api/projects', 'Создаёт клинику.', {
  body: [
    required('name', 'string', 'Название'),
    required('url', 'string', URL_TEXT),
    required('login', 'string', LOGIN),
    required('password', 'string', PASSWORD),
    param('sources', 'object', 'Площадки: ключ - площадка, значение - её поля из PUT /api/projects/:projectId/sources/:source', sourceIds),
  ],
}, { body: { name: 'Новая клиника', url: 'https://example.org', login: 'new-clinic', password: 'clinic-password', sources: { '2gis': { branch: '70000001099692142' } } } });
await call(ADMIN, 'PATCH /api/projects/:projectId', 'Изменяет клинику. Непереданные поля не меняются. Смена пароля завершает сессии клиники.', {
  path: [PROJECT],
  body: [param('name', 'string', 'Название'), param('url', 'string', URL_TEXT), param('login', 'string', LOGIN), param('password', 'string', PASSWORD)],
}, { path: '/api/projects/2', body: { login: 'clinic-2' } });
await call(ADMIN, 'POST /api/projects/:projectId/api-key', 'Выпускает новый ключ клиники и отзывает прежний. Ключ возвращается один раз.', { path: [PROJECT] }, { path: '/api/projects/2/api-key' });
await call(ADMIN, 'PUT /api/projects/:projectId/sources/:source', 'Подключает площадку или меняет её поля. Сбор начинается в течение минуты.', {
  path: [PROJECT, SOURCE],
  body: SOURCES.flatMap((source) => source.fields.map((field) => ({ ...param(field.id, 'string', field.title), note: `обязательный для ${source.id}` }))),
}, { path: '/api/projects/2/sources/yandex', body: { org: 'https://yandex.ru/maps/org/klinika/125763787782' } });
await call(ADMIN, 'DELETE /api/projects/:projectId/sources/:source', 'Отключает площадку. Собранные отзывы остаются.', { path: [PROJECT, SOURCE] }, { path: '/api/projects/2/sources/yandex' });
await call(ADMIN, 'GET /api/projects/:projectId/reviews', 'Возвращает отзывы указанной клиники. Так же доступны все запросы раздела 2: /api/reviews заменяется на /api/projects/:projectId/reviews, /api/project на /api/projects/:projectId.', {
  path: [PROJECT],
}, { path: '/api/projects/1/reviews?status=published' });
await call(ADMIN, 'DELETE /api/projects/:projectId', 'Удаляет клинику, её отзывы, вход и ключ без возможности восстановления.', { path: [PROJECT] }, { path: '/api/projects/2' });
await call(ADMIN, 'GET /api/catalog', 'Возвращает справочники: статусы, сортировки, площадки и их поля. Доступен с любым ключом.', {});

const sections = [SITE, REVIEWS, ADMIN];
writeFileSync(new URL('../src/api/examples.json', import.meta.url), `${JSON.stringify(sections, null, 2)}\n`);
console.log(`Сохранено запросов: ${sections.flatMap((section) => section.examples).length} -> src/api/examples.json`);
process.exit(0);
