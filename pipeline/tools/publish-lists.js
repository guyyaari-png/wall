// Copies the suggestion lists (schools, skills, service frameworks) to data/ for the site.
// Usage: node pipeline/tools/publish-lists.js   (also run by the scheduled workflow)
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const name of ['schools.json', 'skills.json', 'service.json']) {
  const list = JSON.parse(await readFile(path.join(ROOT, 'pipeline', name), 'utf8'));
  await writeFile(path.join(ROOT, 'data', name), JSON.stringify(list) + '\n');
  console.log('data/' + name, list.length);
}
