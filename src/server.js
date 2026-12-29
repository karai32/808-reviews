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
import { findProjectById } from './db/projects.js';
import { countReviews, isEdited } from './db/reviews.js';
import { isOwnMedia, isOwnReview, requestSession } from './logic/auth.js';
import * as format from './logic/format.js';
import { statusById } from './logic/reviews.js';
import loginPages from './pages/login.js';
import projectPages from './pages/project.js';
import { projectSettingsPages, projectsPages } from './pages/projects.js';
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

app.decorateRequest('session', null);
app.decorateRequest('isAdmin', false);
app.decorateRequest('project', null);
app.decorateRequest('base', '');

// Кто вошёл: админ или клиника.
app.addHook('preHandler', async (request, reply) => {
  const path = request.url.split('?')[0];
  if (path.startsWith('/assets/') || path.startsWith('/api/')) return;

  request.session = requestSession(request);
  if (!request.session) {
    if (PUBLIC_PATHS.includes(path)) return;
    return reply.redirect('/login');
  }

  request.isAdmin = Boolean(request.session.is_admin);
  // account: проект, под которым вошли. project: проект, который открыт.
  const account = request.isAdmin ? null : findProjectById(request.session.project_id);
  reply.locals = { isAdmin: request.isAdmin, account, project: null, base: '', currentPath: path, draftsCount: 0 };
  if (account) openProject(request, reply, account, '/project');

  if (request.routeOptions.url === '/media/*' && !isOwnMedia(request)) return showNotFound(reply);
});

function openProject(request, reply, project, base) {
  request.project = project;
  request.base = base;
  Object.assign(reply.locals, { project, base, draftsCount: countReviews(project.id, { status: 'draft' }) });
}

async function adminOnly(request, reply) {
  if (!request.isAdmin) return showNotFound(reply);
}

async function clinicOnly(request, reply) {
  if (request.isAdmin || !isOwnReview(request)) return showNotFound(reply);
}

async function openAdminProject(request, reply) {
  const project = findProjectById(request.params.projectId);
  if (!project) return showNotFound(reply);
  openProject(request, reply, project, `/projects/${project.id}`);
  if (!isOwnReview(request)) return showNotFound(reply);
}

await app.register(api, { prefix: '/api' });
await app.register(loginPages);

await app.register(async (admin) => {
  admin.addHook('preHandler', adminOnly);
  await admin.register(projectsPages);
  await admin.register(settingsPages);

  await admin.register(async (project) => {
    project.addHook('preHandler', openAdminProject);
    await project.register(projectPages);
    await project.register(reviewPages);
    await project.register(projectSettingsPages);
  }, { prefix: '/projects/:projectId' });
});

await app.register(async (clinic) => {
  clinic.addHook('preHandler', clinicOnly);
  await clinic.register(projectPages);
  await clinic.register(reviewPages);
}, { prefix: '/project' });

app.get('/', async (request, reply) => reply.redirect(request.isAdmin ? '/projects' : '/project'));

app.get('/health', async () => ({ status: 'ok' }));

app.setNotFoundHandler(async (_request, reply) => showNotFound(reply));

await app.listen({ port: PORT, host: HOST });

startQueue(app.log);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => process.exit(0));
}
