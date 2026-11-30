// Обзор: скриншот и главное о персонаже, крупные цифры, мини-карта вокруг игрока, статистика полосами, сводка.
import type { SaveDocument, SaveImage, WorldMap } from '@gsrjs/core';
import { barList } from '../charts';
import { h } from '../dom';
import { t } from '../i18n';
import { discoveredSet, playerPoint } from '../mapdata';
import { createMapView, type MapPoint } from '../mapview';

export function imageCanvas(img: SaveImage): HTMLCanvasElement {
  const c = h('canvas.shot');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(img.rgba), img.width, img.height), 0, 0);
  return c;
}

export interface OverviewContext { map: WorldMap | null; route: MapPoint[]; hasMap: boolean; openMap(): void }

export function renderOverview(root: HTMLElement, doc: SaveDocument, c: OverviewContext): void {
  root.textContent = '';
  for (const n of doc.notes) root.append(h('div.note', {}, '⚠ ', n));
  const shot = doc.screenshot ? imageCanvas(doc.screenshot) : h('div.shot-empty.hint', {}, doc.screenshotNote ?? t('ov.noShot'));
  const hl = doc.highlights ?? [];
  root.append(h('section.hero', {},
    h('figure.hero-shot', {}, shot, doc.screenshot ? h('figcaption', {}, t('ov.shotCaption', { w: doc.screenshot.width, h: doc.screenshot.height })) : null),
    h('div.hero-text', {},
      h('h1.display.hero-title', {}, doc.title),
      h('p.muted', {}, `${doc.fileName} · ${doc.format}`),
      hl.length ? h('div.kpis', {}, ...hl.map((x) => h('div.kpi', {},
        h('p.cap', {}, x.label), h('p.kpi-value', { class: x.accent === 'secondary' ? 'accent2' : '' }, x.value), x.sub ? h('p.muted.small', {}, x.sub) : null))) : null)));

  const map = c.map, player = map ? playerPoint(map, doc) : null;
  const bars = doc.stats.filter((g) => g.bars && g.items.some((i) => i.value > 0));
  const mapBlock = map && player
    ? h('div.block.mini-map-block', {},
      h('div.title-row', {}, h('h2.display.h2', {}, t('ov.where')), h('span.spacer'), h('button.linklike', { type: 'button', onclick: c.openMap }, t('ov.openMap'))),
      createMapView({ map, discovered: discoveredSet(map, doc.visited), known: discoveredSet(map, doc.known), player, route: c.route, layers: { route: true, targets: true, undiscovered: true, labels: true, grid: false }, mini: { zoom: 3.2, onOpen: c.openMap } }).el,
      h('p.hint', {}, player.interior ? t('ov.inside', { place: player.label }) : t('ov.outside', { place: player.label })))
    : c.hasMap && !map
      ? h('div.block.mini-map-block', {}, h('h2.display.h2', {}, t('ov.where')), h('p', {}, t('ov.mapHint')), h('button.primary', { type: 'button', onclick: c.openMap }, t('ov.openMap')))
      : null;
  if (mapBlock || bars.length) {
    root.append(h('section.ov-grid', {},
      mapBlock,
      ...bars.map((g, i) => h('div.block', {}, h('h2.display.h2', {}, g.title), barList(g.items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value).map((x) => ({ label: x.name, value: x.value, hint: x.hint })), i % 2 ? 'accent2' : 'accent')))));
  }

  const kv = h('table.kv', {}, ...doc.summary.map((r) => h('tr', { 'data-key': r.key }, h('td', {}, r.label), h('td', {}, r.value))));
  root.append(h('div.block', {}, h('h3', {}, t('ov.summary')), kv));
  const p = doc.progress;
  if (p) {
    root.append(h('div.block', {},
      h('h3', {}, t('ov.progress')),
      h('div.score', {}, `${Math.round(p.score * 100)}%`, h('small', {}, p.stage)),
      h('div.prog', {}, ...p.rows.flatMap((r) => [h('span', {}, r.label), h('span.muted', {}, `${r.value} / ${r.cap}`), h('div.bar', {}, h('i', { style: `width:${(r.frac * 100).toFixed(1)}%` }))])),
      p.note ? h('p.hint', {}, p.note) : null));
  }
}
