// Скриншоты для README (английский интерфейс): собранное расширение (apps/extension/dist/chrome) открывается как
// обычная страница через локальный сервер, Playwright открывает сейвы и снимает разделы в docs/screenshots/*.png.
//
//   npm run build
//   node tools/screenshots.mjs [папка-с-сейвами]
//
// Нужен Playwright (npm i -D playwright, затем npx playwright install chromium) или переменная PLAYWRIGHT — путь к его
// index.mjs. Сейвы Fallout NV и S.T.A.L.K.E.R. берутся из test-saves; Doom, Quake, Quake II, Doom 3 — из папки,
// указанной аргументом (или SAVES), её подпапки как в архивах pcsavegames; снимок без своего сейва пропускается.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'apps/extension/dist/chrome');
const out = join(root, 'docs/screenshots');
const saves = resolve(process.argv[2] ?? process.env.SAVES ?? join(root, 'test-saves'));
const tests = join(root, 'test-saves');
if (!existsSync(join(dist, 'viewer.html'))) { console.error('нет сборки: npm run build'); process.exit(1); }
mkdirSync(out, { recursive: true });

const pw = process.env.PLAYWRIGHT ? await import(pathToFileURL(process.env.PLAYWRIGHT).href) : await import('playwright');
const { chromium } = pw.default ?? pw;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(dist) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/viewer.html`;

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const W = 1440, H = 900;

/** Новая страница: английский язык, приветствие уже показано, a11y — значения по умолчанию. */
async function page(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'en-US', colorScheme: 'dark', reducedMotion: 'reduce' });
  await ctx.addInitScript((o) => {
    if (sessionStorage.getItem('shots')) return;
    sessionStorage.setItem('shots', '1');
    localStorage.clear();
    localStorage.setItem('lang', 'en');
    if (!o.welcome) localStorage.setItem('gsv.onboarded', '1');
    if (o.a11y) localStorage.setItem('gsv.a11y', JSON.stringify(o.a11y));
  }, opts);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.warn('  pageerror:', e.message));
  await p.goto(base + (opts.welcome ? '?welcome' : ''));
  await p.waitForSelector('#gameGrid .card');
  return p;
}
const find = (dir, re) => {
  if (!existsSync(dir)) return null;
  for (const f of readdirSync(dir, { recursive: true })) if (re.test(String(f).replace(/\\/g, '/'))) return join(dir, String(f));
  return null;
};
async function open(p, game, files) {
  await p.click(`#gameGrid .card[data-game="${game}"]`);
  await p.setInputFiles('#fileSave', files);
  await p.waitForSelector('#empty', { state: 'hidden', timeout: 60000 });
  await p.waitForTimeout(800);
}
async function tab(p, name, wait = 1500) {
  await p.click(`#tabs [data-tab="${name}"]`);
  await p.waitForTimeout(wait);
}
const shot = async (p, name) => { await p.screenshot({ path: join(out, name + '.png') }); console.log('  ' + name + '.png'); };
const done = async (p) => p.context().close();

const jobs = {
  async start() {
    const p = await page();
    await shot(p, 'start'); await done(p);
  },
  async welcome() {
    const p = await page({ welcome: true });
    await p.waitForSelector('#dlgA11y[open]');
    await shot(p, 'welcome-accessibility'); await done(p);
  },
  async tour() {
    const p = await page();
    const fos = find(tests, /caps 5000.*\.fos$/);
    await open(p, 'falloutnv', [fos]);
    await p.click('#btnTour');
    for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(600);
    await shot(p, 'tour'); await done(p);
  },
  async fnv() {
    const p = await page();
    await open(p, 'falloutnv', [find(tests, /Hoover Dam\.fos$/)]);
    await shot(p, 'fnv-overview');
    await tab(p, 'character'); await shot(p, 'fnv-character');
    await tab(p, 'quests'); await shot(p, 'fnv-quests');
    await tab(p, 'map', 3500); await shot(p, 'fnv-map');
    await tab(p, 'edit'); await shot(p, 'fnv-editor');
    await done(p);
  },
  async soc() {
    const p = await page();
    await open(p, 'stalker-soc', [find(tests, /soc\/gsv_test_soc\.sav$/)]);
    await tab(p, 'map', 3500); await shot(p, 'stalker-soc-map');
    await done(p);
  },
  async doom() {
    const f = find(saves, /doom2hellonearth.*\.dsg$/) ?? find(saves, /\.dsg$/);
    if (!f) return console.log('  (нет .dsg)');
    const p = await page();
    await open(p, /doom2/.test(f) ? 'doom2' : 'doom', [f]);
    await tab(p, 'map', 3000); await shot(p, 'doom-map'); await done(p);
  },
  async quake() {
    const f = find(saves, /quake_savegames.*\.sav$/);
    if (!f) return console.log('  (нет сейва Quake)');
    const p = await page();
    await open(p, 'quake', [f]);
    await tab(p, 'map', 3000); await shot(p, 'quake-map'); await done(p);
  },
  async doom3() {
    const f = find(saves, /doom3resurrectionofevil.*\.save$/);
    if (!f) return console.log('  (нет сейва Doom 3)');
    const p = await page();
    await open(p, 'doom3', [f, f.replace(/\.save$/, '.txt')]);
    await tab(p, 'map', 3500); await shot(p, 'doom3-roe-map'); await done(p);
  },
  async a11y() {
    const p = await page({ a11y: { textSize: 1.25, contrast: true, readableFont: true, reduceMotion: true, focusRing: true } });
    await open(p, 'falloutnv', [find(tests, /caps 5000.*\.fos$/)]);
    await tab(p, 'character');
    await p.click('#btnA11y');
    await p.waitForSelector('#dlgA11y[open]');
    await shot(p, 'accessibility-high-contrast'); await done(p);
  },
};

const only = process.env.ONLY?.split(',');
for (const [name, fn] of Object.entries(jobs)) {
  if (only && !only.includes(name)) continue;
  console.log(name);
  try { await fn(); } catch (e) { console.warn('  ошибка:', e.message); }
}
await browser.close();
server.close();
