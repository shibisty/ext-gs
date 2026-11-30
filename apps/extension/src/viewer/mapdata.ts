// Что ставить на карту: открытые маркеры, точка игрока (для интерьера — выход наружу), маршрут по хронике.
import { catalogGet, keyOf, type GameCatalog, type MapLocation, type SaveDocument, type SavePosition, type WorldMap } from '@gsrjs/core';
import type { ChronEntry } from './chronicle-state';
import type { MapPoint } from './mapview';

export function discoveredSet(map: WorldMap, visited: readonly number[] | undefined): Set<number> {
  const ids = new Set(map.markers.map((m) => m.id));
  return new Set((visited ?? []).filter((id) => ids.has(id)));
}

export function pointOf(map: WorldMap, p: SavePosition | undefined): { x: number; y: number; interior: boolean } | null {
  if (!p) return null;
  if (p.world !== map.world && !p.interior) {
    // другой мир (Стрип, Фрисайд): точка — ворота, через которые в него попадают
    const e = map.exits.get(p.world);
    return e ? { ...e, interior: true } : null;
  }
  if (!p.interior) return { x: p.x, y: p.y, interior: false };
  const e = map.exits.get(p.cell);
  return e ? { ...e, interior: true } : null;
}

/** Место (интерьер или мир-город / DLC), где стоит игрок, — если для него есть план. */
export function playerLocation(main: WorldMap, doc: SaveDocument | null): MapLocation | null {
  const p = doc?.position;
  if (!p || !main.locations) return null;
  const k = keyOf(doc!.loadOrder, p.interior ? p.cell : p.world);
  return k ? main.locations.find((l) => l.key === k) ?? null : null;
}

/** Карта места для просмотра: свой рельеф и маркеры у мира; у помещения — квадрат по объектам без рельефа. */
const locMaps = new WeakMap<MapLocation, WorldMap>();
export function locationMap(main: WorldMap, loc: MapLocation): WorldMap {
  let m = locMaps.get(loc);
  if (m) return m;
  let cells = loc.cells, relief = loc.relief;
  if (!cells || !relief) {
    const [b0, b1, b2, b3] = loc.bounds, side = b2 - b0, S = (1000 * 4096) / side;
    cells = { x0: b0 / 4096, x1: b2 / 4096 - 1, y0: b1 / 4096, y1: b3 / 4096 - 1 };
    relief = { cols: 1000, rows: Math.round(((b3 - b1) / 4096) * S), perCell: S, heights: new Float32Array(0), min: 0, max: 0 };
  }
  m = {
    game: main.game, world: -1, title: loc.title, cells, relief, markers: loc.markers ?? [], groups: main.groups, exits: new Map(),
    source: main.source, plan: loc.plan, ...(main.planBases ? { planBases: main.planBases } : {}), location: loc,
  };
  locMaps.set(loc, m);
  return m;
}

export function playerPoint(map: WorldMap, doc: SaveDocument | null): (MapPoint & { interior: boolean }) | null {
  if (map.location) {
    const p = doc?.position, k = p ? keyOf(doc!.loadOrder, p.interior ? p.cell : p.world) : null;
    return p && k === map.location.key ? { x: p.x, y: p.y, interior: false, label: p.place } : null;
  }
  const pt = pointOf(map, doc?.position);
  return pt && doc?.position ? { ...pt, label: doc.position.place } : null;
}

export function routeOf(map: WorldMap, entries: readonly ChronEntry[]): MapPoint[] {
  const out: MapPoint[] = [];
  for (const e of entries) {
    const pt = pointOf(map, e.position);
    if (pt) out.push({ x: pt.x, y: pt.y, label: `${e.place} · ${e.hours.toFixed(1)}` });
  }
  return out;
}

export interface QuestTarget extends MapPoint { quest: string; questId: number }

/** Точки текущих целей незавершённых заданий (цель показана и не выполнена), по каталогу и точкам карты. */
export function questTargets(map: WorldMap, doc: SaveDocument | null, cat: GameCatalog | null): QuestTarget[] {
  if (!doc?.quests || !cat || !map.points) return [];
  const out: QuestTarget[] = [];
  for (const q of doc.quests) {
    if (q.completed) continue;
    const e = catalogGet(cat, doc.loadOrder, q.id);
    if (!e?.name || !e.objectives) continue;
    for (const o of q.objectives) {
      if (!o.displayed || o.completed) continue;
      const oe = e.objectives.find((x) => x.index === o.index);
      for (const k of oe?.targets ?? []) {
        const p = map.points.get(k);
        if (p && !out.some((t) => t.questId === q.id && t.x === p.x && t.y === p.y)) out.push({ ...p, label: oe!.text, quest: e.name, questId: q.id });
      }
    }
  }
  return out;
}
