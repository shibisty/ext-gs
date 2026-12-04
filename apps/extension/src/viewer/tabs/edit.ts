// Редактор: поля модуля игры по группам (числа — с ползунками, флажки), добавление предметов из каталога,
// места на карте и задания; предпросмотр с проверкой (собранный файл перечитывается) и скачивание.
import { diffSnapshots, formatOp, type EditField, type SaveDocument } from '@gsrjs/core';
import { downloadBytes, h, num } from '../dom';
import { t } from '../i18n';

export interface CatalogItem { id: number; name: string; type: string; value?: number; weight?: number; edid?: string; plugin?: string }
export interface MarkerItem { id: number; name: string; group: string; groupTitle: string }

export interface EditContext {
  /** Открыть собранный файл тем же модулем (для предпросмотра). */
  reopen(bytes: Uint8Array, name: string, extra?: { name: string; bytes: Uint8Array }[]): Promise<SaveDocument>;
  status(msg: string, err?: boolean): void;
  /** Название объекта игры по FormID (из каталога или таблицы названий), если известно. */
  nameOf?(id: number): string | undefined;
  /** Максимум для ползунка поля объекта (например, максимум репутации фракции). */
  maxOf?(id: number): number | undefined;
  /** Предметы, которые можно добавить (FormID — в нумерации этого сейва). */
  items?(): CatalogItem[];
  /** Места на карте. */
  places?(): MarkerItem[];
}

type Section = 'values' | 'items' | 'places' | 'quests';
let section: Section = 'values';
const picked = new Map<number, number>(); // выбранные в списке предметы: id → количество

export function renderEdit(root: HTMLElement, doc: SaveDocument, ctx: EditContext): void {
  root.textContent = '';
  const m = doc.edit;
  if (!m) { root.append(h('p.hint', {}, t('edit.none'))); return; }
  const count = h('span.muted'), ops = h('div'), body = h('div');
  const q = h('input', { type: 'search', placeholder: t('edit.filter'), autocomplete: 'off' });
  q.style.maxWidth = '220px';
  // флажки — задания (Fallout: у поля есть ref записи QUST) или флажки и действия над объектами (двери, монстры, предметы)
  const questLike = !!m.quests || m.fields().some((f) => f.kind === 'bool' && f.ref !== undefined);
  const nChanges = () => m.dirty().length + (m.additions?.list().length ?? 0) + (m.markers?.changed().size ?? 0) + (m.quests?.list().length ?? 0) + (m.pending?.count() ?? 0);
  const updateCount = () => { count.textContent = t('edit.changed', { n: nChanges() }); };
  const nameOf = (id: number) => ctx.nameOf?.(id) ?? `0x${id.toString(16).toUpperCase().padStart(8, '0')}`;
  const labelOf = (f: EditField) => {
    const base = (f.ref !== undefined && ctx.nameOf?.(f.ref)) || f.label;
    return f.labelSuffix ? `${base} — ${f.labelSuffix}` : base;
  };
  const build = async (fn: (bytes: Uint8Array) => Promise<void>) => {
    ctx.status(t('edit.building'));
    try { await fn(await m.build()); } catch (e) { ctx.status(t('status.error', { error: (e as Error).message }), true); }
  };

  // ---------- предпросмотр: собрать, перечитать, сверить ----------
  const preview = () => build(async (bytes) => {
    const next = await ctx.reopen(bytes, m.fileName(), m.outputs?.() ?? []);
    const list = diffSnapshots(await doc.snapshot(), await next.snapshot());
    const after = new Map((next.edit?.fields() ?? []).map((f) => [f.key, f.value]));
    const eq = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.fround(a) === Math.fround(b) : a === b);
    type Check = { text: string; ok: boolean; got?: string };
    const checks: Check[] = m.dirty().map((f) => ({ text: `${labelOf(f)}: ${shown(f, f.original)} → ${shown(f, f.value)}`, ok: eq(after.get(f.key), f.value), got: String(after.get(f.key)) }));
    const before = new Map((doc.inventory ?? []).map((i) => [i.id, 0])), invNow = new Map<number, number>();
    for (const i of doc.inventory ?? []) before.set(i.id, (before.get(i.id) ?? 0) + i.count);
    for (const i of next.inventory ?? []) invNow.set(i.id, (invNow.get(i.id) ?? 0) + i.count);
    for (const a of m.additions?.list() ?? []) checks.push({ text: t('edit.addCheck', { name: nameOf(a.id), n: a.count }), ok: (invNow.get(a.id) ?? 0) >= (before.get(a.id) ?? 0) + a.count });
    const vis = new Set(next.visited ?? []), known = new Set(next.known ?? []);
    for (const [id, st] of m.markers?.changed() ?? []) checks.push({ text: `${nameOf(id)}: ${t(`edit.place.${st}`)}`, ok: st === 2 ? vis.has(id) : st === 1 ? known.has(id) && !vis.has(id) : !vis.has(id) && !known.has(id) });
    if (m.quests?.list().length) {
      let rep;
      try { rep = m.quests.preview(); } catch { rep = null; }
      const nq = new Map((next.quests ?? []).map((x) => [x.id, x]));
      for (const x of rep?.quests ?? []) {
        const got = nq.get(x.quest), op = m.quests.list().find((o) => o.quest === x.quest);
        if (!op) continue;
        checks.push({ text: `${nameOf(x.quest)}: ${op.reset ? t('edit.questReset') : t('edit.questStages', { s: op.stages.join(', ') })}`, ok: !!got && got.completed === x.completed });
      }
    }
    const okN = checks.filter((c) => c.ok).length;
    const verify = h('div.block.verify', { class: okN === checks.length ? 'good' : 'bad' },
      h('h3', {}, t(okN === checks.length ? 'edit.verifyOk' : 'edit.verifyBad', { ok: okN, n: checks.length })),
      h('ul.plain', {}, ...checks.map((c) => h('li', {}, c.text, c.ok ? h('span.ok', {}, ' ✓') : h('span.bad', {}, ` ✗${c.got ? ` (${c.got})` : ''}`)))));
    ops.replaceChildren(verify, h('details', {}, h('summary', {}, t('edit.ops', { n: list.length })),
      list.length ? h('ul.ops', {}, ...list.slice(0, 300).map((o) => h('li', {}, formatOp(o))), list.length > 300 ? h('li', {}, t('edit.more', { n: list.length - 300 })) : null) : h('p.hint', {}, t('edit.noOps'))));
    ctx.status('');
  });
  const save = () => build(async (bytes) => {
    downloadBytes(bytes, m.fileName());
    const extra = m.outputs?.() ?? [];
    for (const f of extra) downloadBytes(f.bytes, f.name);
    ctx.status(t('status.saved', { name: [m.fileName(), ...extra.map((f) => f.name)].join(', ') }));
  });

  // ---------- поле: текст, ползунок, флажок ----------
  const fieldRow = (f: EditField) => {
    const wrap = h('div', { style: 'display:contents' });
    const msg = h('div.msg');
    const mark = () => wrap.classList.toggle('dirty', m.dirty().some((d) => d.key === f.key));
    const apply = (v: string | number) => {
      try { m.set(f.key, v); wrap.classList.remove('err'); msg.remove(); return true; }
      catch (e) { wrap.classList.add('err'); msg.textContent = (e as Error).message; wrap.append(msg); return false; }
      finally { mark(); updateCount(); }
    };
    let ctl: HTMLElement;
    if (f.options) {
      const sel = h('select', { 'data-key': f.key, 'aria-label': labelOf(f) }, ...f.options.map((o) => h('option', { value: String(o.value) }, o.label)));
      sel.value = String(f.value);
      sel.onchange = () => apply(Number(sel.value));
      ctl = h('div.ctl', {}, sel);
    } else if (f.kind === 'bool') {
      const cb = h('input', { type: 'checkbox', checked: Number(f.value) === 1, 'data-key': f.key, 'aria-label': labelOf(f) });
      cb.onchange = () => apply(cb.checked ? 1 : 0);
      ctl = h('label.ctl.check', {}, cb, h('span', {}, t(Number(f.value) === 1 ? 'edit.yes' : 'edit.no')));
      cb.addEventListener('change', () => { ctl.lastChild!.textContent = t(cb.checked ? 'edit.yes' : 'edit.no'); });
    } else {
      const input = h('input', { type: 'text', inputMode: f.kind === 'string' ? 'text' : 'decimal', value: shown(f, f.value), 'data-key': f.key, 'aria-label': labelOf(f) });
      if (f.slider && f.min !== undefined && f.max !== undefined) {
        const max = (f.ref !== undefined && ctx.maxOf?.(f.ref)) || f.max;
        const range = h('input', { type: 'range', min: f.min, max: Math.max(max, Number(f.value)), step: f.step ?? 1, value: Number(f.value), 'aria-label': labelOf(f), tabIndex: -1 });
        range.oninput = () => { input.value = range.value; apply(range.value); };
        input.onchange = () => { if (apply(input.value)) range.value = input.value; };
        ctl = h('div.ctl.slide', {}, range, input);
      } else {
        input.onchange = () => apply(input.value);
        ctl = h('div.ctl', {}, input);
      }
    }
    wrap.append(h('span.lbl', { title: f.ref !== undefined ? `0x${f.ref.toString(16).toUpperCase().padStart(8, '0')}` : f.hint ?? '' }, labelOf(f)), ctl, h('span.orig', {}, t('edit.orig', { v: shown(f, f.original) })));
    mark();
    return wrap;
  };
  const groupsOf = (list: EditField[]) => {
    const byGroup = new Map<string, EditField[]>();
    for (const f of list) { const a = byGroup.get(f.group) ?? []; a.push(f); byGroup.set(f.group, a); }
    return [...byGroup].map(([g, fs]) => {
      const hint = fs.find((f) => f.hint)?.hint;
      return h('div.block', {}, h('h3', {}, g), hint ? h('p.hint', {}, hint) : null, h('div.fields', {}, ...fs.map(fieldRow)));
    });
  };
  const match = (text: string) => { const s = q.value.trim().toLowerCase(); return !s || text.toLowerCase().includes(s); };

  // ---------- разделы ----------
  const pendingBlock = () => { const d = m.pending?.describe?.() ?? []; return d.length ? [h('div.block', {}, h('h3', {}, t('edit.otherOps', { n: d.length })), h('p.hint', {}, t('edit.otherOpsHint')), h('ul.plain.small.mono', {}, ...d.map((x) => h('li', {}, x))))] : []; };
  const values = () => body.replaceChildren(...pendingBlock(), ...groupsOf(m.fields().filter((f) => f.kind !== 'bool' && (match(labelOf(f)) || match(f.group)))));

  const quests = () => {
    const list = m.fields().filter((f) => f.kind === 'bool' && match(labelOf(f))).sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
    const qm = m.quests, opsList = qm?.list() ?? [];
    const planned = opsList.length ? h('div.block', {}, h('h3', {}, t('edit.questOps', { n: opsList.length })), h('p.hint', {}, t('edit.questOpsHint')),
      h('ul.plain.pending', {}, ...opsList.map((o, i) => h('li', {}, h('b', {}, nameOf(o.quest)), ' — ', o.reset ? t('edit.questReset') : t('edit.questStages', { s: o.stages.join(', ') }), ' ',
        h('button.linklike', { type: 'button', onclick: () => { qm!.remove(i); quests(); updateCount(); } }, t('edit.remove')))))) : null;
    body.replaceChildren(...(planned ? [planned] : []), h('div.block.warn-block', {}, h('p', {}, t(qm ? 'edit.questsTree' : questLike ? 'edit.questsWarn' : 'edit.flagsHint'))), ...groupsOf(list));
  };

  const items = () => {
    const a = m.additions;
    if (!a) { body.replaceChildren(h('p.hint', {}, t('edit.noAdd'))); return; }
    const all = (ctx.items?.() ?? []).filter((x) => a.canAdd(x.id));
    if (!all.length) { body.replaceChildren(h('p.hint', {}, t('edit.noCatalog'))); return; }
    const target = h('select', {}, ...a.targets.map((x) => h('option', { value: x.key }, x.ref !== undefined ? ctx.nameOf?.(x.ref) ?? x.label : x.label)));
    if (a.targets.length > 0) target.value = a.targets[0]!.key;
    const typeSel = h('select', {}, h('option', { value: '' }, t('edit.allTypes')), ...[...new Set(all.map((x) => x.type))].sort().map((ty) => h('option', { value: ty }, t(`edit.type.${ty}`))));
    const list = h('div.pick-list'), addBtn = h('button.primary', { type: 'button' });
    const pend = h('div');
    const drawPending = () => {
      const p = a.list();
      pend.replaceChildren(p.length ? h('div.block', {}, h('h3', {}, t('edit.pending', { n: p.length })),
        h('ul.plain.pending', {}, ...p.map((x, i) => h('li', {}, h('b', {}, nameOf(x.id)), ` × ${num(x.count)}`, a.targets.length > 1 ? h('span.muted', {}, ` → ${a.targets.find((tg) => tg.key === x.target)?.label ?? x.target}`) : null,
          h('button.linklike', { type: 'button', onclick: () => { a.remove(i); drawPending(); updateCount(); } }, t('edit.remove')))))) : '');
    };
    const drawList = () => {
      const ty = typeSel.value;
      const found = all.filter((x) => (!ty || x.type === ty) && (match(x.name) || match(x.edid ?? '')));
      const shownList = found.slice(0, 200);
      list.replaceChildren(
        h('div.pick-head', {}, h('span', {}), h('span', {}, t('ch.col.item')), h('span', {}, t('edit.col.type')), h('span.r', {}, t('ch.col.value')), h('span.r', {}, t('edit.col.qty'))),
        ...shownList.map((x) => {
          const cb = h('input', { type: 'checkbox', checked: picked.has(x.id), 'aria-label': x.name });
          const qty = h('input', { type: 'number', min: 1, max: 999999, value: picked.get(x.id) ?? defaultQty(x.type), 'aria-label': t('edit.col.qty') });
          const sync = () => { if (cb.checked) picked.set(x.id, Math.max(1, Math.min(999999, Number(qty.value) || 1))); else picked.delete(x.id); addBtn.textContent = t('edit.addPicked', { n: picked.size }); addBtn.disabled = !picked.size; };
          cb.onchange = sync; qty.oninput = () => { if (!cb.checked) cb.checked = true; sync(); };
          return h('label.pick-row', { class: cb.checked ? 'on' : '' }, cb,
            h('span', {}, x.name, h('span.muted.small.edid', {}, ` ${x.edid ?? ''}${x.plugin ? ` · ${x.plugin.replace(/\.es[mp]$/i, '')}` : ''}`)),
            h('span.muted.small', {}, t(`edit.type.${x.type}`)), h('span.r.mono.small', {}, x.value !== undefined ? num(x.value) : '—'), qty);
        }),
        found.length > shownList.length ? h('p.hint', {}, t('edit.moreFound', { n: found.length - shownList.length })) : '');
      addBtn.textContent = t('edit.addPicked', { n: picked.size }); addBtn.disabled = !picked.size;
    };
    addBtn.onclick = () => {
      for (const [id, n] of picked) a.add(target.value, id, n);
      picked.clear(); drawList(); drawPending(); updateCount();
    };
    typeSel.onchange = drawList;
    body.replaceChildren(h('div.block', {},
      h('div.title-row', {}, h('h3', {}, t('edit.addTitle')), h('span.spacer'), a.targets.length > 1 ? target : null, typeSel, addBtn),
      h('p.hint', {}, t('edit.addHint')), list), pend);
    drawList(); drawPending();
  };

  const places = () => {
    const mk = m.markers, all = ctx.places?.() ?? [];
    if (!mk || !all.length) { body.replaceChildren(h('p.hint', {}, t('edit.noPlaces'))); return; }
    const list = all.filter((x) => match(x.name) || match(x.groupTitle));
    const orig = (id: number) => mk.original(id);
    const row = (x: MarkerItem) => {
      const st = mk.state(x.id), cb = h('input', { type: 'checkbox', checked: st === 2, 'aria-label': x.name });
      const label = h('span.muted.small', {}, t(`edit.place.${st}`));
      cb.onchange = () => {
        const was = orig(x.id);
        mk.set(x.id, cb.checked ? 2 : was === 2 ? 1 : was);
        label.textContent = t(`edit.place.${mk.state(x.id)}`);
        el.classList.toggle('dirty', mk.changed().has(x.id)); updateCount();
      };
      const el = h('label.pick-row.place', { class: mk.changed().has(x.id) ? 'dirty' : '' }, cb, h('span', {}, x.name), h('span.muted.small', {}, x.groupTitle), label);
      return el;
    };
    const setAll = (on: boolean) => { for (const x of list) { const was = orig(x.id); mk.set(x.id, on ? 2 : was === 2 ? 1 : was); } places(); updateCount(); };
    const disc = all.filter((x) => mk.state(x.id) === 2).length;
    body.replaceChildren(h('div.block', {},
      h('div.title-row', {}, h('h3', {}, t('edit.placesTitle', { d: disc, n: all.length })), h('span.spacer'),
        h('button', { type: 'button', onclick: () => setAll(true) }, t('edit.openAll')), h('button', { type: 'button', onclick: () => { mk.reset(); places(); updateCount(); } }, t('edit.resetPlaces'))),
      h('p.hint', {}, t('edit.placesHint')),
      h('div.pick-list.places', {}, ...list.map(row))));
  };

  const sections: { id: Section; on: boolean }[] = [
    { id: 'values', on: true },
    { id: 'items', on: !!m.additions },
    { id: 'places', on: !!m.markers && !!ctx.places?.().length },
    { id: 'quests', on: m.fields().some((f) => f.kind === 'bool') || !!m.quests?.list().length },
  ];
  if (!sections.find((x) => x.id === section)?.on) section = 'values';
  const nav = h('div.seg-row', { role: 'tablist' });
  const draw = () => {
    nav.replaceChildren(...sections.filter((x) => x.on).map((x) => h('button.seg', { type: 'button', role: 'tab', class: x.id === section ? 'on' : '', 'aria-selected': String(x.id === section), onclick: () => { section = x.id; draw(); } }, t(x.id === 'quests' && !questLike ? 'edit.sec.flags' : `edit.sec.${x.id}`))));
    ({ values, items, places, quests })[section]();
  };
  q.oninput = draw;
  root.append(
    h('div.editbar', {}, nav, q, count, h('span.spacer'),
      h('button', { onclick: () => { m.reset(); picked.clear(); draw(); updateCount(); ops.textContent = ''; } }, t('edit.reset')),
      h('button', { onclick: () => void preview() }, t('edit.preview')),
      h('button.primary', { onclick: () => void save() }, t('edit.save'))),
    h('p.hint', {}, t('edit.backup')), ops, body);
  draw(); updateCount();
}

/** Число без лишних знаков после запятой (f32 → 665, а не 665.0000610…). */
function shown(f: EditField, v: string | number): string {
  if (f.options) return f.options.find((o) => o.value === Number(v))?.label ?? String(v);
  if (f.kind === 'bool') return t(Number(v) === 1 ? 'edit.yes' : 'edit.no');
  if (f.kind === 'float' && typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  return String(v);
}

const defaultQty = (type: string) => (type === 'AMMO' ? 50 : 1);
