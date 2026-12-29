import { findProjectByLogin, getProjects } from '../src/db/projects.js';
import { countReviews } from '../src/db/reviews.js';
import { newPassword } from '../src/logic/auth.js';
import { addProject, cleanProject, removeProject } from '../src/logic/projects.js';

const USAGE = `Команды:
  npm run project -- list
  npm run project -- add <логин> "<название>" <адрес сайта>
  npm run project -- password <логин>
  npm run project -- remove <логин> yes`;

function fail(text) {
  console.error(text);
  process.exit(1);
}

function projectByLogin(login) {
  const project = login && findProjectByLogin(login);
  if (!project) fail(login ? `Проекта с логином «${login}» нет` : USAGE);
  return project;
}

const [command, ...args] = process.argv.slice(2);

if (command === 'list') {
  for (const project of getProjects()) {
    console.log(`${project.login}\t${project.name}\t${project.url}\tотзывов: ${countReviews(project.id)}`);
  }
} else if (command === 'add') {
  const [login, name, url] = args;
  const { project, errors } = cleanProject({ login, name, url });
  if (Object.keys(errors).length > 0) fail(`${Object.values(errors).join('\n')}\n\n${USAGE}`);

  const { password } = addProject(project);
  console.log(`Проект «${project.name}» создан.`);
  console.log(`Логин:  ${project.login}\nПароль: ${password}\nСохраните пароль: больше он нигде не показывается.`);
  console.log('Дальше: админу открыть настройки проекта, подключить площадки и создать API-ключ.');
} else if (command === 'password') {
  const project = projectByLogin(args[0]);
  console.log(`Новый пароль для ${project.login}: ${newPassword(project.id)}\nСохраните пароль: больше он нигде не показывается.`);
} else if (command === 'remove') {
  const project = projectByLogin(args[0]);
  const summary = `отзывов: ${countReviews(project.id)}`;
  if (args[1] !== 'yes') {
    fail(`Проект «${project.name}» будет удалён без возврата (${summary}).\nЧтобы удалить: npm run project -- remove ${project.login} yes`);
  }

  removeProject(project);
  console.log(`Проект «${project.name}» удалён (${summary}).`);
} else {
  fail(USAGE);
}
