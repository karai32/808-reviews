import { readFileSync } from 'node:fs';
import { APP_URL } from '../config.js';
import { findProjectById } from '../db/projects.js';
import { newApiKey } from '../logic/auth.js';
import { projectSources } from '../logic/projects.js';
import { cleanSourceParams, deleteSource, saveSource } from '../logic/sources.js';
import { sourceById } from '../sync/sources.js';

const apiExamples = JSON.parse(readFileSync(new URL('../api/examples.json', import.meta.url), 'utf8'));

function examplesBySection() {
  const sections = [];
  for (const example of apiExamples) {
    let section = sections.find((item) => item.title === example.section);
    if (!section) {
      section = { title: example.section, examples: [] };
      sections.push(section);
    }
    section.examples.push(example);
  }
  return sections;
}

const NOTICES = {
  saved: 'Площадка сохранена. Отзывы появятся в черновиках в течение минуты',
  removed: 'Площадка отключена. Уже собранные отзывы остались',
};

function showSettings(request, reply, options = {}) {
  return reply.view('settings.ejs', {
    title: 'Настройки',
    newKey: null,
    notice: '',
    sources: projectSources(request.project.id),
    failed: null,
    ...options,
  }, { layout: 'layouts/app.ejs' });
}

export default async function settingsPages(app) {
  app.get('/settings', async (request, reply) => showSettings(request, reply, { notice: NOTICES[request.query.done] || '' }));

  app.post('/settings/api-key', async (request, reply) => {
    const newKey = newApiKey(request.project.id);
    reply.locals.project = findProjectById(request.project.id);
    return showSettings(request, reply, { newKey });
  });

  app.post('/settings/sources/:source', async (request, reply) => {
    const { source } = request.params;
    if (!sourceById(source)) return reply.callNotFound();

    const { params, errors } = cleanSourceParams(source, request.body || {});
    if (Object.keys(errors).length > 0) {
      reply.code(400);
      return showSettings(request, reply, { failed: { source, params, errors: Object.values(errors) } });
    }

    saveSource(request.project.id, source, params);
    return reply.redirect('/settings?done=saved');
  });

  app.post('/settings/sources/:source/delete', async (request, reply) => {
    deleteSource(request.project.id, request.params.source);
    return reply.redirect('/settings?done=removed');
  });

  app.get('/settings/api', async (_request, reply) => reply.view('api-docs.ejs', {
    title: 'Справка по API',
    apiUrl: `${APP_URL}/api`,
    sections: examplesBySection(),
  }, { layout: 'layouts/app.ejs' }));
}
