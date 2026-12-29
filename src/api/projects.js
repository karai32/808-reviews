import { findProjectById } from '../db/projects.js';
import { deleteSource, findSource, saveSource } from '../db/sources.js';
import { newProjectKey } from '../logic/auth.js';
import { cleanProject, projectsList, projectSources, removeProject, saveProject } from '../logic/projects.js';
import { cleanSourceParams, cleanSources } from '../logic/sources.js';
import { sourceById } from '../sync/sources.js';
import { formatProject, formatSource, hasErrors, sendData, sendError, sendValidationErrors } from './json.js';

// Список проектов и создание нового.
export async function projectsApi(app) {
  app.get('/', async (_request, reply) => sendData(reply, projectsList().map(({ project, counts, sources }) => ({
    ...formatProject(project, true),
    counts,
    sources: sources.map(formatSource),
  }))));

  app.post('/', async (request, reply) => {
    const body = request.body || {};
    const { project, errors } = cleanProject(body);
    const { sources, errors: sourceErrors } = cleanSources(body.sources);
    Object.assign(errors, sourceErrors);
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    return sendData(reply, formatProject(findProjectById(saveProject(null, project, sources)), true));
  });
}

function sendSource(request, reply) {
  const source = projectSources(request.project.id).find((item) => item.id === request.params.source);
  return sendData(reply, formatSource(source));
}

// То, что с проектом может сделать только админ.
export async function projectAdminApi(app) {
  app.patch('/', async (request, reply) => {
    const { project, errors } = cleanProject(request.body || {}, request.project);
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    saveProject(request.project, project);
    return sendData(reply, formatProject(findProjectById(request.project.id), true));
  });

  app.delete('/', async (request, reply) => {
    removeProject(request.project);
    return sendData(reply, { id: request.project.id });
  });

  app.post('/api-key', async (request, reply) => sendData(reply, { key: newProjectKey(request.project.id) }));

  app.put('/sources/:source', async (request, reply) => {
    const { source } = request.params;
    if (!sourceById(source)) return sendError(reply, 404, 'not_found', 'Такой площадки нет');

    const { params, errors } = cleanSourceParams(source, request.body || {});
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    saveSource(request.project.id, source, params);
    return sendSource(request, reply);
  });

  app.delete('/sources/:source', async (request, reply) => {
    const { source } = request.params;
    if (!findSource(request.project.id, source)) return sendError(reply, 404, 'not_found', 'Площадка не подключена');

    deleteSource(request.project.id, source);
    return sendSource(request, reply);
  });
}
