import { deleteSource, saveSource } from '../db/sources.js';
import { requestSync } from '../sync/queue.js';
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

export { deleteSource, requestSync, saveSource };
