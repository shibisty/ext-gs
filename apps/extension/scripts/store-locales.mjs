// Карточка магазина на 54 языках: public/_locales/<код>/messages.json из раздела store словарей src/viewer/locales/*.json.
// en и ru правятся вручную в public/_locales, en_US — копия en. Запуск: npm run locales (после правки переводов).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src/viewer/locales'), out = join(root, 'public/_locales');
const NAME = 'Game Save Viewer';
const write = (code, desc, action) => {
  if (desc.length > 132) throw new Error(`${code}: описание длиннее 132 символов (${desc.length})`);
  mkdirSync(join(out, code), { recursive: true });
  const m = { appName: { message: NAME }, appDesc: { message: desc }, actionTitle: { message: action } };
  writeFileSync(join(out, code, 'messages.json'), JSON.stringify(m, null, 2) + '\n');
};
const en = JSON.parse(readFileSync(join(out, 'en/messages.json'), 'utf8'));
write('en_US', en.appDesc.message, en.actionTitle.message);
let n = 1;
for (const f of readdirSync(src).filter((x) => x.endsWith('.json')).sort()) {
  const { store } = JSON.parse(readFileSync(join(src, f), 'utf8'));
  write(f.slice(0, -5), store.desc, store.action);
  n++;
}
console.log(`_locales: ${n} языков (+ en, ru вручную)`);
