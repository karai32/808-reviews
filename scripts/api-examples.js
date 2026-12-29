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

// Разделы справки: по одному на сценарий.
const SITE = {
  title: 'Отзывы на сайт',
  key: 'Ключ клиники',
  text: 'Сайт забирает опубликованные отзывы и хранит их у себя. Запрашивайте страницы по очереди, пока page не дойдёт до meta.pagesCount. Отзыв, которого больше нет в списке, снят с публикации: уберите его и с сайта. Запросы делайте с сервера сайта, а не из браузера: этот же ключ позволяет менять отзывы.',
  examples: [],
};
const REVIEWS = {
  title: 'Управление отзывами клиники',
  key: 'Ключ клиники',
  text: 'Для модерации отзывов одной клиники из внешней админки. Новый отзыв приходит черновиком (draft), на сайт попадает после публикации (published), ненужный отклоняется (rejected).',
  examples: [],
};
const ADMIN = {
  title: 'Администрирование',
  key: 'Ключ админа',
  text: 'Клиники, их входы, ключи и площадки. Запросы из раздела «Управление отзывами клиники» тоже доступны, но с указанием проекта: вместо /api/reviews адрес /api/projects/1/reviews, вместо /api/project адрес /api/projects/1.',
  examples: [],
};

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
  section.examples.push({ title, note, request, status: response.status, response: JSON.stringify(shorten(json), null, 2).replace(/808rv_[\w-]{20,}/g, '808rv_...').split('\n') });
}

await call(REVIEWS, 'Сводка по клинике', 'Число отзывов по статусам, площадки, 5 последних черновиков и сборов.', 'GET', '/api/project');
await call(REVIEWS, 'Список отзывов', 'status: draft, published, rejected или all. Фильтры: sources=yandex,2gis, ratings=1,2, q (поиск по автору и тексту), changed=yes (изменились на площадке после модерации). Порядок: sort=new, old, rating-desc, rating-asc или published. В meta.counts число отзывов по статусам.', 'GET', '/api/reviews?status=draft&sort=new');
await call(REVIEWS, 'Один отзыв', 'author, text, rating: версия для сайта. original: как отзыв сейчас выглядит на площадке.', 'GET', '/api/reviews/2');
await call(REVIEWS, 'Исправить и опубликовать', 'Можно передать только то, что меняется: author, text, rating (от 1 до 5 с шагом 0.5 или null), status. Исходная версия остаётся в original.', 'PATCH', '/api/reviews/2', { text: 'Долго ждал, но врач помог.', rating: 4.5, status: 'published' });
await call(REVIEWS, 'Сменить статус нескольких отзывов', 'До 500 ID за раз. changedCount: у скольких статус действительно изменился.', 'POST', '/api/reviews/status', { ids: [1, 2], status: 'published' });
await call(REVIEWS, 'Вернуть версию с площадки', 'Автор, текст и оценка берутся из original. Статус не меняется.', 'POST', '/api/reviews/2/original');
REVIEWS.examples.push({
  title: 'Собрать отзывы сейчас',
  note: 'Сбор идёт в фоне. Когда он закончится, isSyncing в сводке станет false. Если сбор уже идёт, ответ 409.',
  request: ['POST /api/syncs'],
  status: 200,
  response: JSON.stringify({ ok: true, data: { isSyncing: true } }, null, 2).split('\n'),
});
await call(REVIEWS, 'Журнал сборов', 'Новые сверху. error: почему сбор не удался, или null. newCount: сколько отзывов добавлено.', 'GET', '/api/syncs');
await call(REVIEWS, 'Площадки клиники', 'isConnected: идёт ли сбор. sourceTotal: сколько отзывов заявляет сама площадка. Подключает площадки админ.', 'GET', '/api/sources');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const form = new FormData();
form.append('logo', new Blob([png]), 'logo.png');
await call(REVIEWS, 'Загрузить аватарку', 'PNG, JPEG или WebP до 2 МБ. Сам файл отдаётся по logoUrl с тем же ключом.', 'POST', '/api/project/logo', form, { formText: 'multipart/form-data, поле logo: файл картинки' });

await call(SITE, 'Опубликованные отзывы', 'Без параметра status приходят только опубликованные. Постоянный ключ отзыва: id или пара source + externalId.', 'GET', '/api/reviews?perPage=100&page=1');

await call(ADMIN, 'Список клиник', 'У каждой клиники число отзывов по статусам и подключённые площадки. apiKey: начало ключа и когда им пользовались, или null.', 'GET', '/api/projects', undefined, admin);
await call(ADMIN, 'Добавить клинику', 'login и password: вход клиники, пароль не короче 8 символов. Площадки можно подключить и позже.', 'POST', '/api/projects', {
  name: 'Новая клиника', url: 'https://example.org', login: 'new-clinic', password: 'пароль-клиники', sources: { '2gis': { branch: 'https://2gis.ru/moscow/firm/70000001099692142' } },
}, admin);
await call(ADMIN, 'Изменить клинику', 'Можно передать только то, что меняется: name, url, login, password. После смены пароля клинике нужно войти заново.', 'PATCH', '/api/projects/2', { login: 'clinic-2' }, admin);
await call(ADMIN, 'Выпустить ключ клиники', 'Ключ показывается один раз, прежний сразу перестаёт работать.', 'POST', '/api/projects/2/api-key', undefined, admin);
await call(ADMIN, 'Какие бывают площадки', 'id площадки и поля, которые нужны для подключения. Здесь же статусы и сортировки отзывов. Доступно с любым ключом.', 'GET', '/api/catalog', undefined, admin);
await call(ADMIN, 'Подключить или изменить площадку', 'Вместо ID карточки можно передать ссылку на неё. Отзывы соберутся в течение минуты.', 'PUT', '/api/projects/2/sources/yandex', { org: 'https://yandex.ru/maps/org/klinika/125763787782' }, admin);
await call(ADMIN, 'Отключить площадку', 'Собранные отзывы остаются.', 'DELETE', '/api/projects/2/sources/yandex', undefined, admin);
await call(ADMIN, 'Отзывы любой клиники', 'Так же работают остальные запросы к отзывам, сборам и аватарке.', 'GET', '/api/projects/1/reviews?status=published', undefined, admin);
await call(ADMIN, 'Удалить клинику', 'Вместе с отзывами, входом и ключом. Вернуть нельзя.', 'DELETE', '/api/projects/2', undefined, admin);

const sections = [SITE, REVIEWS, ADMIN];
writeFileSync(new URL('../src/api/examples.json', import.meta.url), `${JSON.stringify(sections, null, 2)}\n`);
console.log(`Сохранено примеров: ${sections.flatMap((section) => section.examples).length} -> src/api/examples.json`);
process.exit(0);
