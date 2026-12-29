import { sourceById } from '../sync/sources.js';

export function cleanSourceParams(sourceId, input) {
  const params = {};
  const errors = {};
  for (const field of sourceById(sourceId).fields) {
    const text = String(input[field.id] ?? '').trim();
    // Вместо ID можно вставить ссылку на карточку.
    const value = field.link?.exec(text)?.[1] ?? text;
    if (!value) errors[field.id] = `Заполните поле «${field.title}»`;
    else if (field.pattern && !field.pattern.test(value)) errors[field.id] = `«${field.title}»: ${field.error}`;
    params[field.id] = value;
  }
  return { params, errors };
}

// input: { yandex: { org: '...' }, ... }
export function cleanSources(input) {
  const sources = {};
  const errors = {};
  for (const [id, values] of Object.entries(input ?? {})) {
    const source = sourceById(id);
    if (!source) {
      errors[`sources.${id}`] = `Площадки «${id}» нет`;
      continue;
    }
    const result = cleanSourceParams(id, values ?? {});
    sources[id] = result.params;
    for (const [field, text] of Object.entries(result.errors)) errors[`sources.${id}.${field}`] = `${source.title}: ${text}`;
  }
  return { sources, errors };
}
