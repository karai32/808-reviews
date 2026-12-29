import { findProjectById } from '../db/projects.js';
import { cleanProject, dashboardData, saveProject, saveProjectLogo } from '../logic/projects.js';
import { formatProject, formatReview, formatSource, formatSync, hasErrors, sendData, sendValidationErrors } from './json.js';

function sendProject(request, reply) {
  return sendData(reply, formatProject(findProjectById(request.project.id), request.isAdmin));
}

// Один проект: /project у клиники, /projects/:projectId у админа.
export default async function projectApi(app) {
  app.get('/', async (request, reply) => {
    const data = dashboardData(request.project.id);
    return sendData(reply, {
      project: formatProject(request.project, request.isAdmin),
      counts: data.counts,
      isSyncing: data.syncing,
      sources: data.sources.map(formatSource),
      recentDrafts: data.drafts.map(formatReview),
      recentSyncs: data.syncs.map(formatSync),
    });
  });

  app.patch('/', async (request, reply) => {
    const { name, url, login, password } = request.body || {};
    // Логин и пароль клиники меняет только админ.
    const { project, errors } = cleanProject(request.isAdmin ? { name, url, login, password } : { name, url }, request.project);
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    saveProject(request.project, project);
    return sendProject(request, reply);
  });

  app.post('/logo', async (request, reply) => {
    if (!await saveProjectLogo(request.project, request)) {
      return sendValidationErrors(reply, {
        logo: 'Нужна картинка PNG, JPEG или WebP не больше 2 МБ, отправленная как multipart/form-data',
      });
    }
    return sendProject(request, reply);
  });
}
