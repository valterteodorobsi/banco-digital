'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function findJavaHome() {
  const configured = process.env.JAVA_HOME;
  if (configured && fs.existsSync(path.join(configured, 'bin', 'java.exe'))) {
    return configured;
  }

  const roots = [
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
  ];

  const candidates = roots.flatMap(root => {
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => path.join(root, entry.name));
  }).filter(candidate => fs.existsSync(path.join(candidate, 'bin', 'java.exe')));

  const jdk21 = candidates.find(candidate => /jdk-21/i.test(candidate));
  return jdk21 || candidates[0] || null;
}

const javaHome = findJavaHome();
if (!javaHome) {
  console.error('JDK não encontrado. Instale Java 8 ou superior para gerar o relatório Allure.');
  process.exit(1);
}

const env = { ...process.env, JAVA_HOME: javaHome };
const args = process.argv.slice(2);
const command = path.resolve(__dirname, '..', 'node_modules', '.bin',
  process.platform === 'win32' ? 'allure.cmd' : 'allure');
const result = spawnSync(command, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(result.status === null ? 1 : result.status);
