// Диагностика: проверки структуры от модуля игры и пересборка без изменений (round-trip).
import type { SaveDocument } from '@gsrjs/core';
import { h } from '../dom';
import { t } from '../i18n';

export function renderDiag(root: HTMLElement, doc: SaveDocument): void {
  root.textContent = '';
  for (const n of doc.notes) root.append(h('div.note', {}, '⚠ ', n));
  root.append(h('div.block', {}, h('h3', {}, t('diag.structure')),
    h('table.kv', {}, ...doc.diagnostics.map((d) => h('tr', {}, h('td', {}, d.label), h('td', { class: d.ok === true ? 'ok' : d.ok === false ? 'bad' : '' }, (d.ok === true ? '✓ ' : d.ok === false ? '✗ ' : '') + d.value))))));
  const out = h('div.info');
  const rt = doc.roundTrip;
  const btn = h('button', { title: t('diag.rt.t'), disabled: !rt }, t('diag.rt'));
  btn.onclick = async () => {
    out.textContent = '…';
    try { const r = await rt!(); out.textContent = r.lines.join('\n'); out.className = 'info ' + (r.identical ? 'ok' : 'bad'); }
    catch (e) { out.textContent = '✗ ' + (e as Error).message; out.className = 'info bad'; }
  };
  root.append(h('div.block', {}, h('h3', {}, t('diag.rt.title')), rt ? h('div.row', {}, btn) : h('p.hint', {}, t('diag.rt.none')), out));
}
