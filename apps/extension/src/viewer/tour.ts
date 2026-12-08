// Тур по окну: подсветка части окна («дырка» в затемнении) и карточка с пояснением рядом. Сначала стартовое окно
// (выбор игры), затем окно просмотра — если игра ещё не выбрана, оно показывается на время тура и потом прячется.
// Клавиши: → / Enter — дальше, ← — назад, Esc — выйти; фокус не выходит из карточки. Скрытые части пропускаются.
import { h } from './dom';
import { t } from './i18n';
import { settings } from './a11y';

interface Step { sel: string; key: string; screen: 'start' | 'app' }
const STEPS: Step[] = [
  { sel: '#gameGrid', key: 'games', screen: 'start' },
  { sel: '#gameFilter', key: 'search', screen: 'start' },
  { sel: '#startHelp', key: 'help', screen: 'start' },
  { sel: '#btnGame', key: 'game', screen: 'app' },
  { sel: '#btnOpen', key: 'open', screen: 'app' },
  { sel: '#tabs', key: 'tabs', screen: 'app' },
  { sel: '[data-tab="map"]', key: 'map', screen: 'app' },
  { sel: '[data-tab="edit"]', key: 'edit', screen: 'app' },
  { sel: '#fileBox', key: 'file', screen: 'app' },
  { sel: '#namesBox', key: 'names', screen: 'app' },
  { sel: 'label.enc', key: 'enc', screen: 'app' },
  { sel: '#topHelp', key: 'settings', screen: 'app' },
];

let active: (() => void) | null = null;
export const tourActive = (): boolean => !!active;

const visible = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

export function startTour(): void {
  active?.();
  const start = document.getElementById('start')!, app = document.getElementById('app')!;
  const was = { start: start.hidden, app: app.hidden };
  const prevFocus = document.activeElement as HTMLElement | null;
  const show = (screen: Step['screen']) => { start.hidden = screen !== 'start'; app.hidden = screen !== 'app'; };
  const steps = STEPS.filter((s) => { show(s.screen); return visible(document.querySelector(s.sel)); });
  if (!steps.length) { start.hidden = was.start; app.hidden = was.app; return; }
  let i = 0;
  const hole = h('div.tour-hole', { 'aria-hidden': 'true' });
  const title = h('h2.tour-title', { id: 'tourTitle' });
  const text = h('p.tour-text', { id: 'tourText' });
  const count = h('span.muted.small');
  const back = h('button', { type: 'button', onclick: () => go(i - 1) }, t('tour.back'));
  const next = h('button.primary', { type: 'button', onclick: () => (i === steps.length - 1 ? end() : go(i + 1)) });
  const card = h('div.tour-card', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tourTitle', 'aria-describedby': 'tourText', tabindex: -1 },
    title, text, h('div.tour-btns', {}, count, h('span.spacer'), h('button', { type: 'button', onclick: () => end() }, t('tour.close')), back, next));
  const layer = h('div.tour', {}, hole, card);
  document.body.append(layer);

  const place = () => {
    const s = steps[i]!;
    const el = document.querySelector<HTMLElement>(s.sel);
    if (!el) return;
    const r = el.getBoundingClientRect(), pad = 6;
    Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const cw = Math.min(380, window.innerWidth - 24), ch = card.offsetHeight || 180;
    let top = r.bottom + 14;
    if (top + ch > window.innerHeight - 8) top = r.top - ch - 14;
    if (top < 8) top = Math.min(window.innerHeight - ch - 8, Math.max(8, r.top + 8));
    const left = Math.min(window.innerWidth - cw - 12, Math.max(12, r.left));
    Object.assign(card.style, { width: `${cw}px`, left: `${left}px`, top: `${top}px` });
  };
  const go = (n: number) => {
    if (n < 0 || n >= steps.length) return;
    i = n;
    const s = steps[i]!;
    show(s.screen);
    const el = document.querySelector<HTMLElement>(s.sel);
    el?.scrollIntoView({ block: 'nearest', behavior: settings().reduceMotion ? 'auto' : 'smooth' });
    title.textContent = t(`tour.s.${s.key}`);
    text.textContent = t(`tour.s.${s.key}.t`);
    count.textContent = t('tour.count', { n: i + 1, all: steps.length });
    back.disabled = i === 0;
    next.textContent = t(i === steps.length - 1 ? 'tour.finish' : 'tour.next');
    place();
    requestAnimationFrame(place);
    next.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const rtl = document.documentElement.dir === 'rtl'; // справа налево «вперёд» — стрелка влево
    const fwd = rtl ? 'ArrowLeft' : 'ArrowRight', bwd = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); return; }
    if (e.key === fwd || (e.key === 'Enter' && document.activeElement === document.body)) { e.preventDefault(); e.stopPropagation(); if (i === steps.length - 1) end(); else go(i + 1); return; }
    if (e.key === bwd) { e.preventDefault(); e.stopPropagation(); go(i - 1); return; }
    if (e.key === 'Tab') {
      // фокус остаётся в карточке
      const f = [...card.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const at = f.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    }
  };
  const end = () => {
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    layer.remove();
    start.hidden = was.start; app.hidden = was.app;
    active = null;
    prevFocus?.focus?.();
  };
  active = end;
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', place);
  go(0);
}
