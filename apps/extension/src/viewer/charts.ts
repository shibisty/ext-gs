// Простые графики на SVG: линия по времени в игре, полосы. Цвета — из CSS-переменных темы.
import { h, num, s } from './dom';

export interface Point { x: number; y: number; label?: string }

/**
 * Линейный график: x — часы в игре, y — значение. Рисуется в настоящих пикселях контейнера (перерисовка при изменении
 * размера), поэтому подписи остаются читаемыми на любом экране, в том числе 4K с масштабированием.
 * Наведение показывает значение и место ближайшей точки.
 */
export function lineChart(points: readonly Point[], opts: { height?: number; color?: string; label: string; unitX?: string; highlight?: number | null; fmtX?: (v: number) => string }): HTMLElement {
  const el = h('div.line-chart');
  const tip = h('div.chart-tip', { hidden: true });
  const color = opts.color ?? 'var(--accent2)';
  const fmtX = opts.fmtX ?? ((v: number) => `${+v.toFixed(1)}${opts.unitX ?? ''}`);
  let lastW = 0;
  const draw = () => {
    const w = Math.max(240, Math.round(el.clientWidth)), hh = opts.height ?? 240;
    if (w === lastW) return;
    lastW = w;
    const font = 13, L = 12 + font * 0.62 * Math.max(2, num(Math.max(1, ...points.map((p) => p.y))).length + 1), R = 16, T = 14, B = font + 16;
    const maxX = Math.max(1e-6, ...points.map((p) => p.x)), maxY = Math.max(1, ...points.map((p) => p.y)) * 1.08;
    const fx = (v: number) => L + ((w - L - R) * v) / maxX, fy = (v: number) => T + (hh - T - B) * (1 - v / maxY);
    const svg = s('svg', { width: w, height: hh, viewBox: `0 0 ${w} ${hh}`, role: 'img', 'aria-label': `${opts.label}: ${num(points[0]?.y ?? 0)} → ${num(points.at(-1)?.y ?? 0)}` });
    const stepY = niceStep(maxY / Math.max(2, Math.floor((hh - T - B) / 48)));
    for (let v = 0; v <= maxY + 1e-9; v += stepY) {
      svg.append(s('line', { x1: L, x2: w - R, y1: fy(v), y2: fy(v), class: 'gridline' }), s('text', { x: L - 8, y: fy(v) + font * 0.35, 'text-anchor': 'end', class: 'tick' }, num(v)));
    }
    const stepX = niceStep(maxX / Math.max(2, Math.floor((w - L - R) / 90)));
    for (let v = 0; v <= maxX + 1e-9; v += stepX) svg.append(s('text', { x: fx(v), y: hh - 6, 'text-anchor': v === 0 ? 'start' : 'middle', class: 'tick' }, fmtX(v)));
    const cross = s('line', { y1: T, y2: hh - B, class: 'crosshair', visibility: 'hidden' });
    if (points.length) {
      const d = points.map((p, i) => `${i ? 'L' : 'M'}${fx(p.x).toFixed(1)} ${fy(p.y).toFixed(1)}`).join(' ');
      svg.append(
        s('path', { d: `${d} L${fx(points.at(-1)!.x).toFixed(1)} ${fy(0)} L${fx(points[0]!.x).toFixed(1)} ${fy(0)} Z`, fill: color, 'fill-opacity': 0.14 }),
        cross,
        s('path', { d, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
      );
      const small = points.length > 80 ? 0 : 3.2;
      points.forEach((p, i) => { if (i === opts.highlight || small) svg.append(s('circle', { cx: fx(p.x), cy: fy(p.y), r: i === opts.highlight ? 6.5 : small, fill: i === opts.highlight ? 'var(--accent)' : color, stroke: i === opts.highlight ? 'var(--bg)' : 'none', 'stroke-width': 2 })); });
      const dot = s('circle', { r: 6, fill: color, stroke: 'var(--bg)', 'stroke-width': 2, visibility: 'hidden' });
      svg.append(dot);
      svg.onpointermove = (ev) => {
        const r = svg.getBoundingClientRect(), x = ((ev.clientX - r.left) / r.width) * w; // верно и при css zoom
        let best = 0;
        points.forEach((p, i) => { if (Math.abs(fx(p.x) - x) < Math.abs(fx(points[best]!.x) - x)) best = i; });
        const p = points[best]!, px = fx(p.x), py = fy(p.y);
        cross.setAttribute('x1', String(px)); cross.setAttribute('x2', String(px)); cross.setAttribute('visibility', 'visible');
        dot.setAttribute('cx', String(px)); dot.setAttribute('cy', String(py)); dot.setAttribute('visibility', 'visible');
        tip.replaceChildren(h('b', {}, num(p.y)), h('span', {}, ` · ${fmtX(p.x)}`), p.label ? h('div.muted', {}, p.label) : '');
        tip.hidden = false;
        tip.style.left = `${Math.min(px + 12, w - tip.offsetWidth - 4)}px`;
        tip.style.top = `${Math.max(0, py - tip.offsetHeight - 10)}px`;
      };
      svg.onpointerleave = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
    }
    el.replaceChildren(svg, tip);
  };
  new ResizeObserver(() => draw()).observe(el);
  requestAnimationFrame(draw);
  return el;
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/** Полосы: подпись, значение, доля от максимума группы. */
export function barList(rows: readonly { label: string; value: number; hint?: string }[], accent: 'accent' | 'accent2' = 'accent'): HTMLElement {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('div.bars', {}, ...rows.map((r) => h('div.bar-row', { title: r.hint ?? '' },
    h('span.bar-label', {}, r.label), h('span.bar-val', {}, num(r.value)),
    h('span.bar-track', {}, h('i', { style: `width:${((100 * r.value) / max).toFixed(1)}%;background:var(--${accent})` })))));
}
