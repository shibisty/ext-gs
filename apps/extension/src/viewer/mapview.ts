// Карта мира: рельеф (сначала картинка, затем векторный — не мылится при увеличении), следы построек (вектор),
// слой SVG с маркерами, дверями, маршрутом и игроком. Колесо — масштаб к курсору, перетаскивание — сдвиг.
// Значки держат постоянный размер на экране: при смене масштаба слой перерисовывается.
import { footprint, vectorRelief, type MapMarker, type MapPlan, type VectorRelief, type WorldMap } from '@gsrjs/core';
import { h, s } from './dom';
import { reliefUrl } from './gamedata';
import { t } from './i18n';

export interface MapPoint { x: number; y: number; label: string }
export interface MapLayers { route: boolean; targets: boolean; undiscovered: boolean; labels: boolean; grid: boolean }
export interface MapViewOptions {
  map: WorldMap;
  discovered: ReadonlySet<number>;
  /** Известные, но не открытые места (видны на карте Pip-Boy). */
  known?: ReadonlySet<number>;
  player: (MapPoint & { interior: boolean }) | null;
  route: readonly MapPoint[];
  /** Текущие цели заданий. */
  targets?: readonly (MapPoint & { quest: string })[];
  layers: MapLayers;
  /** Маленькая карта на обзоре: без управления, по центру — игрок. */
  mini?: { zoom: number; onOpen: () => void };
  onSelect?: (m: MapMarker | null) => void;
  /** Щелчок по двери плана (переход в другое место). */
  onDoor?: (d: MapPlan['doors'][number]) => void;
  /** Этаж: объекты вне диапазона высот — бледно. */
  z?: [number, number] | null;
}

export interface MapView {
  el: HTMLElement;
  setLayers(l: MapLayers): void;
  focus(x: number, y: number, zoom?: number): void;
  select(id: number | null): void;
  setZ(z: [number, number] | null): void;
}

// векторный рельеф считается один раз на карту, по частям (между слоями — кадр интерфейса)
const vreliefs = new WeakMap<WorldMap['relief'], Promise<VectorRelief>>();
const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));
function vreliefOf(r: WorldMap['relief']): Promise<VectorRelief> {
  let p = vreliefs.get(r);
  if (!p) { p = vectorRelief(r.heights, r.cols, r.rows, undefined, 18, pause); vreliefs.set(r, p); }
  return p;
}
const flatRelief = (r: WorldMap['relief']) => !r.heights.length || r.max - r.min < 1;
const PLAN_CLASS = ['plan-build', 'plan-door', 'plan-furn', 'plan-cont', 'plan-acti'];

/** Расстояние между соседними сейвами, после которого отрезок считается быстрым перемещением (≈ 7 ячеек). */
const JUMP = 30000;

const SHAPES: Record<string, (x: number, y: number, r: number, a: Record<string, string | number>) => SVGElement> = {
  circle: (x, y, r, a) => s('circle', { cx: x, cy: y, r, ...a }),
  triangle: (x, y, r, a) => s('path', { d: `M${x} ${y - r * 1.15}L${x + r * 1.1} ${y + r * 0.85}L${x - r * 1.1} ${y + r * 0.85}Z`, ...a }),
  square: (x, y, r, a) => s('rect', { x: x - r * 0.88, y: y - r * 0.88, width: r * 1.76, height: r * 1.76, ...a }),
  diamond: (x, y, r, a) => s('path', { d: `M${x} ${y - r * 1.15}L${x + r * 1.15} ${y}L${x} ${y + r * 1.15}L${x - r * 1.15} ${y}Z`, ...a }),
  ring: (x, y, r, a) => { const g = s('g'); g.append(s('circle', { cx: x, cy: y, r: r * 1.15, ...a }), s('circle', { cx: x, cy: y, r: r * 0.45, fill: 'var(--map-ink)', stroke: 'none' })); return g; },
  cross: (x, y, r, a) => s('path', { d: `M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`, ...a, fill: 'none', 'stroke-width': Number(a['stroke-width'] ?? 1) * 1.6, stroke: a.fill === 'none' ? a.stroke! : a.fill! }),
};

/** Значок группы маркеров для легенды. */
export function markerIcon(shape: string, discovered: boolean | 'known'): SVGSVGElement {
  const svg = s('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true' });
  svg.append((SHAPES[shape] ?? SHAPES.circle!)(8, 8, 5, discovered === 'known' ? { fill: 'var(--map-ink)', stroke: 'var(--accent)', 'stroke-width': 1.4 } : discovered ? { fill: 'var(--accent)', stroke: 'var(--map-ink)', 'stroke-width': 1.2 } : { fill: 'none', stroke: 'var(--map-dim)', 'stroke-width': 1.2 }));
  return svg;
}

export function createMapView(o: MapViewOptions): MapView {
  const { map } = o;
  const { cols, rows, perCell: S } = map.relief, { x0, y1 } = map.cells;
  const px = (x: number) => (x / 4096 - x0) * S, py = (y: number) => (y1 + 1 - y / 4096) * S;
  const groups = new Map(map.groups.map((g) => [g.id, g]));
  let layers = o.layers, selected: number | null = null;

  const flat = flatRelief(map.relief);
  const img = h('img', { class: 'map-relief', alt: '', draggable: 'false' });
  const vsvg = s('svg', { class: 'map-vrelief', viewBox: `0 0 ${cols} ${rows}`, 'aria-hidden': 'true' });
  if (!flat) {
    void reliefUrl(map).then((u) => { if (!vsvg.childNodes.length) img.src = u; });
    // мини-карта на обзоре — картинкой; основная — вектором, когда посчитается
    if (!o.mini) void vreliefOf(map.relief).then((v) => {
      const g = s('g');
      g.append(s('rect', { x: 0, y: 0, width: cols, height: rows, fill: v.base }));
      for (const b of v.bands) g.append(s('path', { d: b.d, fill: b.fill, 'fill-rule': 'evenodd' }));
      for (const b of v.shade) g.append(s('path', { d: b.d, fill: b.fill, 'fill-opacity': b.opacity, 'fill-rule': 'evenodd' }));
      for (const b of v.lines) g.append(s('path', { d: b.d, class: b.major ? 'contour major' : 'contour' }));
      vsvg.append(g);
      img.style.visibility = 'hidden';
    });
  }
  // следы построек: вектор, один раз; этаж меняет только классы
  const planSvg = s('svg', { class: 'map-plan', viewBox: `0 0 ${cols} ${rows}`, 'aria-hidden': 'true' });
  let zr = o.z ?? null;
  const drawPlan = () => {
    planSvg.replaceChildren();
    const P = map.plan, B = map.planBases;
    if (!P || !B) return;
    const by: string[][] = PLAN_CLASS.map(() => []), dim: string[] = [];
    const n = P.items.length / 6;
    // сначала нижние, сверху — верхние
    const order = [...Array(n).keys()].sort((a, b) => P.items[a * 6 + 2]! - P.items[b * 6 + 2]!);
    for (const i of order) {
      const c = footprint(B, P.items, i), kind = B[P.items[i * 6 + 5]! * 5]!;
      const d = `M${px(c[0]!).toFixed(2)} ${py(c[1]!).toFixed(2)}L${px(c[2]!).toFixed(2)} ${py(c[3]!).toFixed(2)}L${px(c[4]!).toFixed(2)} ${py(c[5]!).toFixed(2)}L${px(c[6]!).toFixed(2)} ${py(c[7]!).toFixed(2)}Z`;
      const z = P.items[i * 6 + 2]!;
      if (zr && (z < zr[0] || z > zr[1])) dim.push(d); else by[kind]!.push(d);
    }
    if (dim.length) planSvg.append(s('path', { d: dim.join(''), class: 'plan-dim' }));
    by.forEach((ds, k) => { if (ds.length) planSvg.append(s('path', { d: ds.join(''), class: PLAN_CLASS[k]! })); });
  };
  drawPlan();
  const svg = s('svg', { class: 'map-overlay', viewBox: `0 0 ${cols} ${rows}`, role: 'img', 'aria-label': t('map.aria', { title: map.title }) });
  const stage = h('div.map-stage', { class: flat ? 'flat' : '' }, img, vsvg, planSvg, svg);
  const el = h('div.map-view', { class: o.mini ? 'mini' : '' }, stage);

  // ---------- вид ----------
  let k = 1, tx = 0, ty = 0, base = 1;
  // на основной карте постройки видны при увеличении (в обзоре — только рельеф и значки)
  const apply = () => { stage.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`; stage.style.setProperty('--k', String(k)); /* CSS-масштаб non-scaling-stroke не учитывает — компенсируем */ if (!map.location) planSvg.style.opacity = String(Math.max(0, Math.min(1, (k - 2) / 2))); };
  /** Карта не уезжает за края; если она меньше окна — по центру. */
  const clamp = () => {
    const w = el.clientWidth, hgt = el.clientHeight, size = base * k;
    tx = size <= w ? (w - size) / 2 : Math.min(0, Math.max(w - size, tx));
    ty = size <= hgt ? (hgt - size) / 2 : Math.min(0, Math.max(hgt - size, ty));
  };
  let pending = false;
  const redraw = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; draw(); }); };
  const layout = () => {
    base = Math.min(el.clientWidth, el.clientHeight) || 600;
    stage.style.width = stage.style.height = `${base}px`;
    clamp(); apply(); redraw();
  };
  const focus = (x: number, y: number, zoom = k) => {
    k = zoom;
    const fx = (px(x) / cols) * base * k, fy = (py(y) / rows) * base * k;
    tx = el.clientWidth / 2 - fx; ty = el.clientHeight / 2 - fy;
    clamp(); apply(); redraw();
  };

  if (!o.mini) {
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      // css zoom на больших экранах: координаты мыши — в пикселях окна, размеры — в пикселях элемента
      const r = el.getBoundingClientRect(), z = r.width / (el.clientWidth || r.width), mx = (e.clientX - r.left) / z, my = (e.clientY - r.top) / z;
      const nk = Math.min(16, Math.max(1, k * (e.deltaY < 0 ? 1.25 : 0.8)));
      tx = mx - ((mx - tx) * nk) / k; ty = my - ((my - ty) * nk) / k; k = nk;
      clamp(); apply(); redraw();
    }, { passive: false });
    let drag: { x: number; y: number; tx: number; ty: number; moved: boolean } | null = null;
    el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const z = el.getBoundingClientRect().width / (el.clientWidth || 1) || 1, dx = (e.clientX - drag.x) / z, dy = (e.clientY - drag.y) / z;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      tx = drag.tx + dx; ty = drag.ty + dy; clamp(); apply();
    });
    const end = (e: PointerEvent) => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null; el.classList.remove('dragging');
      if (moved) return;
      // при захвате указателя target — сама карта; значок ищется по точке под курсором
      const hit = document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element);
      const door = hit.closest?.('[data-door]')?.getAttribute('data-door');
      if (door !== null && door !== undefined && map.plan) { o.onDoor?.(map.plan.doors[Number(door)]!); return; }
      const id = hit.closest?.('[data-marker]')?.getAttribute('data-marker');
      selected = id ? Number(id) : null;
      o.onSelect?.(selected === null ? null : map.markers.find((m) => m.id === selected) ?? null);
      redraw();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => { drag = null; el.classList.remove('dragging'); });
    const btn = (label: string, title: string, fn: () => void) => h('button', { type: 'button', title, 'aria-label': title, onclick: (e: Event) => { e.stopPropagation(); fn(); } }, label);
    el.append(h('div.map-tools', { onpointerdown: (e: Event) => e.stopPropagation() },
      btn('+', t('map.zoomIn'), () => focusScreenCenter(1.5)),
      btn('−', t('map.zoomOut'), () => focusScreenCenter(1 / 1.5)),
      btn('⤢', t('map.fit'), () => { k = 1; tx = 0; ty = 0; clamp(); apply(); redraw(); }),
      o.player ? btn('◎', t('map.toPlayer'), () => focus(o.player!.x, o.player!.y, Math.max(k, 4))) : null));
  } else {
    el.tabIndex = 0;
    el.setAttribute('role', 'link');
    el.setAttribute('aria-label', t('map.openFull'));
    el.addEventListener('click', o.mini.onOpen);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') o.mini!.onOpen(); });
  }
  function focusScreenCenter(f: number) {
    const mx = el.clientWidth / 2, my = el.clientHeight / 2, nk = Math.min(16, Math.max(1, k * f));
    tx = mx - ((mx - tx) * nk) / k; ty = my - ((my - ty) * nk) / k; k = nk; clamp(); apply(); redraw();
  }

  // ---------- слой ----------
  function draw() {
    const u = cols / (base * k); // единиц карты на экранный пиксель
    svg.replaceChildren();
    if (layers.grid) {
      const g = s('g', { class: 'map-grid', 'stroke-width': u });
      for (let c = 0; c <= cols; c += S * 5) g.append(s('line', { x1: c, x2: c, y1: 0, y2: rows }));
      for (let r = 0; r <= rows; r += S * 5) g.append(s('line', { y1: r, y2: r, x1: 0, x2: cols }));
      svg.append(g);
    }
    if (layers.route && o.route.length > 1) {
      // соседние сейвы дальше JUMP единиц — скорее всего быстрое перемещение: рисуется тонко и бледно
      let walk = '', jump = '';
      o.route.forEach((p, i) => {
        if (!i) return;
        const q = o.route[i - 1]!, seg = `M${px(q.x).toFixed(1)} ${py(q.y).toFixed(1)}L${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`;
        if (Math.hypot(p.x - q.x, p.y - q.y) > JUMP) jump += seg; else walk += seg;
      });
      if (jump) svg.append(s('path', { d: jump, class: 'route-jump', 'stroke-width': 1.2 * u, 'stroke-dasharray': `${2 * u} ${5 * u}` }));
      if (walk) svg.append(
        s('path', { d: walk, class: 'route-shadow', 'stroke-width': 4.5 * u }),
        s('path', { d: walk, class: 'route', 'stroke-width': 2.2 * u, 'stroke-dasharray': `${6 * u} ${4 * u}` }),
      );
      for (const p of o.route.slice(0, -1)) svg.append(s('circle', { cx: px(p.x), cy: py(p.y), r: 2.8 * u, class: 'route-dot', 'stroke-width': 0.8 * u }, s('title', {}, p.label)));
    }
    const r = (o.mini ? 4 : 5.2) * u;
    // 0 — неизвестно, 1 — известно (видно на карте Pip-Boy), 2 — открыто
    const state = (id: number) => (o.discovered.has(id) ? 2 : o.known?.has(id) ? 1 : 0);
    for (const pass of [0, 1, 2]) for (const m of map.markers) {
      const st = state(m.id), d = st === 2;
      if (st !== pass || (st === 0 && !layers.undiscovered)) continue;
      const shape = groups.get(m.group)?.shape ?? 'circle';
      const attrs = d ? { fill: 'var(--accent)', stroke: 'var(--map-ink)', 'stroke-width': 1.4 * u }
        : st === 1 ? { fill: 'var(--map-ink)', stroke: 'var(--accent)', 'stroke-width': 1.6 * u }
          : { fill: 'none', stroke: 'var(--map-dim)', 'stroke-width': 1.1 * u };
      const g = s('g', { 'data-marker': m.id, class: 'marker' + (d ? ' disc' : '') + (m.id === selected ? ' sel' : '') });
      g.append(s('circle', { cx: px(m.x), cy: py(m.y), r: r * 2, fill: 'transparent', stroke: 'none' }), (SHAPES[shape] ?? SHAPES.circle!)(px(m.x), py(m.y), m.id === selected ? r * 1.4 : r, attrs), s('title', {}, m.name));
      svg.append(g);
    }
    // двери плана — переходы в другие места
    if (map.plan?.doors.length && o.onDoor) {
      map.plan.doors.forEach((d, i) => {
        if (zr && (d.z < zr[0] - 200 || d.z > zr[1] + 200)) return;
        const x = px(d.x), y = py(d.y), R = 4.5 * u;
        svg.append(s('g', { class: 'plan-exit', 'data-door': i },
          s('circle', { cx: x, cy: y, r: R * 2.2, fill: 'transparent', stroke: 'none' }),
          s('path', { d: `M${x - R} ${y - R}h${R * 2}v${R * 2}h${-R * 2}Z`, 'stroke-width': 1.3 * u }),
          s('title', {}, t('map.door'))));
      });
    }
    if (layers.targets && o.targets?.length) {
      // цель задания — ромб-«булавка» второго цвета, крупнее маркеров локаций
      for (const p of o.targets) {
        const x = px(p.x), y = py(p.y), R = (o.mini ? 5 : 7) * u;
        svg.append(s('g', { class: 'quest-target' },
          s('path', { d: `M${x} ${y - R * 2.2}L${x + R} ${y - R * 1.1}L${x} ${y}L${x - R} ${y - R * 1.1}Z`, 'stroke-width': 1.4 * u }),
          s('title', {}, `${p.quest}: ${p.label}`)));
      }
    }
    // подписи: сначала игрок и выбранная локация, затем поселения и убежища, затем остальные; наложения пропускаются
    const boxes: [number, number, number, number][] = [];
    const free = (b: [number, number, number, number]) => boxes.every((q) => b[0] > q[2] || b[2] < q[0] || b[1] > q[3] || b[3] < q[1]);
    const place = (x: number, y: number, text: string, size: number, cls: string, force = false) => {
      const w = text.length * size * 0.56, b: [number, number, number, number] = [x, y - size, x + w, y + size * 0.3];
      if (!force && !free(b)) return;
      boxes.push(b);
      svg.append(s('text', { x, y, class: cls, 'font-size': size, 'stroke-width': size * 0.27 }, text));
    };

    if (o.player) {
      const x = px(o.player.x), y = py(o.player.y);

      svg.append(
        s('circle', { cx: x, cy: y, r: 16 * u, class: 'player-halo', 'stroke-width': 1.5 * u }),
        s('circle', { cx: x, cy: y, r: 6 * u, class: 'player-dot', 'stroke-width': 2 * u }, s('title', {}, o.player.label)),
      );
      if (!o.mini) place(x + 20 * u, y - 12 * u, `${t('map.here')} · ${o.player.label}`, 14 * u, 'player-label', true);
    }
    if (!o.mini && (layers.labels || selected !== null)) {
      const prio = (m: MapMarker) => (m.id === selected ? 0 : m.group === 'settle' || m.group === 'vault' ? 1 : 2);
      const list = map.markers.filter((m) => m.id === selected || (layers.labels && o.discovered.has(m.id) && (k >= 2.2 || prio(m) < 2)));
      for (const m of list.sort((a, b) => prio(a) - prio(b))) place(px(m.x) + 8 * u, py(m.y) + 4 * u, m.name, 11.5 * u, 'map-label', m.id === selected);
    }
  }

  new ResizeObserver(() => layout()).observe(el);
  requestAnimationFrame(() => { layout(); if (o.mini && o.player) focus(o.player.x, o.player.y, o.mini.zoom); });
  return {
    el,
    setLayers(l) { layers = l; draw(); },
    focus,
    select(id) { selected = id; draw(); },
    setZ(z) { zr = z; drawPlan(); draw(); },
  };
}
