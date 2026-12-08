// Вкладка «Персонаж»: S.P.E.C.I.A.L., опыт и карма, потребности и конечности, перки и черты, инвентарь с ценой и весом.
// Названия, цены и вес — из каталога игры (папка Data); без него видны только FormID и количества.
import { catalogGet, hex8, type CatalogEntry, type GameCatalog, type SaveDocument } from '@gsrjs/core';
import { h, num } from '../dom';
import { langTag, t } from '../i18n';

export interface CharacterContext { catalog: GameCatalog | null; pickData(): void; busy: string | null }

const CATS: { id: string; types: string[] }[] = [
  { id: 'weapons', types: ['WEAP'] },
  { id: 'apparel', types: ['ARMO'] },
  { id: 'aid', types: ['ALCH', 'INGR'] },
  { id: 'ammo', types: ['AMMO'] },
  { id: 'misc', types: ['MISC', 'KEYM', 'BOOK', 'NOTE', 'IMOD', 'CMNY', 'CHIP', 'CCRD', 'CDCK'] },
];
let query = '';

export function renderCharacter(root: HTMLElement, doc: SaveDocument, c: CharacterContext): void {
  root.textContent = '';
  const ch = doc.character, cat = c.catalog;
  const get = (id: number): CatalogEntry | undefined => catalogGet(cat, doc.loadOrder, id);

  // без каталога вкладка наполовину пустая — просим папку Data крупно, а не мелкой строкой
  const cta = () => h('div.cta', {},
    h('div', {}, h('b', {}, t('ch.ctaTitle')), h('p.small.muted', {}, t('ch.noCatalog'))),
    h('button.primary', { type: 'button', onclick: c.pickData, disabled: !!c.busy }, c.busy ?? t('ch.pickData')));
  if (!cat) root.append(cta());

  if (ch) {
    // ---------- S.P.E.C.I.A.L. ----------
    root.append(h('div.block', {},
      h('h2.display.h2', {}, t('ch.special')),
      h('div.special', {}, ...ch.attributes.map((a) => h('div.sp-tile', { title: a.mod ? t('ch.modHint', { v: a.value + a.mod }) : '' },
        h('span.sp-letter', {}, a.label[0] ?? ''), h('span.sp-value', {}, String(a.value)), h('span.small.muted', {}, a.label),
        a.mod ? h('span.sp-mod', {}, `${a.mod > 0 ? '+' : ''}${a.mod}`) : null)))));

    // ---------- прогресс, потребности, конечности ----------
    const group = (g: string) => ch.values.filter((v) => v.group === g);
    const meter = (v: (typeof ch.values)[number], invert = false) => {
      const lo = v.min ?? 0, hi = v.max ?? 100, frac = Math.max(0, Math.min(1, (v.value - lo) / (hi - lo || 1)));
      return h('div.meter', {},
        h('div.meter-head', {}, h('span', {}, v.label), h('span.mono', {}, num(v.value), v.max !== undefined && v.group !== 'progress' ? h('span.muted', {}, ` / ${num(v.max)}`) : null)),
        h('div.bar-track', {}, h('i', { style: `width:${(frac * 100).toFixed(1)}%;background:var(--${invert ? (frac > 0.6 ? 'err' : frac > 0.3 ? 'bad' : 'accent2') : frac < 0.5 ? 'bad' : 'accent2'})` })),
        v.text ? h('span.small.muted', {}, v.text) : null);
    };
    const prog = group('progress');
    root.append(h('section.ov-grid', {},
      h('div.block', {}, h('h2.display.h2', {}, t('ch.progress')),
        ...prog.map((v) => v.key === 'level'
          ? h('p.kpi-value.level', {}, `${v.label} ${v.value}`)
          : v.key === 'karma' ? karmaMeter(v) : meter(v))),
      group('needs').length ? h('div.block', {}, h('h2.display.h2', {}, t('ch.needs')), ...group('needs').map((v) => meter(v, true)), h('p.hint', {}, t('ch.needsHint'))) : null,
      group('limbs').length ? h('div.block', {}, h('h2.display.h2', {}, t('ch.limbs')), ...group('limbs').map((v) => meter(v))) : null));

    // ---------- навыки ----------
    if (ch.skills?.length) {
      const total = ch.skills.reduce((a, x) => a + x.invested, 0), top = Math.max(100, ...ch.skills.map((x) => x.base + x.invested + Math.max(0, x.bonus)));
      const list = [...ch.skills].sort((a, b) => b.invested - a.invested || b.base - a.base);
      root.append(h('div.block', {},
        h('div.title-row', {}, h('h2.display.h2', {}, t('ch.skills')), h('span.muted', {}, t('ch.skillsTotal', { n: total }))),
        h('ul.plain.skills', {}, ...list.map((x) => h('li.skill', {},
          h('span.skill-name', {}, x.label),
          h('div.skill-bar', { role: 'img', 'aria-label': t('ch.skillAria', { base: x.base, inv: x.invested, bonus: x.bonus }) },
            h('i.base', { style: `width:${(x.base / top) * 100}%` }),
            x.invested ? h('i.inv', { style: `width:${(x.invested / top) * 100}%` }) : null,
            x.bonus > 0 ? h('i.bonus', { style: `width:${(x.bonus / top) * 100}%` }) : null),
          h('span.mono.small.skill-nums', {}, `${x.base}`, x.invested ? h('b.inv-t', {}, ` +${x.invested}`) : null, x.bonus ? h('span.bonus-t', {}, ` ${x.bonus > 0 ? '+' : ''}${x.bonus}`) : null)))),
        h('p.hint', {}, h('span.key.base'), ' ', t('ch.skillBase'), '  ', h('span.key.inv'), ' ', t('ch.skillInv'), '  ', h('span.key.bonus'), ' ', t('ch.skillBonus')),
        h('p.hint', {}, t('ch.skillTags'))));
    }

    // ---------- перки ----------
    // самый длинный список — перки игрока; остальные (перки спутников и т. п.) — отдельно
    const perkLists = ch.rankLists.filter((l) => cat && l.every((x) => get(x.id)?.type === 'PERK')).sort((a, b) => b.length - a.length);
    const seen = new Set<number>();
    const take = (l: { id: number; rank: number }[]) => l.filter((x) => !seen.has(x.id) && seen.add(x.id)).map((x) => ({ ...x, e: get(x.id) }));
    const perks = take(perkLists[0] ?? []), extra = perkLists.slice(1).flatMap(take);
    const traits = perks.filter((p) => p.e?.trait), normal = perks.filter((p) => !p.e?.trait);
    const perkCard = (p: (typeof perks)[number]) => h('li.perk', {},
      h('div.perk-head', {}, h('b', {}, p.e?.name || hex8(p.id)), p.rank > 1 ? h('span.badge2', {}, t('ch.rank', { n: p.rank })) : null),
      p.e?.desc ? h('p.small.muted', {}, p.e.desc) : null);
    root.append(h('div.block', {}, h('h2.display.h2', {}, t('ch.perks')),
      !cat ? h('p.hint', {}, t('ch.perksNeedData'), ' ', h('button.linklike', { type: 'button', onclick: c.pickData, disabled: !!c.busy }, c.busy ?? t('ch.pickData')))
        : perks.length ? h('div.perk-cols', {},
          traits.length ? h('div', {}, h('h3', {}, t('ch.traits')), h('ul.plain', {}, ...traits.map(perkCard))) : null,
          h('div', {}, h('h3', {}, t('ch.perkList', { n: normal.length })), h('ul.plain', {}, ...normal.map(perkCard))),
          extra.length ? h('div', {}, h('h3', {}, t('ch.otherPerks')), h('ul.plain', {}, ...extra.map(perkCard))) : null)
          : h('p.hint', {}, t('ch.noPerks'))));
  }

  // ---------- инвентарь ----------
  const inv = doc.inventory;
  if (!inv) return;
  const rows = inv.filter((i) => i.count > 0 || i.equipped).map((i) => {
    const e = get(i.id);
    const count = Math.max(i.count, i.equipped ? 1 : 0);
    return { i, e, count, name: e?.name || e?.edid || hex8(i.id), cond: e?.health && i.health !== undefined ? Math.max(0, Math.min(1, i.health / e.health)) : undefined };
  });
  const totalW = rows.reduce((s, r) => s + (r.e?.weight ?? 0) * r.count, 0), totalV = rows.reduce((s, r) => s + (r.e?.value ?? 0) * r.count, 0);
  const search = h('input', { type: 'search', placeholder: t('ch.invSearch'), autocomplete: 'off', value: query });
  const body = h('div');
  const draw = () => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => !q || r.name.toLowerCase().includes(q));
    const table = (title: string, items: typeof rows) => items.length ? h('div.inv-group', {},
      h('h3', {}, `${title} (${items.length})`),
      h('div.scrollbox', {}, h('table.grid.inv', {},
        h('thead', {}, h('tr', {}, ...[t('ch.col.item'), t('ch.col.count'), t('ch.col.cond'), t('ch.col.weight'), t('ch.col.value')].map((x, k) => h('th', { scope: 'col', class: k ? 'num' : '' }, x)))),
        h('tbody', {}, ...items.sort((a, b) => Number(b.i.equipped) - Number(a.i.equipped) || (b.e?.value ?? 0) * b.count - (a.e?.value ?? 0) * a.count).map((r) => h('tr', { class: r.i.equipped ? 'equipped' : '' },
          h('td', {}, r.i.equipped ? h('span.eq', { title: t('ch.equipped'), 'aria-label': t('ch.equipped') }, '●') : null, ' ', r.name),
          h('td.num', {}, num(r.count)),
          h('td.num', {}, r.cond !== undefined ? h('span.cond', {}, h('span.bar-track', {}, h('i', { style: `width:${(r.cond * 100).toFixed(0)}%;background:var(--${r.cond < 0.4 ? 'bad' : 'accent2'})` })), `${Math.round(r.cond * 100)}%`) : '—'),
          h('td.num', {}, r.e?.weight !== undefined ? fmtW(r.e.weight * r.count) : '—'),
          h('td.num', {}, r.e?.value !== undefined ? num(r.e.value * r.count) : '—'))))))) : null;
    const typed = (types: string[]) => list.filter((r) => r.e && types.includes(r.e.type));
    if (!cat) { body.replaceChildren(table(t('ch.col.item'), list) ?? ''); return; }
    const parts = [...CATS.map((k) => table(t(`ch.cat.${k.id}`), typed(k.types))), table(t('ch.cat.other'), list.filter((r) => !r.e || !CATS.some((k) => k.types.includes(r.e!.type))))];
    body.replaceChildren(...parts.filter((x): x is HTMLDivElement => !!x));
  };
  search.oninput = () => { query = search.value; draw(); };
  draw();
  root.append(h('div.block', {},
    h('div.title-row', {}, h('h2.display.h2', {}, t('ch.inventory')), h('span.muted', {}, cat ? t('ch.invTotals', { n: rows.length, w: fmtW(totalW), v: num(totalV) }) : t('ch.invCount', { n: rows.length })), h('span.spacer'), search),
    h('p.hint', {}, t('ch.invHint')),
    body));
}

const fmtW = (w: number) => (Math.round(w * 10) / 10).toLocaleString(langTag());

function karmaMeter(v: { label: string; value: number; text?: string }): HTMLElement {
  const frac = (Math.max(-1000, Math.min(1000, v.value)) + 1000) / 2000;
  return h('div.meter', {},
    h('div.meter-head', {}, h('span', {}, v.label), h('span.mono', {}, num(v.value))),
    h('div.karma-track', {}, h('i', { style: `left:${(frac * 100).toFixed(1)}%` })),
    v.text ? h('span.small.muted', {}, v.text) : null);
}
