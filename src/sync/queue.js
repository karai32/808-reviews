import { AUTO_SYNC, SYNC_HOUR_MOSCOW } from '../config.js';
import { findSource, getDueSources, getProjectSources } from '../db/sources.js';
import { saveSync } from '../db/syncs.js';
import { toUtcText } from '../logic/format.js';
import { sourceById, SourceError } from './sources.js';

const CHECK_EVERY_MS = 30_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MOSCOW_OFFSET = 3;

const queue = [];
let running = null;
let log = console;

export function lastPlannedSync(now = new Date()) {
  const planned = new Date(now);
  planned.setUTCHours(SYNC_HOUR_MOSCOW - MOSCOW_OFFSET, 0, 0, 0);
  while (planned > now) planned.setTime(planned.getTime() - DAY_MS);
  while (now - planned >= DAY_MS) planned.setTime(planned.getTime() + DAY_MS);
  return planned;
}

function add(projectId, source) {
  const same = (item) => item && item.projectId === projectId && item.source === source;
  if (!same(running) && !queue.some(same)) queue.push({ projectId, source });
}

export function isSyncing(projectId) {
  return running?.projectId === projectId || queue.some((item) => item.projectId === projectId);
}

export function requestSync(projectId) {
  for (const { source } of getProjectSources(projectId)) add(projectId, source);
  work();
}

export async function syncSource(projectId, source) {
  const settings = findSource(projectId, source);
  const definition = sourceById(source);
  if (!settings || !definition) return;

  let result = { total: null, reviews: [] };
  let error = null;
  try {
    result = await definition.collect(settings.params);
  } catch (exception) {
    error = exception instanceof SourceError ? exception.message : 'Не удалось разобрать ответ площадки';
    log.error(exception, `Сбор отзывов: проект ${projectId}, ${source}`);
  }
  const newCount = saveSync({ projectId, source, error, ...result });
  log.info(`Сбор отзывов: проект ${projectId}, ${source}, новых ${newCount}${error ? `, ошибка: ${error}` : ''}`);
}

async function work() {
  if (running) return;
  while (queue.length > 0) {
    running = queue.shift();
    try {
      await syncSource(running.projectId, running.source);
    } catch (error) {
      log.error(error, 'Не удалось сохранить сбор отзывов');
    }
  }
  running = null;
}

function planDue() {
  try {
    for (const { project_id: projectId, source } of getDueSources(toUtcText(lastPlannedSync()))) add(projectId, source);
    work();
  } catch (error) {
    log.error(error, 'Не удалось запланировать сбор отзывов');
  }
}

export function startQueue(logger) {
  log = logger;
  if (!AUTO_SYNC) return;
  planDue();
  setInterval(planDue, CHECK_EVERY_MS);
}
