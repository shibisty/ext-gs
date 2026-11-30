// «Тень Чернобыля»: задания — список и дерево (blueprintsjs, только просмотр), правка заданий и инфопоршней.
// Дерево задания: кто выдаёт задание (диалог с NPC, скрипт, логика) → цели по порядку → «выполнено»;
// у каждой цели — инфопоршни, по которым она выполняется, и кто их выдаёт. Обзор — какие задания ведут к каким.
import type { SaveDocument } from '@gsrjs/core';
import { autoLayout, createBlueprint, defineNode, NodeRegistry, type Blueprint, type Link, type NodeInstance } from 'blueprintsjs';
import { createText, GraphEditor } from 'blueprintsjs/editor';
import { ru as bpRu } from 'blueprintsjs/locales';
import { gameTimeParts, socText, xrAltInfos, type SocData, type SocTaskEdit, type SocTaskOp, type SocView } from '@gsrjs/stalker-soc';
import { h } from '../dom';
import { getLang, t } from '../i18n';

export interface SocQuestsContext { openEditor(): void }

const COLORS = { done: '#2e6b5f', active: '#8a6a24', failed: '#7a2f2f', idle: '#45484e', src: '#3a3f5a', end: '#2e6b5f' };
const registry = new NodeRegistry()
  .add(defineNode({ type: 'soc.task', category: 'flow', title: 'Task', ports: { inputs: [{ id: 'in', type: 'exec' }], outputs: [{ id: 'out', type: 'exec' }] } }))
  .add(defineNode({ type: 'soc.src', category: 'flow', title: 'Source', ports: { inputs: [], outputs: [{ id: 'out', type: 'exec' }] } }))
  .add(defineNode({ type: 'soc.end', category: 'flow', title: 'End', ports: { inputs: [{ id: 'in', type: 'exec' }], outputs: [] } }));

const when = (ms: number) => { if (!ms) return '—'; const p = gameTimeParts(ms); return `${p.date} ${p.time.slice(0, 5)}`; };
let view: 'list' | 'tree' = 'list', openTask: string | null = null, showDone = true, treeAll = false;
let viewer: GraphEditor | null = null;
let picked: { task: string; index: number } | null = null;

const tasksOf = (doc: SaveDocument): SocTaskEdit | undefined => (doc.extra as { socTasks?: SocTaskEdit } | undefined)?.socTasks;

export function renderSocQuests(root: HTMLElement, doc: SaveDocument, v: SocView, c: SocQuestsContext): void {
  viewer?.destroy(); viewer = null;
  root.textContent = '';
  const seg = (id: 'list' | 'tree') => h('button.seg', { type: 'button', class: view === id ? 'on' : '', onclick: () => { view = id; renderSocQuests(root, doc, v, c); } }, t(`qg.view.${id}`));
  root.append(h('div.title-row.q-views', {}, h('div.seg-row', {}, seg('list'), seg('tree'))));
  const ed = tasksOf(doc);
  const rerender = () => renderSocQuests(root, doc, v, c);
  if (ed) root.append(pendingBlock(v, ed, c, rerender));
  if (view === 'tree' && v.data) renderTree(root, doc, v, ed, rerender);
  else renderList(root, v, ed, rerender);
}

// ---------- отложенные правки и предпросмотр ----------
function opText(v: SocView, o: SocTaskOp): string {
  const title = (id: string) => socText(v.data, v.data?.tasks[id]?.title ?? v.tasks.find((x) => x.id === id)?.title ?? id);
  switch (o.kind) {
    case 'give': return t('st.op.give', { t: title(o.task) });
    case 'complete': return t('st.op.complete', { t: title(o.task) });
    case 'fail': return t('st.op.fail', { t: title(o.task) });
    case 'reset': return t('st.op.reset', { t: title(o.task) });
    case 'objective': return t(`st.op.obj${o.state}`, { t: title(o.task), n: o.index });
    case 'info': return t(o.add ? 'st.op.infoAdd' : 'st.op.infoDel', { i: o.info });
  }
}
function pendingBlock(v: SocView, ed: SocTaskEdit, c: SocQuestsContext, rerender: () => void): HTMLElement {
  const ops = ed.list();
  if (!ops.length) return h('div');
  const r = ed.preview();
  const st = (n: number) => t(`soc.st.${n}`);
  return h('div.block.qg-plan', {},
    h('div.qg-plan-row', {}, h('b', {}, t('st.pending', { n: ops.length })), h('span.spacer'), h('button', { type: 'button', onclick: () => { ed.clear(); rerender(); } }, t('st.clear')), h('button.primary', { type: 'button', onclick: c.openEditor }, t('qg.rep.toEditor'))),
    h('ol.small', {}, ...ops.map((o, i) => h('li', {}, opText(v, o), ' ', h('button.linklike', { type: 'button', onclick: () => { ed.remove(i); rerender(); } }, t('edit.remove'))))),
    h('h3', {}, t('qg.rep.title')),
    h('ul.plain.qg-rep', {},
      ...r.tasks.map((x) => h('li', {}, h('b', {}, x.title), ' — ', x.removed ? t('st.removed') : `${x.isNew ? t('st.new') + ', ' : ''}${st(x.state)}${x.objectives.length ? ` · ${t('st.objs')}: ${x.objectives.map((n) => (n === 2 ? '✓' : n === 0 ? '✗' : '◆')).join(' ')}` : ''}`)),
      r.infosAdded.length ? h('li', {}, h('b', {}, t('st.infosAdded')), ' ', r.infosAdded.join(', ')) : null,
      r.infosRemoved.length ? h('li', {}, h('b', {}, t('st.infosRemoved')), ' ', r.infosRemoved.join(', ')) : null,
      r.unknown.length ? h('li.bad', {}, t('st.unknown', { s: r.unknown.join(', ') })) : null,
      r.notRun?.length ? h('li.muted', {}, h('b', {}, t('st.notRun')), ' ', h('code', {}, r.notRun.join(' '))) : null),
    h('p.hint', {}, t(v.game === 'soc' ? 'st.hint' : 'st.hintXr')));
}

// ---------- список ----------
function renderList(root: HTMLElement, v: SocView, ed: SocTaskEdit | undefined, rerender: () => void): void {
  // переход к блюпринту задания — если оно есть в данных игры (у ЧН — по cfg)
  const toTree = (x: SocView['tasks'][number]) => {
    const key = v.game === 'soc' ? (v.data?.tasks[x.id] ? x.id : null) : x.cfg && v.data?.tasks[x.cfg] ? x.cfg : null;
    return key ? h('button.linklike.small.q-to-tree', { type: 'button', title: t('qg.toTreeHint'), onclick: () => { view = 'tree'; openTask = key; picked = null; rerender(); } }, t('qg.toTree')) : null;
  };
  const icon = (st: number) => (st === 2 ? h('span.ok', { title: t('soc.st.2') }, '✓') : st === 0 ? h('span.bad', { title: t('soc.st.0') }, '✗') : h('span.muted', { title: t('soc.st.1') }, '◆'));
  const act = (label: string, op: SocTaskOp, cls = 'linklike') => (ed ? h(`button.${cls}`, { type: 'button', onclick: () => { ed.add(op); rerender(); } }, label) : null);
  const toggle = h('label.check-inline', {}, h('input', { type: 'checkbox', checked: showDone, onchange: (e: Event) => { showDone = (e.target as HTMLInputElement).checked; rerender(); } }), ' ', t('soc.showDone'));
  const tasks = [...v.tasks].sort((a, b) => Number(b.active) - Number(a.active) || a.state - b.state || b.received - a.received).filter((x) => showDone || x.state === 1);
  const n = (st: number) => v.tasks.filter((x) => x.state === st).length;
  root.append(h('div.block', {},
    h('div.title-row', {}, h('h2.display.h2', {}, t('soc.tasks')), h('span.muted', {}, t('soc.tasksCount', { a: n(1), d: n(2), f: n(0) })), h('span.spacer'), toggle),
    tasks.length ? h('ul.plain.soc-tasks', {}, ...tasks.map((x) => h('li', { class: `soc-task st${x.state}${x.active ? ' active' : ''}` },
      h('div.soc-task-head', {}, icon(x.state), h('b', {}, x.title), x.active ? h('span.badge2', {}, t('soc.active')) : null, h('span.spacer'),
        h('span.muted.small', {}, t('soc.received', { t: when(x.received) }), x.finished ? ` · ${t('soc.finished', { t: when(x.finished) })}` : ''),
        toTree(x),
        ed && x.state === 1 && (v.game === 'soc' || xrCan(v, x.cfg, 'complete')) ? h('span.st-acts', {}, act(t('st.complete'), { kind: 'complete', task: x.id }),
          v.game === 'soc' || xrCan(v, x.cfg, 'fail') ? act(t('st.fail'), { kind: 'fail', task: x.id }) : null) : null,
        ed && v.game === 'soc' ? act(t('st.reset'), { kind: 'reset', task: x.id }) : null),
      x.description ? h('p.small.muted.soc-task-desc', {}, x.description) : null,
      v.game !== 'soc' && x.state === 1 && x.cfg ? xrConds(v, x.cfg) : null,
      h('ol.plain.soc-objs', {}, ...x.objectives.slice(1).map((o, i) => h('li', { class: `st${o.state}` }, icon(o.state), ' ', o.text,
        ed && v.game === 'soc' && o.state === 1 && x.state === 1 ? h('span.st-acts', {}, ' ', act(t('st.objDone'), { kind: 'objective', task: x.id, index: i + 1, state: 2 })) : null))))))
      : h('p.hint', {}, t('soc.noTasks'))));

  // выдать задание (ЧН, ЗП — задания выдают скрипты)
  if (ed && v.data && (v.game === 'soc' || v.game === 'cop')) {
    const have = new Set(v.tasks.map((x) => x.id));
    const opts = Object.entries(v.data.tasks).filter(([id, x]) => !have.has(id) && (v.game === 'soc' || !!x.give)).map(([id, x]) => ({ id, title: socText(v.data, x.title) })).sort((a, b) => a.title.localeCompare(b.title, 'ru'));
    const sel = h('select', {}, ...opts.map((o) => h('option', { value: o.id }, `${o.title} (${o.id})`)));
    root.append(h('div.block', {}, h('div.title-row', {}, h('h3', {}, t('st.giveTitle')), h('span.spacer'), sel, h('button', { type: 'button', onclick: () => { ed.add({ kind: 'give', task: (sel as HTMLSelectElement).value }); rerender(); } }, t('st.give'))),
      h('p.hint', {}, t(v.game === 'cop' ? 'st.giveHintCop' : 'st.giveHint'))));
  }

  if (v.news.length) {
    root.append(h('div.block', {}, h('details', {}, h('summary', {}, t('soc.pda', { n: v.news.length })),
      h('ul.plain.soc-news', {}, ...[...v.news].reverse().map((x) => h('li', {}, h('span.muted.small.mono', {}, when(x.time)), ' ', x.caption ? h('b', {}, `${x.caption}: `) : null, x.text))))));
  }
  // инфопоршни: список, удалить, добавить
  const all = v.data ? Object.keys(v.data.infos).sort() : [];
  const dl = h('datalist', { id: 'soc-infos' }, ...all.map((i) => h('option', { value: i })));
  const inp = h('input', { type: 'text', list: 'soc-infos', placeholder: t('st.infoPh'), autocomplete: 'off' }) as HTMLInputElement;
  root.append(h('div.block', {}, h('details', {}, h('summary', {}, t('soc.infos', { n: v.infos.length })),
    h('p.hint', {}, t('soc.infosHint')),
    ed ? h('div.title-row', {}, inp, dl, h('button', { type: 'button', onclick: () => { const i = inp.value.trim(); if (i) { ed.add({ kind: 'info', info: i, add: true }); rerender(); } } }, t('st.infoAdd')), h('span.muted.small', {}, t('st.infoAddHint'))) : null,
    h('ul.plain.small.mono.soc-infos', {}, ...v.infos.map((x) => h('li', {}, `${when(x.time)}  ${x.id}`, ed ? h('button.linklike', { type: 'button', title: t('st.infoDel'), onclick: () => { ed.add({ kind: 'info', info: x.id, add: false }); rerender(); } }, ' ×') : null))))));
}

// ---------- дерево ----------
function renderTree(root: HTMLElement, doc: SaveDocument, v: SocView, ed: SocTaskEdit | undefined, rerender: () => void): void {
  const d = v.data!, xr = v.game !== 'soc';
  const bp = openTask ? (xr ? xrTaskGraph(v, d, openTask) : taskGraph(v, d, openTask)) : xr ? xrOverview(v, d, treeAll) : overviewGraph(v, d, treeAll);
  const back = openTask ? h('button', { type: 'button', onclick: () => { openTask = null; picked = null; rerender(); } }, t('qg.back')) : null;
  const allToggle = !openTask ? h('label.check-inline', {}, h('input', { type: 'checkbox', checked: treeAll, onchange: (e: Event) => { treeAll = (e.target as HTMLInputElement).checked; rerender(); } }), ' ', t('st.allTasks')) : null;
  const legend = h('div.qg-legend', {}, ...(['done', 'active', 'failed', 'idle'] as const).map((k) => h('span', {}, h('i', { class: `qg-dot ${k}` }), t(`st.status.${k}`))),
    h('span.muted', {}, t(openTask ? (xr ? 'st.treeHintXr' : 'st.treeHint') : xr ? 'st.overviewHintXr' : 'st.overviewHint')));
  const panel = openTask ? (xr ? xrPanel(v, d, openTask, ed, rerender) : taskPanel(v, d, openTask, ed, rerender)) : null;
  const host = h('div.qg-host');
  root.append(h('div.title-row', {}, back, h('span.muted', {}, t('qg.counts', { n: bp.nodes.length, l: bp.links.length })), h('span.spacer'), allToggle), legend, ...(panel ? [panel] : []), host);
  viewer = new GraphEditor({
    blueprint: bp, registry, readonly: true, movable: true, embedded: true, autoLayout: { gapX: 90, gapY: 18 },
    ...(getLang() === 'ru' ? { t: createText(bpRu) } : {}),
    nodeClass: (n) => (picked && n.props?.task === picked.task && n.props?.index === picked.index ? 'is-picked' : undefined),
    onNodeClick: (n) => {
      const task = n.props?.task as string | undefined;
      if (!task) return;
      if (!openTask) { openTask = task; picked = null; rerender(); return; }
      if (typeof n.props?.index === 'number') { picked = { task, index: n.props.index as number }; rerender(); }
    },
  }).mount(host);
  void doc;
}

const statusOf = (v: SocView, id: string): 'done' | 'active' | 'failed' | 'idle' => {
  const x = v.tasks.find((t2) => t2.id === id);
  return !x ? 'idle' : x.state === 2 ? 'done' : x.state === 0 ? 'failed' : 'active';
};

function overviewGraph(v: SocView, d: SocData, all: boolean): Blueprint {
  const startInfos = new Map<string, string[]>();
  for (const [i, e] of Object.entries(d.infos)) for (const tk of e.tasks ?? []) { const l = startInfos.get(tk) ?? []; l.push(i); startInfos.set(tk, l); }
  const completes = new Map<string, Set<string>>();
  for (const [id, tk] of Object.entries(d.tasks)) for (const o of tk.objectives) for (const i of o.complete ?? []) { const s = completes.get(i) ?? new Set(); s.add(id); completes.set(i, s); }
  const links = new Set<string>();
  for (const [b, starts] of startInfos) for (const si of starts) {
    for (const a of completes.get(si) ?? []) if (a !== b) links.add(`${a}>${b}`);
    for (const src of d.infoSources[si] ?? []) if (src.startsWith('d:')) for (const need of d.dialogs[src.slice(2)]?.needs ?? []) for (const a of completes.get(need) ?? []) if (a !== b) links.add(`${a}>${b}`);
  }
  const keys = new Set<string>();
  for (const l of links) { const [a, b] = l.split('>'); keys.add(a!); keys.add(b!); }
  for (const x of v.tasks) keys.add(x.id);
  if (all) for (const k of Object.keys(d.tasks)) keys.add(k);
  const id = (k: string) => `t_${k.replace(/[^a-z0-9]/gi, '_')}`;
  const nodes: NodeInstance[] = [...keys].filter((k) => d.tasks[k] || v.tasks.some((x) => x.id === k)).map((k) => {
    const st = statusOf(v, k), x = v.tasks.find((t2) => t2.id === k);
    const objs = x ? x.objectives.slice(1) : [];
    return {
      id: id(k), type: 'soc.task', pos: [0, 0], title: x?.title || socText(d, d.tasks[k]?.title ?? k), color: COLORS[st],
      lines: [t(`st.status.${st}`) + (objs.length ? ` · ${objs.filter((o) => o.state === 2).length}/${objs.length}` : ''), k], props: { task: k },
    };
  });
  const have = new Set(nodes.map((n) => n.id));
  const linkList: Link[] = [...links].map((l) => l.split('>')).filter(([a, b]) => have.has(id(a!)) && have.has(id(b!))).map(([a, b]) => ({ from: [id(a!), 'out'], to: [id(b!), 'in'] }));
  const bp = createBlueprint({ name: t('st.overview') });
  bp.nodes = nodes; bp.links = linkList;
  return autoLayout(bp, { gapX: 90, gapY: 18, width: () => 250, height: () => 82 });
}

/** Источник инфопоршня → подпись: «Диалог: Сидорович», «Скрипт: escape_tasks», «Логика: gulag_escape». */
function sourceLabel(d: SocData, src: string): [string, string] {
  const [k, name] = [src.slice(0, 1), src.slice(2)];
  if (k === 'd') {
    const npcs = [...new Set((d.dialogs[name]?.npcs ?? []).map((n) => socText(d, d.characters[n]?.name ?? n)))].slice(0, 3);
    return [t('st.src.dialog'), npcs.length ? npcs.join(', ') : name];
  }
  return [t(k === 's' ? 'st.src.script' : 'st.src.logic'), name];
}

function taskGraph(v: SocView, d: SocData, task: string): Blueprint {
  const def = d.tasks[task], x = v.tasks.find((t2) => t2.id === task);
  const nodes: NodeInstance[] = [], links: Link[] = [], have = new Set<string>();
  const add = (n: NodeInstance) => { if (!have.has(n.id)) { have.add(n.id); nodes.push(n); } return n.id; };
  const link = (a: string, b: string) => { if (!links.some((l) => l.from[0] === a && l.to[0] === b)) links.push({ from: [a, 'out'], to: [b, 'in'] }); };
  const srcNode = (src: string) => { const [kind, name] = sourceLabel(d, src); return add({ id: `s_${src.replace(/[^a-z0-9]/gi, '_')}`, type: 'soc.src', pos: [0, 0], title: kind, lines: [name], color: COLORS.src }); };
  const objs = def?.objectives ?? x?.objectives.map((o) => ({ text: o.text })) ?? [];
  const st = (k: number) => x?.objectives[k]?.state ?? -1;
  const color = (s: number) => (s === 2 ? COLORS.done : s === 0 ? COLORS.failed : s === 1 ? COLORS.active : COLORS.idle);
  // выдача задания
  const starts = Object.entries(d.infos).filter(([, e]) => e.tasks?.includes(task)).map(([i]) => i);
  const startId = add({ id: 'start', type: 'soc.task', pos: [0, 0], title: x ? t('st.given') : t('st.notGiven'), lines: starts.map((i) => `ⓘ ${i}`), color: x ? COLORS.done : COLORS.idle, props: { task, index: -1 } });
  for (const i of starts) for (const src of (d.infoSources[i] ?? []).slice(0, 6)) link(srcNode(src), startId);
  let prev = startId;
  objs.forEach((o, k) => {
    if (k === 0) return;
    const s = st(k);
    const oid = add({
      id: `o${k}`, type: 'soc.task', pos: [0, 0], title: `${k}. ${socText(d, o.text)}`.slice(0, 80), color: color(s),
      lines: [s >= 0 ? t(`soc.st.${s}`) : t('st.status.idle'), ...('complete' in o && o.complete ? o.complete.map((i) => `✓ ${i}`) : []), ...('fail' in o && o.fail ? o.fail.map((i) => `✗ ${i}`) : [])].slice(0, 6),
      props: { task, index: k },
    });
    link(prev, oid);
    prev = oid;
    for (const i of ('complete' in o ? o.complete ?? [] : [])) for (const src of (d.infoSources[i] ?? []).slice(0, 4)) link(srcNode(src), oid);
  });
  const root = objs[0] && 'complete' in objs[0] ? objs[0] : undefined;
  const endId = add({ id: 'end', type: 'soc.end', pos: [0, 0], title: t(st(0) === 0 ? 'st.failedEnd' : 'st.done'), color: color(st(0)), lines: root?.complete?.map((i) => `✓ ${i}`) ?? [], props: { task, index: 0 } });
  link(prev, endId);
  const bp = createBlueprint({ name: x?.title || socText(d, def?.title ?? task) });
  bp.nodes = nodes; bp.links = links;
  return autoLayout(bp, { gapX: 80, gapY: 16, width: () => 270, height: (nid) => 46 + 18 * (nodes.find((n) => n.id === nid)!.lines?.length ?? 0) });
}

function taskPanel(v: SocView, d: SocData, task: string, ed: SocTaskEdit | undefined, rerender: () => void): HTMLElement {
  const x = v.tasks.find((t2) => t2.id === task), def = d.tasks[task];
  const btn = (label: string, op: SocTaskOp, primary = false): HTMLButtonElement => h(primary ? 'button.primary' : 'button', { type: 'button', onclick: () => { ed!.add(op); rerender(); } }, label);
  const sel = picked && picked.task === task ? picked.index : null;
  const objText = sel !== null && sel > 0 ? socText(d, def?.objectives[sel]?.text ?? x?.objectives[sel]?.text) : '';
  return h('div.block.qg-plan', {},
    h('div.qg-plan-row', {}, h('b', {}, x?.title || socText(d, def?.title ?? task)), h('span.muted', {}, ` · ${task} · ${x ? t(`soc.st.${x.state}`) : t('st.status.idle')}`), h('span.spacer'),
      ...(ed ? (x ? [x.state === 1 ? btn(t('st.complete'), { kind: 'complete', task }, true) : null, x.state === 1 ? btn(t('st.fail'), { kind: 'fail', task }) : null, btn(t('st.reset'), { kind: 'reset', task })] : [btn(t('st.give'), { kind: 'give', task }, true), btn(t('st.giveDone'), { kind: 'complete', task })]).filter((b): b is HTMLButtonElement => !!b) : [])),
    sel !== null && sel > 0 && ed ? h('div.qg-plan-row', {}, h('span', {}, t('st.picked', { n: sel, t: objText })), h('span.spacer'),
      btn(t('st.objDone'), { kind: 'objective', task, index: sel, state: 2 }, true), btn(t('st.objFail'), { kind: 'objective', task, index: sel, state: 0 }), btn(t('st.objOpen'), { kind: 'objective', task, index: sel, state: 1 })) : null,
    h('p.hint', {}, t(ed ? 'st.panelHint' : 'st.treeHint')));
}

// ---------- «Чистое небо», «Зов Припяти»: задания из task_manager.ltx ----------
// Узел — задание из конфига (id секции); в сейве ЧН у задания свой номер — сопоставляем по cfg.
const xrSave = (v: SocView, cfg: string) => v.tasks.find((x) => (x.cfg ?? x.id) === cfg);
const xrStatus = (v: SocView, cfg: string): 'done' | 'active' | 'failed' | 'idle' => {
  const x = xrSave(v, cfg);
  return !x ? 'idle' : x.state === 2 ? 'done' : x.state === 0 ? 'failed' : 'active';
};
function xrCan(v: SocView, cfg: string | undefined, kind: 'complete' | 'fail'): boolean {
  const def = cfg ? v.data?.tasks[cfg] : undefined;
  return !!(kind === 'complete' ? def?.completeAlts : def?.failAlts)?.some((a) => !!xrAltInfos(a));
}
const condText = (c: string) => (c.startsWith('+') ? `✓ ${c.slice(1)}` : c.startsWith('-') ? `✗ ${c.slice(1)}` : `ƒ ${c.replace(/^[=!]/, '')}`);
function xrConds(v: SocView, cfg: string): HTMLElement | null {
  const def = v.data?.tasks[cfg];
  if (!def?.completeAlts?.length) return null;
  return h('div.small.soc-task-desc', {}, h('span.muted', {}, `${t('st.xr.when')} `), ...def.completeAlts.flatMap((a, i) => [i ? h('span.muted', {}, ` ${t('st.xr.or')} `) : null, h('code', {}, a.join(' ') || '—')]).filter((x): x is HTMLElement => !!x));
}
const xrTasks = (d: SocData) => Object.entries(d.tasks).filter(([, x]) => x.completeAlts || x.failAlts || x.given);
const plusInfos = (alts: string[][] | undefined) => new Set((alts ?? []).flat().filter((c) => c.startsWith('+')).map((c) => c.slice(1)));

function xrOverview(v: SocView, d: SocData, all: boolean): Blueprint {
  const tasks = xrTasks(d);
  const doneBy = new Map<string, string[]>();
  for (const [id, x] of tasks) for (const i of plusInfos(x.completeAlts)) { const l = doneBy.get(i) ?? []; l.push(id); doneBy.set(i, l); }
  const links = new Set<string>();
  for (const [b, x] of tasks) for (const g of x.given ?? []) for (const need of g.needs) for (const a of doneBy.get(need) ?? []) if (a !== b) links.add(`${a}>${b}`);
  const keys = new Set<string>();
  for (const l of links) { const [a, b] = l.split('>'); keys.add(a!); keys.add(b!); }
  for (const x of v.tasks) if (x.cfg ?? d.tasks[x.id]) keys.add(x.cfg ?? x.id);
  if (all) for (const [k] of tasks) keys.add(k);
  // в обзоре — только связанные, задания из сейва и (по галочке) все; изолированные служебные задания не нужны
  const id = (k: string) => `t_${k.replace(/[^a-z0-9]/gi, '_')}`;
  const nodes: NodeInstance[] = [...keys].filter((k) => d.tasks[k]).map((k) => {
    const st = xrStatus(v, k), def = d.tasks[k]!;
    return { id: id(k), type: 'soc.task', pos: [0, 0], title: xrSave(v, k)?.title || socText(d, def.title), color: COLORS[st], lines: [t(`st.status.${st}`) + (def.storyline ? ` · ${t('st.xr.story')}` : ''), k], props: { task: k } };
  });
  const have = new Set(nodes.map((n) => n.id));
  const bp = createBlueprint({ name: t('st.overview') });
  bp.nodes = nodes;
  bp.links = [...links].map((l) => l.split('>')).filter(([a, b]) => have.has(id(a!)) && have.has(id(b!))).map(([a, b]) => ({ from: [id(a!), 'out'], to: [id(b!), 'in'] }));
  return autoLayout(bp, { gapX: 90, gapY: 18, width: () => 250, height: () => 82 });
}

function xrTaskGraph(v: SocView, d: SocData, task: string): Blueprint {
  const def = d.tasks[task], x = xrSave(v, task);
  const nodes: NodeInstance[] = [], links: Link[] = [];
  const add = (n: NodeInstance) => { nodes.push(n); return n.id; };
  const link = (a: string, b: string) => links.push({ from: [a, 'out'], to: [b, 'in'] });
  const startId = add({ id: 'start', type: 'soc.task', pos: [0, 0], title: x ? t('st.given') : t('st.notGiven'), color: x ? COLORS.done : COLORS.idle, lines: [socText(d, def?.title ?? task).slice(0, 60)], props: { task, index: -1 } });
  (def?.given ?? []).slice(0, 12).forEach((g, i) => {
    const [kind, name] = sourceLabel(d, g.src);
    link(add({ id: `s${i}`, type: 'soc.src', pos: [0, 0], title: kind, lines: [name, ...g.needs.slice(0, 4).map((n) => `✓ ${n}`)], color: COLORS.src }), startId);
  });
  const st = x?.state ?? -1;
  const endId = add({ id: 'end', type: 'soc.end', pos: [0, 0], title: t(st === 0 ? 'st.failedEnd' : 'st.done'), color: st === 2 ? COLORS.done : st === 0 ? COLORS.failed : COLORS.idle, lines: [], props: { task, index: 0 } });
  (def?.completeAlts ?? []).forEach((a, i) => {
    const oid = add({ id: `c${i}`, type: 'soc.task', pos: [0, 0], title: t('st.xr.alt', { n: i + 1 }), color: st === 2 ? COLORS.done : COLORS.active, lines: a.slice(0, 6).map(condText), props: { task, index: i + 1 } });
    link(startId, oid); link(oid, endId);
  });
  (def?.failAlts ?? []).forEach((a, i) => {
    const fid = add({ id: `f${i}`, type: 'soc.task', pos: [0, 0], title: t('st.xr.failAlt', { n: i + 1 }), color: COLORS.failed, lines: a.slice(0, 6).map(condText), props: { task, index: -(i + 2) } });
    link(startId, fid);
  });
  const bp = createBlueprint({ name: x?.title || socText(d, def?.title ?? task) });
  bp.nodes = nodes; bp.links = links;
  return autoLayout(bp, { gapX: 80, gapY: 16, width: () => 270, height: (nid) => 46 + 18 * (nodes.find((n) => n.id === nid)!.lines?.length ?? 0) });
}

function xrPanel(v: SocView, d: SocData, task: string, ed: SocTaskEdit | undefined, rerender: () => void): HTMLElement {
  const def = d.tasks[task], x = xrSave(v, task);
  const btn = (label: string, ops: SocTaskOp[], primary = false): HTMLButtonElement => h(primary ? 'button.primary' : 'button', { type: 'button', onclick: () => { for (const o of ops) ed!.add(o); rerender(); } }, label);
  const sel = picked && picked.task === task ? picked.index : null;
  const alt = sel === null ? undefined : sel > 0 ? def?.completeAlts?.[sel - 1] : sel <= -2 ? def?.failAlts?.[-sel - 2] : undefined;
  const ai = alt ? xrAltInfos(alt) : null;
  const altOps = (): SocTaskOp[] => (ai ? [...ai.remove.map((i): SocTaskOp => ({ kind: 'info', info: i, add: false })), ...ai.add.map((i): SocTaskOp => ({ kind: 'info', info: i, add: true }))] : []);
  return h('div.block.qg-plan', {},
    h('div.qg-plan-row', {}, h('b', {}, x?.title || socText(d, def?.title ?? task)), h('span.muted', {}, ` · ${task} · ${x ? t(`soc.st.${x.state}`) : t('st.status.idle')}`), h('span.spacer'),
      ...(ed && !x && v.game === 'cop' && def?.give ? [btn(t('st.give'), [{ kind: 'give', task }], true)] : []),
      ...(ed && x && x.state === 1 ? [xrCan(v, task, 'complete') ? btn(t('st.complete'), [{ kind: 'complete', task: x.id }], true) : null, xrCan(v, task, 'fail') ? btn(t('st.fail'), [{ kind: 'fail', task: x.id }]) : null].filter((b): b is HTMLButtonElement => !!b) : [])),
    alt && ed ? h('div.qg-plan-row', {}, h('span', {}, `${t(sel! > 0 ? 'st.xr.alt' : 'st.xr.failAlt', { n: sel! > 0 ? sel! : -sel! - 1 })}: `, h('code', {}, alt.join(' '))), h('span.spacer'),
      ai ? btn(t('st.xr.applyAlt'), altOps(), true) : h('span.muted.small', {}, t('st.xr.noAlt'))) : null,
    h('p.hint', {}, t(x ? 'st.xr.panelHint' : 'st.xr.notGivenHint')));
}
