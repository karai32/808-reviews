import { deleteSource, saveSource } from '../db/sources.js';
import { requestSync } from '../sync/queue.js';
import { sourceById } from '../sync/sources.js';

export function cleanSourceParams(sourceId, input) {
  const params = {};
  const errors = {};
  for (const field of sourceById(sourceId).fields) {
    const value = String(input[field.id] ?? '').trim();
    if (!value) errors[field.id] = `Заполните поле «${field.title}»`;
    else if (field.pattern && !field.pattern.test(value)) errors[field.id] = `«${field.title}»: ${field.error}`;
    params[field.id] = value;
  }
  return { params, errors };
}

export { deleteSource, requestSync, saveSource };
