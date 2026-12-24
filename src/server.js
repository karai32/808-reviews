import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyFormbody from '@fastify/formbody';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyView from '@fastify/view';
import ejs from 'ejs';

import api from './api/index.js';
import { HOST, MEDIA_DIR, PORT } from './config.js';
import { countReviews, isEdited } from './db/reviews.js';
import { isOwnRoute, sessionProject } from './logic/auth.js';
import * as format from './logic/format.js';
import { statusById } from './logic/reviews.js';
import accountPages from './pages/account.js';
import loginPages from './pages/login.js';
import projectPages from './pages/project.js';
import reviewPages from './pages/reviews.js';
import settingsPages from './pages/settings.js';
import { startQueue } from './sync/queue.js';
import { sourceTitle } from './sync/sources.js';

const app = Fastify({ logger: true });

await app.register(fastifyCookie);
await app.register(fastifyFormbody);

await app.register(fastifyMultipart, { limits: { files: 1, fileSize: 2 * 1024 * 1024 } });

await app.register(fastifyStatic, {
  root: fileURLToPath(new URL('../public/assets', import.meta.url)),
  prefix: '/assets/',
});

await app.register(fastifyStatic, {
  root: MEDIA_DIR,
  prefix: '/media/',
  decorateReply: false,
});

await app.register(fastifyView, {
  engine: { ejs },
  root: fileURLToPath(new URL('./views', import.meta.url)),
  defaultContext: { ...format, isEdited, sourceTitle, statusById },
});

function showNotFound(reply) {
  return reply.code(404).view('not-found.ejs', { title: 'Страница не найдена' }, { layout: 'layouts/app.ejs' });
}

const PUBLIC_PATHS = ['/login', '/health'];

app.decorateRequest('project', null);

app.addHook('preHandler', async (request, reply) => {
  const path = request.url.split('?')[0];
  if (path.startsWith('/assets/') || path.startsWith('/api/')) return;

  const project = sessionProject(request);
  request.project = project;
  reply.locals = { project, currentPath: path, draftsCount: project ? countReviews(project.id, { status: 'draft' }) : 0 };

  if (!project && !PUBLIC_PATHS.includes(path)) {
    return reply.redirect('/login');
  }

  if (project && !isOwnRoute(request, project)) {
    return showNotFound(reply);
  }
});

await app.register(api, { prefix: '/api' });
await app.register(loginPages);
await app.register(projectPages);
await app.register(reviewPages);
await app.register(settingsPages);
await app.register(accountPages);

app.get('/', async (_request, reply) => reply.redirect('/project'));

app.get('/health', async () => ({ status: 'ok' }));

app.setNotFoundHandler(async (_request, reply) => showNotFound(reply));

await app.listen({ port: PORT, host: HOST });

startQueue(app.log);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => process.exit(0));
}
