import { isOwnRoute, keyProject } from '../logic/auth.js';
import { SORTS, STATUSES } from '../logic/reviews.js';
import { SOURCES } from '../sync/sources.js';
import { sendData, sendError } from './json.js';
import projectApi from './project.js';
import reviewsApi from './reviews.js';
import sourcesApi from './sources.js';

async function catalogApi(app) {
  app.get('/catalog', async (_request, reply) => sendData(reply, {
    statuses: STATUSES.map(({ id, title, listTitle }) => ({ id, title, listTitle })),
    sorts: SORTS,
    sources: SOURCES.map(({ id, title, fields }) => ({
      id,
      title,
      fields: fields.map((field) => ({ id: field.id, title: field.title, hint: field.hint })),
    })),
  }));
}

export default async function api(app) {
  app.addHook('onRequest', async (request, reply) => {
    const project = keyProject(request);
    if (!project) {
      return sendError(reply, 401, 'unauthorized', 'Нужен действующий API-ключ: заголовок Authorization: Bearer <ключ>');
    }
    if (!isOwnRoute(request, project)) return sendError(reply, 404, 'not_found', 'Не найдено');
    request.project = project;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error.statusCode >= 400 && error.statusCode < 500) {
      return sendError(reply, error.statusCode, 'bad_request', error.message);
    }
    request.log.error(error);
    return sendError(reply, 500, 'server_error', 'Внутренняя ошибка сервиса');
  });

  app.setNotFoundHandler((_request, reply) => sendError(reply, 404, 'not_found', 'Такого адреса в API нет'));

  await app.register(catalogApi);
  await app.register(projectApi);
  await app.register(reviewsApi);
  await app.register(sourcesApi);
}
