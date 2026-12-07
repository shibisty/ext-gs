// Окно «Специальные возможности»: настройки применяются сразу. В режиме приветствия (первый запуск после установки)
// у окна свой заголовок и кнопки «Начать тур» / «Пропустить тур»; при закрытии запоминается, что приветствие показано.
import { h } from './dom';
import { t } from './i18n';
import { reset, setOnboarded, settings, TEXT_SIZES, update, type A11ySettings } from './a11y';

let dlg: HTMLDialogElement | null = null;

export function openA11yDialog(opts: { welcome?: boolean; startTour(): void }): void {
  dlg?.remove();
  const welcome = !!opts.welcome;
  const s = settings();
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const sizeOut = h('output.a11y-val', { id: 'a11ySizeVal' }, pct(s.textSize));
  const size = h('input', {
    type: 'range', id: 'a11ySize', min: 0, max: TEXT_SIZES.length - 1, step: 1,
    value: Math.max(0, TEXT_SIZES.findIndex((v) => v >= s.textSize - 0.01)), 'aria-describedby': 'a11ySizeVal',
    oninput: () => { const v = TEXT_SIZES[Number(size.value)]!; update({ textSize: v }); sizeOut.textContent = pct(v); size.setAttribute('aria-valuetext', pct(v)); },
  });
  size.setAttribute('aria-valuetext', pct(s.textSize));
  const box = (key: keyof Omit<A11ySettings, 'textSize'>, label: string, hint: string) => {
    const id = `a11y-${key}`;
    return h('div.a11y-opt', {},
      h('input', { type: 'checkbox', id, checked: s[key], 'aria-describedby': `${id}-h`, onchange: (e: Event) => update({ [key]: (e.target as HTMLInputElement).checked }) }),
      h('label', { htmlFor: id }, label),
      h('p.hint', { id: `${id}-h` }, hint));
  };
  const close = () => { if (welcome) setOnboarded(); dlg?.close(); };
  const title = h('h2.a11y-title', { id: 'a11yTitle' }, t(welcome ? 'a11y.welcome' : 'a11y.title'));
  dlg = h('dialog.a11y-dlg', { id: 'dlgA11y', 'aria-labelledby': 'a11yTitle' },
    title,
    welcome ? h('p', {}, t('a11y.welcome.t')) : null,
    h('div.a11y-opt.a11y-size', {}, h('label', { htmlFor: 'a11ySize' }, t('a11y.size')), size, sizeOut),
    box('contrast', t('a11y.contrast'), t('a11y.contrast.t')),
    box('readableFont', t('a11y.font'), t('a11y.font.t')),
    box('reduceMotion', t('a11y.motion'), t('a11y.motion.t')),
    box('focusRing', t('a11y.focus'), t('a11y.focus.t')),
    h('details.a11y-keys', {}, h('summary', {}, t('a11y.keys')),
      h('ul.plain', {}, ...['a11y.k.tab', 'a11y.k.esc', 'a11y.k.map', 'a11y.k.drop'].map((k) => h('li', {}, t(k))))),
    h('div.a11y-btns', {},
      h('button', { type: 'button', onclick: () => { reset(); openA11yDialog(opts); } }, t('a11y.reset')),
      h('span.spacer'),
      h('button', { type: 'button', id: 'a11yTour', onclick: () => { close(); opts.startTour(); } }, t('a11y.tour')),
      h('button.primary', { type: 'button', id: 'a11yDone', onclick: close }, t(welcome ? 'a11y.skip' : 'a11y.done'))));
  dlg.addEventListener('cancel', () => { if (welcome) setOnboarded(); });
  dlg.addEventListener('close', () => dlg?.remove());
  document.body.append(dlg);
  dlg.showModal();
  (dlg.querySelector<HTMLElement>('#a11ySize'))?.focus();
}
