import { findProjectById } from '../db/projects.js';
import { newProjectKey } from '../logic/auth.js';
import { cleanProject, projectsList, removeProject, saveProject } from '../logic/projects.js';
import { cleanSources } from '../logic/sources.js';
import { formatProject, formatSource, hasErrors, sendData, sendValidationErrors } from './json.js';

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

// То, что с проектом может сделать только админ.
export async function projectAdminApi(app) {
  app.delete('/', async (request, reply) => {
    removeProject(request.project);
    return sendData(reply, { id: request.project.id });
  });

  app.post('/api-key', async (request, reply) => sendData(reply, { key: newProjectKey(request.project.id) }));
}
