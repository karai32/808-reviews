import { updateProject } from '../db/projects.js';
import { cleanProject } from '../logic/projects.js';

function showProfile(reply, options) {
  if (options.errors.length > 0) reply.code(400);
  return reply.view('profile.ejs', { title: 'Профиль', ...options }, { layout: 'layouts/app.ejs' });
}

export default async function accountPages(app) {
  app.get('/profile', async (request, reply) => {
    return showProfile(reply, { form: request.project, errors: [], saved: request.query.saved === '1' });
  });

  app.post('/profile', async (request, reply) => {
    const { project, errors } = cleanProject(request.body || {}, false);
    if (Object.keys(errors).length > 0) {
      return showProfile(reply, { form: project, errors: Object.values(errors), saved: false });
    }

    updateProject(request.project.id, project);
    return reply.redirect('/profile?saved=1');
  });
}
