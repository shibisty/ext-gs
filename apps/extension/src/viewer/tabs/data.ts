// Данные: таблицы сущностей (поиск, фильтры, страницы, hex-дамп строки) и небольшие списки (плагины, блоки, инвентарь).
import type { EntityTable, SaveDocument, Scalar } from '@gsrjs/core';
import { h } from '../dom';
import { t } from '../i18n';

const PAGE = 100;
interface TableState { text: string; filters: Record<string, string>; page: number; cur: number | null }
const states = new WeakMap<EntityTable, TableState>();

function tableView(tb: EntityTable): HTMLElement {
  const st = states.get(tb) ?? { text: '', filters: {}, page: 0, cur: null };
  states.set(tb, st);
  const search = h('input', { type: 'search', placeholder: t('data.search'), autocomplete: 'off', value: st.text });
  const selects = tb.filters.map((f) => {
    const s = h('select', { 'aria-label': f.title },
      h('option', { value: '' }, `${f.title}: ${t('data.all', { n: tb.size })}`),
      ...f.options.map((o) => h('option', { value: o.value }, o.count !== undefined ? `${o.label} (${o.count})` : o.label)));
    s.value = st.filters[f.key] ?? '';
    s.onchange = () => { st.filters[f.key] = s.value; st.page = 0; draw(); };
    return s;
  });
  const body = h('tbody'), pager = h('div.pager'), hex = h('pre.hex', {}, t('data.pick'));
  const head = h('thead', {}, h('tr', {}, ...tb.columns.map((c) => h('th', { class: c.num ? 'num' : '' }, c.title))));
  const cell = (v: Scalar) => (v === null ? '' : String(v));
  const showDetail = (i: number) => { st.cur = i; hex.textContent = tb.detail(i); };
  function draw() {
    const rows = tb.query({ text: st.text, filters: st.filters });
    const pages = Math.max(1, Math.ceil(rows.length / PAGE));
    st.page = Math.min(st.page, pages - 1);
    body.textContent = '';
    for (const i of rows.slice(st.page * PAGE, (st.page + 1) * PAGE)) {
      const r = tb.row(i);
      const tr = h('tr.click', { class: st.cur === i ? 'cur' : '' }, ...tb.columns.map((c) => h('td', { class: [c.num ? 'num' : '', c.mono ? 'mono' : ''].join(' ').trim() }, cell(r[c.key] ?? null))));
      tr.onclick = () => { body.querySelector('tr.cur')?.classList.remove('cur'); tr.classList.add('cur'); showDetail(i); };
      body.append(tr);
    }
    const prev = h('button', { disabled: st.page === 0, onclick: () => { st.page--; draw(); } }, t('data.prev'));
    const next = h('button', { disabled: st.page >= pages - 1, onclick: () => { st.page++; draw(); } }, t('data.next'));
    pager.replaceChildren(prev, h('span', {}, t('data.page', { p: st.page + 1, n: pages, rows: rows.length })), next);
  }
  search.oninput = () => { st.text = search.value; st.page = 0; draw(); };
  draw();
  if (st.cur !== null) showDetail(st.cur);
  return h('div.block', { 'data-table': tb.id }, h('h3', {}, `${tb.title} (${tb.size})`),
    h('div.toolbar', {}, search, ...selects), h('div.scrollbox', {}, h('table.grid', {}, head, body)), pager, tb.note ? h('p.hint', {}, tb.note) : null, hex);
}

export function renderData(root: HTMLElement, doc: SaveDocument): void {
  root.textContent = '';
  for (const tb of doc.tables) root.append(tableView(tb));
  for (const [i, l] of doc.lists.entries()) {
    const table = h('table.grid', {}, h('thead', {}, h('tr', {}, ...l.columns.map((c) => h('th', {}, c)))),
      h('tbody', {}, ...l.rows.map((r) => h('tr', {}, ...r.map((v) => h('td', { class: typeof v === 'number' ? 'num' : '' }, v === null ? '' : String(v)))))));
    root.append(h('details.list.block', { open: i === 0, 'data-list': l.id }, h('summary', {}, l.title), h('div.scrollbox', {}, table), l.note ? h('p.hint', {}, l.note) : null));
  }
}
