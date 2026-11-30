// Вкладка «Хроника»: несколько сейвов одной игры по времени в игре — графики, ключевые изменения, сравнение двух сейвов.
import { catalogGet, formatOp, hasMessage, tr, type DiffOp, type GameCatalog, type WorldMap } from '@gsrjs/core';
import { reputationTitle } from '@gsrjs/fallout3';
import { barList, lineChart } from '../charts';
import type { ChronEntry } from '../chronicle-state';
import { h, num } from '../dom';
import { t } from '../i18n';

export interface ChronicleContext {
  entries: readonly ChronEntry[];
  /** Имя открытого сейва (подсветить строку). */
  current: string | null;
  /** Подпись метрики по ключу ('level' — уровень). */
  label(key: string): string;
  progress: { done: number; total: number } | null;
  pickFolder(): void;
  pickFiles(): void;
  open(e: ChronEntry): void;
  compare(a: ChronEntry, b: ChronEntry): Promise<DiffOp[]>;
  catalog: GameCatalog | null;
  map: WorldMap | null;
}

type Ev = { kind: 'level' | 'place' | 'quest' | 'rep'; text: string; sub?: string };

/** Журнал прохождения: что изменилось от сейва к сейву — уровни, открытые места, выполненные задания, звания у фракций. */
function storyOf(E: readonly ChronEntry[], c: ChronicleContext): { e: ChronEntry; ev: Ev[] }[] {
  const names = new Map((c.map?.markers ?? []).map((m) => [m.id, m.name]));
  const nameOf = (e: ChronEntry, id: number) => (c.catalog ? catalogGet(c.catalog, e.loadOrder, id)?.name : undefined);
  const out: { e: ChronEntry; ev: Ev[] }[] = [];
  E.forEach((e, i) => {
    const p = E[i - 1], ev: Ev[] = [];
    if (p && (e.level ?? 0) > (p.level ?? 0)) ev.push({ kind: 'level', text: t('chr.ev.level', { n: e.level ?? 0 }) });
    const was = new Set(p?.questsDone ?? []);
    for (const id of e.questsDone) if (!was.has(id)) { const n = nameOf(e, id); if (n) ev.push({ kind: 'quest', text: n }); }
    const seen = new Set(p?.visited ?? []);
    for (const id of e.visited) if (!seen.has(id) && names.has(id)) ev.push({ kind: 'place', text: names.get(id)! });
    if (c.catalog) for (const r of e.reputations) {
      const max = catalogGet(c.catalog, e.loadOrder, r.id)?.max, n = nameOf(e, r.id);
      if (!max || !n) continue;
      const q = p?.reputations.find((x) => x.id === r.id);
      const now = reputationTitle(r.fame, r.infamy, max), before = q ? reputationTitle(q.fame, q.infamy, max) : 'neutral';
      if (now !== before) ev.push({ kind: 'rep', text: n, sub: `${t(`rep.${before}`)} → ${t(`rep.${now}`)}` });
    }
    if (ev.length) out.push({ e, ev });
  });
  return out;
}

const EV_MARK: Record<Ev['kind'], string> = { level: '★', place: '◆', quest: '✓', rep: '⚑' };

const PREFERRED = ['level', 'Locations Discovered', 'Total Things Killed', 'Quests Completed', 'Health From Stimpaks', 'Locks Picked'];
let chosen: string[] | null = null;

const val = (e: ChronEntry, k: string) => (k === 'level' ? e.level ?? 0 : e.values[k] ?? 0);
const hm = (hours: number) => t('chr.hm', { h: Math.floor(hours), m: String(Math.floor((hours % 1) * 60)).padStart(2, '0') });

export function renderChronicle(root: HTMLElement, c: ChronicleContext): void {
  root.textContent = '';
  const E = c.entries;
  const head = h('div.title-row', {},
    h('h1.display', {}, t('chr.title')),
    E.length ? h('span.muted', {}, t('chr.summary', { n: E.length, a: hm(E[0]!.hours), b: hm(E.at(-1)!.hours) })) : null,
    h('span.spacer'),
    h('button.primary', { type: 'button', onclick: c.pickFolder, disabled: !!c.progress }, t('chr.pickFolder')),
    h('button', { type: 'button', onclick: c.pickFiles, disabled: !!c.progress }, t('chr.pickFiles')));
  root.append(head);
  if (c.progress) {
    const p = c.progress;
    root.append(h('div.progress.block', { role: 'progressbar', 'aria-valuenow': p.done, 'aria-valuemax': p.total },
      h('span', {}, t('chr.reading', { done: p.done, total: p.total })), h('div.bar', {}, h('i', { style: `width:${p.total ? (100 * p.done) / p.total : 0}%` }))));
  }
  if (E.length < 2) { root.append(h('div.block', {}, h('p', {}, t('chr.empty')), h('p.hint', {}, t('chr.emptyHint')))); return; }

  // ---------- графики ----------
  const keys = ['level', ...Object.keys(E.at(-1)!.values).filter((k) => val(E.at(-1)!, k) !== val(E[0]!, k))];
  chosen = (chosen ?? PREFERRED.filter((k) => keys.includes(k)).slice(0, 4)).filter((k) => keys.includes(k));
  if (!chosen.length) chosen = keys.slice(0, 4);
  const cur = E.findIndex((e) => e.name === c.current);
  const charts = h('div.chart-grid');
  const drawCharts = () => {
    charts.replaceChildren(...chosen!.map((k, i) => {
      const first = val(E[0]!, k), last = val(E.at(-1)!, k), shown = cur >= 0 ? val(E[cur]!, k) : last;
      return h('div.block.chart-card', {},
        h('div.chart-head', {}, h('h3', {}, c.label(k)),
          h('span.chart-now', {}, num(shown)),
          last !== first ? h('span.chart-delta', {}, t('chr.since', { v: `${last > first ? '+' : ''}${num(last - first)}` })) : null),
        lineChart(E.map((e) => ({ x: e.hours, y: val(e, k), label: `${e.place}` })), { label: c.label(k), color: i % 2 ? 'var(--accent2)' : 'var(--accent)', fmtX: (v) => t('chr.hTick', { h: +v.toFixed(1) }), highlight: cur >= 0 ? cur : null }));
    }));
  };
  const chips = h('div.chips', { role: 'group', 'aria-label': t('chr.metrics') }, ...keys.map((k) => {
    const b = h('button.chip', { type: 'button', 'aria-pressed': String(chosen!.includes(k)) }, c.label(k));
    b.onclick = () => {
      chosen = chosen!.includes(k) ? chosen!.filter((x) => x !== k) : [...chosen!, k].slice(-6);
      b.setAttribute('aria-pressed', String(chosen.includes(k)));
      chips.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String(chosen!.includes(keys[i]!))));
      drawCharts();
    };
    return b;
  }));
  drawCharts();
  root.append(h('div.block', {}, h('h3', {}, t('chr.metrics')), chips), charts);

  // ---------- журнал прохождения ----------
  const story = storyOf(E, c);
  if (story.length) {
    const counts = { quest: 0, place: 0, level: 0, rep: 0 };
    for (const s of story) for (const x of s.ev) counts[x.kind]++;
    root.append(h('section.block', {},
      h('div.title-row', {}, h('h2.display.h2', {}, t('chr.story')),
        h('span.muted', {}, t('chr.storySummary', { q: counts.quest, p: counts.place, l: counts.level, r: counts.rep }))),
      !c.catalog ? h('p.hint', {}, t('chr.storyNoCatalog')) : null,
      h('ol.plain.timeline', {}, ...story.map(({ e, ev }) => h('li', { class: e.name === c.current ? 'cur' : '' },
        h('div.tl-head', {}, h('span.mono', {}, hm(e.hours)), h('span.muted', {}, ` · ${e.place || '—'}`)),
        h('ul.plain.tl-events', {}, ...['level', 'quest', 'rep', 'place'].flatMap((k) => ev.filter((x) => x.kind === k)).map((x) =>
          h('li', { class: `ev ev-${x.kind}` }, h('span.ev-mark', { 'aria-hidden': 'true' }, EV_MARK[x.kind]), h('span', {}, x.kind === 'quest' ? t('chr.ev.quest', { name: x.text }) : x.text), x.sub ? h('span.muted.small', {}, ` · ${x.sub}`) : null))))))));
  }

  // ---------- таблица ----------
  const deltaKeys = chosen.filter((k) => k !== 'level');
  const rows = E.map((e, i) => {
    const p = E[i - 1];
    const d = p ? deltaKeys.map((k) => [k, val(e, k) - val(p, k)] as const).filter(([, v]) => v) : [];
    const lvl = p && (e.level ?? 0) > (p.level ?? 0) ? t('chr.levelUp', { n: e.level ?? 0 }) : '';
    const changes = [lvl, ...d.map(([k, v]) => `${v > 0 ? '+' : ''}${num(v)} ${c.label(k).toLowerCase()}`)].filter(Boolean).join(', ');
    return h('tr', { class: e.name === c.current ? 'cur' : '' },
      h('td.mono.muted', {}, String(i + 1)),
      h('td.mono', {}, hm(e.hours)),
      h('td', {}, e.place || '—'),
      h('td', {}, e.level !== undefined ? String(e.level) : '—'),
      h('td.accent2', {}, changes || '—'),
      h('td', {}, h('button.linklike', { type: 'button', onclick: () => c.open(e), title: e.name }, t('chr.open'))));
  });
  root.append(h('div.block.table-block', {},
    h('h3', {}, t('chr.saves')),
    h('div.scrollbox', {}, h('table.grid', {},
      h('thead', {}, h('tr', {}, ...['#', t('chr.col.time'), t('chr.col.place'), t('chr.col.level'), t('chr.col.changes'), ''].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, ...rows)))));

  // ---------- сравнение ----------
  const sel = (def: number) => {
    const s = h('select', { 'aria-label': t('chr.pick') }, ...E.map((e, i) => h('option', { value: String(i) }, `${hm(e.hours)} · ${e.place} · ${e.name}`)));
    s.value = String(def);
    return s;
  };
  const a = sel(Math.max(0, E.length - 2)), b = sel(E.length - 1), out = h('div');
  const run = async () => {
    out.textContent = t('chr.comparing');
    try {
      const ops = await c.compare(E[Number(a.value)]!, E[Number(b.value)]!);
      out.replaceChildren(diffView(ops, c.label));
    } catch (err) { out.textContent = t('status.error', { error: (err as Error).message }); }
  };
  root.append(h('div.block', {},
    h('h3', {}, t('chr.compare')),
    h('div.row.wrap', {}, a, h('span.muted', {}, '→'), b, h('button', { type: 'button', onclick: () => void run() }, t('chr.compareRun'))),
    out));
}

function diffView(ops: readonly DiffOp[], label: (k: string) => string): HTMLElement {
  if (!ops.length) return h('p.hint', {}, t('chr.same'));
  const stats = ops.filter((o) => o.op === 'set' && o.id.startsWith('stat:')) as Extract<DiffOp, { op: 'set' }>[];
  const head = ops.filter((o) => o.op === 'set' && o.id === 'header') as Extract<DiffOp, { op: 'set' }>[];
  const rest = ops.filter((o) => !o.id.startsWith('stat:') && o.id !== 'header');
  const byType = new Map<string, { add: number; remove: number; change: number }>();
  for (const o of rest) {
    const x = byType.get(o.type) ?? { add: 0, remove: 0, change: 0 };
    if (o.op === 'add') x.add++; else if (o.op === 'remove') x.remove++; else x.change++;
    byType.set(o.type, x);
  }
  const top = [...byType].sort((p, q) => (q[1].add + q[1].remove + q[1].change) - (p[1].add + p[1].remove + p[1].change)).slice(0, 10);
  return h('div.diff', {},
    head.length ? h('ul.plain.mono', {}, ...head.map((o) => h('li', {}, `${o.prop}: ${String(o.from)} → ${String(o.to)}`))) : null,
    stats.length ? h('div', {}, h('h4', {}, t('chr.statsChanged', { n: stats.length })),
      barList(stats.map((o) => ({ label: `${label(o.id.slice(5))}: ${num(Number(o.from))} → ${num(Number(o.to))}`, value: Math.abs(Number(o.to) - Number(o.from)) })), 'accent2')) : null,
    top.length ? h('div', {}, h('h4', {}, t('chr.objects')), h('table.grid', {},
      h('thead', {}, h('tr', {}, ...[t('chr.col.type'), t('chr.col.added'), t('chr.col.removed'), t('chr.col.changed')].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, ...top.map(([ty, x]) => h('tr', {}, h('td', {}, ty, hasMessage(`rec.${ty}`) ? h('span.muted', {}, ` · ${tr(`rec.${ty}`)}`) : null), h('td.num', {}, String(x.add)), h('td.num', {}, String(x.remove)), h('td.num', {}, String(x.change))))))) : null,
    h('details', {}, h('summary', {}, t('chr.raw', { n: ops.length })), h('ul.ops', {}, ...ops.slice(0, 400).map((o) => h('li', {}, formatOp(o))))));
}
