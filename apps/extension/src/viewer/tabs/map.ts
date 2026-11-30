// Вкладка «Карта»: мир из файлов игры, открытые локации из сейва, путь по хронике, где игрок сейчас.
import type { MapLocation, MapMarker, MapPlan, SaveDocument, SaveGame, WorldMap } from '@gsrjs/core';
import { keyOf, tr } from '@gsrjs/core';
import { h, num } from '../dom';
import { t } from '../i18n';
import { discoveredSet, locationMap, playerLocation, playerPoint, type QuestTarget } from '../mapdata';
import { createMapView, markerIcon, type MapLayers, type MapPoint } from '../mapview';

export interface MapTabContext {
  game: SaveGame;
  doc: SaveDocument | null;
  map: WorldMap | null;
  route: MapPoint[];
  targets: QuestTarget[];
  /** Куда навести карту при открытии (из вкладки «Задания»). */
  focus: { x: number; y: number } | null;
  layers: MapLayers;
  setLayers(l: MapLayers): void;
  progress: { msg: string; frac: number } | null;
  error: string | null;
  pickFolder(): void;
  pickFile(): void;
}

// какая карта открыта: null — основная, иначе ключ места; этаж плана; куда навести после перехода
let current: string | null = null, floorSel: string = 'player';
let pending: { x: number; y: number } | null = null;

/** Этажи помещения: высоты объектов, разбитые там, где между ними разрыв больше 220 единиц. */
function floorsOf(loc: MapLocation): [number, number][] {
  const it = loc.plan.items, zs: number[] = [];
  for (let i = 0; i < it.length; i += 6) zs.push(it[i + 2]!);
  zs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  let a = zs[0] ?? 0, prev = a, n = 0;
  for (const z of zs) {
    if (z - prev > 220) { if (n > 15) out.push([a - 50, prev + 50]); a = z; n = 0; }
    prev = z; n++;
  }
  if (n > 15) out.push([a - 50, prev + 50]);
  return out;
}

export function renderMap(root: HTMLElement, c: MapTabContext): void {
  root.textContent = '';
  if (!c.map) { root.append(noMap(c)); return; }
  const main = c.map, locs = main.locations ?? [];
  const loc = current ? locs.find((l) => l.key === current) ?? null : null;
  if (current && !loc) current = null;
  const map = loc ? locationMap(main, loc) : main;
  const go = (key: string | null, at?: { x: number; y: number }) => { current = key; floorSel = 'player'; pending = at ?? null; renderMap(root, c); };
  // открытые маркеры: у карт DLC id маркеров — из файла DLC; сравниваем по ключу «плагин:id»
  const plugin = loc?.key.split(':')[0];
  const markerSet = (ids: readonly number[] | undefined) => {
    if (!loc) return discoveredSet(map, ids);
    const keys = new Set((ids ?? []).map((id) => keyOf(c.doc?.loadOrder, id)));
    return new Set(map.markers.filter((m) => keys.has(`${plugin}:${m.id & 0xffffff}`)).map((m) => m.id));
  };
  const disc = markerSet(c.doc?.visited), known = markerSet(c.doc?.known), player = playerPoint(map, c.doc);
  const here = playerLocation(main, c.doc);
  const stateOf = (id: number): boolean | 'known' => (disc.has(id) ? true : known.has(id) ? 'known' : false);
  const info = h('div.map-info', { 'aria-live': 'polite' }, t('map.pick'));
  const showMarker = (m: MapMarker | null) => {
    if (!m) { info.textContent = t('map.pick'); return; }
    const g = map.groups.find((x) => x.id === m.group);
    const st = stateOf(m.id);
    // планы рядом (вход в помещение у этого маркера)
    const near = loc ? [] : locs.filter((l) => l.exit && Math.hypot(l.exit.x - m.x, l.exit.y - m.y) < 2500).slice(0, 8);
    info.replaceChildren(markerIcon(g?.shape ?? 'circle', st), h('b', {}, m.name),
      ...near.map((l) => h('button.linklike.small.plan-link', { type: 'button', onclick: () => go(l.key) }, `▦ ${l.title}`)), h('span.muted', {}, ` · ${g ? tr(g.titleKey) : ''} · ${st === true ? t('map.discovered') : st === 'known' ? t('map.known') : t('map.notDiscovered')}${m.area ? ' · ' + t('map.area', { area: m.area }) : ' · ' + t('map.cell', { x: Math.floor(m.x / 4096), y: Math.floor(m.y / 4096) })}`));
  };
  // этаж (только у помещений): по умолчанию — этаж игрока, если он здесь
  const floors = loc?.kind === 'interior' ? floorsOf(loc) : [];
  const pz = c.doc?.position && player ? c.doc.position.z : null;
  const floorRange = (): [number, number] | null => {
    if (floorSel === 'all' || floors.length < 2) return null;
    if (floorSel === 'player') return pz !== null ? floors.find(([a, b]) => pz >= a - 120 && pz <= b + 120) ?? null : null;
    return floors[Number(floorSel)] ?? null;
  };
  const onDoor = (d: NonNullable<WorldMap['plan']>['doors'][number]) => {
    if (d.to && locs.some((l) => l.key === d.to)) go(d.to, { x: d.tx, y: d.ty });
    else go(null, { x: d.tx || (loc?.exit?.x ?? 0), y: d.ty || (loc?.exit?.y ?? 0) });
  };
  const view = createMapView({
    map, discovered: disc, known, player, route: loc ? [] : c.route, targets: loc ? [] : c.targets, layers: c.layers, onSelect: showMarker,
    ...(loc ? { onDoor, z: floorRange() } : {}),
  });
  const f0 = pending ?? (loc ? null : c.focus);
  pending = null;
  if (f0) { const f = f0; requestAnimationFrame(() => view.focus(f.x, f.y, loc ? 3 : 4)); }
  else if (loc && player) requestAnimationFrame(() => view.focus(player.x, player.y, 2.5));
  const byQuest = new Map<string, QuestTarget[]>();
  for (const p of c.targets) { const a = byQuest.get(p.quest) ?? []; a.push(p); byQuest.set(p.quest, a); }
  const goals = [...byQuest].map(([q, ps]) => h('li.goal', {}, h('b', {}, q),
    ...[...new Map(ps.map((p) => [p.label, p])).values()].map((p) => h('button.linklike', { type: 'button', onclick: () => { view.focus(p.x, p.y, 4); info.replaceChildren(h('span.goal-pin', {}, '◆'), ' ', h('b', {}, q), h('span.muted', {}, ` · ${p.label}`)); } }, h('span.goal-pin', {}, '◆'), ' ', p.label))));

  const toggles = (Object.keys(c.layers) as (keyof MapLayers)[]).map((k) => {
    const cb = h('input', { type: 'checkbox', checked: c.layers[k] });
    cb.onchange = () => { const l = { ...c.layers, [k]: cb.checked }; c.setLayers(l); view.setLayers(l); };
    return h('label.check', {}, cb, ' ', t(`map.layer.${k}`), k === 'route' && c.route.length < 2 ? h('span.muted', {}, ` — ${t('map.routeHint')}`) : null);
  });
  const legend = map.groups.map((g) => {
    const ms = map.markers.filter((m) => m.group === g.id), d = ms.filter((m) => disc.has(m.id)).length;
    return h('li.legend', {}, markerIcon(g.shape, true), h('span', {}, tr(g.titleKey)), h('span.mono.muted', {}, `${d} / ${ms.length}`));
  });
  const list = map.markers.filter((m) => disc.has(m.id)).sort((a, b) => a.name.localeCompare(b.name)).map((m) => {
    const g = map.groups.find((x) => x.id === m.group);
    return h('li', {}, h('button.linklike', { type: 'button', onclick: () => { view.select(m.id); view.focus(m.x, m.y, 4); showMarker(m); } }, markerIcon(g?.shape ?? 'circle', true), ' ', m.name));
  });
  const where = c.doc?.position
    ? (player ? `${player.label}${player.interior ? ' · ' + t('map.inside') : ''}` : t('map.otherWorld', { place: c.doc.position.place }))
    : t('map.noPosition');

  // выбор карты: основная, города и миры, помещения
  const sel = h('select.map-pick', { 'aria-label': t('map.pickMap') },
    h('option', { value: '' }, `${main.title}`),
    ...([['world', t('map.worlds')], ['interior', t('map.interiors')]] as const).map(([kind, label]) => h('optgroup', { label },
      ...locs.filter((l) => l.kind === kind).sort((a, b) => a.title.localeCompare(b.title)).map((l) => h('option', { value: l.key }, l.title + (l.kind === 'interior' && l.title !== l.edid ? '' : ''))))));
  (sel as HTMLSelectElement).value = current ?? '';
  sel.addEventListener('change', () => go((sel as HTMLSelectElement).value || null));
  const floorBox = floors.length > 1 ? (() => {
    const fs = h('select', { 'aria-label': t('map.floor') }, h('option', { value: 'all' }, t('map.floorAll')), ...(pz !== null && player ? [h('option', { value: 'player' }, t('map.floorPlayer'))] : []),
      ...floors.map(([a, b], i) => h('option', { value: String(i) }, t('map.floorN', { n: i + 1, a: Math.round(a), b: Math.round(b) }))));
    (fs as HTMLSelectElement).value = floorSel === 'player' && !(pz !== null && player) ? 'all' : floorSel;
    fs.addEventListener('change', () => { floorSel = (fs as HTMLSelectElement).value; view.setZ(floorRange()); });
    return h('label.small.muted', {}, t('map.floor'), ' ', fs);
  })() : null;
  const locBar = locs.length ? h('div.map-pickrow', {},
    sel,
    loc ? h('button', { type: 'button', onclick: () => go(null, loc.exit) }, t('map.toMain')) : null,
    here && here.key !== current ? h('button.primary', { type: 'button', onclick: () => go(here.key) }, t('map.toHere', { p: here.title })) : null,
    floorBox) : null;

  // переходы — по одному на место назначения (у казино по 4–7 дверей в один зал)
  const exitMap = new Map<string, [MapPlan['doors'][number], number]>();
  for (const d of loc?.plan.doors ?? []) { const k = d.to ?? ''; const e = exitMap.get(k); if (e) e[1]++; else exitMap.set(k, [d, 1]); }
  const exits = [...exitMap.values()];
  root.append(h('div.map-layout', {},
    h('section.map-main', {},
      locBar,
      h('div.title-row', {}, h('h1.display', {}, map.title), h('span.muted', {}, loc ? (loc.kind === 'interior' ? t('map.planSummary', { n: loc.plan.items.length / 6, d: loc.plan.doors.length }) : t('map.summary', { d: disc.size, n: map.markers.length })) : t('map.summary', { d: disc.size, n: map.markers.length }) + (known.size ? ' · ' + t('map.knownCount', { n: known.size }) : ''))),
      view.el,
      info),
    h('aside.map-side', {},
      h('div.block', {}, h('h3', {}, t('map.where')), h('p', { style: 'margin:0' }, where)),
      loc ? h('div.block', {}, h('h3', {}, t('map.planLegend')), h('ul.plain.plan-legend', {}, ...['build', 'door', 'furn', 'cont', 'acti'].map((k) => h('li', {}, h('i', { class: `plan-key plan-${k}` }), t(`map.plan.${k}`)))),
        h('p.hint', {}, t('map.planHint'))) : null,
      exits.length ? h('div.block', {}, h('h3', {}, t('map.exits', { n: exits.length })), h('ul.plain.scroll-list', {},
        ...exits.map(([d, n]) => h('li', {}, h('button.linklike', { type: 'button', onclick: () => onDoor(d) }, '▸ ', d.to ? locs.find((l) => l.key === d.to)?.title ?? d.to : main.title, n > 1 ? ` ×${n}` : ''))))) : null,
      goals.length ? h('div.block', {}, h('h3', {}, t('map.goals', { n: c.targets.length })), h('ul.plain.scroll-list', {}, ...goals)) : null,
      h('div.block', {}, h('h3', {}, t('map.layers')), ...toggles),
      h('div.block', {}, h('h3', {}, t('map.legend')), h('p.hint', {}, t('map.legendHint')), h('ul.plain', {}, ...legend)),
      h('div.block', {}, h('h3', {}, t('map.discoveredList', { n: num(list.length) })), list.length ? h('ul.plain.scroll-list', {}, ...list) : h('p.hint', {}, t('map.noneDiscovered'))),
      h('p.hint', {}, map.source.file === 'builtin' ? t('map.builtin') : t('map.source', { file: map.source.file }), ' ', h('button.linklike', { type: 'button', onclick: c.pickFolder }, t('map.rebuild'))))));
}

function noMap(c: MapTabContext): HTMLElement {
  const busy = c.progress;
  return h('div.block.map-empty', {},
    h('h1.display', {}, t('map.emptyTitle')),
    h('p', {}, t('map.emptyText', { files: c.game.map!.files.join(', ') })),
    c.game.dataPath ? h('p.hint', {}, t('map.dataPath', { path: c.game.dataPath })) : null,
    h('div.row', {},
      h('button.primary', { type: 'button', onclick: c.pickFolder, disabled: !!busy }, t('map.pickFolder')),
      h('button', { type: 'button', onclick: c.pickFile, disabled: !!busy }, t('map.pickFile', { file: c.game.map!.files[0]! }))),
    busy ? h('div.progress', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(busy.frac * 100) },
      h('span', {}, t('map.building', { step: busy.msg })), h('div.bar', {}, h('i', { style: `width:${Math.round(busy.frac * 100)}%` }))) : null,
    c.error ? h('p.status.err', {}, c.error) : null,
    h('p.hint', {}, t('map.privacy')));
}
