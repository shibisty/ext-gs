// Стартовое окно: карточки игр по группам, поиск; выбор открывает просмотр сейвов этой игры.
import { type SaveGame } from '@gsrjs/core';
import { gameText } from './i18n';
import { h } from './dom';
import { t } from './i18n';

export interface StartScreen {
  show(current: string | null, canGoBack?: boolean): void;
  hide(): void;
  readonly visible: boolean;
  refresh(): void;
}

export function createStartScreen(root: HTMLElement, grid: HTMLElement, filter: HTMLInputElement, back: HTMLButtonElement, games: readonly SaveGame[], onPick: (id: string) => void): StartScreen {
  let last: string | null = null;
  const render = () => {
    const q = filter.value.trim().toLowerCase();
    grid.textContent = '';
    for (const group of [...new Set(games.map((g) => g.group))]) {
      const list = games.filter((g) => { const x = gameText(g); return g.group === group && (!q || `${x.title} ${g.title} ${g.id} ${x.hint}`.toLowerCase().includes(q)); });
      if (!list.length) continue;
      const box = h('div.cards');
      for (const g of list) {
        const x = gameText(g);
        const badge = g.status && g.status !== 'stable' ? h('span.badge', {}, t(g.status === 'beta' ? 'badge.beta' : 'badge.untested')) : null;
        box.append(h('button.card', { class: g.id === last ? 'last' : '', title: x.hint, 'data-game': g.id, onclick: () => onPick(g.id) },
          h('span.ic', {}, g.icon ?? '💾'),
          h('span.t', {}, h('b', {}, x.title, badge), h('small', {}, g.id === last ? t('start.last') : x.hint))));
      }
      grid.append(h('h3', {}, gameText(list[0]!).group), box);
    }
    if (!grid.childElementCount) grid.textContent = t('start.none');
  };
  filter.oninput = render;
  filter.onkeydown = (e) => { if (e.key === 'Enter') grid.querySelector<HTMLButtonElement>('.card')?.click(); };
  const hide = () => { root.hidden = true; };
  back.onclick = hide;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden && !back.hidden) hide(); });
  return {
    show(current, canGoBack = false) { last = current; back.hidden = !canGoBack; root.hidden = false; render(); filter.focus(); },
    hide,
    refresh: () => { if (!root.hidden) render(); },
    get visible() { return !root.hidden; },
  };
}
