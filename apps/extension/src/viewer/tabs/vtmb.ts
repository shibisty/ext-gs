// Вкладка «Карта» для Vampire: The Masquerade – Bloodlines: план уровня из BSP (слои по высоте, стены),
// объекты из сейва (игрок, NPC, предметы, двери, компьютеры), переходы на другие карты.
import type { SaveDocument } from '@gsrjs/core';
import { layerZ, levelOf, txt, vtmbData, vtmbLayer, vtmbMaps, type VtmbData, type VtmbExtra, type VtmbMapInfo, type VtmbMaps, type VtmbObject } from '@gsrjs/vtmb';
import { h } from '../dom';
import { t } from '../i18n';

export const vtmbOf = (doc: SaveDocument | null | undefined): VtmbExtra | null => ((doc?.extra as { vtmb?: VtmbExtra } | undefined)?.vtmb ?? null);

type Layers = { npc: boolean; animal: boolean; item: boolean; door: boolean; hack: boolean; change: boolean };
let layers: Layers = { npc: true, animal: false, item: true, door: false, hack: true, change: true };
let shown: string | null = null, docKey = '', showAll = false;
const levelSel = new Map<string, number>();
const views = new Map<string, number[]>();
const svgNS = 'http://www.w3.org/2000/svg';
const DISTRICTS = ['sm', 'la', 'hw', 'ch', 'sp'] as const;

export function renderVtmbMap(root: HTMLElement, doc: SaveDocument, x: VtmbExtra): void {
  root.textContent = '';
  const wait = h('p.hint', {}, t('vtm.loading'));
  root.append(wait);
  void Promise.all([vtmbMaps(), vtmbData()]).then(([maps, data]) => {
    if (!root.isConnected) return;
    if (!maps) { wait.textContent = t('vtm.noMaps'); return; }
    draw(root, doc, x, maps, data);
  });
}

function draw(root: HTMLElement, doc: SaveDocument, x: VtmbExtra, maps: VtmbMaps, data: VtmbData | null): void {
  root.textContent = '';
  const key = `${doc.fileName}:${doc.fileSize}`;
  if (key !== docKey) { docKey = key; shown = null; }
  const cur = maps.maps[x.map] ? x.map : null;
  if (!shown || !maps.maps[shown]) shown = cur ?? Object.keys(maps.maps)[0]!;
  const redraw = () => draw(root, doc, x, maps, data);
  const title = (m: string) => txt(data?.maps[m], m);
  const info = maps.maps[shown]!;
  const inSave = new Set(x.maps);

  // ---- список карт: районы, сначала карты из сейва
  const list = h('div.vtm-list', {});
  for (const d of DISTRICTS) {
    const names = Object.keys(maps.maps).filter((m) => m.startsWith(`${d}_`) && (showAll || inSave.has(m) || m === shown)).sort((a, b) => title(a).localeCompare(title(b)));
    if (!names.length) continue;
    list.append(h('h4', {}, t(`vtm.d.${d}`)), h('ul.plain', {}, ...names.map((m) => h('li', {},
      h('button.linklike', { type: 'button', class: m === shown ? 'on' : '', title: m, onclick: () => { shown = m; redraw(); } },
        title(m), m === x.map ? h('span.vtm-here', { title: t('vtm.here') }, ' ●') : inSave.has(m) ? h('span.muted', {}, ' ○') : null)))));
  }
  list.append(h('label.check', {}, h('input', { type: 'checkbox', checked: showAll, onchange: (e: Event) => { showAll = (e.target as HTMLInputElement).checked; redraw(); } }), t('vtm.showAll')),
    h('p.hint', {}, t('vtm.listHint')));

  // ---- уровень
  const objs = inSave.has(shown) ? x.objects(shown) : [];
  const me = objs.find((o) => o.kind === 'player');
  const lsel = levelSel.get(shown) ?? (me ? levelOf(info, me.pos[2]) : info.levels.reduce((b, l, i) => (l.area > info.levels[b]!.area ? i : b), 0));
  const L = info.levels[lsel];
  const W = info.cols * info.cell, H = info.rows * info.cell, x0 = info.x0, y1 = info.y1;
  const full = [x0, -y1, W, H];
  let vb = views.get(shown) ?? full.slice();
  const S = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]) => {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    e.append(...kids);
    return e;
  };
  const svg = S('svg', { class: 'soc-level vtm-level', role: 'img', 'aria-label': title(shown) });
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
  const img = L ? layerImage(maps, info, lsel) : null;
  if (img) svg.append(S('image', { href: img, x: x0, y: -y1, width: W, height: H, preserveAspectRatio: 'none', class: 'vtm-plan' }));
  svg.append(S('rect', { x: x0, y: -y1, width: W, height: H, class: 'frame' }));
  const unit = Math.max(W, H) / 200;
  const infoBox = h('div.soc-pick.hint', {}, t('soc.pickHint'));
  const mark = (px: number, py: number, pz: number, el: SVGElement) => {
    const off = L && levelOf(info, pz) !== lsel;
    const g = S('g', { class: `mk${off ? ' off-floor' : ''}`, style: `transform:translate(${px}px,${-py}px) scale(var(--m,1))` }, el);
    svg.append(g);
    return g;
  };
  const objName = (o: VtmbObject) => {
    if (o.kind === 'item') return x.itemName(o.cls);
    const d = o.dialog.match(/([^/\\]+)\.dlg$/i), m = o.model.match(/\/unique\/[^/]+\/([^/]+)\//i);
    return (d && !/^generic$/i.test(o.dialog.split(/[/\\]/)[1] ?? '') ? d[1]! : '') || (m ? m[1]! : '') || o.name || o.cls;
  };
  const describe = (o: VtmbObject) => infoBox.replaceChildren(h('b', {}, objName(o)), h('span.muted', {}, ` · ${o.cls} · #${o.id}`),
    o.health !== null && o.kind !== 'item' && o.kind !== 'door' ? h('div', {}, `${t('vtm.health')}: ${o.health}`) : '',
    o.owner >= 0 ? h('div', {}, `${t('vtm.owner')}: #${o.owner}`) : '',
    o.kind === 'item' && x.itemDesc(o.cls) ? h('div', {}, x.itemDesc(o.cls)) : '',
    o.name && o.kind !== 'item' ? h('div', {}, `${t('vtm.targetname')}: `, h('span.mono', {}, o.name)) : '',
    o.dialog ? h('div', {}, `${t('vtm.dialog')}: `, h('span.mono', {}, o.dialog)) : '',
    o.template ? h('div', {}, `${t('vtm.template')}: `, h('span.mono', {}, o.template)) : '',
    o.model ? h('div.mono.small.muted', {}, o.model) : '',
    h('div.mono.small.muted', {}, o.pos.map((v) => v.toFixed(0)).join(', ')));
  const shape = (kind: VtmbObject['kind'], r: number) => kind === 'item' ? S('path', { d: `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`, class: 'vtm-item' })
    : kind === 'door' ? S('rect', { x: -r * 0.7, y: -r * 0.7, width: r * 1.4, height: r * 1.4, class: 'vtm-door' })
      : kind === 'hack' ? S('rect', { x: -r, y: -r * 0.7, width: r * 2, height: r * 1.4, class: 'vtm-hack' })
        : S('circle', { cx: 0, cy: 0, r, class: `vtm-${kind}${o0dead ? ' dead' : ''}` });
  let o0dead = false;
  for (const o of objs) {
    if (o.kind === 'player' || !layers[o.kind as keyof Layers]) continue;
    if (o.kind === 'item' && o.owner >= 0) continue; // у NPC или игрока
    o0dead = (o.kind === 'npc' || o.kind === 'animal') && o.health !== null && o.health <= 0;
    const el = shape(o.kind, unit * (o.kind === 'npc' ? 1 : 0.8));
    el.append(S('title', {}, objName(o)));
    mark(o.pos[0], o.pos[1], o.pos[2], el).addEventListener('click', () => describe(o));
  }
  if (layers.change) for (const c of info.changes) {
    const el = S('path', { d: `M0 ${-unit * 1.6}L${unit * 1.6} 0L0 ${unit * 1.6}L${-unit * 1.6} 0Z`, class: 'vtm-change' }, S('title', {}, `→ ${title(c.map)}`));
    const g = mark(c.pos[0], c.pos[1], c.pos[2], el);
    g.addEventListener('click', () => infoBox.replaceChildren(h('b', {}, `→ ${title(c.map)}`), h('span.muted', {}, ` · ${c.map}`),
      maps.maps[c.map] ? h('div', {}, h('button', { type: 'button', onclick: () => { shown = c.map; redraw(); } }, t('vtm.goto'))) : ''));
  }
  if (me) mark(me.pos[0], me.pos[1], me.pos[2], S('circle', { cx: 0, cy: 0, r: unit * 1.8, class: 'actor' }, S('title', {}, t('soc.you'))));

  // ---- масштаб и сдвиг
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
  const tool = (label: string, ttl: string, fn: () => void) => h('button', { type: 'button', title: ttl, 'aria-label': ttl, onclick: fn }, label);
  const box = h('div.soc-level-box', {}, svg, h('div.map-tools', {},
    tool('+', t('map.zoomIn'), () => zoomAt(1.5)), tool('−', t('map.zoomOut'), () => zoomAt(1 / 1.5)), tool('⤢', t('map.fit'), () => { vb = full.slice(); applyView(); }),
    me ? tool('◎', t('map.toPlayer'), () => { const nw = Math.min(vb[2]!, W / 5); vb = [me.pos[0] - nw / 2, -me.pos[1] - (nw * H) / W / 2, nw, (nw * H) / W]; applyView(); }) : null));

  const counts = { npc: objs.filter((o) => o.kind === 'npc').length, item: objs.filter((o) => o.kind === 'item' && o.owner < 0).length };
  const layerBox = (k: keyof Layers) => h('label.check-inline', {}, h('input', { type: 'checkbox', checked: layers[k], onchange: (e: Event) => { layers = { ...layers, [k]: (e.target as HTMLInputElement).checked }; redraw(); } }), h('i', { class: `soc-key vtm-key-${k}` }), t(`vtm.layer.${k}`));
  root.append(h('div.soc-map', {},
    h('div.block', {}, h('h2.display.h2', {}, t('vtm.maps')), list),
    h('div.block.soc-level-wrap', {},
      h('div.title-row', {}, h('h2.display.h2', {}, title(shown)), h('span.muted.mono', {}, shown),
        inSave.has(shown) ? h('span.muted', {}, t('vtm.counts', { n: counts.npc, i: counts.item })) : h('span.muted', {}, t('vtm.notInSave'))),
      h('div.soc-layers', {}, layerBox('npc'), layerBox('animal'), layerBox('item'), layerBox('door'), layerBox('hack'), layerBox('change')),
      info.levels.length > 1 ? h('div.soc-floors', {}, h('span.muted.small', {}, t('soc.floors')),
        ...info.levels.map((l, j) => h('button.chip', { type: 'button', class: j === lsel ? 'on' : '', title: t('vtm.levelZ', { z: l.z }),
          onclick: () => { levelSel.set(shown!, j); redraw(); } }, `${j + 1}${me && levelOf(info, me.pos[2]) === j ? ' ●' : ''}`))) : null,
      box, infoBox, h('p.hint', {}, t('vtm.mapHint')))));
}

// план слоя: пол текущего уровня — тёплый, нижние этажи под срезом — тусклые, мебель и машины — тёмные пятна, стены — светлые
const imgCache = new Map<string, string>();
function layerImage(maps: VtmbMaps, info: VtmbMapInfo, level: number): string | null {
  const key = `${info.x0}:${info.y1}:${level}`, hit = imgCache.get(key);
  if (hit) return hit;
  const ly = vtmbLayer(maps, info, level);
  if (!ly) return null;
  const { cols, rows } = info, cut = info.levels[level]!.z;
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const ctx = c.getContext('2d')!, im = ctx.createImageData(cols, rows), px = im.data;
  const zOf = (k: number) => layerZ(info, ly.floor[k]!);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = y * cols + x, v = ly.floor[k]!, w = ly.wall[k]!;
    let r = 0, g = 0, b = 0, a = 0;
    if (v) {
      const z = zOf(k), here = z > cut - 110;
      // светотень по соседям (свет с северо-запада)
      const zl = x && ly.floor[k - 1] ? zOf(k - 1) : z, zu = y && ly.floor[k - cols] ? zOf(k - cols) : z;
      const sh = Math.max(0.6, Math.min(1.3, 1 + ((zl - z) + (zu - z)) / (info.cell * 6)));
      const t2 = Math.max(0, Math.min(1, (z - (cut - 300)) / 400));
      if (here) { r = (118 + 40 * t2) * sh; g = (92 + 26 * t2) * sh; b = (84 + 18 * t2) * sh; }
      else { r = 52 * sh; g = 46 * sh; b = 50 * sh; }
      a = 255;
    }
    if (ly.prop[k] && v && !w) { r = 74; g = 58; b = 56; a = 255; }
    if (w) { r = 225; g = 214; b = 206; a = 255; }
    px[k * 4] = r; px[k * 4 + 1] = g; px[k * 4 + 2] = b; px[k * 4 + 3] = a;
  }
  ctx.putImageData(im, 0, 0);
  const url = c.toDataURL('image/png');
  imgCache.set(key, url);
  return url;
}
