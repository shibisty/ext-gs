// Статистика: группы с поиском по названию.
import type { SaveDocument } from '@gsrjs/core';
import { h } from '../dom';
import { langTag, t } from '../i18n';

export function renderStats(root: HTMLElement, doc: SaveDocument): void {
  root.textContent = '';
  const items = doc.stats.reduce((n, g) => n + g.items.length, 0);
  if (!items) { root.append(h('p.hint', {}, t('stats.none'))); return; }
  const q = h('input', { type: 'search', placeholder: t('stats.filter'), autocomplete: 'off' });
  const box = h('div.stats');
  const draw = () => {
    const s = q.value.trim().toLowerCase();
    box.textContent = '';
    for (const g of doc.stats) {
      const list = g.items.filter((i) => !s || i.name.toLowerCase().includes(s));
      if (!list.length) continue;
      box.append(h('div.block', {}, h('h3', {}, `${g.title} (${list.length})`),
        h('table.grid', {}, h('tbody', {}, ...list.map((i) => h('tr', {}, h('td', {}, i.name), h('td.num', {}, i.value.toLocaleString(langTag()))))))));
    }
  };
  q.oninput = draw;
  root.append(h('div.toolbar', {}, q), box);
  draw();
}
