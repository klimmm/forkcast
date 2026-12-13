// Studio's table, heat cell, pitch, and transfer card.

import { DASH, chipName, fin, fmt, h, icon, posName, statusInfo, svg, toNum, xpOf } from '../ui.js';
import { download } from './kit.js';

export { lineChart } from './line-chart.js';
export { combo, playerOption, playerPicker, playerRank } from './player-picker.js';

const csvCell = (v) => {
  if (v == null) return '';
  const s = Array.isArray(v) ? v.join(' ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const textOf = (x) => (x instanceof Node ? x.textContent : x == null ? '' : String(x));

// ---------------------------------------------------------------- table

const isBlank = (v) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));
/**
 * table()'s order for two cell values: blanks last either way, numbers by value, text numeric-aware and
 * case-insensitive; sign 1 ascending, -1 descending.
 */
export function compareValues(a, b, sign = 1) {
  const ba = isBlank(a),
    bb = isBlank(b);
  if (ba || bb) return ba === bb ? 0 : ba ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return sign * (a - b);
  return sign * String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}
function defaultCell(v) {
  if (isBlank(v)) return DASH;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(2));
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  return String(v);
}

/**
 * table({columns, rows, …}) → wrapper with .update(rows), .getRows() (current order), .toCSV(). A column: {key, label,
 * num, fmt(value,row), sort:false|fn(row), render(row,i), title, width, className, csv:false|fn(row)}; csv:
 * 'file.csv'|false. num columns are right-aligned mono and sort descending first.
 */
export function table(
  {
    columns = [],
    rows = [],
    sortKey = null,
    sortDir = null,
    onRow,
    stickyFirst = false,
    csv = 'table.csv',
    empty: emptyText = 'Nothing to show yet.',
    rowClass,
    maxHeight,
    dense = false,
    caption,
  } = /** @type {{columns?: object[], rows?: object[], sortKey?: string, sortDir?: string, onRow?: (row, event: Event) => unknown, stickyFirst?: boolean, csv?: string|false, empty?: string, rowClass?: (row) => unknown, maxHeight?: number|string, dense?: boolean, caption?: string}} */ ({}),
) {
  let data = rows.slice();
  let key = sortKey;
  const colOf = (k) => columns.find((c) => c.key === k);
  let dir = sortDir || (key && colOf(key)?.num ? 'desc' : 'asc');
  const thead = h('thead');
  const tbody = h('tbody');
  const tbl = h(
    'table.tbl',
    { class: { 'sticky-first': stickyFirst, dense } },
    caption ? h('caption.sr-only', null, caption) : null,
    thead,
    tbody,
  );
  const scroll = h(
    'div.tbl-scroll',
    {
      tabindex: 0,
      'aria-label': caption || 'Table',
      style: maxHeight ? { maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight } : null,
    },
    tbl,
  );
  const count = h('span.tbl-count');
  const tools =
    csv === false
      ? null
      : h(
          'div.tbl-tools',
          null,
          count,
          h(
            'button.btn.sm.ghost',
            { type: 'button', onClick: () => download(csv, toCSV()) },
            icon('download', { size: 15 }),
            'Download CSV',
          ),
        );
  const el = h('div.tbl-wrap', null, tools, scroll);

  const sortVal = (c, r) => (typeof c.sort === 'function' ? c.sort(r) : r[c.key]);
  function sorted() {
    const c = colOf(key);
    if (!c) return data;
    const sign = dir === 'desc' ? -1 : 1;
    return data.slice().sort((ra, rb) => compareValues(sortVal(c, ra), sortVal(c, rb), sign));
  }
  function head() {
    thead.replaceChildren(
      h(
        'tr',
        null,
        columns.map((c) => {
          const sortable = c.sort !== false && (c.key != null || typeof c.sort === 'function');
          const active = sortable && c.key === key;
          const th = h(
            'th',
            {
              scope: 'col',
              class: [c.num && 'num', c.className, active && 'sorted'],
              title: c.title,
              style: c.width ? { width: typeof c.width === 'number' ? `${c.width}px` : c.width } : null,
              'aria-sort': active ? (dir === 'asc' ? 'ascending' : 'descending') : null,
            },
            sortable
              ? h(
                  'button.th-btn',
                  {
                    type: 'button',
                    onClick: () => {
                      if (key === c.key) dir = dir === 'asc' ? 'desc' : 'asc';
                      else {
                        key = c.key;
                        dir = c.num ? 'desc' : 'asc';
                      }
                      render();
                    },
                  },
                  c.label ?? c.key,
                  h('span.sort-ind', { 'aria-hidden': 'true' }),
                )
              : h('span.th-txt', null, c.label ?? ''),
          );
          return th;
        }),
      ),
    );
  }
  function body() {
    const list = sorted();
    if (!list.length) {
      tbody.replaceChildren(h('tr', null, h('td.tbl-empty', { colspan: columns.length }, emptyText)));
    } else {
      const frag = document.createDocumentFragment();
      list.forEach((r, i) => {
        const tr = h('tr', { class: [rowClass?.(r), onRow && 'clickable'], tabindex: onRow ? 0 : null });
        for (const c of columns) {
          const v = c.key != null ? r[c.key] : undefined;
          const content = c.render ? c.render(r, i) : c.fmt ? c.fmt(v, r) : defaultCell(v);
          tr.append(h('td', { class: [c.num && 'num', c.className] }, content));
        }
        if (onRow) {
          const go = (e) => {
            if (!e.target.closest('button, a, input, select, label, textarea')) onRow(r, e);
          };
          tr.addEventListener('click', go);
          tr.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target === tr) onRow(r, e);
          });
        }
        frag.append(tr);
      });
      tbody.replaceChildren(frag);
    }
    count.textContent = `${data.length} row${data.length === 1 ? '' : 's'}`;
  }
  function render() {
    head();
    body();
  }
  function toCSV() {
    const cols = columns.filter((c) => c.csv !== false && (c.key != null || typeof c.csv === 'function'));
    const lines = [cols.map((c) => csvCell(c.csvLabel ?? textOf(c.label ?? c.key))).join(',')];
    for (const r of sorted())
      lines.push(cols.map((c) => csvCell(typeof c.csv === 'function' ? c.csv(r) : r[c.key])).join(','));
    return lines.join('\n');
  }
  render();
  el.update = (next) => {
    data = (next || []).slice();
    body();
    return el;
  };
  el.getRows = sorted;
  el.toCSV = toCSV;
  return el;
}

// ---------------------------------------------------------------- heat cell

/**
 * heatCell(value, scale, {text, title}) → <span class="heat">. scale 'fdr' (default): FPL difficulty 1-5 colours;
 * {min, max, reverse}: continuous bad→neutral→good (high = good unless reverse). null → muted dash.
 */
/** @param {number} value @param {string|{min?: number,max?: number,reverse?: boolean}} [scale] */
export function heatCell(value, scale = 'fdr', { text, title } = /** @type {{text?: string, title?: string}} */ ({})) {
  const label = text ?? (fin(value) ? (scale === 'fdr' ? String(Math.round(toNum(value))) : fmt.num(value, 2)) : DASH);
  if (!fin(value)) return h('span.heat.heat-none', { title }, text ?? DASH);
  const v = toNum(value);
  if (scale === 'fdr' || scale == null) {
    const k = Math.max(1, Math.min(5, Math.round(v)));
    return h('span.heat', { class: `fdr-${k}`, title: title ?? `Difficulty ${k}` }, label);
  }
  const { min = 0, max = 1, reverse = false } = typeof scale === 'object' ? scale : {};
  let t = max === min ? 0.5 : (v - min) / (max - min);
  t = Math.max(0, Math.min(1, reverse ? 1 - t : t));
  const pole = t >= 0.5 ? 'var(--heat-good)' : 'var(--heat-bad)';
  const pct = Math.round(Math.abs(t - 0.5) * 200);
  return h(
    'span.heat',
    { title, style: { background: `color-mix(in oklab, ${pole} ${pct}%, var(--heat-mid))` } },
    label,
  );
}

// ---------------------------------------------------------------- pitch & transfer card

const SHIRT =
  'M11 3.5 6.5 5.5 2.5 10l3.2 3.4 2.3-1.6V28.5h16V11.8l2.3 1.6 3.2-3.4-4-4.5L21 3.5c-.6 2.3-2.6 3.6-5 3.6s-4.4-1.3-5-3.6z';

function kit(pos) {
  return svg(
    'svg',
    { class: ['kit', pos === 'GK' && 'gk'], viewBox: '0 0 32 32', 'aria-hidden': 'true' },
    svg('path', { d: SHIRT }),
  );
}

function playerChip(id, p, { captain, vice, chip, showXp, onPlayer, isNew, benchNo }) {
  const pos = posName(p?.pos);
  const xp = xpOf(p);
  const st = statusInfo(p?.status, p?.chance ?? p?.chance_pct);
  const badge = id === captain ? (String(chip).toLowerCase() === 'tc' ? '3×' : 'C') : id === vice ? 'V' : null;
  const name = p?.name ?? `#${id}`;
  const parts = [
    name,
    p?.club,
    pos,
    id === captain ? 'captain' : id === vice ? 'vice-captain' : null,
    showXp && xp != null ? `${fmt.pts(xp)} xP` : null,
    st.tone !== 'ok' ? st.label : null,
  ].filter(Boolean);
  const inner = [
    h(
      'span.pl-kit',
      null,
      kit(pos),
      badge ? h('span.pl-badge', { class: badge === 'V' ? 'vice' : 'cap', 'aria-hidden': 'true' }, badge) : null,
      st.tone !== 'ok'
        ? h('span.sdot', {
            class: st.tone,
            'aria-hidden': 'true',
            title: p?.news ? `${st.label}: ${p.news}` : st.label,
          })
        : null,
      benchNo != null ? h('span.pl-order', { 'aria-hidden': 'true' }, benchNo) : null,
    ),
    h('span.pl-name', null, name),
    h('span.pl-meta', null, p?.club ?? '', showXp ? h('b.num', null, xp == null ? DASH : fmt.pts(xp)) : null),
  ];
  const attrs = {
    class: ['pl', isNew && 'is-new'],
    title: parts.join(' · '),
    'aria-label': parts.join(', '),
    dataset: { id },
  };
  return onPlayer
    ? h('button', { ...attrs, type: 'button', onClick: (e) => onPlayer(id, p, e) }, inner)
    : h('div', attrs, inner);
}

/**
 * players: {id: {name, club, pos (1-4|'GK'..), xp|pred, price, status, chance, news}}. xi rows group by position in
 * the given order; the bench keeps its order (numbered).
 */
export function pitch(
  {
    xi = [],
    bench = [],
    captain,
    vice,
    players = {},
    chip,
    showXp = true,
    onPlayer,
    title,
    newIds = [],
  } = /** @type {{xi?: (number|string)[], bench?: (number|string)[], captain?: number|string, vice?: number|string, players?: object, showXp?: boolean, chip?: string, newIds?: (number|string)[], onPlayer?: (id: number) => unknown, title?: string}} */ ({}),
) {
  const P = (id) => players[id] ?? players[String(id)];
  const fresh = new Set((newIds || []).map(Number));
  const opts = (id, extra) => ({
    captain: Number(captain),
    vice: Number(vice),
    chip,
    showXp,
    onPlayer,
    isNew: fresh.has(Number(id)),
    ...extra,
  });
  const rows = { GK: [], DEF: [], MID: [], FWD: [], other: [] };
  for (const id of xi) rows[posName(P(id)?.pos) || 'other'].push(id);
  const chipLabel = chipName(chip);
  const field = h(
    'div.pitch',
    { role: 'group', 'aria-label': 'Starting eleven' },
    h(
      'div.pitch-lines',
      { 'aria-hidden': 'true' },
      h('i.pl-box'),
      h('i.pl-six'),
      h('i.pl-arc'),
      h('i.pl-half'),
      h('i.pl-centre'),
    ),
    title || chipLabel
      ? h(
          'div.pitch-top',
          null,
          title ? h('span.pitch-title', null, title) : h('span'),
          chipLabel ? h('span.chip-badge', { class: String(chip).toLowerCase() }, chipLabel) : null,
        )
      : null,
    Object.entries(rows)
      .filter(([, ids]) => ids.length)
      .map(([pos, ids]) =>
        h(
          'div.pitch-row',
          { dataset: { pos } },
          ids.map((id) => playerChip(Number(id), P(id), opts(id))),
        ),
      ),
  );
  const benchEl = bench?.length
    ? h(
        'div.bench',
        { class: { boosted: String(chip).toLowerCase() === 'bb' }, role: 'group', 'aria-label': 'Bench, in order' },
        h('span.bench-label', null, 'Bench'),
        h(
          'div.bench-row',
          null,
          bench.map((id, i) => playerChip(Number(id), P(id), opts(id, { benchNo: i + 1 }))),
        ),
      )
    : null;
  const nm = (id) => (id == null ? DASH : (P(id)?.name ?? `#${id}`));
  const caption =
    captain != null || bench?.length
      ? h(
          'p.pitch-caption',
          null,
          `Captain: ${nm(captain)} · Vice: ${nm(vice)}${bench?.length ? ' · Bench in order shown' : ''}`,
        )
      : null;
  return h('div.pitch-wrap', null, field, benchEl, caption);
}

function xferSide(kind, p) {
  if (!p)
    return h(
      'div.xfer-side',
      { class: kind },
      h('span.xfer-tag', null, kind === 'out' ? 'Out' : 'In'),
      h('span.muted', null, DASH),
    );
  const pos = posName(p.pos);
  const xp = xpOf(p);
  return h(
    'div.xfer-side',
    { class: kind },
    h('span.xfer-tag', null, kind === 'out' ? 'Out' : 'In'),
    h('span.xfer-name', null, p.name ?? `#${p.id}`),
    h('span.xfer-meta', null, [p.club, pos, fin(p.price) ? fmt.money(p.price) : null].filter(Boolean).join(' · ')),
    xp != null ? h('span.xfer-xp.num', null, `${fmt.pts(xp)} xP`) : null,
  );
}

/**
 * out/in: {name, club, pos, price, xp|pred}. gain → "+1.3 xPts"; cost: number → "costs £9.6m", string as is (e.g. "−4
 * hit").
 */
export function transferCard(
  {
    out,
    in: inn,
    gain,
    cost,
    note,
  } = /** @type {{out?: object, in?: object, gain?: number, cost?: string|number, note?: string}} */ ({}),
) {
  const foot = [
    fin(gain)
      ? h('span.xfer-gain.num', { class: toNum(gain) >= 0 ? 'gain' : 'loss' }, `${fmt.signed(gain)} xPts`)
      : null,
    cost != null && cost !== '' ? h('span.xfer-cost', null, fin(cost) ? `costs ${fmt.money(cost)}` : cost) : null,
    note ? h('span.xfer-note', null, note) : null,
  ].filter(Boolean);
  return h(
    'div.xfer',
    null,
    h(
      'div.xfer-pair',
      null,
      xferSide('out', out),
      h('span.xfer-arrow', null, icon('arrow', { size: 18 })),
      xferSide('in', inn),
    ),
    foot.length ? h('div.xfer-foot', null, foot) : null,
  );
}
