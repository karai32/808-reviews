import { findProjectByLogin } from '../src/db/projects.js';
import { isLogin, LOGIN_ERROR, newAdminPassword } from '../src/logic/auth.js';

const login = process.argv[2];

function fail(text) {
  console.error(text);
  process.exit(1);
}

if (!login) fail('Создать админа или сменить ему логин и пароль: npm run admin -- <логин>');
if (!isLogin(login)) fail(LOGIN_ERROR);
if (findProjectByLogin(login)) fail(`Логин «${login}» занят проектом`);

console.log(`Логин:  ${login}\nПароль: ${newAdminPassword(login)}\nСохраните пароль: больше он нигде не показывается.`);
