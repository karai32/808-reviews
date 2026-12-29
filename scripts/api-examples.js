// Обновляет примеры в справке по API: поднимает сервис на временной базе с выдуманными отзывами и записывает ответы.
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

const projectId = saveProject(null, { name: 'Клиника', url: 'https://example.com', login: 'clinic' }, { yandex: { org: '125763787782' } });
const key = newProjectKey(projectId);
newAdminPassword('admin');
const admin = { key: newAdminKey() };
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

const examples = [];

function shorten(value) {
  if (Array.isArray(value)) return value.slice(0, 1).map(shorten);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, shorten(item)]));
  return value;
}

async function call(section, title, note, method, path, body, options = {}) {
  const headers = { Authorization: `Bearer ${options.key || key}` };
  if (body && !options.formText) headers['Content-Type'] = 'application/json';
  const response = await fetch(BASE + path, { method, headers, body: options.formText ? body : body && JSON.stringify(body) });
  const json = await response.json();

  const request = [`${method} ${path}`];
  if (options.formText) request.push(options.formText);
  else if (body) request.push(...JSON.stringify(body, null, 2).split('\n'));
  examples.push({ section, title, note, request, status: response.status, response: JSON.stringify(shorten(json), null, 2).replace(/808rv_[\w-]{20,}/g, '808rv_...').split('\n') });
}

const FOR_SITE = 'Для сайта';
const MODERATION = 'Модерация';
const SOURCES = 'Площадки и сбор';
const PROJECT = 'Проект и справочники';
const ADMIN = 'Управление проектами (ключ админа)';
const ERRORS = 'Ошибки';

await call(MODERATION, 'Отзывы на модерации', 'status: draft, published, rejected или all. Остальные параметры: sources=yandex,2gis, ratings=1,2, q (поиск по автору и тексту), changed=yes (изменились на площадке после модерации), sort (варианты в /api/catalog), page, perPage. В meta.counts число отзывов по статусам с учётом остальных фильтров.', 'GET', '/api/reviews?status=draft&sort=new');
await call(MODERATION, 'Отзыв целиком', 'author, text, rating: версия для сайта. original: как отзыв сейчас выглядит на площадке.', 'GET', '/api/reviews/2');
await call(MODERATION, 'Исправить и опубликовать', 'Можно передать только то, что меняется: author, text, rating (от 1 до 5 с шагом 0.5 или null), status. Исходная версия остаётся в original.', 'PATCH', '/api/reviews/2', { text: 'Долго ждал, но врач помог.', rating: 4.5, status: 'published' });
await call(MODERATION, 'Сменить статус нескольких отзывов', 'До 500 ID за раз. changedCount: у скольких статус действительно изменился.', 'POST', '/api/reviews/status', { ids: [1, 2], status: 'published' });
await call(MODERATION, 'Вернуть версию с площадки', 'Автор, текст и оценка берутся из original. Статус не меняется.', 'POST', '/api/reviews/2/original');
await call(FOR_SITE, 'Опубликованные отзывы', 'Без параметра status приходят только опубликованные. Чтобы забрать все, листайте page, пока не дойдёте до meta.pagesCount. Отзыв, которого больше нет в списке, снят с публикации: его нужно убрать и с сайта. Постоянный ключ отзыва: id или пара source + externalId.', 'GET', '/api/reviews?perPage=100');
await call(SOURCES, 'Площадки', 'Все площадки, которые умеет сервис. isConnected: подключена ли к проекту. sourceTotal: сколько отзывов заявляет сама площадка.', 'GET', '/api/sources');
await call(SOURCES, 'Подключить или изменить площадку', 'Поля каждой площадки перечислены в /api/catalog. Вместо ID карточки можно передать ссылку на неё. Отзывы соберутся в течение минуты.', 'PUT', '/api/sources/2gis', { branch: '70000001099692142' });
await call(SOURCES, 'Отключить площадку', 'Собранные отзывы остаются.', 'DELETE', '/api/sources/2gis');
await call(SOURCES, 'Журнал сборов', 'Новые сверху. error: почему сбор не удался, или null. newCount: сколько отзывов добавлено.', 'GET', '/api/syncs');
examples.push({
  section: SOURCES,
  title: 'Собрать отзывы сейчас',
  note: 'Сбор идёт в фоне. Когда он закончится, isSyncing в /api/project станет false. Если сбор уже идёт, ответ 409.',
  request: ['POST /api/syncs'],
  status: 200,
  response: JSON.stringify({ ok: true, data: { isSyncing: true } }, null, 2).split('\n'),
});
await call(PROJECT, 'Проект и данные дашборда', 'Проект, к которому привязан ключ, число отзывов по статусам, площадки, 5 последних черновиков и сборов. В примере списки сокращены.', 'GET', '/api/project');
await call(PROJECT, 'Изменить проект', 'Можно передать только то, что меняется.', 'PATCH', '/api/project', { name: 'Клиника на набережной' });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const form = new FormData();
form.append('logo', new Blob([png]), 'logo.png');
await call(PROJECT, 'Загрузить аватарку', 'PNG, JPEG или WebP до 2 МБ. Сам файл отдаётся по logoUrl с тем же ключом.', 'POST', '/api/project/logo', form, { formText: 'multipart/form-data, поле logo: файл картинки' });
await call(PROJECT, 'Справочники', 'Статусы, сортировки, площадки и поля их настроек. В примере списки сокращены.', 'GET', '/api/catalog');
await call(ADMIN, 'Создать проект', 'login и password: вход клиники, пароль не короче 8 символов. sources можно не передавать и подключить площадки позже.', 'POST', '/api/projects', {
  name: 'Новая клиника', url: 'https://example.org', login: 'new-clinic', password: 'пароль-клиники', sources: { '2gis': { branch: 'https://2gis.ru/moscow/firm/70000001099692142' } },
}, admin);
await call(ADMIN, 'Список проектов', 'У каждого проекта число отзывов по статусам и подключённые площадки. apiKey: начало ключа и когда им пользовались, или null. В примере списки сокращены.', 'GET', '/api/projects', undefined, admin);
await call(ADMIN, 'Изменить проект', 'Можно передать только то, что меняется: name, url, login, password. После смены пароля клинике нужно войти заново.', 'PATCH', '/api/projects/2', { login: 'clinic-2' }, admin);
await call(ADMIN, 'Выпустить ключ клиники', 'Ключ показывается один раз, прежний сразу перестаёт работать.', 'POST', '/api/projects/2/api-key', undefined, admin);
await call(ADMIN, 'Работа внутри проекта', 'Отзывы, площадки, сборы и аватарка: те же запросы, что с ключом клиники, но с /api/projects/:projectId в начале. Вместо /api/project: /api/projects/:projectId.', 'GET', '/api/projects/1/reviews?status=draft', undefined, admin);
await call(ADMIN, 'Удалить проект', 'Вместе с отзывами, входом и ключом клиники. Вернуть нельзя.', 'DELETE', '/api/projects/2', undefined, admin);
await call(ERRORS, 'Ключ клиники вместо ключа админа', '', 'GET', '/api/projects');
await call(ERRORS, 'Нет ключа или ключ неверный', '', 'GET', '/api/reviews', undefined, { key: 'wrong-key' });
await call(ERRORS, 'Неверные данные', 'В fields указано, какое поле не так.', 'PATCH', '/api/reviews/2', { status: 'live' });

const ORDER = [FOR_SITE, MODERATION, SOURCES, PROJECT, ADMIN, ERRORS];
examples.sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section));
writeFileSync(new URL('../src/api/examples.json', import.meta.url), `${JSON.stringify(examples, null, 2)}\n`);
console.log(`Сохранено примеров: ${examples.length} -> src/api/examples.json`);
process.exit(0);
