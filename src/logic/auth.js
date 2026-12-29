import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  findProjectByKey,
  findProjectByLogin,
  markProjectKeyUsed,
  setProjectKey,
  setProjectPassword,
} from '../db/projects.js';
import { findReviewById } from '../db/reviews.js';
import { createSession, deleteExpiredSessions, deleteSession, findAdmin, findSession, saveAdmin } from '../db/sessions.js';

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function checkPassword(password, passwordHash) {
  if (!passwordHash) return false;
  const [salt, hash] = passwordHash.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, 64);
  return timingSafeEqual(expected, actual);
}

export const LOGIN_ERROR = 'Логин: латинские буквы, цифры, точка, дефис и подчёркивание';

export function isLogin(login) {
  return /^[A-Za-z0-9._-]+$/.test(login);
}

function randomPassword() {
  return randomBytes(9).toString('base64url');
}

export function setPassword(projectId, password) {
  setProjectPassword(projectId, hashPassword(password));
}

export function newPassword(projectId) {
  const password = randomPassword();
  setPassword(projectId, password);
  return password;
}

export function newAdminPassword(login) {
  const password = randomPassword();
  saveAdmin({ login, passwordHash: hashPassword(password) });
  return password;
}

// Чей это вход: projectId равен null у админа.
export function findAccount(login, password) {
  const admin = findAdmin();
  if (admin?.login === login) return checkPassword(password, admin.password_hash) ? { projectId: null } : undefined;

  const project = findProjectByLogin(login);
  return project && checkPassword(password, project.password_hash) ? { projectId: project.id } : undefined;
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

export function requestSession(request) {
  const token = request.cookies[COOKIE_NAME];
  if (!token) return undefined;
  return findSession(sha256(token));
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

export function isOwnMedia(request, project) {
  return Boolean(project.logo) && request.params['*'] === project.logo;
}

export function isOwnRoute(request, project) {
  const route = request.routeOptions.url || '';
  if (route.includes('/reviews/:id')) return findReviewById(request.params.id)?.project_id === project.id;
  if (route.includes('/media/*')) return isOwnMedia(request, project);
  return !('id' in request.params);
}
