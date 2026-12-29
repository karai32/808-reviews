import { MEDIA_DIR } from '../config.js';
import { findProjectById, updateProject } from '../db/projects.js';
import { cleanProject, dashboardData, saveProjectLogo } from '../logic/projects.js';
import { formatProject, formatReview, formatSource, formatSync, hasErrors, sendData, sendValidationErrors } from './json.js';

export default async function projectApi(app) {
  app.get('/project', async (request, reply) => {
    const data = dashboardData(request.project.id);
    return sendData(reply, {
      project: formatProject(request.project),
      counts: data.counts,
      isSyncing: data.syncing,
      sources: data.sources.map(formatSource),
      recentDrafts: data.drafts.map(formatReview),
      recentSyncs: data.syncs.map(formatSync),
    });
  });

  app.patch('/project', async (request, reply) => {
    const { project, errors } = cleanProject({ ...request.project, ...request.body, login: request.project.login }, request.project);
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    updateProject(request.project.id, project);
    return sendData(reply, formatProject(findProjectById(request.project.id)));
  });

  app.post('/project/logo', async (request, reply) => {
    if (!await saveProjectLogo(request.project, request)) {
      return sendValidationErrors(reply, {
        logo: 'Нужна картинка PNG, JPEG или WebP не больше 2 МБ, отправленная как multipart/form-data',
      });
    }
    return sendData(reply, formatProject(findProjectById(request.project.id)));
  });

  app.get('/media/*', async (request, reply) => reply.sendFile(request.params['*'], MEDIA_DIR));
}
