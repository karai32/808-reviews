import { findProjectById } from '../db/projects.js';
import { dashboardData, saveProjectLogo } from '../logic/projects.js';
import { formatProject, formatReview, formatSource, formatSync, sendData, sendValidationErrors } from './json.js';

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

  app.post('/logo', async (request, reply) => {
    if (!await saveProjectLogo(request.project, request)) {
      return sendValidationErrors(reply, {
        logo: 'Нужна картинка PNG, JPEG или WebP не больше 2 МБ, отправленная как multipart/form-data',
      });
    }
    return sendData(reply, formatProject(findProjectById(request.project.id), request.isAdmin));
  });
}
