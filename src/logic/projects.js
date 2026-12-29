import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA_DIR } from '../config.js';
import { findAdmin } from '../db/admin.js';
import { db } from '../db/database.js';
import { createProject, deleteProject, findProjectByLogin, getProjects, setProjectLogo, updateProject } from '../db/projects.js';
import { countByStatus, getReviews, getSourceStats } from '../db/reviews.js';
import { deleteSource, getProjectSources, saveSource } from '../db/sources.js';
import { findLastSync, findLastTotal, getSyncs } from '../db/syncs.js';
import { isSyncing } from '../sync/queue.js';
import { SOURCES } from '../sync/sources.js';
import { isLogin, LOGIN_ERROR, setPassword } from './auth.js';

const MIN_PASSWORD = 8;

// current: проект до изменений, у нового его нет. Поля, которых нет в input, берутся из него. Пустой пароль: оставить прежний.
export function cleanProject(input, current) {
  const read = (field) => String(input[field] ?? current?.[field] ?? '').trim();
  const project = { name: read('name'), url: read('url'), login: read('login'), password: String(input.password ?? '').trim() };

  const errors = {};
  if (!project.name) errors.name = 'Укажите название проекта';
  if (!/^https?:\/\/\S+$/.test(project.url)) errors.url = 'Адрес сайта должен начинаться с http:// или https://';
  if (project.login !== current?.login) {
    if (!isLogin(project.login)) errors.login = LOGIN_ERROR;
    else if (findProjectByLogin(project.login) || findAdmin()?.login === project.login) errors.login = `Логин «${project.login}» уже занят`;
  }
  if (!project.password && !current) errors.password = 'Задайте пароль';
  if (project.password && project.password.length < MIN_PASSWORD) errors.password = `Пароль: не короче ${MIN_PASSWORD} символов`;
  return { project, errors };
}

// sources: полный список площадок проекта, остальные отключаются. Без него площадки не меняются.
export function saveProject(current, project, sources) {
  return db.transaction(() => {
    const id = current ? current.id : createProject(project);
    if (current) updateProject(id, project);
    if (project.password) setPassword(id, project.password);

    for (const source of sources ? SOURCES : []) {
      if (sources[source.id]) saveSource(id, source.id, sources[source.id]);
      else deleteSource(id, source.id);
    }
    return id;
  })();
}

export function projectsList() {
  return getProjects().map((project) => ({
    project,
    counts: countByStatus(project.id),
    sources: projectSources(project.id).filter((source) => source.isConnected),
  }));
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
