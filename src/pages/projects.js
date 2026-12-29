import { findProjectById } from '../db/projects.js';
import { newApiKey } from '../logic/auth.js';
import { cleanProjectForm, projectForm, projectsList, saveProjectForm } from '../logic/projects.js';
import { SOURCES } from '../sync/sources.js';

const NOTICES = {
  created: 'Проект создан. Отзывы появятся в черновиках в течение нескольких минут',
  saved: 'Изменения сохранены',
};

const EMPTY_FORM = { name: '', url: '', login: '', password: '', sources: {} };

function showForm(reply, project, options) {
  if (options.errors?.length > 0) reply.code(400);
  return reply.view('projects/form.ejs', {
    title: project ? `Настройки - ${project.name}` : 'Новый проект',
    sources: SOURCES,
    errors: [],
    notice: '',
    newKey: null,
    ...options,
  }, { layout: 'layouts/app.ejs' });
}

// Список проектов и создание нового.
export async function projectsPages(app) {
  app.get('/projects', async (_request, reply) => reply.view('projects/list.ejs', {
    title: 'Проекты',
    projects: projectsList(),
  }, { layout: 'layouts/app.ejs' }));

  app.get('/projects/new', async (_request, reply) => showForm(reply, null, { form: EMPTY_FORM }));

  app.post('/projects/new', async (request, reply) => {
    const { form, errors } = cleanProjectForm(request.body || {}, null);
    if (Object.keys(errors).length > 0) return showForm(reply, null, { form, errors: Object.values(errors) });

    const id = saveProjectForm(null, form);
    return reply.redirect(`/projects/${id}/settings?done=created`);
  });
}

// Настройки одного проекта, открыты только админу.
export async function projectSettingsPages(app) {
  app.get('/settings', async (request, reply) => {
    return showForm(reply, request.project, { form: projectForm(request.project), notice: NOTICES[request.query.done] || '' });
  });

  app.post('/settings', async (request, reply) => {
    const { form, errors } = cleanProjectForm(request.body || {}, request.project);
    if (Object.keys(errors).length > 0) return showForm(reply, request.project, { form, errors: Object.values(errors) });

    saveProjectForm(request.project, form);
    return reply.redirect(`${request.base}/settings?done=saved`);
  });

  app.post('/settings/api-key', async (request, reply) => {
    const newKey = newApiKey(request.project.id);
    reply.locals.project = findProjectById(request.project.id);
    return showForm(reply, request.project, { form: projectForm(request.project), newKey });
  });
}
