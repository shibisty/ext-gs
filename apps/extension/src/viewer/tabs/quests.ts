// Вкладка «Задания»: активные задания с текущими целями (и где они на карте), выполненные, репутация у фракций, испытания.
// Тексты целей, названия и пороги — из каталога игры (встроенного или из папки Data); из сейва — только состояния.
import { catalogGet, type CatalogEntry, type GameCatalog, type QuestState, type QuestTransition, type SaveDocument, type WorldMap, keyOf } from '@gsrjs/core';
import { GraphEditor, createText } from 'blueprintsjs/editor';
import { ru as bpRu } from 'blueprintsjs/locales';
import { getLang } from '../i18n';
import { overviewGraph, questIndex, questRegistry, stageGraph } from '../questgraph';
import { reputationLevel, reputationTitle } from '@gsrjs/fallout3';
import { h, num } from '../dom';
import { t } from '../i18n';

export interface QuestsContext { catalog: GameCatalog | null; map: WorldMap | null; flow: readonly QuestTransition[]; nameOf?(id: number): string | undefined; showOnMap(x: number, y: number): void; pickData(): void; openEditor?(): void }

let showAllChallenges = false;
let view: 'list' | 'tree' = 'list', openQuest: string | null = null, treeAll = false;
let viewer: GraphEditor | null = null;
/** Выбранные стадии (прохождение) по ключу задания. */
const picked = new Map<string, Set<number>>();

export function renderQuests(root: HTMLElement, doc: SaveDocument, c: QuestsContext): void {
  viewer?.destroy(); viewer = null;
  root.textContent = '';
  const cat = c.catalog;
  if (cat && c.flow.length) {
    const seg = (id: 'list' | 'tree') => h('button.seg', { type: 'button', class: view === id ? 'on' : '', onclick: () => { view = id; renderQuests(root, doc, c); } }, t(`qg.view.${id}`));
    root.append(h('div.title-row.q-views', {}, h('div.seg-row', {}, seg('list'), seg('tree'))));
    if (view === 'tree') { renderTree(root, doc, c, cat); return; }
  }
  if (!cat) { root.append(h('div.cta', {}, h('div', {}, h('b', {}, t('ch.ctaTitle')), h('p.small.muted', {}, t('q.needData'))), h('button.primary', { type: 'button', onclick: c.pickData }, t('ch.pickData')))); return; }
  const get = (id: number) => catalogGet(cat, doc.loadOrder, id);

  // задание видно в Pip-Boy, если у него есть название и хотя бы одна показанная цель
  const quests = (doc.quests ?? []).map((q) => ({ q, e: get(q.id) })).filter((x): x is { q: QuestState; e: CatalogEntry } => !!x.e?.name && x.q.objectives.some((o) => o.displayed));
  const active = quests.filter((x) => !x.q.completed), done = quests.filter((x) => x.q.completed);
  const objDone = quests.reduce((s, x) => s + x.q.objectives.filter((o) => o.displayed && o.completed).length, 0);
  const current = active.reduce((s, x) => s + x.q.objectives.filter((o) => o.displayed && !o.completed).length, 0);

  root.append(h('div.kpis.q-kpis', {},
    kpi(t('q.kpi.active'), num(active.length)), kpi(t('q.kpi.done'), num(done.length)), kpi(t('q.kpi.current'), num(current)), kpi(t('q.kpi.objDone'), num(objDone))));

  // ---------- активные ----------
  const pointOf = (e: CatalogEntry, index: number) => {
    const o = e.objectives?.find((x) => x.index === index);
    for (const k of o?.targets ?? []) { const p = c.map?.points?.get(k); if (p) return p; }
    return null;
  };
  const objText = (e: CatalogEntry, index: number) => e.objectives?.find((x) => x.index === index)?.text || t('q.objective', { n: index });
  // переход к блюпринту задания (граф стадий) — если есть дерево
  const toTree = (id: number) => {
    const key = c.flow.length ? keyOf(doc.loadOrder, id) : null;
    return key ? h('button.linklike.small.q-to-tree', { type: 'button', title: t('qg.toTreeHint'), onclick: (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); view = 'tree'; openQuest = key; renderQuests(root, doc, c); root.scrollIntoView({ block: 'start' }); } }, t('qg.toTree')) : null;
  };
  const card = ({ q, e }: { q: QuestState; e: CatalogEntry }) => {
    const shown = q.objectives.filter((o) => o.displayed).sort((a, b) => a.index - b.index);
    const now = shown.filter((o) => !o.completed), past = shown.filter((o) => o.completed);
    return h('article.quest', {},
      h('div.quest-head', {}, h('h3.display', {}, e.name), h('span.muted.small', {}, t('q.progress', { d: past.length, n: shown.length })), toTree(q.id)),
      h('div.bar-track.thin', {}, h('i', { style: `width:${shown.length ? (past.length / shown.length) * 100 : 0}%` })),
      now.length ? h('ul.plain.objectives', {}, ...now.map((o) => {
        const p = pointOf(e, o.index);
        return h('li.obj.now', {}, h('span.obj-mark', { 'aria-hidden': 'true' }, '◆'), h('span', {}, objText(e, o.index)),
          p ? h('button.linklike.small', { type: 'button', onclick: () => c.showOnMap(p.x, p.y), title: t('q.onMapHint') }, t('q.onMap')) : null);
      })) : h('p.hint', {}, t('q.noCurrent')),
      past.length ? h('details.obj-past', {}, h('summary', {}, t('q.pastObjectives', { n: past.length })),
        h('ul.plain.objectives', {}, ...past.map((o) => h('li.obj.done', {}, h('span.obj-mark', { 'aria-hidden': 'true' }, '✓'), h('span', {}, objText(e, o.index)))))) : null);
  };
  root.append(h('section.block', {}, h('h2.display.h2', {}, t('q.active', { n: active.length })),
    active.length ? h('div.quest-grid', {}, ...active.sort((a, b) => a.e.name.localeCompare(b.e.name)).map(card)) : h('p.hint', {}, t('q.noneActive'))));

  // ---------- выполненные ----------
  if (done.length) root.append(h('section.block', {}, h('h2.display.h2', {}, t('q.completed', { n: done.length })),
    h('ul.plain.done-list', {}, ...done.sort((a, b) => a.e.name.localeCompare(b.e.name)).map(({ q, e }) => {
      const shown = q.objectives.filter((o) => o.displayed).sort((a, b) => a.index - b.index);
      return h('li', {}, h('details', {}, h('summary', {}, h('span.obj-mark', { 'aria-hidden': 'true' }, '✓'), ' ', h('b', {}, e.name), h('span.muted.small', {}, ` · ${t('q.objCount', { n: shown.length })}`), ' ', toTree(q.id)),
        h('ul.plain.objectives', {}, ...shown.map((o) => h('li.obj.done', {}, h('span.obj-mark', { 'aria-hidden': 'true' }, o.completed ? '✓' : '·'), h('span', {}, objText(e, o.index)))))));
    }))));

  // ---------- репутация ----------
  const reps = (doc.reputations ?? []).map((r) => ({ r, e: get(r.id) })).filter((x) => x.e?.name);
  if (reps.length) root.append(h('section.block', {}, h('h2.display.h2', {}, t('q.reputation')), h('p.hint', {}, t('q.repHint')),
    h('div.rep-grid', {}, ...reps.sort((a, b) => b.r.fame + b.r.infamy - a.r.fame - a.r.infamy).map(({ r, e }) => {
      const max = e!.max ?? 100, title = reputationTitle(r.fame, r.infamy, max);
      const tone = reputationLevel(r.infamy, max) > reputationLevel(r.fame, max) ? 'bad' : reputationLevel(r.fame, max) > reputationLevel(r.infamy, max) ? 'good' : 'mid';
      const scale = (label: string, v: number, cls: string) => h('div.rep-scale', {},
        h('div.meter-head', {}, h('span.small', {}, label), h('span.mono.small', {}, `${num(Math.round(v))} / ${num(max)}`)),
        h('div.bar-track.rep-track', {}, h('i', { class: cls, style: `width:${Math.min(100, (v / max) * 100)}%` }), h('b.tick', { style: 'left:15%' }), h('b.tick', { style: 'left:50%' })));
      return h('article.rep', {},
        h('div.quest-head', {}, h('h3.display', {}, e!.name), h('span', { class: `rep-title ${tone}` }, t(`rep.${title}`))),
        scale(t('q.fame'), r.fame, 'fame'), scale(t('q.infamy'), r.infamy, 'infamy'));
    }))));

  // ---------- испытания ----------
  const ch = (doc.challenges ?? []).map((x) => ({ x, e: get(x.id) })).filter((v) => v.e?.name && v.e.threshold && v.x.progress > 0)
    .map((v) => ({ ...v, frac: Math.min(1, v.x.progress / v.e!.threshold!) })).sort((a, b) => b.frac - a.frac);
  if (ch.length) {
    const list = showAllChallenges ? ch : ch.slice(0, 12);
    const body = h('section.block', {}, h('div.title-row', {}, h('h2.display.h2', {}, t('q.challenges', { n: ch.length })), h('span.spacer'),
      ch.length > 12 ? h('button.linklike', { type: 'button', onclick: () => { showAllChallenges = !showAllChallenges; renderQuests(root, doc, c); } }, showAllChallenges ? t('q.less') : t('q.all')) : null),
      h('ul.plain.chal-list', {}, ...list.map(({ x, e, frac }) => h('li.chal', {},
        h('div.meter-head', {}, h('span', {}, h('b', {}, e!.name), e!.desc ? h('span.muted.small', {}, ` — ${e!.desc}`) : null), h('span.mono.small', {}, `${num(x.progress)} / ${num(e!.threshold!)}`)),
        h('div.bar-track.thin', {}, h('i', { style: `width:${(frac * 100).toFixed(1)}%;background:var(--${frac >= 1 ? 'accent2' : 'accent'})` }))))));
    root.append(body);
  }
}

const kpi = (label: string, value: string) => h('div.kpi', {}, h('p.cap', {}, label), h('p.kpi-value', {}, value));

/** Дерево заданий: обзор связей заданий или граф стадий выбранного задания (блюпринт, только просмотр). */
function renderTree(root: HTMLElement, doc: SaveDocument, c: QuestsContext, cat: GameCatalog): void {
  const ix = questIndex(cat, doc);
  const bp = openQuest ? stageGraph(ix, c.flow, openQuest, t) : overviewGraph(ix, c.flow, t, treeAll);
  const back = openQuest ? h('button', { type: 'button', onclick: () => { openQuest = null; renderQuests(root, doc, c); } }, t('qg.back')) : null;
  const allToggle = !openQuest ? h('label.check-inline', {}, h('input', { type: 'checkbox', checked: treeAll, onchange: (e: Event) => { treeAll = (e.target as HTMLInputElement).checked; renderQuests(root, doc, c); } }), ' ', t('qg.all')) : null;
  const legend = h('div.qg-legend', {}, ...(['done', 'active', 'idle'] as const).map((k) => h('span', {}, h('i', { class: `qg-dot ${k}` }), t(`qg.status.${k}`))),
    openQuest ? h('span.muted', {}, t('qg.stageHint')) : h('span.muted', {}, t('qg.overviewHint')));
  const host = h('div.qg-host');
  const qm = doc.edit?.quests;
  if (qm) qm.attach(cat);
  const plan = openQuest && qm ? questPlan(doc, c, cat, openQuest, () => viewer?.refresh()) : null;
  root.append(h('div.title-row', {}, back, h('span.muted', {}, t('qg.counts', { n: bp.nodes.length, l: bp.links.length })), h('span.spacer'), allToggle), legend, ...(plan ? [plan.el] : []), host);
  viewer = new GraphEditor({
    blueprint: bp, registry: questRegistry, readonly: true, movable: true, embedded: true, autoLayout: { gapX: 90, gapY: 18 },
    ...(getLang() === 'ru' ? { t: createText(bpRu) } : {}),
    nodeClass: (n) => (plan && typeof n.props?.stage === 'number' && plan.sel.has(n.props.stage as number) ? 'is-picked' : undefined),
    onNodeClick: (n) => {
      const key = n.props?.key as string | undefined;
      if (!openQuest && key) { openQuest = key; renderQuests(root, doc, c); return; }
      if (plan && typeof n.props?.stage === 'number') plan.toggle(n.props.stage as number);
    },
  }).mount(host);
}

/** Панель прохождения задания: выбор стадий (ветки), концовки, перенос в правку, предпросмотр последствий. */
function questPlan(doc: SaveDocument, c: QuestsContext, cat: GameCatalog, key: string, refresh: () => void): { el: HTMLElement; sel: Set<number>; toggle(n: number): void } {
  const qm = doc.edit!.quests!, lo = doc.loadOrder ?? [];
  const [pl, local] = key.split(':');
  const id = ((lo.findIndex((x) => x.toLowerCase() === pl) << 24) | Number(local)) >>> 0;
  const e = cat.byPlugin.get(pl!)?.get(Number(local));
  const stages = (e?.stages ?? []).map((x) => x.index);
  const op = qm.list().find((o) => o.quest === id);
  let sel = picked.get(key);
  if (!sel) { sel = new Set(op?.stages ?? []); picked.set(key, sel); }
  const ends = (e?.stages ?? []).filter((x) => x.entries.some((en) => en.flags & 3)).map((x) => ({ n: x.index, fail: x.entries.every((en) => !(en.flags & 1)) }));
  const name = (x: number) => c.nameOf?.(x) ?? `0x${x.toString(16).toUpperCase().padStart(8, '0')}`;
  const info = h('span.muted'), report = h('div.qg-report'), state = h('div.qg-op');
  const draw = () => {
    const list = [...sel!].sort((a, b) => a - b);
    info.textContent = list.length ? t('qg.plan.picked', { s: list.join(', ') }) : t('qg.plan.none');
    apply.disabled = !list.length;
    const cur = qm.list().find((o) => o.quest === id);
    state.replaceChildren(...(cur ? [h('span', {}, cur.reset ? t('qg.plan.inEditReset') : t('qg.plan.inEdit', { s: cur.stages.join(', ') })), ' ',
      h('button.linklike', { type: 'button', onclick: () => { qm.remove(qm.list().findIndex((o) => o.quest === id)); report.textContent = ''; draw(); } }, t('qg.plan.drop'))] : []));
  };
  const showReport = () => {
    let r;
    try { r = qm.preview(); } catch (err) { report.replaceChildren(h('p.err', {}, String((err as Error).message ?? err))); return; }
    const rows: (HTMLElement | string)[] = [];
    const byQuest = new Map<number, number[]>();
    for (const x of r.stages) { const a = byQuest.get(x.quest) ?? []; a.push(x.stage); byQuest.set(x.quest, a); }
    rows.push(h('li', {}, h('b', {}, t('qg.rep.stages')), ' ', [...byQuest].map(([q, ss]) => `${name(q)}: ${ss.join(', ')}`).join('; ') || '—'));
    const qs = r.quests.filter((x) => x.completed || x.running);
    if (qs.length) rows.push(h('li', {}, h('b', {}, t('qg.rep.quests')), ' ', qs.map((x) => `${name(x.quest)} — ${t(x.completed ? 'qg.status.done' : 'qg.status.active')}`).join('; ')));
    if (r.xp) rows.push(h('li', {}, h('b', {}, t('qg.rep.xp')), ` +${r.xp}`));
    if (r.karma) rows.push(h('li', {}, h('b', {}, t('qg.rep.karma')), ` ${r.karma > 0 ? '+' : ''}${r.karma}`));
    if (r.vars) rows.push(h('li', {}, h('b', {}, t('qg.rep.vars')), ` ${r.vars}`));
    if (r.reputation.length) rows.push(h('li', {}, h('b', {}, t('qg.rep.reputation')), ' ', r.reputation.map((x) => `${name(x.id)}: ${x.fame ? t('qg.rep.fame', { n: x.fame }) : ''}${x.fame && x.infamy ? ', ' : ''}${x.infamy ? t('qg.rep.infamy', { n: x.infamy }) : ''}`).join('; ')));
    if (r.items.length) rows.push(h('li', {}, h('b', {}, t('qg.rep.items')), ' ', r.items.map((x) => `${name(x.id)} ${x.count > 0 ? '+' : ''}${x.count}`).join('; ')));
    if (r.skipped.length) rows.push(h('li.muted', {}, h('b', {}, t('qg.rep.skipped')), ' ', r.skipped.map((x) => `${x.name}${x.count > 1 ? ` ×${x.count}` : ''}`).join(', ')));
    if (r.unknown.length) rows.push(h('li.muted', {}, h('b', {}, t('qg.rep.unknown')), ' ', r.unknown.join(', ')));
    report.replaceChildren(h('h3', {}, t('qg.rep.title')), h('ul.plain.qg-rep', {}, ...rows),
      h('p.hint', {}, t('qg.rep.save'), ' ', c.openEditor ? h('button.linklike', { type: 'button', onclick: () => c.openEditor!() }, t('qg.rep.toEditor')) : null));
  };
  const apply = h('button.primary', { type: 'button', onclick: () => { qm.setStages(id, [...sel!]); draw(); showReport(); } }, t('qg.plan.apply')) as HTMLButtonElement;
  const resetBtn = h('button', { type: 'button', onclick: () => { qm.reset(id); sel!.clear(); refresh(); draw(); showReport(); } }, t('qg.plan.reset'));
  const clearBtn = h('button', { type: 'button', onclick: () => { sel!.clear(); refresh(); draw(); } }, t('qg.plan.clear'));
  const pickEnd = (n: number) => {
    // все стадии до выбранной концовки, кроме других концовок
    sel!.clear();
    for (const x of stages) if (x <= n && (x === n || !ends.some((en) => en.n === x))) sel!.add(x);
    refresh(); draw();
  };
  const endBtns = ends.map((x) => h('button.chip', { type: 'button', title: t('qg.plan.endHint'), onclick: () => pickEnd(x.n) }, `${x.fail ? '✗' : '✓'} ${t('qg.stage', { n: x.n })}`));
  const allBtn = h('button.chip', { type: 'button', onclick: () => { sel!.clear(); stages.forEach((x) => sel!.add(x)); refresh(); draw(); } }, t('qg.plan.all'));
  const el = h('div.block.qg-plan', {},
    h('div.qg-plan-row', {}, h('b', {}, t('qg.plan.title')), info, h('span.spacer'), clearBtn, resetBtn, apply),
    h('div.qg-plan-row', {}, h('span.muted', {}, t('qg.plan.ends')), ...endBtns, allBtn),
    h('p.hint', {}, t('qg.plan.hint')), state, report);
  draw();
  if (op) showReport();
  return {
    el, sel,
    toggle(n) { if (sel!.has(n)) sel!.delete(n); else sel!.add(n); refresh(); draw(); },
  };
}
