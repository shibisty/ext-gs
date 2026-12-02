// Вкладка «Карта» для Doom 3 / RoE / DOOM 3 BFG: план уровня из встроенного набора (@gsrjs/doom3 doom3-maps.gsvpack —
// срезы по высоте, стены), объекты из сейва (игрок со взглядом, монстры, NPC, предметы, двери, места, выход с уровня).
import type { SaveDocument } from '@gsrjs/core';
import { d3Kind, d3Layer, d3LayerZ, d3LevelOf, d3MapKey, d3Maps, d3Text, type D3Entity, type D3Kind, type D3MapInfo, type D3Maps, type Idtech4Extra } from '@gsrjs/doom3';
import { h } from '../dom';
import { t } from '../i18n';

export const idtech4Of = (doc: SaveDocument | null | undefined): Idtech4Extra | null => {
  const x = (doc?.extra as { idtech4?: Idtech4Extra } | undefined)?.idtech4;
  return x && x.plans ? x : null;
};

type LayerKey = 'monster' | 'hidden' | 'dead' | 'npc' | 'item' | 'door' | 'location' | 'exit';
let layers: Record<LayerKey, boolean> = { monster: true, hidden: false, dead: true, npc: true, item: true, door: false, location: true, exit: true };
let shown: string | null = null, docKey = '';
const levelSel = new Map<string, number>();
const views = new Map<string, number[]>();
const svgNS = 'http://www.w3.org/2000/svg';
const GROUPS: [string, (m: string) => boolean][] = [
  ['d3', (m) => !/^(erebus|phobos|deltax$|hell$|le_)/.test(m)],
  ['roe', (m) => /^(erebus|phobos|deltax$|hell$)/.test(m)],
  ['lm', (m) => m.startsWith('le_')],
];

export function renderIdtechMap(root: HTMLElement, doc: SaveDocument, x: Idtech4Extra): void {
  root.textContent = '';
  const wait = h('p.hint', {}, t('vtm.loading'));
  root.append(wait);
  void d3Maps().then((maps) => {
    if (!root.isConnected) return;
    if (!maps) { wait.textContent = t('vtm.noMaps'); return; }
    draw(root, doc, x, maps);
  });
}

function draw(root: HTMLElement, doc: SaveDocument, x: Idtech4Extra, maps: D3Maps): void {
  root.textContent = '';
  const key = `${doc.fileName}:${doc.fileSize}`;
  if (key !== docKey) { docKey = key; shown = null; }
  const cur = maps.maps[d3MapKey(x.map)] ? d3MapKey(x.map) : null;
  if (!shown || !maps.maps[shown]) shown = cur ?? Object.keys(maps.maps)[0]!;
  const redraw = () => draw(root, doc, x, maps);
  const info: D3MapInfo = maps.maps[shown]!;

  // ---- список карт: Doom 3, Resurrection of Evil, The Lost Mission
  const list = h('div.vtm-list', {});
  for (const [g, test] of GROUPS) {
    const names = Object.keys(maps.maps).filter(test).sort();
    if (!names.length) continue;
    list.append(h('h4', {}, t(`d3m.g.${g}`)), h('ul.plain', {}, ...names.map((m) => h('li', {},
      h('button.linklike', { type: 'button', class: m === shown ? 'on' : '', onclick: () => { shown = m; redraw(); } },
        m, m === cur ? h('span.vtm-here', { title: t('vtm.here') }, ' ●') : null)))));
  }
  list.append(h('p.hint', {}, t('d3m.listHint')));

  // ---- уровень
  const objs: D3Entity[] = shown === cur ? x.entities() : [];
  const kinds = new Map<D3Entity, D3Kind>(objs.map((o) => [o, d3Kind(o)]));
  const me = objs.find((o) => kinds.get(o) === 'player');
  const lsel = levelSel.get(shown) ?? (me ? d3LevelOf(info, me.pos[2]) : info.levels.reduce((b, l, i) => (l.area > info.levels[b]!.area ? i : b), 0));
  const W = info.cols * info.cell, H = info.rows * info.cell, x0 = info.x0, y1 = info.y1;
  const full = [x0, -y1, W, H];
  let vb = views.get(shown) ?? full.slice();
  const S = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]) => {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    e.append(...kids);
    return e;
  };
  const svg = S('svg', { class: 'soc-level vtm-level d3-level', role: 'img', 'aria-label': shown });
  const applyView = () => {
    vb[2] = Math.min(W, Math.max(W / 40, vb[2]!)); vb[3] = (vb[2]! * H) / W;
    vb[0] = Math.min(x0 + W - vb[2]! * 0.5, Math.max(x0 - vb[2]! * 0.5, vb[0]!));
    vb[1] = Math.min(-y1 + H - vb[3]! * 0.5, Math.max(-y1 - vb[3]! * 0.5, vb[1]!));
    if (vb[2] >= W) vb = full.slice();
    views.set(shown!, vb);
    svg.setAttribute('viewBox', vb.join(' '));
    svg.style.setProperty('--m', String(vb[2]! / W));
  };
  applyView();
  const img = layerImage(maps, info, lsel);
  if (img) svg.append(S('image', { href: img, x: x0, y: -y1, width: W, height: H, preserveAspectRatio: 'none', class: 'vtm-plan' }));
  svg.append(S('rect', { x: x0, y: -y1, width: W, height: H, class: 'frame' }));
  const unit = Math.max(W, H) / 220;
  const infoBox = h('div.soc-pick.hint', {}, t('soc.pickHint'));
  const mark = (p: readonly number[], el: SVGElement) => {
    const off = info.levels.length > 1 && d3LevelOf(info, p[2]!) !== lsel;
    const g = S('g', { class: `mk${off ? ' off-floor' : ''}`, style: `transform:translate(${p[0]}px,${-p[1]!}px) scale(var(--m,1))` }, el);
    svg.append(g);
    return g;
  };
  const label = (o: D3Entity) => (o.args.inv_name ? d3Text(maps, o.args.inv_name) : '') || o.args.npc_name || o.name;
  const describe = (o: D3Entity, k: D3Kind) => infoBox.replaceChildren(h('b', {}, k === 'location' ? locName(o) : label(o)), h('span.muted', {}, ` · ${o.cls} · #${o.num}`),
    k === 'monster' || k === 'npc' || k === 'player' ? h('div', {}, `${t('vtm.health')}: ${o.health}${o.health <= 0 && k !== 'player' ? ` · ${t('d3m.dead')}` : ''}`) : '',
    o.hidden ? h('div', {}, t('d3m.hiddenNote')) : '',
    o.args.nextmap ? h('div', {}, `→ ${o.args.nextmap}`, maps.maps[d3MapKey(o.args.nextmap)] ? h('button.linklike', { type: 'button', onclick: () => { shown = d3MapKey(o.args.nextmap!); redraw(); } }, ` ${t('vtm.goto')}`) : '') : '',
    o.name !== label(o) ? h('div', {}, `${t('vtm.targetname')}: `, h('span.mono', {}, o.name)) : '',
    o.model ? h('div.mono.small.muted', {}, o.model) : '',
    h('div.mono.small.muted', {}, o.pos.map((v) => v.toFixed(0)).join(', ')));
  const locName = (o: D3Entity) => d3Text(maps, o.args.location ?? o.name);
  const shape = (k: D3Kind, o: D3Entity, r: number): SVGElement => {
    const dead = (k === 'monster' || k === 'npc') && o.health <= 0;
    if (k === 'item') return S('path', { d: `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`, class: 'vtm-item' });
    if (k === 'door') return S('rect', { x: -r * 0.7, y: -r * 0.7, width: r * 1.4, height: r * 1.4, class: 'vtm-door' });
    if (k === 'exit') return S('path', { d: `M0 ${-r * 1.6}L${r * 1.6} 0L0 ${r * 1.6}L${-r * 1.6} 0Z`, class: 'vtm-change' });
    if (dead) return S('path', { d: `M${-r} ${-r}L${r} ${r}M${r} ${-r}L${-r} ${r}`, class: 'd3-dead' });
    return S('circle', { cx: 0, cy: 0, r, class: `${k === 'monster' ? 'd3-monster' : 'vtm-npc'}${o.hidden ? ' d3-hidden' : ''}` });
  };
  const counts = { monster: 0, dead: 0, hidden: 0, item: 0, npc: 0 };
  for (const o of objs) {
    const k = kinds.get(o)!;
    if (k === 'player' || k === 'other') continue;
    const dead = (k === 'monster' || k === 'npc') && o.health <= 0;
    if (k === 'monster') { if (dead) counts.dead++; else if (o.hidden) counts.hidden++; else counts.monster++; }
    if (k === 'item' && !o.hidden) counts.item++;
    if (k === 'npc') counts.npc++;
    if (k === 'location') {
      if (!layers.location) continue;
      const g = mark(o.pos, S('text', { class: 'd3-loc', 'text-anchor': 'middle', 'font-size': unit * 2.4 }, locName(o)));
      g.addEventListener('click', () => describe(o, k));
      continue;
    }
    if (!layers[k as LayerKey]) continue;
    if (dead && !layers.dead) continue;
    if (o.hidden && !dead && !layers.hidden) continue;
    const el = shape(k, o, unit * (k === 'monster' || k === 'npc' ? 1 : 0.8));
    el.append(S('title', {}, k === 'exit' ? `→ ${o.args.nextmap ?? ''}` : label(o)));
    mark(o.pos, el).addEventListener('click', () => describe(o, k));
  }
  // план без сейва: места и выходы из набора
  if (!objs.length) {
    if (layers.location) for (const m of info.marks) if (m.kind === 'location' && m.name) mark(m.pos, S('text', { class: 'd3-loc', 'text-anchor': 'middle', 'font-size': unit * 2.4 }, d3Text(maps, m.name)));
    if (layers.exit) for (const c of info.changes) {
      const g = mark(c.pos, S('path', { d: `M0 ${-unit * 1.6}L${unit * 1.6} 0L0 ${unit * 1.6}L${-unit * 1.6} 0Z`, class: 'vtm-change' }, S('title', {}, `→ ${c.map}`)));
      g.addEventListener('click', () => infoBox.replaceChildren(h('b', {}, `→ ${c.map}`), maps.maps[c.map] ? h('div', {}, h('button', { type: 'button', onclick: () => { shown = c.map; redraw(); } }, t('vtm.goto'))) : ''));
    }
  }
  if (me) {
    const r = unit * 1.8, a = me.yaw, dx = Math.cos(a), dy = -Math.sin(a);
    const g = mark(me.pos, S('g', {}, S('circle', { cx: 0, cy: 0, r, class: 'actor' }),
      S('path', { d: `M${dx * r * 0.6} ${dy * r * 0.6}L${dx * r * 2.4} ${dy * r * 2.4}`, class: 'd3-look' }), S('title', {}, t('soc.you'))));
    g.addEventListener('click', () => describe(me, 'player'));
  }

  // ---- масштаб и сдвиг (как у VTMB)
  const toUser = (cx: number, cy: number) => {
    const r = svg.getBoundingClientRect(), k = Math.max(vb[2]! / r.width, vb[3]! / r.height);
    const ox = (r.width - vb[2]! / k) / 2, oy = (r.height - vb[3]! / k) / 2;
    return { x: vb[0]! + (cx - r.left - ox) * k, y: vb[1]! + (cy - r.top - oy) * k, k };
  };
  const zoomAt = (f: number, cx?: number, cy?: number) => {
    const r = svg.getBoundingClientRect(), p = toUser(cx ?? r.left + r.width / 2, cy ?? r.top + r.height / 2);
    const nw = Math.min(W, Math.max(W / 40, vb[2]! / f)), s2 = nw / vb[2]!;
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
  const endDrag = () => { if (drag?.moved) { svg.classList.remove('dragging'); const stop = (ev: Event) => ev.stopPropagation(); svg.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => svg.removeEventListener('click', stop, { capture: true }), 0); } drag = null; };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  const tool = (lbl: string, ttl: string, fn: () => void) => h('button', { type: 'button', title: ttl, 'aria-label': ttl, onclick: fn }, lbl);
  const box = h('div.soc-level-box', {}, svg, h('div.map-tools', {},
    tool('+', t('map.zoomIn'), () => zoomAt(1.5)), tool('−', t('map.zoomOut'), () => zoomAt(1 / 1.5)), tool('⤢', t('map.fit'), () => { vb = full.slice(); applyView(); }),
    me ? tool('◎', t('map.toPlayer'), () => { const nw = Math.min(vb[2]!, W / 5); vb = [me.pos[0] - nw / 2, -me.pos[1] - (nw * H) / W / 2, nw, (nw * H) / W]; applyView(); }) : null));

  const layerBox = (k: LayerKey) => h('label.check-inline', {}, h('input', { type: 'checkbox', checked: layers[k], onchange: (e: Event) => { layers = { ...layers, [k]: (e.target as HTMLInputElement).checked }; redraw(); } }), h('i', { class: `soc-key d3-key-${k}` }), t(`d3m.layer.${k}`));
  root.append(h('div.soc-map', {},
    h('div.block', {}, h('h2.display.h2', {}, t('vtm.maps')), list),
    h('div.block.soc-level-wrap', {},
      h('div.title-row', {}, h('h2.display.h2', {}, shown === cur && doc.title ? doc.title.split(' · ')[0]! : shown), h('span.muted.mono', {}, shown),
        shown === cur ? h('span.muted', {}, t('d3m.counts', { m: counts.monster, d: counts.dead, h: counts.hidden, i: counts.item })) : h('span.muted', {}, t('d3m.notInSave'))),
      h('div.soc-layers', {}, ...(['monster', 'dead', 'hidden', 'npc', 'item', 'door', 'location', 'exit'] as LayerKey[]).map(layerBox)),
      info.levels.length > 1 ? h('div.soc-floors', {}, h('span.muted.small', {}, t('soc.floors')),
        ...info.levels.map((l, j) => h('button.chip', { type: 'button', class: j === lsel ? 'on' : '', title: t('vtm.levelZ', { z: l.z }),
          onclick: () => { levelSel.set(shown!, j); redraw(); } }, `${j + 1}${me && d3LevelOf(info, me.pos[2]) === j ? ' ●' : ''}`))) : null,
      box, infoBox, h('p.hint', {}, t('d3m.mapHint')))));
}

// план слоя: пол текущего этажа — тёплый, нижние этажи под срезом — тусклые, стены — светлые
const imgCache = new Map<string, string>();
function layerImage(maps: D3Maps, info: D3MapInfo, level: number): string | null {
  const key = `${info.x0}:${info.y1}:${info.cols}:${level}`, hit = imgCache.get(key);
  if (hit) return hit;
  const ly = d3Layer(maps, info, level);
  if (!ly) return null;
  const { cols, rows } = info, cut = info.levels[level]!.z;
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const ctx = c.getContext('2d')!, im = ctx.createImageData(cols, rows), px = im.data;
  const zOf = (k: number) => d3LayerZ(info, ly.floor[k]!);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = y * cols + x, v = ly.floor[k]!, w = ly.wall[k]!;
    let r = 0, g = 0, b = 0, a = 0;
    if (v) {
      const z = zOf(k), here = z > cut - 110;
      const zl = x && ly.floor[k - 1] ? zOf(k - 1) : z, zu = y && ly.floor[k - cols] ? zOf(k - cols) : z;
      const sh = Math.max(0.6, Math.min(1.3, 1 + ((zl - z) + (zu - z)) / (info.cell * 6)));
      const t2 = Math.max(0, Math.min(1, (z - (cut - 300)) / 400));
      if (here) { r = (104 + 30 * t2) * sh; g = (100 + 26 * t2) * sh; b = (96 + 20 * t2) * sh; }
      else { r = 44 * sh; g = 44 * sh; b = 48 * sh; }
      a = 255;
    }
    if (w) { r = 214; g = 206; b = 196; a = 255; }
    px[k * 4] = r; px[k * 4 + 1] = g; px[k * 4 + 2] = b; px[k * 4 + 3] = a;
  }
  ctx.putImageData(im, 0, 0);
  const url = c.toDataURL('image/png');
  imgCache.set(key, url);
  return url;
}
