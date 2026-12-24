import { findSource } from '../db/sources.js';
import { countSyncs, getSyncs } from '../db/syncs.js';
import { paginate } from '../logic/lists.js';
import { projectSources } from '../logic/projects.js';
import { cleanSourceParams, deleteSource, requestSync, saveSource } from '../logic/sources.js';
import { isSyncing } from '../sync/queue.js';
import { sourceById } from '../sync/sources.js';
import { formatSource, formatSync, hasErrors, pageMeta, perPageOf, sendData, sendError, sendValidationErrors } from './json.js';

function sendSource(request, reply) {
  const source = projectSources(request.project.id).find((item) => item.id === request.params.source);
  return sendData(reply, formatSource(source));
}

export default async function sourcesApi(app) {
  app.get('/sources', async (request, reply) => sendData(reply, projectSources(request.project.id).map(formatSource)));

  app.put('/sources/:source', async (request, reply) => {
    const { source } = request.params;
    if (!sourceById(source)) return sendError(reply, 404, 'not_found', 'Такой площадки нет');

    const { params, errors } = cleanSourceParams(source, request.body || {});
    if (hasErrors(errors)) return sendValidationErrors(reply, errors);

    saveSource(request.project.id, source, params);
    return sendSource(request, reply);
  });

  app.delete('/sources/:source', async (request, reply) => {
    const { source } = request.params;
    if (!findSource(request.project.id, source)) return sendError(reply, 404, 'not_found', 'Площадка не подключена');

    deleteSource(request.project.id, source);
    return sendSource(request, reply);
  });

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
