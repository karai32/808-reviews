import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA_DIR } from '../config.js';
import { createProject, deleteProject, findProjectByLogin, setProjectLogo } from '../db/projects.js';
import { countByStatus, getReviews, getSourceStats } from '../db/reviews.js';
import { getProjectSources } from '../db/sources.js';
import { findLastSync, findLastTotal, getSyncs } from '../db/syncs.js';
import { isSyncing } from '../sync/queue.js';
import { SOURCES } from '../sync/sources.js';
import { newPassword } from './auth.js';

export function cleanProject(input, isNew) {
  const project = {
    name: String(input.name || '').trim(),
    url: String(input.url || '').trim(),
    login: String(input.login || '').trim(),
  };

  const errors = {};
  if (!project.name) errors.name = 'Укажите название проекта';
  if (!/^https?:\/\/\S+$/.test(project.url)) errors.url = 'Адрес сайта должен начинаться с http:// или https://';
  if (isNew) {
    if (!/^[A-Za-z0-9._-]+$/.test(project.login)) errors.login = 'Логин: латинские буквы, цифры, точка, дефис и подчёркивание';
    else if (findProjectByLogin(project.login)) errors.login = `Проект с логином «${project.login}» уже есть`;
  }
  return { project, errors };
}

export function addProject({ name, url, login }) {
  const id = createProject({ name, url, login, passwordHash: null });
  return { id, password: newPassword(id) };
}

export function removeProject(project) {
  deleteProject(project.id);
  if (project.logo) rmSync(join(MEDIA_DIR, project.logo), { force: true });
}

function imageExtension(data) {
  if (data[0] === 0x89 && data.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (data[0] === 0xff && data[1] === 0xd8) return 'jpg';
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

async function readUploadedFile(request) {
  try {
    const file = await request.file();
    if (!file) return null;
    return await file.toBuffer();
  } catch {
    return null;
  }
}

export async function saveProjectLogo(project, request) {
  const data = await readUploadedFile(request);
  if (!data) return false;

  const extension = imageExtension(data);
  if (!extension) return false;

  const file = `projects/${project.id}-${Date.now()}.${extension}`;
  mkdirSync(join(MEDIA_DIR, 'projects'), { recursive: true });
  writeFileSync(join(MEDIA_DIR, file), data);

  if (project.logo) rmSync(join(MEDIA_DIR, project.logo), { force: true });
  setProjectLogo(project.id, file);
  return true;
}

// Все площадки: подключённые к проекту и те, от которых остались отзывы.
export function projectSources(projectId) {
  const settings = new Map(getProjectSources(projectId).map((item) => [item.source, item]));
  const stats = new Map(getSourceStats(projectId).map((item) => [item.source, item]));

  return SOURCES.map((source) => {
    const stat = stats.get(source.id);
    return {
      id: source.id,
      title: source.title,
      fields: source.fields,
      isConnected: settings.has(source.id),
      params: settings.get(source.id)?.params || {},
      count: stat?.count || 0,
      draft: stat?.draft || 0,
      published: stat?.published || 0,
      rejected: stat?.rejected || 0,
      rating: stat?.rating ?? null,
      lastDate: stat?.last_date || null,
      total: findLastTotal(projectId, source.id),
      lastSync: findLastSync(projectId, source.id) || null,
    };
  });
}

const RECENT_COUNT = 5;

export function dashboardData(projectId) {
  return {
    counts: countByStatus(projectId),
    sources: projectSources(projectId).filter((source) => source.isConnected || source.count > 0),
    drafts: getReviews(projectId, { status: 'draft' }, 'new', RECENT_COUNT),
    syncs: getSyncs(projectId, RECENT_COUNT),
    syncing: isSyncing(projectId),
  };
}
