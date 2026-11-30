// Дерево заданий для просмотра блюпринтом (только чтение): обзор «какое задание запускает какое»
// и граф стадий одного задания — откуда ставится каждая стадия (стадия, реплика, скрипт задания).
// Состояния (выполнено / идёт / пройдена стадия) — из сейва.
import { autoLayout, createBlueprint, defineNode, NodeRegistry, type Blueprint, type Link, type NodeInstance } from 'blueprintsjs';
import { keyOf, type CatalogEntry, type GameCatalog, type QuestState, type QuestTransition, type SaveDocument } from '@gsrjs/core';

export const COLORS = { done: '#2e6b5f', active: '#8a6a24', idle: '#45484e', ext: '#3a3f5a', end: '#2e6b5f' };

/** Узлы просмотра: один вход и один выход (exec), без компиляции. */
export const questRegistry = new NodeRegistry()
  .add(defineNode({ type: 'gsv.quest', category: 'quest', title: 'Quest', ports: { inputs: [{ id: 'in', type: 'exec' }], outputs: [{ id: 'out', type: 'exec' }] } }))
  .add(defineNode({ type: 'gsv.source', category: 'quest', title: 'Source', ports: { inputs: [], outputs: [{ id: 'out', type: 'exec' }] } }))
  .add(defineNode({ type: 'gsv.end', category: 'quest', title: 'End', ports: { inputs: [{ id: 'in', type: 'exec' }], outputs: [] } }));

export interface QuestIndex {
  byKey: Map<string, CatalogEntry>;
  /** Состояние задания в сейве по ключу «плагин:id». */
  state: Map<string, QuestState>;
}

export function questIndex(cat: GameCatalog, doc: SaveDocument): QuestIndex {
  const byKey = new Map<string, CatalogEntry>();
  for (const [pl, m] of cat.byPlugin) for (const [id, e] of m) if (e.type === 'QUST') byKey.set(`${pl}:${id}`, e);
  const state = new Map<string, QuestState>();
  for (const q of doc.quests ?? []) { const k = keyOf(doc.loadOrder, q.id); if (k) state.set(k, q); }
  return { byKey, state };
}

export type QuestStatus = 'done' | 'active' | 'idle';
export const questStatus = (ix: QuestIndex, key: string): QuestStatus => {
  const q = ix.state.get(key);
  return !q ? 'idle' : q.completed ? 'done' : q.stages.some((s) => s.done) || q.objectives.some((o) => o.displayed) ? 'active' : 'idle';
};
const titleOf = (e: CatalogEntry | undefined, key: string) => e?.name || e?.edid || key;

/** Обзор: задания, связанные запуском / установкой стадий друг друга. */
export function overviewGraph(ix: QuestIndex, flow: readonly QuestTransition[], t: (k: string, p?: Record<string, string | number>) => string, all = false): Blueprint {
  // в обзоре — только задания с названием (как в Pip-Boy); служебные (диалоги, без названия) — прозрачные:
  // A → служебное → B показывается как A → B
  const named = (k: string) => { const e = ix.byKey.get(k); return !!e?.name && !!e.objectives?.length; };
  const raw = new Map<string, Set<string>>();
  for (const x of flow) if (x.quest !== x.target) { if (!raw.has(x.quest)) raw.set(x.quest, new Set()); raw.get(x.quest)!.add(x.target); }
  const edges = new Map<string, Set<string>>();
  const reach = (from: string, k: string, depth: number, seen: Set<string>) => {
    for (const b of raw.get(k) ?? []) {
      if (seen.has(b)) continue;
      seen.add(b);
      if (named(b)) { if (b !== from) { if (!edges.has(from)) edges.set(from, new Set()); edges.get(from)!.add(b); } }
      else if (depth < 2) reach(from, b, depth + 1, seen);
    }
  };
  for (const a of raw.keys()) if (named(a)) reach(a, a, 0, new Set([a]));
  const keys = new Set<string>();
  for (const [a, bs] of edges) { keys.add(a); bs.forEach((b) => keys.add(b)); }
  if (all) for (const k of ix.byKey.keys()) if (named(k)) keys.add(k);
  const id = (k: string) => `q_${k.replace(/[^a-z0-9]/gi, '_')}`;
  const nodes: NodeInstance[] = [...keys].map((k) => {
    const e = ix.byKey.get(k), st = questStatus(ix, k), q = ix.state.get(k);
    const shown = q?.objectives.filter((o) => o.displayed).length ?? 0, done = q?.objectives.filter((o) => o.displayed && o.completed).length ?? 0;
    return {
      id: id(k), type: 'gsv.quest', pos: [0, 0], title: titleOf(e, k), color: COLORS[st],
      lines: [t(`qg.status.${st}`) + (shown ? ` · ${t('qg.objectives', { d: done, n: shown })}` : ''), ...(e?.name && e.edid ? [e.edid] : [])],
      props: { key: k, status: st },
    };
  });
  const links: Link[] = [];
  for (const [a, bs] of edges) for (const b of bs) links.push({ from: [id(a), 'out'], to: [id(b), 'in'] });
  const bp = createBlueprint({ name: t('qg.overview') });
  bp.nodes = nodes; bp.links = links;
  return autoLayout(bp, { gapX: 90, gapY: 18, width: () => 250, height: (nid) => 46 + 18 * (nodes.find((n) => n.id === nid)!.lines?.length ?? 0) });
}

/** Граф стадий задания: стадии по порядку, переходы, источники вне стадий, выход в другие задания. */
export function stageGraph(ix: QuestIndex, flow: readonly QuestTransition[], key: string, t: (k: string, p?: Record<string, string | number>) => string): Blueprint {
  const e = ix.byKey.get(key), q = ix.state.get(key);
  const done = new Set(q?.stages.filter((s) => s.done).map((s) => s.index));
  const nodes: NodeInstance[] = [], links: Link[] = [], have = new Set<string>();
  const sid = (n: number) => `s${n}`;
  const objText = (n: number) => e?.objectives?.find((o) => o.index === n)?.text;
  const stageLines = (index: number) => {
    const lines: string[] = [];
    const st = e?.stages?.find((s) => s.index === index);
    for (const en of st?.entries ?? []) for (const raw of (en.src ?? '').split(/\r?\n/)) {
      const l = raw.replace(/;.*/, '').trim();
      const m = l.match(/^setobjective(displayed|completed)\s+\w+\s+(\d+)\s+1/i);
      if (m) { const txt = objText(Number(m[2])); if (txt) lines.push(`${m[1]!.toLowerCase() === 'displayed' ? '◆' : '✓'} ${txt}`); }
      else if (/^completequest\b|^completeallobjectives\b/i.test(l)) lines.push(t('qg.completes'));
      else if (/^rewardxp\s+(\d+)/i.test(l)) lines.push(t('qg.xp', { n: l.match(/(\d+)/)![1] }));
    }
    if (st?.entries.some((x) => x.flags & 1)) lines.push(t('qg.completes'));
    return [...new Set(lines)].slice(0, 6);
  };
  const addStage = (n: number) => {
    if (have.has(sid(n))) return;
    have.add(sid(n));
    nodes.push({ id: sid(n), type: 'gsv.quest', pos: [0, 0], title: t('qg.stage', { n }), color: done.has(n) ? COLORS.done : COLORS.idle, lines: stageLines(n), props: { stage: n, done: done.has(n) } });
  };
  for (const s of e?.stages ?? []) addStage(s.index);
  const ext = (nid: string, title: string, sub: string, type = 'gsv.source', color = COLORS.ext) => {
    if (!have.has(nid)) { have.add(nid); nodes.push({ id: nid, type, pos: [0, 0], title, color, lines: sub ? [sub] : [] }); }
    return nid;
  };
  const link = (a: string, b: string) => { if (!links.some((l) => l.from[0] === a && l.to[0] === b)) links.push({ from: [a, 'out'], to: [b, 'in'] }); };
  for (const x of flow) {
    if (x.target === key) {
      // источник перехода в это задание
      let from: string;
      if (x.via === 'stage' && x.quest === key && x.from !== null) { addStage(x.from); from = sid(x.from); }
      else if (x.via === 'dialog' && x.from !== null) { addStage(x.from); from = sid(x.from); }
      else if (x.via === 'stage' && x.quest !== key) from = ext(`x_${x.quest}_${x.from}`, titleOf(ix.byKey.get(x.quest), x.quest), x.from !== null ? t('qg.stage', { n: x.from }) : '', 'gsv.source', COLORS[questStatus(ix, x.quest)]);
      else from = ext(`src_${x.via}_${x.quest}`, t(`qg.via.${x.via}`), x.quest !== key ? titleOf(ix.byKey.get(x.quest), x.quest) : '');
      if (x.to !== null) { addStage(x.to); link(from, sid(x.to)); }
      else if (x.kind === 'complete') link(from, ext('end', t('qg.done'), '', 'gsv.end', COLORS.end));
      else if (x.kind === 'start') link(from, ext('start', t('qg.started'), '', 'gsv.quest', COLORS.ext));
    } else if (x.quest === key) {
      // переход в другое задание
      const from = x.via === 'stage' && x.from !== null ? (addStage(x.from), sid(x.from)) : ext(`src_${x.via}_${key}`, t(`qg.via.${x.via}`), '');
      const tk = x.target, title = titleOf(ix.byKey.get(tk), tk);
      link(from, ext(`to_${tk}`, `→ ${title}`, x.to !== null ? t('qg.stage', { n: x.to }) : t(`qg.kind.${x.kind ?? 'start'}`), 'gsv.end', COLORS[questStatus(ix, tk)]));
    }
  }
  // стадии без входящих переходов — по порядку номеров друг за другом пунктиром не рисуем: только реальные связи
  const bp = createBlueprint({ name: titleOf(e, key) });
  bp.nodes = nodes.sort((a, b) => Number(a.props?.stage ?? -1) - Number(b.props?.stage ?? -1));
  bp.links = links;
  return autoLayout(bp, { gapX: 80, gapY: 16, width: () => 270, height: (nid) => 46 + 18 * (nodes.find((n) => n.id === nid)!.lines?.length ?? 0) });
}
