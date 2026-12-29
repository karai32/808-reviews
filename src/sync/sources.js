import { setTimeout as sleep } from 'node:timers/promises';
import { REQUEST_TIMEOUT_MS } from '../config.js';
import { toUtcText } from '../logic/format.js';
import { decodeEntities, plainText } from './text.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const MONTHS = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');

// Ошибка, текст которой показывается в журнале сборов.
export class SourceError extends Error {}

const MAX_REDIRECTS = 5;

// Редиректы идут вручную: СберЗдоровье ставит cookie и перенаправляет на тот же адрес, а fetch cookie не запоминает.
async function request(url, headers) {
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const cookies = new Map();
  let address = url;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(address, { headers: cookie ? { ...headers, Cookie: cookie } : headers, redirect: 'manual', signal });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) return { response, body: await response.text() };

    await response.body?.cancel();
    const next = new URL(location, address);
    if (next.host !== address.host) cookies.clear();
    else {
      for (const line of response.headers.getSetCookie()) {
        const [, name, value] = line.match(/^([^=;]+)=([^;]*)/) || [];
        if (name) cookies.set(name.trim(), value);
      }
    }
    address = next;
  }
  throw new SourceError('Площадка перенаправляет по кругу');
}

async function load(url, params = {}, accept = 'application/json') {
  const address = new URL(url);
  for (const [name, value] of Object.entries(params)) address.searchParams.set(name, value);

  let result;
  try {
    result = await request(address, { 'User-Agent': USER_AGENT, 'Accept-Language': 'ru', Accept: accept });
  } catch (error) {
    if (error instanceof SourceError) throw error;
    throw new SourceError('Площадка недоступна', { cause: error });
  }
  if (!result.response.ok) throw new SourceError(`Площадка вернула HTTP ${result.response.status}`);
  return result.body;
}

async function loadJson(url, params) {
  return JSON.parse(await load(url, params));
}

function review(id, author, text, rating, date) {
  if (!['string', 'number'].includes(typeof id) || !String(id).trim()) throw new SourceError('Площадка вернула отзыв без ID');
  return {
    externalId: String(id),
    author: String(author || '').trim(),
    text: String(text || '').trim(),
    rating,
    date: toUtcText(date),
  };
}

function ratingOrNull(value, min = 0, max = 5) {
  if (value === null || value === undefined) return null;
  const rating = Number(value);
  return rating >= min && rating <= max ? rating : null;
}

async function yandex({ org }) {
  async function page(number) {
    const html = await load(`https://yandex.ru/maps/org/${org}/reviews/`, { page: number }, 'text/html');
    const match = html.match(/<script[^>]*class="state-view"[^>]*>(.*?)<\/script>/s);
    if (!match) throw new SourceError('Нет данных отзывов на странице Яндекс Карт (возможно, капча)');
    return JSON.parse(decodeEntities(match[1])).stack[0].results.items[0].reviewResults;
  }

  let result = await page(1);
  const { count: total, totalPages } = result.params;
  const reviews = new Map();
  for (let number = 1; number <= totalPages; number += 1) {
    if (number > 1) {
      await sleep(2000);
      result = await page(number);
    }
    if (result.params.page !== number) throw new SourceError('Яндекс Карты вернули другую страницу отзывов');
    for (const item of result.reviews) {
      const entry = review(item.reviewId, item.author?.name, item.text, ratingOrNull(item.rating), new Date(item.updatedTime));
      if (!reviews.has(entry.externalId)) reviews.set(entry.externalId, entry);
    }
  }
  return { total, reviews: [...reviews.values()] };
}

async function paginated(getPage) {
  const reviews = new Map();
  let total = null;
  let offset = 0;
  while (true) {
    const { count, batch } = await getPage(offset);
    if (!Number.isInteger(count) || count < 0 || (total !== null && count !== total)) {
      throw new SourceError('Площадка вернула неверное количество отзывов');
    }
    total = count;
    if (offset + batch.length > total) throw new SourceError('Площадка вернула неверную страницу отзывов');
    for (const item of batch) {
      if (reviews.has(item.externalId)) throw new SourceError('Площадка вернула повторяющиеся ID отзывов');
      reviews.set(item.externalId, item);
    }
    offset += batch.length;
    if (offset === total) return { total, reviews: [...reviews.values()] };
    if (batch.length === 0) throw new SourceError('Площадка вернула неполный список отзывов');
  }
}

async function twoGis({ branch }) {
  return paginated(async (offset) => {
    const data = await loadJson(`https://public-api.reviews.2gis.com/3.0/branches/${branch}/reviews`, {
      // Ключ публичного клиента 2ГИС из карточки клиники.
      key: '6e7e1929-4ea9-4a5d-8c05-d601860389bd',
      limit: 50,
      offset,
      sort_by: 'date_created',
      locale: 'ru_RU',
      fields: 'meta.total_count,reviews.hiding_reason',
    });
    const batch = data.reviews.map((item) => {
      if (item.is_hidden || item.hiding_reason) throw new SourceError('2ГИС вернул скрытый отзыв');
      return review(item.id, item.user.name, item.text, ratingOrNull(item.rating, 1), new Date(item.date_created));
    });
    return { count: data.meta.total_count, batch };
  });
}

async function sberzdorovie({ clinic }) {
  return paginated(async (offset) => {
    const data = await loadJson('https://docdoc.ru/clinics/moreReviews', {
      clinicId: clinic, sectorId: 0, isBranchGroup: 0, offset, filter: 0, sort: 0,
    });
    const batch = data.reviews.map((item) => {
      const rating = ratingOrNull(item.ratingClinic, 2, 10) ?? ratingOrNull(item.rating?.value, 2, 10);
      const date = new Date(`${item.created.replace(' ', 'T')}+03:00`);
      return review(item.id, item.publicName, plainText(item.text), rating === null ? null : rating / 2, date);
    });
    return { count: data.total_count, batch };
  });
}

export function parseProdoctorovDate(text, now = new Date()) {
  const match = text.trim().match(/^(\d{1,2})\s+(\S+)(?:\s+(\d{4}))?\s+в\s+(\d{1,2}):(\d{2})$/);
  const month = match ? MONTHS.indexOf(match[2].toLowerCase()) : -1;
  if (month === -1) throw new SourceError('ПроДокторов вернул неизвестный формат даты');

  const [, day, , year, hour, minute] = match;
  const MOSCOW_OFFSET = 3;
  const dateIn = (fullYear) => new Date(Date.UTC(fullYear, month, Number(day), Number(hour) - MOSCOW_OFFSET, Number(minute)));
  if (year) return dateIn(Number(year));

  // Год не указан у недавних отзывов: декабрьский отзыв, прочитанный в январе, относится к прошлому году.
  const date = dateIn(now.getUTCFullYear());
  const DAY_MS = 24 * 60 * 60 * 1000;
  return date.getTime() > now.getTime() + DAY_MS ? dateIn(now.getUTCFullYear() - 1) : date;
}

async function prodoctorov({ lpu, address }) {
  const widget = 'https://prodoctorov.ru/api/share/widget';
  const { total_rates: total, rates } = await loadJson(`${widget}/lpu/${lpu}/big/`);
  if (!Number.isInteger(total) || !Array.isArray(rates) || total < rates.length) {
    throw new SourceError('ПроДокторов вернул неверный счётчик отзывов');
  }

  const doctors = [];
  let page;
  let number = 1;
  do {
    page = await loadJson(`${widget}/lpu/${lpu}/app/`, { page: number });
    for (const doctor of page.doctors) doctors.push(doctor.general_info.url.match(/\/vrach\/(\d+)-/)[1]);
    number += 1;
  } while (number <= page.total_pages);

  const items = [...rates];
  for (const doctor of doctors) {
    await sleep(500);
    const data = await loadJson(`${widget}/doctor/${doctor}/big/`);
    items.push(...data.rates.filter((item) => item.address === address));
  }

  const reviews = new Map();
  for (const item of items) {
    const parts = [plainText(item.comment)];
    const plus = plainText(item.comment_plus);
    const minus = plainText(item.comment_minus);
    if (plus) parts.push(`Понравилось: ${plus}`);
    if (minus) parts.push(`Не понравилось: ${minus}`);

    const entry = review(item.id, 'Пациент', parts.filter(Boolean).join('\n\n'), ratingOrNull(item.stars), parseProdoctorovDate(item.dt_created));
    reviews.set(entry.externalId, entry);
  }
  return { total, reviews: [...reviews.values()] };
}

const ID = { pattern: /^\d+$/, error: 'нужны только цифры' };
// Поле, куда можно вставить и ссылку на карточку: link достаёт из неё ID.
const idOrLink = (link) => ({ ...ID, link, error: 'нужна ссылка на карточку или число из неё' });

// Новая площадка: функция, которая возвращает { total, reviews }, и запись здесь. Форма проекта и API подхватят её сами.
export const SOURCES = [
  {
    id: 'yandex',
    title: 'Яндекс Карты',
    fields: [{ id: 'org', title: 'Ссылка или ID организации', hint: 'Ссылка на карточку или число из неё: yandex.ru/maps/org/название/125763787782', ...idOrLink(/\/org\/(?:[^/?#]+\/)?(\d+)/) }],
    collect: yandex,
  },
  {
    id: '2gis',
    title: '2ГИС',
    fields: [{ id: 'branch', title: 'Ссылка или ID филиала', hint: 'Ссылка на карточку или число из неё: 2gis.ru/moscow/firm/70000001099692142', ...idOrLink(/\/firm\/(\d+)/) }],
    collect: twoGis,
  },
  {
    id: 'sberzdorovie',
    title: 'СберЗдоровье',
    fields: [{ id: 'clinic', title: 'ID клиники', hint: 'Числовой ID клиники на docdoc.ru', ...ID }],
    collect: sberzdorovie,
  },
  {
    id: 'prodoctorov',
    title: 'ПроДокторов',
    fields: [
      { id: 'lpu', title: 'Ссылка или ID клиники', hint: 'Ссылка на страницу клиники или число из неё: prodoctorov.ru/moskva/lpu/106547-название', ...idOrLink(/\/lpu\/(\d+)/) },
      { id: 'address', title: 'Адрес филиала', hint: 'Точно как на площадке, например: Андреевская набережная, д. 1, корп. 1. По нему отбираются отзывы врачей' },
    ],
    collect: prodoctorov,
  },
];

export function sourceById(id) {
  return SOURCES.find((source) => source.id === id);
}

export function sourceTitle(id) {
  return sourceById(id)?.title || id;
}
