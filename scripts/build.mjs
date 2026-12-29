import { build } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(project);

await build({
  root: project,
  configFile: path.join(project, 'vite.config.js'),
});

const built = path.join(project, 'dist', 'index.html');
const delivery = path.join(project, 'Pagework.html');
await fs.copyFile(built, delivery);
const stat = await fs.stat(delivery);

console.log(`\nPagework.html — ${(stat.size / 1024).toFixed(0)} kB, self-contained, ready to double-click.`);
