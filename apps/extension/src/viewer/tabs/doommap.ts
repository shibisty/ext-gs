// Вкладка «Карта» для Doom, Doom II и Final Doom: векторный план карты из встроенного набора WAD (@gsrjs/doom
// doom-maps.gsvpack), нарисованный как автокарта игры: стены, ступени, двери с ключом, выходы; линии, которые игрок
// видел (ML_MAPPED в сейве), — ярче. Объекты из сейва: игрок со взглядом, монстры (живые и убитые), предметы, ключи.
// По щелчку — подробности и правка (убрать, подобрать, отпереть, перенести игрока): поля doc.edit, собираются во
// вкладке «Редактор».
import type { SaveDocument } from '@gsrjs/core';
import type { DoomMapExtra, DoomMapObject, DoomObjKind } from '@gsrjs/doom';
import { h } from '../dom';
import { t } from '../i18n';

export const doomMapOf = (doc: SaveDocument | null | undefined): DoomMapExtra | null => (doc?.extra as { doomMap?: DoomMapExtra } | undefined)?.doomMap ?? null;

type LayerKey = Exclude<DoomObjKind, 'player'> | 'inactive' | 'unseen';
let layers: Record<LayerKey, boolean> = { enemy: true, item: true, supply: true, key: true, door: true, exit: true, other: false, inactive: false, unseen: true };
let docKey = '';
let vbSaved: number[] | null = null;
const svgNS = 'http://www.w3.org/2000/svg';
const KINDS: LayerKey[] = ['enemy', 'item', 'supply', 'key', 'door', 'exit', 'other', 'inactive', 'unseen'];
const KEYCOLOR = { blue: '#4a7bd6', yellow: '#e8c547', red: '#d64545' } as const;
const KEY_DOOR = new Set([26, 27, 28, 32, 33, 34, 99, 133, 134, 135, 136, 137]);
const KEY_OF: Record<number, keyof typeof KEYCOLOR> = { 26: 'blue', 32: 'blue', 99: 'blue', 133: 'blue', 27: 'yellow', 34: 'yellow', 136: 'yellow', 137: 'yellow', 28: 'red', 33: 'red', 134: 'red', 135: 'red' };
const EXIT = new Set([11, 51, 52, 124]);

export function renderDoomMap(root: HTMLElement, doc: SaveDocument, x: DoomMapExtra, opts: { openEditor(): void; status(msg: string): void }): void {
  root.textContent = '';
  const key = `${doc.fileName}:${doc.fileSize}`;
  if (key !== docKey) { docKey = key; vbSaved = null; }
  const redraw = () => renderDoomMap(root, doc, x, opts);
  const m = x.map;
  const S = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]) => {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    e.append(...kids);
    return e;
  };
  // ---- границы: вершины карты или объекты
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const grow = (px: number, py: number) => { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); };
  if (m) for (let i = 0; i < m.vertices.length; i += 2) grow(m.vertices[i]!, m.vertices[i + 1]!);
  else for (const o of x.objects) grow(o.x, o.y);
  if (!Number.isFinite(x0)) { x0 = y0 = -512; x1 = y1 = 512; }
  const pad = 64;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const W = x1 - x0, H = y1 - y0, full = [x0, -y1, W, H];
  let vb = vbSaved ?? full.slice();
  const svg = S('svg', { class: 'soc-level d3-level dm-level', role: 'img', 'aria-label': x.title });
  const applyView = () => {
    vb[2] = Math.min(W, Math.max(W / 60, vb[2]!)); vb[3] = (vb[2]! * H) / W;
    vb[0] = Math.min(x0 + W - vb[2]! * 0.5, Math.max(x0 - vb[2]! * 0.5, vb[0]!));
    vb[1] = Math.min(-y1 + H - vb[3]! * 0.5, Math.max(-y1 - vb[3]! * 0.5, vb[1]!));
    if (vb[2] >= W) vb = full.slice();
    vbSaved = vb;
    svg.setAttribute('viewBox', vb.join(' '));
    svg.style.setProperty('--m', String(vb[2]! / W));
  };
  applyView();

  // ---- линии карты: путь на класс (так быстрее, чем элемент на линию)
  if (m) {
    const paths = new Map<string, string[]>();
    const add = (cls: string, d: string) => { let a = paths.get(cls); if (!a) paths.set(cls, (a = [])); a.push(d); };
    const nl = m.lines.length / 7;
    for (let i = 0; i < nl; i++) {
      const L = i * 7, v1 = m.lines[L]!, v2 = m.lines[L + 1]!, flags = m.lines[L + 2]!, sp = m.lines[L + 3]!, f = m.lines[L + 5]!, b = m.lines[L + 6]!;
      const seen = x.seen.has(i);
      if (!seen && !layers.unseen) continue;
      const d = `M${m.vertices[v1 * 2]} ${-m.vertices[v1 * 2 + 1]!}L${m.vertices[v2 * 2]} ${-m.vertices[v2 * 2 + 1]!}`;
      let cls: string;
      if (KEY_DOOR.has(sp)) cls = `dm-key-${KEY_OF[sp]}`;
      else if (EXIT.has(sp)) cls = 'dm-exit';
      else if (b < 0 || flags & 0x20) cls = 'dm-wall';
      else {
        const fd = m.sectors[f * 5] !== m.sectors[b * 5], cd = m.sectors[f * 5 + 1] !== m.sectors[b * 5 + 1];
        cls = fd ? 'dm-step' : cd ? 'dm-ceil' : 'dm-flat';
        if (cls === 'dm-flat' && !seen) continue;
      }
      add(`${cls}${seen ? '' : ' dm-unseen'}`, d);
    }
    for (const [cls, ds] of paths) svg.append(S('path', { d: ds.join(''), class: `dm-line ${cls}` }));
  }

  // ---- объекты
  const unit = Math.max(W, H) / 260;
  const infoBox = h('div.soc-pick.hint', {}, t('soc.pickHint'));
  const ed = doc.edit;
  const describe = (o: DoomMapObject) => {
    const fields = ed?.fields() ?? [];
    infoBox.replaceChildren(
      h('b', {}, o.label), h('span.muted', {}, ` · ${t(`hpl.kind.${o.kind}`)}`),
      o.health !== undefined ? h('div', {}, `${t('vtm.health')}: ${o.health}`) : '',
      o.kind === 'enemy' && !o.active ? h('div', {}, t('dmm.dead')) : '',
      o.locked !== undefined ? h('div', {}, o.locked ? t('hpl.locked') : t('hpl.unlocked')) : '',
      ...(o.edits ?? []).map((e) => {
        const f = fields.find((q) => q.key === e.key);
        if (!f || !ed) return '';
        return h('label.check-inline', {}, h('input', { type: 'checkbox', checked: Number(f.value) === 1, onchange: (ev: Event) => {
          ed.set(e.key, (ev.target as HTMLInputElement).checked ? 1 : 0);
          opts.status(t('hpl.editQueued'));
        } }), e.label);
      }),
      x.teleport && o.stand && ed ? h('div', {}, h('button.linklike', { type: 'button', onclick: () => {
        try { x.teleport!.forEach((k, i) => ed.set(k, Math.round(o.stand![i]!))); opts.status(t('hpl.teleportQueued')); } catch (err) { opts.status(String((err as Error).message ?? err)); }
      } }, t('hpl.teleport'))) : '',
      o.edits?.length || (x.teleport && o.stand) ? h('div', {}, h('button.linklike', { type: 'button', onclick: () => opts.openEditor() }, t('hpl.toEditor'))) : '',
      h('div.mono.small.muted', {}, `${Math.round(o.x)}, ${Math.round(o.y)}${o.angle !== undefined ? ` · ${Math.round(o.angle)}°` : ''}`));
  };
  const mark = (o: DoomMapObject, el: SVGElement) => {
    const g = S('g', { class: `mk${o.active ? '' : ' hpl-inactive'}`, style: `transform:translate(${o.x}px,${-o.y}px) scale(var(--m,1))` }, el);
    g.addEventListener('click', () => describe(o));
    svg.append(g);
  };
  const counts: Partial<Record<DoomObjKind, number>> = {};
  for (const o of x.objects) {
    if (o.kind === 'player') continue;
    if (o.active) counts[o.kind] = (counts[o.kind] ?? 0) + 1;
    if (!layers[o.kind as LayerKey] || (!o.active && !layers.inactive && o.kind !== 'door')) continue;
    const r = unit * (o.kind === 'enemy' ? 1.3 : 1);
    let el: SVGElement;
    if (o.kind === 'enemy') el = S('circle', { cx: 0, cy: 0, r, class: o.active ? 'd3-monster' : 'd3-dead' });
    else if (o.kind === 'door') el = S('rect', { x: -r, y: -r, width: r * 2, height: r * 2, class: 'dm-doormk', style: `fill:${KEYCOLOR[o.key ?? 'red']}${o.locked ? '' : ';opacity:.45'}` });
    else if (o.kind === 'exit') el = S('path', { d: `M0 ${-r * 1.6}L${r * 1.6} 0L0 ${r * 1.6}L${-r * 1.6} 0Z`, class: 'vtm-change' });
    else if (o.kind === 'other') el = S('circle', { cx: 0, cy: 0, r: r * 0.6, class: 'hpl-other' });
    else el = S('path', { d: `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`, class: `hpl-${o.kind}`, ...(o.kind === 'key' ? { style: `fill:${keyColorOf(o.label)}` } : {}) });
    el.append(S('title', {}, o.label));
    mark(o, el);
  }
  const me = x.objects.find((o) => o.kind === 'player');
  if (me) {
    const r = unit * 2, a = ((me.angle ?? 90) * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a);
    mark(me, S('g', {}, S('circle', { cx: 0, cy: 0, r, class: 'actor' }), S('path', { d: `M${dx * r * 0.6} ${dy * r * 0.6}L${dx * r * 2.6} ${dy * r * 2.6}`, class: 'd3-look' }), S('title', {}, t('soc.you'))));
  }

  // ---- масштаб и сдвиг (как у карт VTMB и HPL)
  const toUser = (cx: number, cy: number) => {
    const rc = svg.getBoundingClientRect(), k = Math.max(vb[2]! / rc.width, vb[3]! / rc.height);
    const ox = (rc.width - vb[2]! / k) / 2, oy = (rc.height - vb[3]! / k) / 2;
    return { x: vb[0]! + (cx - rc.left - ox) * k, y: vb[1]! + (cy - rc.top - oy) * k, k };
  };
  const zoomAt = (f: number, cx?: number, cy?: number) => {
    const rc = svg.getBoundingClientRect(), p = toUser(cx ?? rc.left + rc.width / 2, cy ?? rc.top + rc.height / 2);
    const nw = Math.min(W, Math.max(W / 60, vb[2]! / f)), s2 = nw / vb[2]!;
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
    me ? tool('◎', t('map.toPlayer'), () => { const nw = Math.min(vb[2]!, W / 6); vb = [me.x - nw / 2, -me.y - (nw * H) / W / 2, nw, (nw * H) / W]; applyView(); }) : null));
  const layerBox = (k: LayerKey) => h('label.check-inline', {}, h('input', { type: 'checkbox', checked: layers[k], onchange: (e: Event) => { layers = { ...layers, [k]: (e.target as HTMLInputElement).checked }; redraw(); } }),
    h('i', { class: `soc-key hpl-key-${k}${k === 'unseen' ? ' dm-key-unseen' : ''}` }), t(k === 'unseen' ? 'dmm.unseen' : `hpl.layer.${k}`));
  const countText = (['enemy', 'item', 'supply', 'key', 'door'] as DoomObjKind[]).filter((k) => counts[k]).map((k) => `${t(`hpl.kind.${k}`)}: ${counts[k]}`).join(' · ');
  const nl = m ? m.lines.length / 7 : 0;
  root.append(h('div.block.soc-level-wrap', {},
    h('div.title-row', {}, h('h2.display.h2', {}, x.title), h('span.muted', {}, [x.kit, m ? m.map : ''].filter(Boolean).join(' · ')), h('span.muted', {}, countText)),
    m ? h('p.muted.small', {}, t('dmm.seenCount', { n: x.seen.size, all: nl })) : null,
    h('div.soc-layers', {}, ...KINDS.map(layerBox)),
    box, infoBox,
    h('p.hint', {}, x.note ?? t('dmm.hint'))));
}

function keyColorOf(label: string): string {
  const l = label.toLowerCase();
  return /син|blue/.test(l) ? KEYCOLOR.blue : /жёлт|yellow/.test(l) ? KEYCOLOR.yellow : KEYCOLOR.red;
}
