import { findProjectById } from '../db/projects.js';
import { getProjectSources } from '../db/sources.js';
import { newProjectKey } from '../logic/auth.js';
import { toList } from '../logic/lists.js';
import { cleanProject, projectsList, removeProject, saveProject } from '../logic/projects.js';
import { cleanSources } from '../logic/sources.js';
import { SOURCES } from '../sync/sources.js';

const NOTICES = {
  created: 'Проект создан. Отзывы появятся в черновиках в течение нескольких минут',
  saved: 'Изменения сохранены',
};

const EMPTY_FORM = { name: '', url: '', login: '', password: '', sources: {} };

function projectForm(project) {
  const sources = Object.fromEntries(getProjectSources(project.id).map((item) => [item.source, item.params]));
  return { ...project, password: '', sources };
}

// В форме отмеченные площадки приходят списком sources, а их поля отдельно: «yandex.org».
function readForm(body, current) {
  const enabled = SOURCES.filter((source) => toList(body.sources).includes(source.id));
  const input = Object.fromEntries(enabled.map((source) => [
    source.id,
    Object.fromEntries(source.fields.map((field) => [field.id, body[`${source.id}.${field.id}`]])),
  ]));
  const { project, errors } = cleanProject(body, current);
  const { sources, errors: sourceErrors } = cleanSources(input);
  return { project, sources, errors: Object.values({ ...errors, ...sourceErrors }) };
}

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
  app.get('/projects', async (request, reply) => reply.view('projects/list.ejs', {
    title: 'Проекты',
    deleted: request.query.done === 'deleted',
    projects: projectsList(),
  }, { layout: 'layouts/app.ejs' }));

  app.get('/projects/new', async (_request, reply) => showForm(reply, null, { form: EMPTY_FORM }));

  app.post('/projects/new', async (request, reply) => {
    const { project, sources, errors } = readForm(request.body || {}, null);
    if (errors.length > 0) return showForm(reply, null, { form: { ...project, sources }, errors });

    const id = saveProject(null, project, sources);
    return reply.redirect(`/projects/${id}/settings?done=created`);
  });
}

// Настройки одного проекта, открыты только админу.
export async function projectSettingsPages(app) {
  app.get('/settings', async (request, reply) => {
    return showForm(reply, request.project, { form: projectForm(request.project), notice: NOTICES[request.query.done] || '' });
  });

  app.post('/settings', async (request, reply) => {
    const { project, sources, errors } = readForm(request.body || {}, request.project);
    if (errors.length > 0) return showForm(reply, request.project, { form: { ...project, sources }, errors });

    saveProject(request.project, project, sources);
    return reply.redirect(`${request.base}/settings?done=saved`);
  });

  app.post('/settings/api-key', async (request, reply) => {
    const newKey = newProjectKey(request.project.id);
    const project = findProjectById(request.project.id);
    return showForm(reply, project, { form: projectForm(project), project, newKey });
  });

  app.post('/settings/delete', async (request, reply) => {
    removeProject(request.project);
    return reply.redirect('/projects?done=deleted');
  });
}
