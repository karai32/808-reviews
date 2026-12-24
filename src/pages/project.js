import { countSyncs, getSyncs } from '../db/syncs.js';
import { paginate } from '../logic/lists.js';
import { dashboardData, saveProjectLogo } from '../logic/projects.js';
import { isSyncing, requestSync } from '../sync/queue.js';

const LOGO_NOTICES = {
  saved: { type: 'success', text: 'Аватарка обновлена' },
  error: { type: 'danger', text: 'Аватарка не загружена: нужна картинка PNG, JPEG или WebP не больше 2 МБ' },
};

const SYNCS_PER_PAGE = 20;

export default async function projectPages(app) {
  app.get('/project', async (request, reply) => reply.view('project.ejs', {
    title: request.project.name,
    ...dashboardData(request.project.id),
    logoNotice: LOGO_NOTICES[request.query.logo],
  }, { layout: 'layouts/app.ejs' }));

  app.post('/project/logo', async (request, reply) => {
    const saved = await saveProjectLogo(request.project, request);
    return reply.redirect(`/project?logo=${saved ? 'saved' : 'error'}`);
  });

  app.get('/syncs', async (request, reply) => {
    const pagination = paginate(countSyncs(request.project.id), request.query.page, SYNCS_PER_PAGE);
    return reply.view('syncs.ejs', {
      title: `Журнал сборов - ${request.project.name}`,
      pagination,
      syncs: getSyncs(request.project.id, SYNCS_PER_PAGE, pagination.offset),
      syncing: isSyncing(request.project.id),
    }, { layout: 'layouts/app.ejs' });
  });

  app.post('/syncs', async (request, reply) => {
    requestSync(request.project.id);
    return reply.redirect('/project');
  });
}
