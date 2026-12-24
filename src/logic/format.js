function words(text) {
  return text.split(' ').filter((word) => word !== '');
}

export function initials(name) {
  const [first, second] = words(name);
  let result = first ? first[0] : '';
  if (second) result += second[0];
  return result.toUpperCase();
}

export function displayUrl(url) {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

export function plural(count, [one, few, many]) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

// Даты в базе: UTC, "2026-12-24 06:00:00".
export function toUtcText(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function isoDate(utcText) {
  return utcText ? `${utcText.replace(' ', 'T')}Z` : null;
}

const MOSCOW = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function dateParts(utcText) {
  return Object.fromEntries(MOSCOW.formatToParts(new Date(isoDate(utcText))).map((part) => [part.type, part.value]));
}

export function formatDateShort(utcText) {
  if (!utcText) return '-';
  const p = dateParts(utcText);
  return `${p.day}.${p.month}.${p.year}, ${p.hour}:${p.minute}`;
}

export function formatDate(utcText) {
  if (!utcText) return '-';
  const p = dateParts(utcText);
  return `${p.day}.${p.month}.${p.year}`;
}

export function formatRating(rating) {
  if (rating === null || rating === undefined) return '-';
  return String(rating).replace('.', ',');
}
