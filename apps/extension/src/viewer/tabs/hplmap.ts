// Вкладка «Карта» для Penumbra, Amnesia, Quake и Quake II: план уровня из встроенного набора игры (@gsrjs/<игра>
// <игра>-maps.gsvpack — срезы по высоте, стены), объекты из сейва (игрок со взглядом, враги, предметы, записки, ключи,
// двери, переходы). По щелчку — подробности и правка объекта (отпереть дверь, убрать врага, подобрать предмет,
// перенести к нему игрока): поля doc.edit, собираются во вкладке «Редактор». doc.extra.hplMap (HPL, Y вверх)
// или doc.extra.quakeMap (Quake, Z вверх — та же форма с zUp).
import type { SaveDocument } from '@gsrjs/core';
import { hplLayer, hplLayerZ, hplLevelOf, hplToPlan, type HplMapExtra, type HplMapInfo, type HplMapObject, type HplMaps, type HplObjectKind } from '@gsrjs/hpl';
import { h } from '../dom';
import { t } from '../i18n';

export const hplMapOf = (doc: SaveDocument | null | undefined): HplMapExtra | null => {
  const e = doc?.extra as { hplMap?: HplMapExtra; quakeMap?: HplMapExtra } | undefined;
  return e?.hplMap ?? e?.quakeMap ?? null;
};

type LayerKey = Exclude<HplObjectKind, 'player'> | 'inactive';
let layers: Record<LayerKey, boolean> = { enemy: true, item: true, supply: true, note: true, key: true, door: true, exit: true, other: false, inactive: false };
let shown: string | null = null, docKey = '';
const levelSel = new Map<string, number>();
const views = new Map<string, number[]>();
const svgNS = 'http://www.w3.org/2000/svg';
const KINDS: LayerKey[] = ['enemy', 'item', 'supply', 'key', 'note', 'door', 'exit', 'other', 'inactive'];

export function renderHplMap(root: HTMLElement, doc: SaveDocument, x: HplMapExtra, opts: { openEditor(): void; status(msg: string): void }): void {
  root.textContent = '';
  const wait = h('p.hint', {}, t('vtm.loading'));
  root.append(wait);
  void x.plans().then((maps) => { if (root.isConnected) draw(root, doc, x, maps, opts); });
}

function draw(root: HTMLElement, doc: SaveDocument, x: HplMapExtra, maps: HplMaps | null, opts: { openEditor(): void; status(msg: string): void }): void {
  root.textContent = '';
  const key = `${doc.fileName}:${doc.fileSize}`;
  if (key !== docKey) { docKey = key; shown = null; }
  const visited = Object.keys(x.visited);
  const all = [...new Set([...visited, ...Object.keys(maps?.maps ?? {})])];
  if (!shown || !all.includes(shown)) shown = x.map || visited[0] || all[0] || null;
  const redraw = () => draw(root, doc, x, maps, opts);
  const scale = maps?.scale ?? 40;
  const info: HplMapInfo | null = (shown && maps?.maps[shown]) || null;
  const objs: HplMapObject[] = shown === x.map ? x.objects : (shown && x.others?.[shown]) || [];

  // ---- список карт: посещённые (из сейва) и остальные из набора
  const item = (m: string) => h('li', {}, h('button.linklike', { type: 'button', class: m === shown ? 'on' : '', onclick: () => { shown = m; redraw(); } },
    x.visited[m] ?? m, m === x.map ? h('span.vtm-here', { title: t('vtm.here') }, ' ●') : null, !maps?.maps[m] ? h('span.muted.small', {}, ` · ${t('hpl.noPlan')}`) : null));
  const others = all.filter((m) => !x.visited[m]).sort();
  const list = h('div.vtm-list', {},
    h('h4', {}, t('hpl.visited')), h('ul.plain', {}, ...visited.map(item)),
    others.length ? h('details', {}, h('summary', {}, t('hpl.allMaps', { n: others.length })), h('ul.plain', {}, ...others.map(item))) : null,
    !maps ? h('p.hint', {}, t('hpl.noPack')) : null);

  // ---- границы плана: из набора или по объектам
  const P = (p: readonly number[]) => hplToPlan({ scale }, p, x.zUp);
  let x0: number, y1: number, W: number, H: number;
  if (info) { x0 = info.x0; y1 = info.y1; W = info.cols * info.cell; H = info.rows * info.cell; }
  else {
    const pts = objs.map((o) => P(o.pos));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const pad = 200;
    x0 = (xs.length ? Math.min(...xs) : 0) - pad; y1 = (ys.length ? Math.max(...ys) : 0) + pad;
    W = Math.max(400, (xs.length ? Math.max(...xs) : 0) + pad - x0); H = Math.max(400, y1 - ((ys.length ? Math.min(...ys) : 0) - pad));
  }
  const me = objs.find((o) => o.kind === 'player');
  const zOf = (o: HplMapObject) => P(o.pos)[2] - (o.kind === 'player' || o.kind === 'enemy' ? 40 : 0);
  const lsel = info ? levelSel.get(shown ?? '') ?? (me ? hplLevelOf(info, zOf(me)) : info.levels.reduce((b, l, i) => (l.area > info.levels[b]!.area ? i : b), 0)) : 0;
  const full = [x0, -y1, W, H];
  let vb = views.get(shown ?? '') ?? full.slice();
  const S = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]) => {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    e.append(...kids);
    return e;
  };
  const svg = S('svg', { class: 'soc-level vtm-level d3-level', role: 'img', 'aria-label': shown ?? '' });
  const applyView = () => {
    vb[2] = Math.min(W, Math.max(W / 40, vb[2]!)); vb[3] = (vb[2]! * H) / W;
    vb[0] = Math.min(x0 + W - vb[2]! * 0.5, Math.max(x0 - vb[2]! * 0.5, vb[0]!));
    vb[1] = Math.min(-y1 + H - vb[3]! * 0.5, Math.max(-y1 - vb[3]! * 0.5, vb[1]!));
    if (vb[2] >= W) vb = full.slice();
    views.set(shown ?? '', vb);
    svg.setAttribute('viewBox', vb.join(' '));
    svg.style.setProperty('--m', String(vb[2]! / W));
  };
  applyView();
  const img = info && maps ? layerImage(maps, info, lsel) : null;
  if (img) svg.append(S('image', { href: img, x: x0, y: -y1, width: W, height: H, preserveAspectRatio: 'none', class: 'vtm-plan' }));
  svg.append(S('rect', { x: x0, y: -y1, width: W, height: H, class: 'frame' }));
  const unit = Math.max(W, H) / 220;
  const infoBox = h('div.soc-pick.hint', {}, t('soc.pickHint'));
  const mark = (o: HplMapObject, el: SVGElement) => {
    const p = P(o.pos);
    const off = !!info && info.levels.length > 1 && hplLevelOf(info, zOf(o)) !== lsel;
    const g = S('g', { class: `mk${off ? ' off-floor' : ''}${o.active ? '' : ' hpl-inactive'}`, style: `transform:translate(${p[0]}px,${-p[1]}px) scale(var(--m,1))` }, el);
    svg.append(g);
    return g;
  };
  const m = doc.edit;
  const describe = (o: HplMapObject) => {
    const fields = m?.fields() ?? [];
    infoBox.replaceChildren(
      h('b', {}, o.label), h('span.muted', {}, ` · ${t(`hpl.kind.${o.kind}`)}`),
      o.name !== o.label ? h('div', {}, h('span.mono', {}, o.name)) : '',
      o.health !== undefined && (o.kind === 'enemy') ? h('div', {}, `${t('vtm.health')}: ${Math.round(o.health)}`) : '',
      !o.active ? h('div', {}, t('hpl.inactive')) : '',
      o.locked !== undefined ? h('div', {}, o.locked ? t('hpl.locked') : t('hpl.unlocked')) : '',
      o.target ? h('div', {}, `→ ${o.target}`, maps?.maps[o.target.toLowerCase().replace(/^.*[\\/]/, '').replace(/\.(map|dae)$/, '')]
        ? h('button.linklike', { type: 'button', onclick: () => { shown = o.target!.toLowerCase().replace(/^.*[\\/]/, '').replace(/\.(map|dae)$/, ''); redraw(); } }, ` ${t('vtm.goto')}`) : '') : '',
      ...(o.edits ?? []).map((e) => {
        const f = fields.find((q) => q.key === e.key);
        if (!f || !m) return '';
        return h('label.check-inline', {}, h('input', { type: 'checkbox', checked: Number(f.value) === 1, onchange: (ev: Event) => {
          m.set(e.key, (ev.target as HTMLInputElement).checked ? 1 : 0);
          opts.status(t('hpl.editQueued'));
        } }), e.label);
      }),
      x.teleport && o.stand && m ? h('div', {}, h('button.linklike', { type: 'button', onclick: () => {
        try { x.teleport!.forEach((k, i) => m.set(k, o.stand![i]!)); opts.status(t('hpl.teleportQueued')); } catch (err) { opts.status(String((err as Error).message ?? err)); }
      } }, t('hpl.teleport'))) : '',
      o.edits?.length || (x.teleport && o.stand) ? h('div', {}, h('button.linklike', { type: 'button', onclick: () => opts.openEditor() }, t('hpl.toEditor'))) : '',
      o.file ? h('div.mono.small.muted', {}, o.file) : '',
      h('div.mono.small.muted', {}, o.pos.map((v) => v.toFixed(x.zUp ? 0 : 2)).join(', ')));
  };
  const shape = (o: HplMapObject, r: number): SVGElement => {
    switch (o.kind) {
      case 'enemy': return S('circle', { cx: 0, cy: 0, r, class: o.health !== undefined && o.health <= 0 ? 'd3-dead' : 'd3-monster' });
      case 'item': case 'supply': case 'key': case 'note': return S('path', { d: `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`, class: `hpl-${o.kind}` });
      case 'door': return S('rect', { x: -r * 0.7, y: -r * 0.7, width: r * 1.4, height: r * 1.4, class: o.locked ? 'hpl-locked' : 'vtm-door' });
      case 'exit': return S('path', { d: `M0 ${-r * 1.6}L${r * 1.6} 0L0 ${r * 1.6}L${-r * 1.6} 0Z`, class: 'vtm-change' });
      default: return S('circle', { cx: 0, cy: 0, r: r * 0.6, class: 'hpl-other' });
    }
  };
  const counts: Partial<Record<HplObjectKind, number>> = {};
  for (const o of objs) {
    if (o.kind === 'player') continue;
    counts[o.kind] = (counts[o.kind] ?? 0) + (o.active ? 1 : 0);
    if (!layers[o.kind as LayerKey]) continue;
    if (!o.active && !layers.inactive) continue;
    const el = shape(o, unit * (o.kind === 'enemy' ? 1.2 : 0.9));
    el.append(S('title', {}, o.label));
    mark(o, el).addEventListener('click', () => describe(o));
  }
  if (me) {
    const r = unit * 1.8, a = me.yaw ?? 0, dx = -Math.sin(a), dy = -Math.cos(a);
    const g = mark(me, S('g', {}, S('circle', { cx: 0, cy: 0, r, class: 'actor' }),
      S('path', { d: `M${dx * r * 0.6} ${dy * r * 0.6}L${dx * r * 2.4} ${dy * r * 2.4}`, class: 'd3-look' }), S('title', {}, t('soc.you'))));
    g.addEventListener('click', () => describe(me));
  }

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
  const tool = (lbl: string, ttl: string, fn: () => void) => h('button', { type: 'button', title: ttl, 'aria-label': ttl, onclick: fn }, lbl);
  const box = h('div.soc-level-box', {}, svg, h('div.map-tools', {},
    tool('+', t('map.zoomIn'), () => zoomAt(1.5)), tool('−', t('map.zoomOut'), () => zoomAt(1 / 1.5)), tool('⤢', t('map.fit'), () => { vb = full.slice(); applyView(); }),
    me ? tool('◎', t('map.toPlayer'), () => { const p = P(me.pos), nw = Math.min(vb[2]!, W / 5); vb = [p[0] - nw / 2, -p[1] - (nw * H) / W / 2, nw, (nw * H) / W]; applyView(); }) : null));

  const layerBox = (k: LayerKey) => h('label.check-inline', {}, h('input', { type: 'checkbox', checked: layers[k], onchange: (e: Event) => { layers = { ...layers, [k]: (e.target as HTMLInputElement).checked }; redraw(); } }), h('i', { class: `soc-key hpl-key-${k}` }), t(`hpl.layer.${k}`));
  const countText = (['enemy', 'item', 'supply', 'key', 'note', 'door'] as HplObjectKind[]).filter((k) => counts[k]).map((k) => `${t(`hpl.kind.${k}`)}: ${counts[k]}`).join(' · ');
  root.append(h('div.soc-map', {},
    h('div.block', {}, h('h2.display.h2', {}, t('vtm.maps')), list),
    h('div.block.soc-level-wrap', {},
      h('div.title-row', {}, h('h2.display.h2', {}, (shown && x.visited[shown]) || shown || '—'), h('span.muted.mono', {}, shown ?? ''),
        objs.length ? h('span.muted', {}, countText) : h('span.muted', {}, t('hpl.noObjects'))),
      h('div.soc-layers', {}, ...KINDS.map(layerBox)),
      info && info.levels.length > 1 ? h('div.soc-floors', {}, h('span.muted.small', {}, t('soc.floors')),
        ...info.levels.map((l, j) => h('button.chip', { type: 'button', class: j === lsel ? 'on' : '', title: t('vtm.levelZ', { z: l.z }),
          onclick: () => { levelSel.set(shown!, j); redraw(); } }, `${j + 1}${me && hplLevelOf(info, zOf(me)) === j ? ' ●' : ''}`))) : null,
      box, infoBox, h('p.hint', {}, info ? t('hpl.mapHint') : t('hpl.mapHintNoPlan')))));
}

const imgCache = new Map<string, string>();
function layerImage(maps: HplMaps, info: HplMapInfo, level: number): string | null {
  const key = `${info.file}:${level}`, hit = imgCache.get(key);
  if (hit) return hit;
  const ly = hplLayer(maps, info, level);
  if (!ly) return null;
  const { cols, rows } = info, cut = info.levels[level]!.z;
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const ctx = c.getContext('2d')!, im = ctx.createImageData(cols, rows), px = im.data;
  const zOf = (k: number) => hplLayerZ(info, ly.floor[k]!);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = y * cols + x, v = ly.floor[k]!, w = ly.wall[k]!;
    let r = 0, g = 0, b = 0, a = 0;
    if (v) {
      const z = zOf(k), here = z > cut - 110;
      const zl = x && ly.floor[k - 1] ? zOf(k - 1) : z, zu = y && ly.floor[k - cols] ? zOf(k - cols) : z;
      const sh = Math.max(0.6, Math.min(1.3, 1 + ((zl - z) + (zu - z)) / (info.cell * 6)));
      const t2 = Math.max(0, Math.min(1, (z - (cut - 300)) / 400));
      if (here) { r = (96 + 30 * t2) * sh; g = (90 + 24 * t2) * sh; b = (80 + 16 * t2) * sh; }
      else { r = 40 * sh; g = 40 * sh; b = 44 * sh; }
      a = 255;
    }
    if (w) { r = 210; g = 200; b = 186; a = 255; }
    px[k * 4] = r; px[k * 4 + 1] = g; px[k * 4 + 2] = b; px[k * 4 + 3] = a;
  }
  ctx.putImageData(im, 0, 0);
  const url = c.toDataURL('image/png');
  imgCache.set(key, url);
  return url;
}
