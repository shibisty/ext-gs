// Данные игры для текущей сессии: карта мира (из кэша или из выбранной папки Data) и картинка рельефа.
import { shadeRelief, type BlobFile, type GameCatalog, type GameDataPackContent, type NameTable, type QuestTransition, type SaveGame, type WorldMap } from '@gsrjs/core';
import { cacheGet, cacheSet } from './store';

const maps = new Map<string, WorldMap>();
const listeners: Array<() => void> = [];
export const onGameData = (fn: () => void): void => { listeners.push(fn); };
const emit = () => listeners.forEach((fn) => fn());

const key = (g: SaveGame) => `map:${g.id}`;
interface Cached { version: string; map: WorldMap }

export const currentMap = (g: SaveGame | undefined | null): WorldMap | null => (g ? maps.get(g.id) ?? null : null);

/** Поднять карту из кэша (если версия данных совпадает). */
export async function restoreMap(g: SaveGame): Promise<WorldMap | null> {
  if (!g.map) return null;
  if (maps.has(g.id)) return maps.get(g.id)!;
  const c = await cacheGet<Cached>(key(g));
  if (!c || c.version !== g.map.version) return null;
  maps.set(g.id, c.map);
  emit();
  return c.map;
}

/** Построить карту из файлов игры и положить в кэш. */
export async function buildMap(g: SaveGame, files: readonly BlobFile[], onProgress: (msg: string, frac: number) => void): Promise<WorldMap> {
  if (!g.map) throw new Error('no map');
  const map = await g.map.load(files, onProgress);
  maps.set(g.id, map);
  await cacheSet(key(g), { version: g.map.version, map } satisfies Cached);
  emit();
  return map;
}

/** Есть ли среди выбранных файлов те, что нужны карте. */
export const hasMapFiles = (g: SaveGame, files: readonly BlobFile[]): boolean =>
  !!g.map && g.map.files.every((n) => files.some((f) => f.name.toLowerCase() === n.toLowerCase()));

const reliefs = new WeakMap<WorldMap, HTMLCanvasElement>();
/** Картинка рельефа (считается один раз на карту). */
export function reliefCanvas(map: WorldMap): HTMLCanvasElement {
  let c = reliefs.get(map);
  if (c) return c;
  const { cols, rows, heights } = map.relief;
  c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  c.getContext('2d')!.putImageData(new ImageData(shadeRelief(heights, cols, rows), cols, rows), 0, 0);
  reliefs.set(map, c);
  return c;
}

const urls = new WeakMap<WorldMap, Promise<string>>();
/** Рельеф как blob-URL для <img> (считается один раз на карту). */
export function reliefUrl(map: WorldMap): Promise<string> {
  let u = urls.get(map);
  if (!u) {
    u = new Promise((ok) => reliefCanvas(map).toBlob((b) => ok(b ? URL.createObjectURL(b) : ''), 'image/png'));
    urls.set(map, u);
  }
  return u;
}

// ---------- каталог объектов (названия, вес, цена) ----------
const catalogs = new Map<string, GameCatalog>();
interface CachedCatalog { version: string; catalog: GameCatalog }
export const currentCatalog = (g: SaveGame | undefined | null): GameCatalog | null => (g ? catalogs.get(g.id) ?? null : null);

export async function restoreCatalog(g: SaveGame): Promise<GameCatalog | null> {
  if (!g.catalog) return null;
  if (catalogs.has(g.id)) return catalogs.get(g.id)!;
  const c = await cacheGet<CachedCatalog>(`catalog:${g.id}`);
  if (!c || c.version !== g.catalog.version) return null;
  catalogs.set(g.id, c.catalog);
  emit();
  return c.catalog;
}

export async function buildCatalog(g: SaveGame, files: readonly BlobFile[], onProgress: (msg: string, frac: number) => void): Promise<GameCatalog> {
  if (!g.catalog) throw new Error('no catalog');
  const catalog = await g.catalog.load(files, onProgress);
  catalogs.set(g.id, catalog);
  await cacheSet(`catalog:${g.id}`, { version: g.catalog.version, catalog } satisfies CachedCatalog);
  emit();
  return catalog;
}

// ---------- встроенный набор данных игры ----------
// Карта, каталог и названия, которые модуль игры поставляет сам: работают без папки игры.
// То, что пользователь собрал из своей папки (моды, другая версия), важнее и лежит в кэше — набор лишь заполняет пробелы.
const packs = new Map<string, Promise<GameDataPackContent | null>>();
const packNamesBy = new Map<string, NameTable>(), packFlowBy = new Map<string, QuestTransition[]>();
export const packNames = (g: SaveGame | undefined | null): NameTable | null => (g ? packNamesBy.get(g.id) ?? null : null);
export const packFlow = (g: SaveGame | undefined | null): QuestTransition[] => (g ? packFlowBy.get(g.id) ?? [] : []);

export function loadPack(g: SaveGame): Promise<GameDataPackContent | null> {
  if (!g.pack) return Promise.resolve(null);
  let p = packs.get(g.id);
  if (!p) {
    p = g.pack.load().then((c) => {
      if (c.map && !maps.has(g.id)) maps.set(g.id, c.map);
      if (c.catalog && !catalogs.has(g.id)) catalogs.set(g.id, c.catalog);
      if (c.names) packNamesBy.set(g.id, c.names);
      if (c.questFlow) packFlowBy.set(g.id, c.questFlow);
      emit();
      return c;
    });
    p.catch(() => packs.delete(g.id));
    packs.set(g.id, p);
  }
  return p;
}
