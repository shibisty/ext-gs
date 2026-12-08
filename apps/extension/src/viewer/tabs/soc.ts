// Вкладки «Тени Чернобыля»: персонаж и инвентарь, карта Зоны по уровням и тайники (задания — soctasks.ts).
// Данные — SocView из @gsrjs/stalker-soc (doc.extra.soc).
import type { SaveDocument } from '@gsrjs/core';
import { fillHoles, maskPath, vectorRelief, ZONE_RELIEF } from '@gsrjs/core';
import { gameTimeParts, readNpcScript, socRelief, socText, type SocData, type SocLevel, type SocObject, type SocTreasure, type SocTreasureEdit, type SocView } from '@gsrjs/stalker-soc';
import { barList } from '../charts';
import { h } from '../dom';
import { langTag, t } from '../i18n';

export const socOf = (doc: SaveDocument | null | undefined): SocView | null => ((doc?.extra as { soc?: SocView } | undefined)?.soc ?? null);
const num = (v: number) => v.toLocaleString(langTag());
const kg = (w: number) => (Math.round(w * 100) / 100).toLocaleString(langTag());
const when = (ms: number) => { if (!ms) return '—'; const p = gameTimeParts(ms); return `${p.date} ${p.time.slice(0, 5)}`; };

// ---------- персонаж ----------
let invQuery = '';
export function renderSocCharacter(root: HTMLElement, doc: SaveDocument, v: SocView): void {
  root.textContent = '';
  const a = v.actor;
  if (a) {
    const scale = (value: number, lo: number, hi: number) => Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
    const ranks = v.data?.ranks ?? [];
    const top = ranks.length > 1 ? (ranks[ranks.length - 2]![1] ?? 900) + 300 : 1200;
    const meter = (label: string, value: string, frac: number, sub: string, color = 'accent2') => h('div.meter', {},
      h('div.meter-head', {}, h('span', {}, label), h('span.mono', {}, value)),
      h('div.bar-track', {}, h('i', { style: `width:${(frac * 100).toFixed(1)}%;background:var(--${color})` })),
      h('span.small.muted', {}, sub));
    root.append(h('section.ov-grid', {},
      h('div.block', {},
        h('h2.display.h2', {}, a.name),
        h('table.kv', {},
          h('tr', {}, h('td', {}, t('soc.community')), h('td', {}, a.communityName)),
          h('tr', {}, h('td', {}, t('soc.location')), h('td', {}, a.level?.title ?? '—')),
          h('tr', {}, h('td', {}, t('soc.money')), h('td.mono', {}, `${num(a.money)} ${t('soc.rub')}`)),
          h('tr', {}, h('td', {}, t('soc.load')), h('td.mono', {}, `${kg(v.weight)} ${t('soc.kg')}`)))),
      h('div.block', {},
        h('h2.display.h2', {}, t('soc.status')),
        meter(t('soc.health'), `${Math.round(a.health * 100)}%`, a.health, '', a.health < 0.4 ? 'bad' : 'accent2'),
        meter(t('soc.rank'), num(a.rank), scale(a.rank, 0, top), `${a.rankName}${ranks.length > 1 ? ' · ' + t('soc.rankSteps', { s: ranks.slice(1).map(([n], i) => `${socText(v.data, n)} ${t('soc.from')} ${ranks[i]![1]}`).join(', ') }) : ''}`),
        h('div.meter', {},
          h('div.meter-head', {}, h('span', {}, t('soc.reputation')), h('span.mono', {}, num(a.reputation))),
          h('div.karma-track', {}, h('i', { style: `left:${(scale(a.reputation, -1000, 1000) * 100).toFixed(1)}%` })),
          h('span.small.muted', {}, a.reputationName)))));
  }

  // ---------- инвентарь ----------
  const search = h('input', { type: 'search', placeholder: t('ch.invSearch'), autocomplete: 'off', value: invQuery });
  const body = h('div');
  const draw = () => {
    const q = invQuery.trim().toLowerCase();
    const list = v.inventory.filter((g) => !q || g.name.toLowerCase().includes(q) || g.section.includes(q));
    const kinds = [...new Set(list.map((g) => g.kind))];
    body.replaceChildren(...kinds.map((k) => {
      const items = list.filter((g) => g.kind === k);
      return h('div.inv-group', {},
        h('h3', {}, `${t(`soc.kind.${k}`)} (${items.reduce((s, g) => s + g.count, 0)})`),
        h('div.scrollbox', {}, h('table.grid.inv.soc-inv', {},
          h('thead', {}, h('tr', {}, ...[t('ch.col.item'), t('ch.col.count'), t('ch.col.cond'), t('ch.col.weight'), t('soc.col.price')].map((x, i) => h('th', { scope: 'col', class: i ? 'num' : '' }, x)))),
          h('tbody', {}, ...items.map((g) => h('tr', {},
            h('td', { title: g.section }, g.name, g.rounds ? h('span.muted.small', {}, ` · ${t('soc.rounds', { n: g.rounds })}`) : null),
            h('td.num', {}, num(g.count)),
            h('td.num', {}, g.condition !== undefined && (g.kind === 'weapon' || g.kind === 'outfit' || g.condition < 0.999) ? h('span.cond', {}, h('span.bar-track', {}, h('i', { style: `width:${(g.condition * 100).toFixed(0)}%;background:var(--${g.condition < 0.4 ? 'bad' : 'accent2'})` })), `${Math.round(g.condition * 100)}%`) : '—'),
            h('td.num', {}, kg(g.weight)),
            h('td.num', {}, num(g.cost))))))));
    }));
  };
  search.oninput = () => { invQuery = search.value; draw(); };
  draw();
  const cost = v.inventory.reduce((s, g) => s + g.cost, 0);
  root.append(h('div.block', {},
    h('div.title-row', {}, h('h2.display.h2', {}, t('ch.inventory')), h('span.muted', {}, t('soc.invTotals', { n: v.inventory.reduce((s, g) => s + g.count, 0), w: kg(v.weight), c: num(cost) })), h('span.spacer'), search),
    h('p.hint', {}, t('soc.invHint')), body));

  // ---------- статистика убийств и энциклопедия ----------
  const killStats = v.stats.filter((x) => x.count > 0);
  const grid: HTMLElement[] = [];
  if (killStats.length) grid.push(h('div.block', {}, h('h2.display.h2', {}, t('soc.kills')),
    barList(killStats.sort((x, y) => y.count - x.count).map((x) => ({ label: socText(v.data, x.key), value: x.count, hint: socText(v.data, x.section) })), 'accent'),
    h('p.hint', {}, t('soc.killsHint'))));
  // сложность, погода и переменные скриптов актёра (pstor) — счётчики и флаги заданий, которые скрипты уровней держат на игроке
  if (v.script) {
    const sc = v.script, val = (x: (typeof sc.vars)[number]) => (x.type === 'number' ? String(Math.round((x.value as number) * 1000) / 1000) : x.type === 'bool' ? t(x.value ? 'soc.yes' : 'soc.no') : String(x.value));
    grid.push(h('div.block', {}, h('h2.display.h2', {}, t('soc.script')),
      h('dl.kv', {},
        h('dt', {}, t('soc.difficulty')), h('dd', {}, t(`soc.diff${sc.difficulty}`)),
        h('dt', {}, t('soc.weather')), h('dd', {}, sc.weather ? sc.weather.replace(/^dynamic_default=/, '') : '—', sc.weatherFx ? h('span.muted', {}, ` · ${sc.weatherFx}`) : null)),
      sc.vars.length
        ? h('table.small', {}, h('tbody', {}, ...sc.vars.map((x) => h('tr', {}, h('td.mono', {}, x.name), h('td.mono', {}, val(x))))))
        : h('p.hint', {}, t('soc.scriptNone')),
      sc.vars.some((x) => x.type !== 'string') ? h('p.hint', {}, t('soc.scriptHint')) : null));
  }
  if (v.articles.length) {
    const groups = new Map<string, typeof v.articles>();
    for (const x of v.articles) { const g = (x.group || t('soc.other')).split('/')[0]!; const l = groups.get(g) ?? []; l.push(x); groups.set(g, l); }
    grid.push(h('div.block', {}, h('h2.display.h2', {}, t('soc.encyclopedia', { n: v.articles.length })),
      ...[...groups].map(([g, l]) => h('details', {}, h('summary', {}, `${g} (${l.length})`), h('ul.plain.small', {}, ...l.map((x) => h('li', {}, x.name, h('span.muted', {}, ` · ${when(x.time)}`))))))));
  }
  if (grid.length) root.append(h('section.ov-grid', {}, ...grid));
}

// ---------- карта ----------
const FACTION_COLORS: Record<string, string> = {
  stalker: '#d9b25f', dolg: '#c0392b', freedom: '#4caf50', bandit: '#8d6e63', military: '#6b8e23', monolith: '#90a4ae',
  killer: '#2196f3', ecolog: '#00bcd4', zombied: '#7e57c2', trader: '#ffeb3b', stranger: '#bdbdbd', actor: '#ffffff',
  // Чистое небо, Зов Припяти
  csky: '#64b5f6', renegade: '#a1887f', army: '#6b8e23', actor_csky: '#64b5f6',
};
interface Layers { people: boolean; dead: boolean; monsters: boolean; artefacts: boolean; spots: boolean; changers: boolean; treasures: boolean }
const layers: Layers = { people: true, dead: true, monsters: true, artefacts: true, spots: true, changers: true, treasures: true };
export interface SocMapContext { doc: SaveDocument; openEditor(): void }
const treasuresOf = (doc: SaveDocument | undefined): SocTreasureEdit | undefined => (doc?.extra as { socTreasures?: SocTreasureEdit } | undefined)?.socTreasures;
/** «Аптечка ×3, Патроны 5.45 ×30». */
function itemList(d: SocData | null, list: [string, number][]): string {
  return list.map(([s, n]) => `${socText(d, d?.sections[s]?.name) || s}${n > 1 ? ` ×${n}` : ''}`).join(', ');
}
function countList(sections: string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const s of sections) m.set(s, (m.get(s) ?? 0) + 1);
  return [...m];
}
let mapLevel: number | null = null;
/** Масштаб и сдвиг карты уровня — сохраняются при перерисовке (слои, тайники). */
const views = new Map<string, number[]>();
/** Выбранный этаж уровня (−1 — все). */
const floorSel = new Map<string, number>();

export function renderSocMap(root: HTMLElement, v: SocView, ctx?: SocMapContext): void {
  root.textContent = '';
  const ted = treasuresOf(ctx?.doc), redraw = () => renderSocMap(root, v, ctx);
  const levels = (v.data?.levels ?? []).filter((l) => l.bound || l.relief).map((l) => { const title = socText(v.data, l.title); return { ...l, title: title === l.name && t(`soc.lvlName.${l.name}`) !== `soc.lvlName.${l.name}` ? t(`soc.lvlName.${l.name}`) : title }; });
  if (!levels.length) { root.append(h('p.hint', {}, t('soc.noMap'))); return; }
  mapLevel ??= v.actor?.level?.id ?? levels[0]!.id;
  const lvl = levels.find((l) => l.id === mapLevel) ?? levels[0]!;
  const on = (o: SocObject) => o.level?.id === lvl.id && o.o.parent === 0xffff;
  const comm = (i: number | undefined) => v.data?.communities.find((c) => c.index === i)?.id ?? '';
  const counts = new Map<number, { people: number; dead: number; monsters: number }>();
  for (const o of v.objects) {
    if (!o.level || o.o.parent !== 0xffff) continue;
    const c = counts.get(o.level.id) ?? { people: 0, dead: 0, monsters: 0 };
    const dead = (o.e?.health ?? 1) <= 0;
    if (o.sec?.kind === 'stalker') { if (dead) c.dead++; else c.people++; }
    else if (o.sec?.kind === 'monster' && !dead) c.monsters++;
    counts.set(o.level.id, c);
  }

  // глобальная карта: прямоугольники уровней
  const gm = v.data?.globalMap ?? [0, 0, 1024, 2634];
  const gW = gm[2] - gm[0], gH = gm[3] - gm[1];
  const svgNS = 'http://www.w3.org/2000/svg';
  const S = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]) => {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, val] of Object.entries(attrs)) e.setAttribute(k, String(val));
    e.append(...kids);
    return e;
  };
  const global = S('svg', { viewBox: `${gm[0]} ${gm[1]} ${gW} ${gH}`, class: 'soc-global', role: 'img', 'aria-label': t('soc.globalMap') });
  // подземные уровни (l03u, l04u, …) лежат на глобальной карте поверх наземных — они кнопками ниже
  const under = (l: SocLevel) => /^l\d\du_|underground|^labx|^l03u|^l04u/.test(l.name) || !l.global || (l.global[2] - l.global[0]) * (l.global[3] - l.global[1]) < 400;
  for (const l of levels) {
    if (!l.global || under(l)) continue;
    const [x1, y1, x2, y2] = l.global, here = v.actor?.level?.id === l.id, c = counts.get(l.id);
    // рельеф уровня внутри его прямоугольника: координаты уровня → глобальной карты по границам уровня
    const lr = l.relief, thumb = lr && v.data ? reliefDataUrl(v.data, l) : null;
    const ix1 = lr ? lr.x0 - lr.step / 2 : 0, iz2 = lr ? lr.z1 + lr.step / 2 : 0;
    const [bx1g, bz1g, bx2g, bz2g] = l.bound ?? (lr ? [ix1, iz2 - lr.rows * lr.step, ix1 + lr.cols * lr.step, iz2] : [0, 0, 1, 1]);
    const sx = (x2 - x1) / (bx2g - bx1g), sy = (y2 - y1) / (bz2g - bz1g);
    const g = S('g', { class: `soc-lvl${l.id === lvl.id ? ' on' : ''}${here ? ' here' : ''}`, tabindex: 0, role: 'button' },
      S('title', {}, `${l.title}${c ? ` — ${t('soc.lvlCounts', { p: c.people, d: c.dead, m: c.monsters })}` : ''}`),
      S('rect', { x: x1, y: y1, width: x2 - x1, height: y2 - y1, rx: 6, class: 'bg' }),
      ...(thumb && lr ? [S('image', { href: thumb, x: x1 + (ix1 - bx1g) * sx, y: y1 + (bz2g - iz2) * sy, width: lr.cols * lr.step * sx, height: lr.rows * lr.step * sy, preserveAspectRatio: 'none' })] : []),
      S('rect', { x: x1, y: y1, width: x2 - x1, height: y2 - y1, rx: 6, class: 'ol' }),
      // подпись — по ширине прямоугольника, чтобы не залезала на соседние уровни
      S('text', { x: (x1 + x2) / 2, y: (y1 + y2) / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle', style: `font-size:${Math.max(26, Math.min(36, (x2 - x1 + 60) / (0.56 * l.title.length)))}px` }, l.title));
    if (here && v.actor) g.append(S('circle', { cx: Math.min(x2, Math.max(x1, x1 + (v.actor.pos[0] - bx1g) * sx)), cy: Math.min(y2, Math.max(y1, y1 + (bz2g - v.actor.pos[2]) * sy)), r: 14, class: 'g-actor' }));
    g.addEventListener('click', () => { mapLevel = l.id; redraw(); });
    g.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { mapLevel = l.id; redraw(); } });
    global.append(g);
  }

  // уровень: рельеф из сетки ИИ и точки объектов
  const rel = lvl.relief;
  const [bx1, bz1, bx2, bz2] = rel ? [rel.x0 - rel.step, rel.z1 - rel.rows * rel.step, rel.x0 + rel.cols * rel.step, rel.z1 + rel.step] : lvl.bound!;
  const W = bx2 - bx1, H = bz2 - bz1, unit = Math.max(W, H) / 220;
  // масштаб и сдвиг — через viewBox (вектор остаётся чётким); значки — постоянного размера на экране (--m)
  const vkey = `${v.game}:${lvl.id}`, full = [bx1, -bz2, W, H];
  // этажи (лаборатории, бункеры): рельеф выбранного этажа, значки других этажей — бледные
  const floors = rel ? lvl.floors ?? [] : [];
  const floorAt = (y: number) => { let best = 0, bd = Infinity; floors.forEach((f, j) => { const d = y < f.lo ? f.lo - y : y > f.hi ? y - f.hi : 0; if (d < bd) { bd = d; best = j; } }); return best; };
  const a0 = v.actor?.level?.id === lvl.id ? v.actor : null;
  const fsel = !floors.length ? -1 : floorSel.get(vkey) ?? (a0 ? floorAt(a0.pos[1]) : floors.reduce((b, f, j) => ((f.nodes ?? 0) > (floors[b]!.nodes ?? 0) ? j : b), floors.length - 1));
  const fArg = fsel >= 0 ? fsel : undefined;
  let vb = views.get(vkey) ?? full.slice();
  const svg = S('svg', { class: 'soc-level', role: 'img', 'aria-label': lvl.title });
  const applyView = () => {
    vb[2] = Math.min(W, Math.max(W / 30, vb[2]!)); vb[3] = (vb[2]! * H) / W;
    vb[0] = Math.min(bx1 + W - vb[2]! * 0.5, Math.max(bx1 - vb[2]! * 0.5, vb[0]!));
    vb[1] = Math.min(-bz2 + H - vb[3]! * 0.5, Math.max(-bz2 - vb[3]! * 0.5, vb[1]!));
    if (vb[2] >= W) vb = full.slice();
    views.set(vkey, vb);
    svg.setAttribute('viewBox', vb.join(' '));
    svg.style.setProperty('--m', String(vb[2]! / W));
  };
  applyView();
  for (let gx = Math.ceil(bx1 / 100) * 100; gx < bx2; gx += 100) svg.append(S('line', { x1: gx, y1: -bz2, x2: gx, y2: -bz1, class: 'grid' }));
  for (let gz = Math.ceil(bz1 / 100) * 100; gz < bz2; gz += 100) svg.append(S('line', { x1: bx1, y1: -gz, x2: bx2, y2: -gz, class: 'grid' }));
  const img = rel && v.data ? reliefDataUrl(v.data, lvl, fArg) : null;
  const reliefImg = img && rel ? S('image', { href: img, x: rel.x0 - rel.step / 2, y: -rel.z1 - rel.step / 2, width: rel.cols * rel.step, height: rel.rows * rel.step, preserveAspectRatio: 'none', class: 'relief' }) : null;
  if (reliefImg) svg.append(reliefImg);
  if (rel && v.data) void vectorOf(v.data, `${v.game}:${lvl.id}:${fsel}`, lvl, fArg).then((vr) => {
    if (!vr || !reliefImg?.isConnected) return;
    // сетка ИИ → координаты уровня: центр точки (c, r) = (x0 + c·step, −(z1 − r·step))
    const id = `walk-${v.game}-${lvl.id}-${fsel}`;
    const g = S('g', { transform: `translate(${rel.x0 - rel.step / 2} ${-rel.z1 - rel.step / 2}) scale(${rel.step})`, class: 'vrelief' });
    g.append(S('defs', {}, S('clipPath', { id }, S('path', { d: vr.mask, 'clip-rule': 'evenodd' }))));
    const inner = S('g', { transform: `scale(${vr.f})` }, S('rect', { x: 0, y: 0, width: vr.v.cols, height: vr.v.rows, fill: vr.v.base }));
    for (const b of vr.v.bands) inner.append(S('path', { d: b.d, fill: b.fill, 'fill-rule': 'evenodd' }));
    for (const b of vr.v.shade) inner.append(S('path', { d: b.d, fill: b.fill, 'fill-opacity': b.opacity, 'fill-rule': 'evenodd' }));
    for (const b of vr.v.lines) inner.append(S('path', { d: b.d, class: b.major ? 'contour major' : 'contour' }));
    g.append(S('g', { 'clip-path': `url(#${id})` }, inner), S('path', { d: vr.mask, class: 'walk-edge', 'fill-rule': 'evenodd' }));
    reliefImg.replaceWith(g);
  });
  svg.append(S('rect', { x: bx1, y: -bz2, width: W, height: H, class: 'frame' }));
  // значок: фигура вокруг (0, 0), перенесённая в точку и уменьшенная на --m
  const mark = (x: number, z: number, el: SVGElement, y?: number) => {
    const cls = fsel >= 0 && y !== undefined && floorAt(y) !== fsel ? 'off-floor' : '';
    const g = S('g', { class: `mk ${cls}`, style: `transform:translate(${x}px,${-z}px) scale(var(--m,1))` }, el);
    svg.append(g);
    return g;
  };
  const info = h('div.soc-pick.hint', {}, t('soc.pickHint'));
  const describe = (o: SocObject) => {
    const e = o.e, name = e?.characterName || socText(v.data, v.data?.characters[e?.specificCharacter ?? '']?.name) || socText(v.data, o.sec?.name) || o.o.name;
    info.replaceChildren(...[h('b', {}, name), h('span.muted', {}, ` · ${o.o.section} · id ${o.o.id}`),
      e?.health !== undefined ? h('div', {}, `${t('soc.health')}: ${Math.round(Math.max(0, e.health) * 100)}%`) : null,
      e?.community !== undefined ? h('div', {}, `${t('soc.community')}: ${socText(v.data, comm(e.community))}`) : null,
      e?.rank !== undefined && o.sec?.kind === 'stalker' ? h('div', {}, `${t('soc.rank')}: ${e.rank}`) : null,
      e?.killerId !== undefined && e.killerId !== 0xffff && (e.health ?? 1) <= 0 ? h('div', {}, e.killerId === v.actor?.id ? t('soc.killedByYou') : t('soc.killedBy', { id: e.killerId })) : null,
      e?.levelTo ? h('div', {}, `→ ${e.levelTo}`) : null,
      ...npcLogic(o),
      h('div.mono.small.muted', {}, `${o.o.pos.map((x) => x.toFixed(1)).join(', ')}`)].filter((x): x is HTMLElement => !!x));
  };
  // логика NPC (xr_logic.save_obj в client data): активная схема — что он сейчас делает, гулаг/смарт, файл логики
  const npcLogic = (o: SocObject): HTMLElement[] => {
    const sc = o.o.client.length && o.sec?.kind !== 'artefact' ? readNpcScript(o.o.client) : null;
    if (!sc || !sc.active) return [];
    const scheme = sc.active.split('@')[0]!, what = t(`soc.scheme.${scheme}`);
    const out: (HTMLElement | null)[] = [
      h('div', {}, `${t('soc.logicNow')}: `, what !== `soc.scheme.${scheme}` ? h('b', {}, what) : null, h('span.mono.small', {}, ` ${sc.active}`), sc.gulag ? h('span.muted', {}, ` · ${t('soc.gulag')} ${sc.gulag}`) : null),
      sc.file ? h('div.mono.small.muted', {}, sc.file) : null,
    ];
    return out.filter((x): x is HTMLElement => !!x);
  };
  const dot = (o: SocObject, cls: string, r: number, fill?: string, shape: 'circle' | 'cross' | 'diamond' = 'circle') => {
    const [x, y, z] = o.o.pos;
    const el = shape === 'cross'
      ? S('path', { d: `M${-r} ${-r}L${r} ${r}M${-r} ${r}L${r} ${-r}`, class: cls, ...(fill ? { stroke: fill } : {}) })
      : shape === 'diamond'
        ? S('path', { d: `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`, class: cls, ...(fill ? { fill } : {}) })
        : S('circle', { cx: 0, cy: 0, r, class: cls, ...(fill ? { fill } : {}) });
    el.append(S('title', {}, `${socText(v.data, o.sec?.name) || o.o.section}${o.e?.characterName ? ` — ${o.e.characterName}` : ''}`));
    mark(x, z, el, y).addEventListener('click', () => describe(o));
  };
  for (const o of v.objects) {
    if (!on(o)) continue;
    const k = o.sec?.kind, dead = (o.e?.health ?? 1) <= 0;
    if (k === 'stalker') {
      if (dead) { if (layers.dead) dot(o, 'dead', unit * 0.9, FACTION_COLORS[comm(o.e?.community)], 'cross'); }
      else if (layers.people) dot(o, 'person', unit, FACTION_COLORS[comm(o.e?.community)] ?? '#ccc');
    } else if (k === 'monster') {
      if (dead) { if (layers.dead) dot(o, 'dead mon', unit * 0.7, undefined, 'cross'); }
      else if (layers.monsters) dot(o, 'monster', unit * 0.7);
    } else if (k === 'artefact' && layers.artefacts) dot(o, 'artefact', unit * 0.9, undefined, 'diamond');
    else if (o.e?.levelTo && layers.changers) dot(o, 'changer', unit * 1.2, undefined, 'diamond');
  }
  if (layers.spots) for (const m of v.mapSpots) {
    if (m.level?.id !== lvl.id || !m.pos) continue;
    const el = S('circle', { cx: 0, cy: 0, r: unit * 1.3, class: `spot ${m.spot.includes('treasure') ? 'treasure' : 'task'}` }, S('title', {}, m.hint || m.spot));
    mark(m.pos[0], m.pos[2], el, m.pos[1]).addEventListener('click', () => info.replaceChildren(h('b', {}, m.hint || m.spot), h('div.muted.small', {}, m.spot)));
  }
  // тайники: ящики уровня по состоянию
  const tstate = (tr: SocTreasure) => (ted?.list().includes(tr.id) ? 'pending' : (['idle', 'given', 'empty'] as const)[tr.state]);
  const describeTreasure = (tr: SocTreasure) => {
    const st = tstate(tr), pending = st === 'pending';
    info.replaceChildren(...[h('b', {}, tr.name), h('span.muted', {}, ` · ${tr.id} · ${trLabel(v, st)}`),
      tr.descr ? h('div', {}, tr.descr) : null,
      h('div', {}, `${t('soc.tr.items')}: ${itemList(v.data, tr.items)}`),
      tr.inside.length ? h('div', {}, `${t('soc.tr.inside')}: ${itemList(v.data, countList(tr.inside))}`) : null,
      tr.community.length ? h('div.muted.small', {}, `${t('soc.tr.from')}: ${tr.community.map((x) => socText(v.data, x)).join(', ')}`) : null,
      ted && tr.state === 0 && tr.box ? h('div', {}, h('button', { type: 'button', class: pending ? '' : 'primary', onclick: () => { if (pending) ted.ungive(tr.id); else ted.give(tr.id); redraw(); } }, t(pending ? 'soc.tr.ungive' : 'soc.tr.give'))) : null,
    ].filter((x): x is HTMLElement => !!x));
  };
  if (layers.treasures) for (const tr of v.treasures) {
    if (tr.box?.level?.id !== lvl.id) continue;
    const [x, y, z] = tr.box.pos, r = unit * 0.9;
    const el = S('rect', { x: -r, y: -r, width: r * 2, height: r * 2, class: `treasure-box ${tstate(tr)}` }, S('title', {}, `${tr.name} — ${trLabel(v, tstate(tr))}`));
    mark(x, z, el, y).addEventListener('click', () => describeTreasure(tr));
  }
  const a = v.actor;
  if (a && a.level?.id === lvl.id) mark(a.pos[0], a.pos[2], S('circle', { cx: 0, cy: 0, r: unit * 2, class: 'actor' }, S('title', {}, t('soc.you'))), a.pos[1]);

  // колесо — масштаб к курсору, перетаскивание — сдвиг; щелчок после перетаскивания не считается
  const toUser = (cx: number, cy: number) => {
    const r = svg.getBoundingClientRect(), k = Math.max(vb[2]! / r.width, vb[3]! / r.height);
    const ox = (r.width - vb[2]! / k) / 2, oy = (r.height - vb[3]! / k) / 2;
    return { x: vb[0]! + (cx - r.left - ox) * k, y: vb[1]! + (cy - r.top - oy) * k, k };
  };
  const zoomAt = (f: number, cx?: number, cy?: number) => {
    const r = svg.getBoundingClientRect(), p = toUser(cx ?? r.left + r.width / 2, cy ?? r.top + r.height / 2);
    const nw = Math.min(W, Math.max(W / 30, vb[2]! / f)), s2 = nw / vb[2]!;
    vb = [p.x - (p.x - vb[0]!) * s2, p.y - (p.y - vb[1]!) * s2, nw, (nw * H) / W];
    applyView();
  };
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); }, { passive: false });
  let drag: { x: number; y: number; vb: number[]; k: number; moved: boolean } | null = null;
  svg.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, vb: vb.slice(), k: toUser(e.clientX, e.clientY).k, moved: false }; });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!drag.moved) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add('dragging'); }
    vb = [drag.vb[0]! - dx * drag.k, drag.vb[1]! - dy * drag.k, drag.vb[2]!, drag.vb[3]!];
    applyView();
  });
  const endDrag = () => { if (drag?.moved) { svg.classList.remove('dragging'); const stop = (ev: Event) => { ev.stopPropagation(); }; svg.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => svg.removeEventListener('click', stop, { capture: true }), 0); } drag = null; };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  const tool = (label: string, title: string, fn: () => void) => h('button', { type: 'button', title, 'aria-label': title, onclick: fn }, label);
  const levelBox = h('div.soc-level-box', {}, svg, h('div.map-tools', {},
    tool('+', t('map.zoomIn'), () => zoomAt(1.5)),
    tool('−', t('map.zoomOut'), () => zoomAt(1 / 1.5)),
    tool('⤢', t('map.fit'), () => { vb = full.slice(); applyView(); }),
    a && a.level?.id === lvl.id ? tool('◎', t('map.toPlayer'), () => { const nw = Math.min(vb[2]!, W / 6); vb = [a.pos[0] - nw / 2, -a.pos[2] - (nw * H) / W / 2, nw, (nw * H) / W]; applyView(); }) : null));

  const layerBox = (k: keyof Layers, cls: string) => h('label.check-inline', {}, h('input', { type: 'checkbox', checked: layers[k], onchange: (e: Event) => { layers[k] = (e.target as HTMLInputElement).checked; redraw(); } }), h('i', { class: `soc-key ${cls}` }), t(`soc.layer.${k}`));
  const c = counts.get(lvl.id);
  root.append(h('div.soc-map', {},
    h('div.block.soc-global-wrap', {}, h('h2.display.h2', {}, t('soc.globalMap')), global,
      h('div.soc-under', {}, h('span.muted.small', {}, t('soc.underground')), ...levels.filter(under).map((l) => h('button.chip', { type: 'button', class: l.id === lvl.id ? 'on' : '', onclick: () => { mapLevel = l.id; redraw(); } }, `${l.title}${v.actor?.level?.id === l.id ? ' ●' : ''}`))),
      h('p.hint', {}, t('soc.globalHint'))),
    h('div.block.soc-level-wrap', {},
      h('div.title-row', {}, h('h2.display.h2', {}, lvl.title), c ? h('span.muted', {}, t('soc.lvlCounts', { p: c.people, d: c.dead, m: c.monsters })) : null),
      h('div.soc-layers', {}, layerBox('people', 'person'), layerBox('dead', 'dead'), layerBox('monsters', 'monster'), layerBox('artefacts', 'artefact'), layerBox('spots', 'spot'), layerBox('changers', 'changer'), v.treasures.length ? layerBox('treasures', 'treasure-key') : null),
      floors.length ? h('div.soc-floors', {}, h('span.muted.small', {}, t('soc.floors')),
        ...[-1, ...floors.map((_, j) => floors.length - 1 - j)].map((j) => h('button.chip', {
          type: 'button', class: j === fsel ? 'on' : '', title: j >= 0 ? t('soc.floorRange', { lo: floors[j]!.lo.toFixed(0), hi: floors[j]!.hi.toFixed(0) }) : '',
          onclick: () => { floorSel.set(vkey, j); redraw(); },
        }, j < 0 ? t('soc.floorAll') : `${t('soc.floorN', { n: j + 1 })}${a0 && floorAt(a0.pos[1]) === j ? ' ●' : ''}`))) : null,
      levelBox, info,
      h('div.soc-legend.small', {}, ...Object.entries(FACTION_COLORS).filter(([k]) => k !== 'actor' && !k.startsWith('actor_') && (!v.data || v.data.communities.some((c) => c.id === k))).map(([k, col]) => h('span', {}, h('i', { style: `background:${col}` }), socText(v.data, k)))),
      h('p.hint', {}, t('soc.mapHint'))),
    v.treasures.length ? treasureBlock(v, lvl, ted, ctx, redraw, describeTreasure) : null));
}

/** Подпись состояния тайника; в ЧН состояние известно только по метке на ящике. */
const trLabel = (v: SocView, st: string) => (v.game === 'cs' ? t(st === 'given' ? 'soc.tr.csMark' : 'soc.tr.csNoMark') : t(`soc.tr.${st}`));

function treasureBlock(v: SocView, lvl: SocLevel & { title: string }, ted: SocTreasureEdit | undefined, c: SocMapContext | undefined, redraw: () => void, pick: (tr: SocTreasure) => void): HTMLElement {
  const n = (s: number) => v.treasures.filter((x) => x.state === s).length;
  const here = v.treasures.filter((x) => x.box?.level?.id === lvl.id);
  const pending = ted?.list() ?? [];
  const canGive = (list: SocTreasure[]) => list.filter((x) => x.state === 0 && x.box && !pending.includes(x.id));
  const giveAll = (list: SocTreasure[]) => { for (const x of canGive(list)) ted!.give(x.id); redraw(); };
  const st = (x: SocTreasure) => (pending.includes(x.id) ? 'pending' : (['idle', 'given', 'empty'] as const)[x.state]);
  const order = { pending: 0, given: 1, idle: 2, empty: 3 };
  return h('div.block.soc-treasures', {},
    h('div.title-row', {}, h('h2.display.h2', {}, t('soc.tr.title')), h('span.muted', {}, t(v.game === 'cs' ? 'soc.tr.countsCs' : 'soc.tr.counts', { a: n(1), e: n(2), i: n(0), all: v.treasures.length }))),
    h('p.hint', {}, t(v.game === 'cop' ? 'soc.tr.hintCop' : v.game === 'cs' ? 'soc.tr.hintCs' : 'soc.tr.hint')),
    ted ? h('div.title-row', {},
      h('button', { type: 'button', disabled: !canGive(here).length, onclick: () => giveAll(here) }, t('soc.tr.giveLevel', { n: canGive(here).length, l: lvl.title })),
      h('button', { type: 'button', disabled: !canGive(v.treasures).length, onclick: () => giveAll(v.treasures) }, t('soc.tr.giveAll', { n: canGive(v.treasures).length })),
      pending.length ? h('button', { type: 'button', onclick: () => { ted.clear(); redraw(); } }, t('st.clear')) : null,
      h('span.spacer'),
      pending.length ? h('button.primary', { type: 'button', onclick: () => c?.openEditor() }, `${t('soc.tr.pendingN', { n: pending.length })} → ${t('qg.rep.toEditor')}`) : null) : null,
    here.length ? h('table.soc-tr-table.small', {}, h('tbody', {}, ...[...here].sort((a, b) => order[st(a)] - order[st(b)] || a.name.localeCompare(b.name, 'ru', { numeric: true })).map((x) => h('tr', { class: `tr-${st(x)}` },
      h('td', {}, h('i', { class: `soc-key treasure-key ${st(x)}` })),
      h('td', {}, h('button.linklike', { type: 'button', onclick: () => pick(x) }, x.name)),
      h('td.muted', {}, trLabel(v, st(x))),
      h('td', {}, x.inside.length ? itemList(v.data, countList(x.inside)) : h('span.muted', {}, itemList(v.data, x.items))),
      h('td', {}, ted && x.state === 0 && x.box ? h('button.linklike', { type: 'button', onclick: () => { if (pending.includes(x.id)) ted.ungive(x.id); else ted.give(x.id); redraw(); } }, t(pending.includes(x.id) ? 'soc.tr.ungive' : 'soc.tr.give')) : null)))))
      : h('p.hint', {}, t('soc.tr.none')));
}

// векторный рельеф уровня: изолинии по высотам сетки ИИ (дыры заполнены соседними высотами) + контур проходимой области
interface LevelVector { v: Awaited<ReturnType<typeof vectorRelief>>; mask: string; /** Во сколько раз сетка рельефа реже сетки контура. */ f: number }
const vectors = new Map<string, Promise<LevelVector | null>>();
const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));
function vectorOf(d: SocData, key: string, lv: SocLevel, floor?: number): Promise<LevelVector | null> {
  let p = vectors.get(key);
  if (!p) {
    p = (async () => {
      const r = lv.relief, hs = socRelief(d, lv, floor);
      if (!r || !hs) return null;
      await pause();
      const scale = (r.y1 - r.y0) / 254, hz = fillHoles(Float32Array.from(hs, (x) => r.y0 + (x - 1) * scale), (i) => hs[i]! > 0, r.cols, r.rows);
      // контур проходимой области — по полной сетке (здания), высоты — по сетке реже (склоны всё равно плавные)
      const f = Math.max(1, Math.ceil(Math.sqrt((r.cols * r.rows) / 450_000)));
      const cw = Math.ceil(r.cols / f), ch = Math.ceil(r.rows / f), hc = new Float32Array(cw * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        let sum = 0, n = 0;
        for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const X = x * f + dx, Y = y * f + dy; if (X < r.cols && Y < r.rows) { sum += hz[Y * r.cols + X]!; n++; } }
        hc[y * cw + x] = sum / n;
      }
      await pause();
      const mask = maskPath(hs, r.cols, r.rows);
      const v = await vectorRelief(hc, cw, ch, { ...ZONE_RELIEF, step: r.step * f }, 16, pause);
      return { v, mask, f };
    })();
    vectors.set(key, p);
  }
  return p;
}

// рельеф: светотень по высотам сетки ИИ; где нет пути — прозрачно
const reliefCache = new WeakMap<SocData, Map<string, string>>();
function reliefDataUrl(d: SocData, lv: SocLevel, floor?: number): string | null {
  let cache = reliefCache.get(d);
  if (!cache) reliefCache.set(d, (cache = new Map()));
  const key = `${lv.id}:${floor ?? ''}`, hit = cache.get(key);
  if (hit) return hit;
  const r = lv.relief, hs = socRelief(d, lv, floor);
  if (!r || !hs) return null;
  const { cols, rows } = r, scale = (r.y1 - r.y0) / 254;
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(cols, rows), px = img.data;
  const H = (x: number, y: number, self: number) => { if (x < 0 || y < 0 || x >= cols || y >= rows) return self; const v = hs[y * cols + x]!; return v ? v * scale : self; };
  const lo = 1, hi = 255;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = y * cols + x, v = hs[k]!;
    if (!v) continue;
    const z = v * scale;
    const gx = (H(x + 1, y, z) - H(x - 1, y, z)) / (2 * r.step), gy = (H(x, y + 1, z) - H(x, y - 1, z)) / (2 * r.step);
    const shade = Math.max(0.35, Math.min(1.25, 0.85 + (-gx + gy) * 0.9));
    const t = (v - lo) / (hi - lo);
    // болотно-серая палитра Зоны: низины темнее и зеленее, возвышенности — серые
    const base = [70 + 60 * t, 82 + 52 * t, 64 + 44 * t];
    px[k * 4] = base[0]! * shade; px[k * 4 + 1] = base[1]! * shade; px[k * 4 + 2] = base[2]! * shade; px[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const url = c.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

export type { SocLevel };
