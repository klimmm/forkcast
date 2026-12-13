// Render the Why sheet's comparison of the incoming and outgoing players.

import { num } from '../ahead/core.js';
import { xpShown } from '../ahead.js';
import * as C from '../calls.js';
import { h, fmt, fill, posCode, posName, xpNum, xpMark } from '../../ui.js';
import { oppText } from '../../plan/pitch.js';
import {
  STAT,
  STAT_HELP,
  WORD,
  BALL,
  ballAt,
  statusOf,
  cardOf,
  statsView,
  keepStatsView,
  segControl,
  pastSums,
} from './player.js';

const DASH = '–';

/** A player's status as the table's one cell: his card's flag in short (player.statusOf: "75%", "Injured"), else
 *  "Available", the flag's reason under it ("thigh injury"). → {node, sub, said} */
function statusCell(r) {
  const fl = statusOf(r);
  if (!fl)
    return { node: h('span.wy-st.ok', null, h('i.dot', { 'aria-hidden': 'true' }), 'Available'), said: 'available' };
  return {
    node: h('span.wy-st', { class: fl.tone }, h('i.dot', { 'aria-hidden': 'true' }), fl.short),
    sub: fl.reason || null,
    said: [fl.short, fl.reason].filter(Boolean).join(', '),
  };
}

/**
 * One move's two players, the buy first, each name a button to his card: one table, a row label and a column each.
 * Baseline (owner, 2026-10-22): a move's own sheet sets its buy against its sale ("In" / "Out"); a choice in place of
 * your buy of the same seller (`pr.yours`) sets it against YOUR buy it replaces ("Choice" / "Yours"). One grid
 * (m-ahead.css .wy-cmp; owner, 2026-10-27): every value on one right edge per column, qualifiers (rank, opponent)
 * muted left of it, a second line muted under. No winner marked in bold or colour: stats compare by rank, the better
 * in ink.
 * · price: `buy` / `sell` are the engine's (FPL's sale price, so the bank line adds up); against your buy, both buy
 * prices; status: one line, "● 75%" / "● Available", reason under;
 * · FORECAST PTS: a row a GW from `g` (ahead.xpShown), its opponent beside it ("TOT" home, "tot" away), then the
 * total;
 *   · LAST 6 MATCHES: points and minutes (player.pastSums), "–" while a card loads;
 * · STATS: the buy's rows (api/card.py _rows), his figure and the other's (stats.vs, same position only), each with
 * its rank among his position (COPY.statsHead); per match or per 90 (player.statsView).
 * Card-borne groups fill in as the cards land (player.cardOf), so nothing above moves. g: the move's GW, gws: g to the
 * plan's end; onStats() once its stats are drawn. pr: {in, out, buy, sell, yours?} (`yours`: `out` is your buy, `sell`
 * his buy price). → node | null (a player the data lacks).
 */
export function pairTable(ctx, P, pr, g, gws, onStats) {
  const d = ctx.data,
    L = P.L;
  const ids = [Number(pr.in), Number(pr.out)];
  const rows = ids.map((id) => d.byId?.get(id));
  if (rows.some((r) => !r)) return null;
  const nm = ids.map((id) => L.name(id));
  // each column's one label ("Yours" as your buy's place says it)
  const role = pr.yours ? ['Choice', 'Yours'] : ['In', 'Out'];
  // a cell: a value, or {node, aux (its rank or opponent, in the slot left of the value), sub (a line under it), said}
  const cellOf = (c, i) => {
    const o = c && typeof c === 'object' && !Array.isArray(c) && 'node' in c ? c : { node: c };
    return h(
      'div.c',
      { role: 'cell', 'aria-label': o.said ? `${nm[i]}, ${o.said}` : null },
      o.aux ? h('span.a', { class: { on: !!o.on } }, o.aux) : null,
      h('span.v', null, o.node ?? DASH),
      o.sub ? h('span.o', null, o.sub) : null,
    );
  };
  const row = (label, cells, cls = '', dataset = null) =>
    h(
      `div.r${cls}`,
      { role: 'row', dataset },
      h('div.n', { role: 'rowheader', title: STAT_HELP[dataset?.key] ?? '' }, label),
      cells.map(cellOf),
    );
  const grp = (label, extra = null, dataset = null) =>
    h('div.grp', { role: 'row', dataset }, h('span', { role: 'rowheader' }, label), extra);
  // the opponent's code its venue, "COV" at home, "cov" away (owner, 2026-10-16), spoken in words; a double GW's one a
  // line, so its slot holds at 320
  const fxs = (row, x) => ctx.pitch?.fixturesAt?.(row, x, d.xpGws) || [];
  // (each in its FDR tint and mark, the Player data legend's chip: plan-pitch.css .ah-fdrc)
  const opp = (row, x) => {
    const f = fxs(row, x);
    return f.length
      ? f.map((o, j) =>
          h(
            'span',
            { class: o.fdr ? `ah-fdrc fdr-${o.fdr}` : null },
            j < f.length - 1 ? `${oppText(o)} +` : oppText(o),
          ),
        )
      : DASH;
  };
  const oppSaid = (row, x) =>
    fxs(row, x)
      .map((f) => `${String(f.opp).toUpperCase()} ${f.home ? 'home' : 'away'}`)
      .join(' and ') || 'no match';
  const xpAt = (row, x) => num(ctx.pitch?.xpAt?.(row, x, d.xpGws));
  const money = (x) => (num(x) == null ? DASH : fmt.money(x));
  const sale = pr.sell ?? L.price(ids[1]),
    now = num(rows[1].price);
  const owned = (r) => (num(r.sel_pct) == null ? DASH : fmt.pct(r.sel_pct));
  const later = h('div.wy-later');
  const box = h(
    'div.wy-cmp',
    {
      role: 'table',
      'aria-label': pr.yours ? `${nm[0]}, your choice, against ${nm[1]}, yours` : `${nm[0]} in, ${nm[1]} out`,
    },
    h(
      'div.r.hd',
      { role: 'row' },
      h('div.n', { role: 'columnheader' }),
      // each name his card: over a Week sheet it takes the Why sheet's place (app.js: two sheets at most), Back the
      // Week sheet; a link in the content's own ink, "Mbeumo ›" (m-ahead.css .wy-pn), never the accent's button green
      ids.map((id, i) =>
        h(
          'div.c',
          { role: 'columnheader', 'aria-label': `${nm[i]}, ${role[i].toLowerCase()}` },
          h('span.o', { 'aria-hidden': 'true' }, role[i]),
          h(
            'button.wy-pn',
            {
              type: 'button',
              'aria-haspopup': 'dialog',
              'aria-label': C.COPY.cardOf(nm[i]),
              onClick: () => ctx.openSheet('player', id, { gw: g }),
            },
            nm[i],
          ),
        ),
      ),
    ),
    row(
      'Club',
      rows.map((r, i) => `${r.club ?? DASH} · ${posCode(L.pos(ids[i]) ?? posName(r.pos))}`),
    ),
    // against your buy both are buys, each his price; else the sale's at FPL's sale price, his price now under it
    row('Price', [
      money(pr.buy ?? L.price(ids[0])),
      pr.yours
        ? money(sale)
        : {
            node: money(sale),
            sub: num(sale) != null && now != null && Math.abs(sale - now) >= 0.05 ? `now ${fmt.money(now)}` : null,
            said: `sells for ${money(sale)}${now != null ? `, now ${fmt.money(now)}` : ''}`,
          },
    ]),
    row('Owned', rows.map(owned)),
    row('Status', rows.map(statusCell)),
    // each forecast in its blue (ui.js xpNum); "Total xP" says once what they all are, its unit in the row's label so
    // the totals' digits stand on the weeks' digit edge
    grp(`${C.COPY.gridUnit} · ${C.COPY.span(gws)}`),
    gws.map((x) =>
      row(
        `GW${x}`,
        ids.map((id, i) => ({
          node: xpNum(xpShown(ctx, id, x), 'span', null, false),
          aux: opp(rows[i], x),
          said: `GW${x} ${xpShown(ctx, id, x)}, ${oppSaid(rows[i], x)}`,
        })),
      ),
    ),
    row(
      ['Total', xpMark()],
      rows.map((r) => {
        const xs = gws.map((x) => xpAt(r, x));
        return xs.some((v) => v != null)
          ? { node: xpNum(fmt.pts(xs.reduce((s, v) => s + (v ?? 0), 0)), 'span', null, false) }
          : DASH;
      }),
      '.tot',
    ),
    later,
  );
  // undefined while loading, null when none can be had
  const cards = [undefined, undefined];
  let view = statsView(ctx);
  const paint = () => {
    const past = cards.map((c) => (c === undefined ? null : (c?.last_matches ?? [])));
    const sums = past.map((p) => (p?.length ? pastSums(p) : null));
    const n = Math.max(0, ...past.map((p) => p?.length ?? 0)) || 6;
    const kids = [
      grp(`Last ${n} matches`),
      row(
        'Points',
        sums.map((s) => (s ? String(s.pts) : DASH)),
      ),
      row(
        'Minutes',
        sums.map((s) => (s ? `${s.mins}′` : DASH)),
      ),
    ];
    // the stats: the buy's rows with the other's figures beside his (same position only: api/card.py stats.vs)
    const st = cards[0]?.stats,
      mine = st?.[view],
      theirs = st?.vs?.[view];
    if (mine && theirs && Object.values(mine.rows).some((r) => r.value != null)) {
      const [g0, g1] = cards[0].season_rounds ?? [];
      kids.push(
        grp(
          C.COPY.statsHead(g0, g1, mine.n, WORD[mine.pos]),
          segControl({
            opts: [
              ['match', 'Match', 'Per match'],
              ['p90', 'Per 90', 'Per 90 minutes'],
            ],
            current: view,
            label: 'Stats per match or per 90 minutes',
            cls: '.small',
            onPick: (v) => {
              view = v;
              keepStatsView(ctx, v);
              paint();
            },
          }),
          { view },
        ),
      );
      const ball = ballAt(Object.keys(mine.rows));
      for (const [i, [k, r]] of Object.entries(mine.rows).entries()) {
        if (i === ball) kids.push(grp(BALL));
        const [lab, dp] = STAT[k] ?? [k, 1];
        // the better rank of the two in ink (none on a tie): the row's comparison at a glance, without a verdict's bold
        const rk = [r?.rank, theirs.rows[k]?.rank];
        const best = rk.every((v) => v != null) && rk[0] !== rk[1] ? (rk[0] < rk[1] ? 0 : 1) : -1;
        const cell = (x, of, i) => ({
          node: x?.value == null ? DASH : x.value.toFixed(dp),
          aux: x?.rank == null ? null : fmt.ordinal(x.rank),
          on: i === best,
          said: `${x?.value == null ? 'none' : x.value.toFixed(dp)}${x?.rank == null ? '' : `, ${fmt.ordinal(x.rank)} of ${of.n} ${WORD[of.pos] ?? 'players'}`}`,
        });
        kids.push(
          row(lab, [cell(r, mine, 0), cell(theirs.rows[k], theirs, 1)], '.st', {
            key: k,
            in: r.value ?? '',
            out: theirs.rows[k]?.value ?? '',
          }),
        );
      }
      onStats?.();
    }
    fill(later, kids);
  };
  paint();
  let shown = false; // on the page once: gone from it after, its requests stop asking (cardOf alive)
  const alive = () => !shown || box.isConnected;
  (globalThis.requestAnimationFrame ?? setTimeout)(() => {
    shown = box.isConnected;
  });
  cardOf(ctx, ids[0], ids[1], alive)
    .then(
      (c) => {
        cards[0] = c;
      },
      () => {
        cards[0] = null;
      },
    )
    .then(paint);
  cardOf(ctx, ids[1], null, alive)
    .then(
      (c) => {
        cards[1] = c;
      },
      () => {
        cards[1] = null;
      },
    )
    .then(paint);
  return box;
}
