// Страница просмотрщика сейвов: стартовое окно выбора игры; вкладки «Обзор / Карта / Хроника / Статистика / Данные /
// Редактор / Диагностика»; слева — файл, где лежат сейвы, и файлы игры (названия объектов, карта). Форматы разбирает
// библиотека @gsrjs/*, интерфейс знает только её модель документа.
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import {
  catalogGet, catalogSize, createRegistry, keyOf, diffSnapshots, GameMismatchError, setStringEncoding, tr,
  type BlobFile, type GameCatalog, type SaveDocument, type SaveGame, type SaveInput, type StringEncoding,
} from '@gsrjs/core';
import { allGames } from '@gsrjs/all';
import { chronicle, loadChronicle, type ChronEntry } from './chronicle-state';
import { $, h, num } from './dom';
import { attachDrop } from './drop';
import { buildCatalog, buildMap, currentCatalog, currentMap, hasMapFiles, loadPack, packFlow, packNames, restoreCatalog, restoreMap } from './gamedata';
import { applyDom, detectLang, gameText, LANGS, onLangChange, setLang, t } from './i18n';
import { isLang, LANG_NAMES } from './locales';
import { questTargets, routeOf } from './mapdata';
import type { MapLayers } from './mapview';
import { createStartScreen } from './start';
import { renderCharacter } from './tabs/character';
import { renderQuests } from './tabs/quests';
import { renderChronicle } from './tabs/chronicle';
import { renderData } from './tabs/data';
import { renderDiag } from './tabs/diag';
import { renderEdit, type CatalogItem } from './tabs/edit';
import { renderMap } from './tabs/map';
import { renderOverview } from './tabs/overview';
import { renderStats } from './tabs/stats';
import { renderSocCharacter, renderSocMap, socOf } from './tabs/soc';
import { renderVtmbMap, vtmbOf } from './tabs/vtmb';
import { idtech4Of, renderIdtechMap } from './tabs/idtech';
import { apply as applyA11y } from './a11y';
import { openA11yDialog } from './a11y-dialog';
import { startTour } from './tour';
import { hplMapOf, renderHplMap } from './tabs/hplmap';
import { doomMapOf, renderDoomMap } from './tabs/doommap';
import { renderSocQuests } from './tabs/soctasks';

const prefGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const prefSet = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } };

for (const s of document.querySelectorAll<HTMLSelectElement>('select.lang')) {
  s.replaceChildren(...LANGS.map((l) => h('option', { value: l, lang: l.replace('_', '-') }, LANG_NAMES[l])));
}
const enc = (prefGet('enc') ?? 'auto') as StringEncoding;
setStringEncoding(enc);

const registry = createRegistry(allGames);
// язык — после регистрации игр: сообщения их модулей тоже переводятся
await setLang(detectLang(prefGet('lang')));
document.documentElement.classList.remove('loading');
const TABS = ['overview', 'character', 'quests', 'map', 'chronicle', 'stats', 'data', 'edit', 'diag'] as const;
type Tab = (typeof TABS)[number];
const NEED_DOC: readonly Tab[] = ['overview', 'character', 'quests', 'stats', 'data', 'edit', 'diag'];

let gameId: string | null = null;
let input: SaveInput | null = null;
let doc: SaveDocument | null = null;
let tab: Tab = (TABS as readonly string[]).includes(prefGet('tab') ?? '') ? (prefGet('tab') as Tab) : 'overview';
let mapFocus: { x: number; y: number } | null = null;
const takeFocus = () => { const f = mapFocus; mapFocus = null; return f; };
let mapProgress: { msg: string; frac: number } | null = null, mapError: string | null = null, catalogBusy: string | null = null;
let chrProgress: { done: number; total: number } | null = null;
let layers: MapLayers = (() => { try { return { route: true, targets: true, undiscovered: true, labels: true, grid: false, ...JSON.parse(prefGet('mapLayers') ?? '{}') }; } catch { return { route: true, targets: true, undiscovered: true, labels: true, grid: false }; } })();

const game = (): SaveGame | null => (gameId ? registry.game(gameId) ?? null : null);

function setStatus(text: string, err = false, action?: HTMLElement): void {
  const s = $('status');
  s.replaceChildren(text, ...(action ? [' ', action] : []));
  s.className = 'status' + (err ? ' err' : '');
}

// ---------- стартовое окно ----------
const start = createStartScreen($('start'), $('gameGrid'), $<HTMLInputElement>('gameFilter'), $<HTMLButtonElement>('btnBack'), registry.games, (id) => selectGame(id));
try { $('ver').textContent = chrome.runtime.getManifest().version; } catch { /* открыто не как расширение */ }

function selectGame(id: string, keepDoc = false): void {
  const g = registry.game(id);
  if (!g) return;
  const changed = gameId !== id;
  gameId = id;
  prefSet('game', id);
  start.hide();
  $('app').hidden = false;
  document.body.dataset.theme = g.theme ?? '';
  $('gameTitle').textContent = `${g.icon ?? ''} ${gameText(g).title}`.trim();
  $('namesHint').textContent = t(g.pack ? 'left.names.tPack' : 'left.names.t');
  $('savesHint').textContent = gameText(g).savesPath ? t('left.saves', { path: gameText(g).savesPath! }) : '';
  $<HTMLInputElement>('fileSave').accept = [...g.extensions.map((e) => '.' + e), '.dds', '.bak'].join(',');
  if (changed) {
    mapError = null;
    const st = $('namesStatus');
    void Promise.all([restoreMap(g), restoreCatalog(g)])
      .then(async ([, cat]) => {
        // своё (из папки игры) — из кэша; встроенный набор дополняет
        const pack = await loadPack(g).catch((e: Error) => { st.textContent = t('pack.error', { error: e.message }); return null; });
        if (cat) st.textContent = catalogStatus(cat);
        else if (pack) st.textContent = t('pack.ready', { files: pack.sources.length });
        else if (g.catalog) st.textContent = t('ch.catalogMissing');
        if (pack?.names && doc?.game === g.id) applyPackNames(doc);
        renderTab();
      });
  }
  if (changed && !keepDoc) { doc = null; input = null; }
  showDoc();
}

$('btnGame').onclick = () => start.show(gameId, !!gameId);

/** Вид соседнего файла: «.player.ltx», «.dds». */
const companionKind = (name: string) => name.match(/(\.[a-z]+\.ltx|\.[a-z0-9]+)$/i)?.[1]?.toLowerCase() ?? name;

// ---------- открытие ----------
async function openFiles(files: File[]): Promise<void> {
  // слот Quake II: главный — game.ssv (текущая карта берётся из server.ssv)
  const main = files.find((f) => /^game\.ssv$/i.test(f.name)) ?? files.find((f) => !/\.(dds|ltx)$/i.test(f.name)) ?? files[0];
  if (!main) return;
  const companions = await Promise.all(files.filter((f) => f !== main).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  await openInput({ name: main.name, bytes: new Uint8Array(await main.arrayBuffer()), companions });
}

async function openInput(next: SaveInput): Promise<void> {
  setStatus(t('status.reading', { name: next.name }));
  try {
    const d = await registry.open(next, gameId);
    input = next;
    if (gameId !== d.game) selectGame(d.game, true);
    setDoc(d);
    setStatus(t('status.opened', { name: next.name }));
  } catch (e) {
    if (e instanceof GameMismatchError) {
      const btn = h('button', { onclick: () => { input = next; selectGame(e.detected.id, true); setDoc(e.doc); setStatus(t('status.opened', { name: next.name })); } }, t('status.switch', { game: gameText(e.detected).title }));
      setStatus(e.message, true, btn);
    } else { setStatus(t('status.error', { error: (e as Error).message }), true); console.error(e); }
  }
}

/** Пересобрать документ из того же файла (смена языка или кодировки строк). */
async function reopen(): Promise<void> {
  if (!input) return;
  try { setDoc(await registry.open(input, gameId)); } catch (e) { setStatus(t('status.error', { error: (e as Error).message }), true); }
}

/** Названия объектов из встроенного набора: таблицы, changeForms, диф показывают имена сразу, без папки игры. */
function applyPackNames(d: SaveDocument): void {
  const names = packNames(registry.game(d.game));
  if (names && d.names?.use) d.names.use(names);
}

function setDoc(d: SaveDocument): void {
  applyPackNames(d);
  doc = d;
  showDoc();
}

function showDoc(): void {
  const g = game();
  $('fileInfo').textContent = doc ? t('file.info', { name: doc.fileName, size: (doc.fileSize / 1024).toFixed(0), format: doc.format }) : t('left.noFile');
  $('fileInfo').style.whiteSpace = 'pre-line';
  const names = doc?.names, soc = socOf(doc), canMap = !!g?.map || !!soc?.data?.levels.length || !!vtmbOf(doc) || !!idtech4Of(doc) || !!hplMapOf(doc) || !!doomMapOf(doc);
  $<HTMLButtonElement>('btnNames').disabled = !names && !g?.map;
  const sel = $<HTMLSelectElement>('selNameLang');
  sel.replaceChildren(...(names?.languages ?? []).map((l) => h('option', { value: l }, l)));
  sel.value = prefGet('nameLang') ?? names?.defaultLanguage ?? '';
  if (names && !sel.value) sel.value = names.defaultLanguage;
  sel.hidden = !names;
  $('namesRow').hidden = !names && !g?.map;
  $('namesStatus').textContent = g && !names && !g.map && doc && !soc ? t('left.names.none') : '';
  const hasChar = !!(doc?.character || doc?.inventory || soc?.actor), hasQuests = !!doc?.quests?.length || !!soc?.registry;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs [data-tab]')) b.hidden = (b.dataset.tab === 'map' && !canMap) || (b.dataset.tab === 'character' && !hasChar) || (b.dataset.tab === 'quests' && !hasQuests);
  if ((tab === 'map' && !canMap) || (tab === 'character' && !hasChar) || (tab === 'quests' && !hasQuests)) tab = 'overview';
  renderTab();
}

const label = (k: string) => {
  if (k === 'level') return t('chr.level');
  for (const g of doc?.stats ?? []) for (const i of g.items) if ((i.key ?? i.name) === k) return i.name;
  return k;
};

function renderTab(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs [data-tab]')) {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  }
  const needDoc = NEED_DOC.includes(tab);
  $('empty').hidden = !!doc || !needDoc;
  for (const id of TABS) $(`pane-${id}`).hidden = id !== tab || (needDoc && !doc);
  const g = game();
  if (!g || (needDoc && !doc)) return;
  const root = $(`pane-${tab}`);
  const map = currentMap(g);
  const route = map ? routeOf(map, chronicle(gameId)) : [];
  if (tab === 'overview') renderOverview(root, doc!, { map, route, hasMap: !!g.map, openMap: () => switchTab('map') });
  else if (tab === 'quests' && socOf(doc)) renderSocQuests(root, doc!, socOf(doc)!, { openEditor: () => switchTab('edit') });
  else if (tab === 'character' && socOf(doc)) renderSocCharacter(root, doc!, socOf(doc)!);
  else if (tab === 'map' && vtmbOf(doc)) renderVtmbMap(root, doc!, vtmbOf(doc)!);
  else if (tab === 'map' && idtech4Of(doc)) renderIdtechMap(root, doc!, idtech4Of(doc)!);
  else if (tab === 'map' && doomMapOf(doc)) renderDoomMap(root, doc!, doomMapOf(doc)!, { openEditor: () => switchTab('edit'), status: (m) => setStatus(m) });
  else if (tab === 'map' && hplMapOf(doc)) renderHplMap(root, doc!, hplMapOf(doc)!, { openEditor: () => switchTab('edit'), status: (m) => setStatus(m) });
  else if (tab === 'map' && socOf(doc)) renderSocMap(root, socOf(doc)!, { doc: doc!, openEditor: () => switchTab('edit') });
  else if (tab === 'quests') renderQuests(root, doc!, { catalog: currentCatalog(g), map: currentMap(g), flow: packFlow(g), nameOf: (id) => nameOfId(g, id), openEditor: () => switchTab('edit'), pickData: () => fileNames.click(), showOnMap: (x, y) => { mapFocus = { x, y }; switchTab('map'); } });
  else if (tab === 'character') renderCharacter(root, doc!, { catalog: currentCatalog(g), busy: catalogBusy, pickData: () => fileNames.click() });
  else if (tab === 'map') renderMap(root, {
    game: g, doc, map, route, layers, targets: map ? questTargets(map, doc, currentCatalog(g)) : [], focus: takeFocus(), progress: mapProgress, error: mapError,
    setLayers: (l) => { layers = l; prefSet('mapLayers', JSON.stringify(l)); },
    pickFolder: () => fileNames.click(), pickFile: () => fileEsm.click(),
  });
  else if (tab === 'chronicle') renderChronicle(root, {
    entries: chronicle(gameId), current: doc?.fileName ?? null, label, progress: chrProgress,
    pickFolder: () => fileSavesDir.click(), pickFiles: () => fileSavesMany.click(),
    open: (e) => { void openFiles([e.file]).then(() => switchTab('overview')); },
    compare: async (a: ChronEntry, b: ChronEntry) => {
      const [da, db] = await Promise.all([a, b].map(async (e) => registry.open({ name: e.name, bytes: new Uint8Array(await e.file.arrayBuffer()) }, gameId)));
      return diffSnapshots(await da!.snapshot(), await db!.snapshot());
    },
    catalog: currentCatalog(g), map: currentMap(g),
  });
  else if (tab === 'stats') renderStats(root, doc!);
  else if (tab === 'data') renderData(root, doc!);
  else if (tab === 'edit') renderEdit(root, doc!, {
    // новые файлы сборки заменяют соседние: с тем же именем (файлы слота Quake II) или того же составного вида (.player.ltx, .dds)
    reopen: (bytes, name, extra = []) => registry.open({ name, bytes, companions: [...(input?.companions ?? []).filter((c) => !extra.some((x) => x.name.toLowerCase() === c.name.toLowerCase() || (/^\.[a-z]+\.ltx$|^\.dds$/.test(companionKind(x.name)) && companionKind(x.name) === companionKind(c.name)))), ...extra] }, gameId), status: (m, err) => setStatus(m, err),
    nameOf: (id) => (socOf(doc) || addableOf(doc).length ? (socAddableOf(doc)[id] ?? addableOf(doc)[id])?.name : nameOfId(g, id)),
    maxOf: (id) => { const cat = currentCatalog(g); return cat ? catalogGet(cat, doc!.loadOrder, id)?.max : undefined; },
    items: () => (socOf(doc) ? socAddableOf(doc).map((x) => ({ id: x.id, name: x.name, type: x.kind, value: x.cost, weight: x.weight, edid: x.section }))
      : addableOf(doc).length ? addableOf(doc).map((x) => ({ id: x.id, name: x.name, type: x.kind, edid: x.section })) : editItems(currentCatalog(g), doc!.loadOrder ?? [])),
    places: () => {
      const map = currentMap(g);
      if (!map) return [];
      const gt = new Map(map.groups.map((x) => [x.id, tr(x.titleKey)]));
      return [...map.markers].sort((a, b) => a.name.localeCompare(b.name)).map((x) => ({ id: x.id, name: x.name + (x.area ? ` (${x.area})` : ''), group: x.group, groupTitle: gt.get(x.group) ?? x.group }));
    },
  });
  else renderDiag(root, doc!);
}

/** Название объекта сейва: каталог, встроенные названия, маркеры карты. */
/** Предметы, которые модуль игры умеет добавлять (doc.extra.addable: Penumbra, Amnesia). */
const addableOf = (d: SaveDocument | null | undefined): { id: number; name: string; kind: string; section?: string }[] => ((d?.extra as { addable?: [] } | undefined)?.addable ?? []);
const socAddableOf = (d: SaveDocument | null | undefined): { id: number; section: string; name: string; kind: string; cost?: number; weight?: number }[] => ((d?.extra as { socAddable?: [] } | undefined)?.socAddable ?? []);

function nameOfId(g: SaveGame, id: number): string | undefined {
  const cat = currentCatalog(g), k = keyOf(doc!.loadOrder, id);
  return (cat && catalogGet(cat, doc!.loadOrder, id)?.name) || (k ? packNames(g)?.get(k)?.full : undefined) || currentMap(g)?.markers.find((x) => x.id === id)?.name || undefined;
}

function switchTab(next: Tab): void {
  tab = next;
  prefSet('tab', tab);
  renderTab();
  $('main').scrollTop = 0;
}
for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs [data-tab]')) b.onclick = () => switchTab(b.dataset.tab as Tab);

// ---------- файлы сейвов ----------
const fileSave = $<HTMLInputElement>('fileSave');
for (const id of ['btnOpen', 'btnOpen2']) $(id).onclick = () => fileSave.click();
fileSave.onchange = () => { const f = Array.from(fileSave.files ?? []); fileSave.value = ''; void openFiles(f); };
attachDrop(window, $('drop'), (files) => void openFiles(files));

// ---------- хроника ----------
const fileSavesDir = $<HTMLInputElement>('fileSavesDir'), fileSavesMany = $<HTMLInputElement>('fileSavesMany');
async function readChronicle(files: File[]): Promise<void> {
  if (!gameId || !files.length) return;
  chrProgress = { done: 0, total: files.length };
  renderTab();
  let last = 0;
  const r = await loadChronicle(registry, gameId, files, (done, total) => {
    chrProgress = { done, total };
    if (performance.now() - last > 150) { last = performance.now(); if (tab === 'chronicle') renderTab(); }
  });
  chrProgress = null;
  setStatus(t('chr.loaded', { n: r.added, s: r.skipped }));
  if (!doc && r.added) { const e = chronicle(gameId).at(-1)!; await openFiles([e.file]); }
  renderTab();
}
for (const inp of [fileSavesDir, fileSavesMany]) inp.onchange = () => { const f = Array.from(inp.files ?? []); inp.value = ''; void readChronicle(f); };

// ---------- файлы игры: названия и карта ----------
const fileNames = $<HTMLInputElement>('fileNames'), fileEsm = $<HTMLInputElement>('fileEsm');
$('btnNames').onclick = () => fileNames.click();
async function useGameFiles(files: BlobFile[]): Promise<void> {
  const g = game();
  if (!g || !files.length) return;
  const st = $('namesStatus');
  $<HTMLButtonElement>('btnNames').disabled = true;
  try {
    if (g.catalog && files.some((f) => /\.es[mp]$/i.test(f.name))) {
      try {
        const cat = await buildCatalog(g, files, (msg) => { catalogBusy = t('ch.reading', { name: msg }); st.textContent = catalogBusy; if (tab === 'character') renderTab(); });
        st.textContent = catalogStatus(cat);
      } catch (e) { st.textContent = t('ch.catalogError', { error: (e as Error).message }); }
      catalogBusy = null;
      renderTab();
    }
    if (g.map && hasMapFiles(g, files)) {
      mapError = null;
      mapProgress = { msg: g.map.files[0]!, frac: 0 };
      renderTab();
      let last = 0;
      try {
        await buildMap(g, files, (msg, frac) => {
          mapProgress = { msg, frac };
          if (performance.now() - last > 120) { last = performance.now(); if (tab === 'map') renderTab(); }
        });
      } catch (e) { mapError = t('map.error', { error: (e as Error).message }); }
      mapProgress = null;
      renderTab();
    } else if (g.map && !doc?.names && !g.catalog) {
      mapError = t('map.missing', { files: g.map.files.join(', ') });
      renderTab();
    }
    if (doc?.names && files.length > 1) {
      const lang = $<HTMLSelectElement>('selNameLang').value || doc.names.defaultLanguage;
      prefSet('nameLang', lang);
      const r = await doc.names.load(files, lang, (name) => { st.textContent = t('names.loading', { name }); });
      st.textContent = t('names.done', { n: r.names, s: r.stringFiles }) + (r.missing.length ? t('names.missing', { list: r.missing.join(', ') }) : '');
      renderTab();
    }
  } catch (e) { st.textContent = t('names.error', { error: (e as Error).message }); }
  finally { $<HTMLButtonElement>('btnNames').disabled = false; }
}
function catalogStatus(cat: GameCatalog): string {
  const fails = cat.failed ?? [];
  return t('ch.catalogDone', { n: num(catalogSize(cat)), p: cat.sources.length }) + (fails.length ? ' ' + t('ch.catalogFailed', { list: fails.map((f) => f.file).join(', ') }) : '');
}
for (const inp of [fileNames, fileEsm]) inp.onchange = () => { const f = Array.from(inp.files ?? []); inp.value = ''; void useGameFiles(f); };

// ---------- язык и кодировка ----------
const selEnc = $<HTMLSelectElement>('selEnc');
selEnc.value = enc;
selEnc.onchange = () => { setStringEncoding(selEnc.value as StringEncoding); prefSet('enc', selEnc.value); void reopen(); };
for (const s of document.querySelectorAll<HTMLSelectElement>('select.lang')) s.onchange = () => { if (!isLang(s.value)) return; prefSet('lang', s.value); void setLang(s.value); };
onLangChange(() => {
  start.refresh();
  if (gameId) selectGame(gameId, true);
  if (doc) void reopen(); else showDoc();
});
applyDom();

// ---------- специальные возможности и тур ----------
applyA11y();
const openA11y = (welcome = false) => openA11yDialog({ welcome, startTour });
$('startHelp').onclick = () => openA11y();
$('btnA11y').onclick = () => openA11y();
$('btnTour').onclick = () => startTour();

// ---------- старт ----------
const last = prefGet('game');
start.show(last && registry.game(last) ? last : null);
// первый запуск после установки (background.ts открывает viewer.html?welcome): сначала настройки доступности, из них — тур
if (new URLSearchParams(location.search).has('welcome')) {
  history.replaceState(null, '', location.pathname);
  openA11y(true);
}

/** Предметы каталога в нумерации FormID этого сейва (по порядку загрузки); только с названием. */
const ITEM_TYPES_UI = new Set(['WEAP', 'ARMO', 'AMMO', 'ALCH', 'MISC', 'BOOK', 'KEYM', 'IMOD', 'CHIP', 'NOTE', 'CCRD', 'CMNY']);
function editItems(cat: GameCatalog | null, loadOrder: readonly string[]): CatalogItem[] {
  if (!cat) return [];
  const out: CatalogItem[] = [];
  loadOrder.forEach((plugin, i) => {
    for (const [local, e] of cat.byPlugin.get(plugin.toLowerCase()) ?? []) {
      if (!ITEM_TYPES_UI.has(e.type) || !e.name || e.name.startsWith('<') || /^\s*$/.test(e.name)) continue;
      out.push({ id: ((i << 24) | local) >>> 0, name: e.name, type: e.type, value: e.value, weight: e.weight, edid: e.edid, plugin: i ? plugin : undefined });
    }
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
