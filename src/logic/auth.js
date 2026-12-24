import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  createSession,
  deleteExpiredSessions,
  deleteSession,
  findProjectById,
  findProjectByKey,
  findProjectBySession,
  markProjectKeyUsed,
  setProjectKey,
  setProjectPassword,
} from '../db/projects.js';
import { findReviewById } from '../db/reviews.js';

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function checkPassword(password, passwordHash) {
  if (!passwordHash) return false;
  const [salt, hash] = passwordHash.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, 64);
  return timingSafeEqual(expected, actual);
}

export function newPassword(projectId) {
  const password = randomBytes(9).toString('base64url');
  setProjectPassword(projectId, hashPassword(password));
  return password;
}

const COOKIE_NAME = 'session';
const SESSION_DAYS = 30;

export function logIn(reply, projectId) {
  deleteExpiredSessions();

  const token = randomBytes(32).toString('hex');
  createSession({ tokenHash: sha256(token), projectId, days: SESSION_DAYS });

  reply.setCookie(COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function logOut(request, reply) {
  const token = request.cookies[COOKIE_NAME];
  if (token) deleteSession(sha256(token));
  reply.clearCookie(COOKIE_NAME, { path: '/' });
}

export function sessionProject(request) {
  const token = request.cookies[COOKIE_NAME];
  if (!token) return undefined;
  return findProjectBySession(sha256(token));
}

const API_KEY_PREFIX = '808rv_';

export function newApiKey(projectId) {
  const key = API_KEY_PREFIX + randomBytes(32).toString('base64url');
  setProjectKey(projectId, { keyHash: sha256(key), keyStart: key.slice(0, 10) });
  return key;
}

export function keyProject(request) {
  const header = request.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return undefined;

  const project = findProjectByKey(sha256(header.slice('Bearer '.length).trim()));
  if (project) markProjectKeyUsed(project.id);
  return project;
}

export function isOwnRoute(request, project) {
  const route = request.routeOptions.url || '';
  if (route.includes('/reviews/:id')) return findReviewById(request.params.id)?.project_id === project.id;
  if (route.includes('/media/*')) return Boolean(project.logo) && request.params['*'] === project.logo;
  return !('id' in request.params);
}
