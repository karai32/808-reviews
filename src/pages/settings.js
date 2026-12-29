import { readFileSync } from 'node:fs';
import { APP_URL } from '../config.js';
import { findAdmin } from '../db/admin.js';
import { newAdminKey } from '../logic/auth.js';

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

function showSettings(reply, newKey) {
  return reply.view('settings.ejs', { title: 'Настройки', admin: findAdmin(), newKey }, { layout: 'layouts/app.ejs' });
}

export default async function settingsPages(app) {
  app.get('/settings', async (_request, reply) => showSettings(reply, null));

  app.post('/settings/api-key', async (_request, reply) => showSettings(reply, newAdminKey()));

  app.get('/settings/api', async (_request, reply) => reply.view('api-docs.ejs', {
    title: 'Справка по API',
    apiUrl: `${APP_URL}/api`,
    sections: examplesBySection(),
  }, { layout: 'layouts/app.ejs' }));
}
