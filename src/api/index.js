import { MEDIA_DIR } from '../config.js';
import { findProjectById } from '../db/projects.js';
import { isOwnMedia, isOwnReview, keyOwner } from '../logic/auth.js';
import { SORTS, STATUSES } from '../logic/reviews.js';
import { SOURCES } from '../sync/sources.js';
import { sendData, sendError } from './json.js';
import projectApi from './project.js';
import { projectAdminApi, projectsApi } from './projects.js';
import reviewsApi from './reviews.js';
import sourcesApi from './sources.js';

function sendNotFound(reply) {
  return sendError(reply, 404, 'not_found', 'Не найдено');
}

async function adminOnly(request, reply) {
  if (!request.isAdmin) return sendError(reply, 403, 'forbidden', 'Нужен ключ админа');
}

async function openAdminProject(request, reply) {
  request.project = findProjectById(request.params.projectId);
  if (!request.project || !isOwnReview(request)) return sendNotFound(reply);
}

async function clinicOnly(request, reply) {
  if (request.isAdmin) return sendError(reply, 403, 'forbidden', 'С ключом админа укажите проект: /api/projects/:projectId/...');
  if (!isOwnReview(request)) return sendNotFound(reply);
}

export default async function api(app) {
  app.addHook('onRequest', async (request, reply) => {
    const owner = keyOwner(request);
    if (!owner) {
      return sendError(reply, 401, 'unauthorized', 'Нужен действующий API-ключ: заголовок Authorization: Bearer <ключ>');
    }
    Object.assign(request, owner);
  });

  app.setErrorHandler((error, request, reply) => {
    if (error.statusCode >= 400 && error.statusCode < 500) {
      return sendError(reply, error.statusCode, 'bad_request', error.message);
    }
    request.log.error(error);
    return sendError(reply, 500, 'server_error', 'Внутренняя ошибка сервиса');
  });

  app.setNotFoundHandler((_request, reply) => sendError(reply, 404, 'not_found', 'Такого адреса в API нет'));

  // Доступно с любым ключом.
  app.get('/catalog', async (_request, reply) => sendData(reply, {
    statuses: STATUSES.map(({ id, title, listTitle }) => ({ id, title, listTitle })),
    sorts: SORTS,
    sources: SOURCES.map(({ id, title, fields }) => ({
      id,
      title,
      fields: fields.map((field) => ({ id: field.id, title: field.title, hint: field.hint })),
    })),
  }));

  app.get('/media/*', async (request, reply) => {
    if (!isOwnMedia(request)) return sendNotFound(reply);
    return reply.sendFile(request.params['*'], MEDIA_DIR);
  });

  // Ключ клиники: её проект.
  await app.register(async (clinic) => {
    clinic.addHook('onRequest', clinicOnly);
    await clinic.register(projectApi, { prefix: '/project' });
    await clinic.register(reviewsApi);
    await clinic.register(sourcesApi);
  });

  // Ключ админа: управление проектами и всё то же самое внутри любого из них.
  await app.register(async (admin) => {
    admin.addHook('onRequest', adminOnly);
    await admin.register(projectsApi);

    await admin.register(async (project) => {
      project.addHook('onRequest', openAdminProject);
      await project.register(projectApi);
      await project.register(projectAdminApi);
      await project.register(reviewsApi);
      await project.register(sourcesApi);
    }, { prefix: '/:projectId' });
  }, { prefix: '/projects' });
}
