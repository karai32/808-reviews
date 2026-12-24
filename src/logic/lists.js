export function paginate(total, page, perPage) {
  const pagesCount = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(Math.max(Math.trunc(page) || 1, 1), pagesCount);
  const offset = (current - 1) * perPage;

  return {
    page: current,
    perPage,
    pagesCount,
    total,
    offset,
    from: total === 0 ? 0 : offset + 1,
    to: Math.min(offset + perPage, total),
    numbers: pageNumbers(current, pagesCount),
  };
}

function pageNumbers(page, pagesCount) {
  const numbers = [];

  if (pagesCount <= 7) {
    for (let number = 1; number <= pagesCount; number += 1) numbers.push(number);
    return numbers;
  }

  numbers.push(1);
  if (page > 3) numbers.push('...');

  const from = Math.max(2, page - 1);
  const to = Math.min(pagesCount - 1, page + 1);
  for (let number = from; number <= to; number += 1) numbers.push(number);

  if (page < pagesCount - 2) numbers.push('...');
  numbers.push(pagesCount);
  return numbers;
}

export function listUrl(path, params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of toList(value)) {
      if (item) query.append(key, item);
    }
  }

  const text = query.toString();
  if (!text) return path;
  return `${path}?${text}`;
}

export function toList(value) {
  if (value === undefined || value === null || value === '') return [];
  if (Array.isArray(value)) return value;
  return [value];
}
