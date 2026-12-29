import { countSyncs, getSyncs } from '../db/syncs.js';
import { paginate } from '../logic/lists.js';
import { projectSources } from '../logic/projects.js';
import { isSyncing, requestSync } from '../sync/queue.js';
import { formatSource, formatSync, pageMeta, perPageOf, sendData, sendError } from './json.js';

export default async function sourcesApi(app) {
  app.get('/sources', async (request, reply) => sendData(reply, projectSources(request.project.id).map(formatSource)));

  app.get('/syncs', async (request, reply) => {
    const pagination = paginate(countSyncs(request.project.id), request.query.page, perPageOf(request.query));
    const syncs = getSyncs(request.project.id, pagination.perPage, pagination.offset);
    return sendData(reply, syncs.map(formatSync), pageMeta(pagination));
  });

  app.post('/syncs', async (request, reply) => {
    if (isSyncing(request.project.id)) return sendError(reply, 409, 'conflict', 'Сбор отзывов уже идёт');
    requestSync(request.project.id);
    return sendData(reply, { isSyncing: isSyncing(request.project.id) });
  });
}
