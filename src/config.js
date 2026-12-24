import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PORT = Number(process.env.PORT) || 3002;
export const HOST = process.env.HOST || '127.0.0.1';

export const DATA_DIR = process.env.DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
export const DB_PATH = join(DATA_DIR, 'app.db');
export const MEDIA_DIR = join(DATA_DIR, 'media');

export const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;

export const AUTO_SYNC = process.env.AUTO_SYNC !== 'off';
export const SYNC_HOUR_MOSCOW = 2;
export const REQUEST_TIMEOUT_MS = 20_000;

mkdirSync(MEDIA_DIR, { recursive: true });
