import { fmt, h, icon, posName, statusDot, statusInfo } from '../ui.js';
import { card, countdown, empty, pill } from '../studio/kit.js';
import { gwCell } from './fixtures.js';
import { addToCompare, COMPARE_MAX, XI, XI_TITLE } from './players.js';

const owned = { label: 'owned', value: (r) => fmt.pct(r.sel_pct) };

/** Ranked rows: name + status, club·pos·price, fixture chips, metrics, "+ compare". */
function playerList(
  ctx,
  rows,
  metrics,
  {
    fixture = true,
    rank = true,
    note,
    emptyText = 'Nothing to show.',
  } = /** @type {{fixture?: boolean, rank?: boolean, note?: (row) => string, emptyText?: string}} */ ({}),
) {
  if (!rows?.length) return empty(emptyText);
  return h(
    'ol.dash-list',
    { class: { withfix: fixture } },
    rows.map((r, i) => {
      const [ws, tone] = XI[r.ws_preview] || []; // only risky ones (a tone) get a badge
      return h(
        'li.dash-item',
        null,
        rank ? h('span.dash-rank.num', null, i + 1) : null,
        h(
          'div.dash-who',
          null,
          h(
            'div.dash-name',
            null,
            h('span.truncate', { title: r.name }, r.name),
            statusDot(r.status, { chance: r.chance, news: r.news }),
            tone ? pill(ws, tone, { title: `${XI_TITLE}: ${ws}`, class: 'dash-ws' }) : null,
          ),
          h('div.dash-meta', null, [r.club, posName(r.pos), fmt.money(r.price)].filter(Boolean).join(' · ')),
          note?.(r) ? h('div.dash-note', null, note(r)) : null,
        ),
        h(
          'div.dash-more',
          null,
          fixture ? h('div.dash-fix', null, gwCell(r.fixture, 'fdr')) : null,
          metrics.map((m) =>
            h(
              'div.dash-stat',
              { title: m.title?.(r) },
              h('b.num', { class: m.tone?.(r) }, m.value(r)),
              h('span', null, m.label),
            ),
          ),
        ),
        h(
          'button.icon-btn.dash-add',
          {
            type: 'button',
            title: `Add ${r.name} to Compare`,
            'aria-label': `Add ${r.name} to Compare`,
            onClick: () => addToCompare(ctx.state, r, ctx.navigate),
          },
          icon('plus', { size: 16 }),
        ),
      );
    }),
  );
}

export function picksCard(ctx, d) {
  const picks = d.captain_picks || [];
  const poll = picks.some((r) => r.cap_share != null);
  return card({
    title: 'Captain picks',
    sub: d.criteria?.captain_picks,
    actions:
      picks.length >= 2
        ? h(
            'button.btn.sm',
            {
              type: 'button',
              title: `Put the top ${COMPARE_MAX} in Compare`,
              onClick: () => {
                ctx.state.set(
                  'compare',
                  picks.slice(0, COMPARE_MAX).map((r) => Number(r.id)),
                );
                ctx.navigate('compare');
              },
            },
            icon('compare', { size: 15 }),
            `Compare top ${COMPARE_MAX}`,
          )
        : null,
    body: playerList(
      ctx,
      picks,
      [
        { label: `${fmt.gw(d.gw)} xP`, value: (r) => fmt.pts(r.xp) },
        owned,
        poll ? { label: 'poll', value: (r) => fmt.pct(r.cap_share), title: () => 'Captain-poll share' } : null,
      ].filter(Boolean),
      { emptyText: 'No predictions for this gameweek.' },
    ),
  });
}

export function diffsCard(ctx, d) {
  const h0 = d.horizon?.[0],
    h1 = d.horizon?.[d.horizon.length - 1];
  const rows = d.differentials || [];
  const cohort = rows.some((r) => r.top_own_pct != null);
  return card({
    title: 'Differentials',
    sub: d.criteria?.differentials,
    body: playerList(
      ctx,
      rows,
      [
        { label: h0 === h1 ? `${fmt.gw(h0)} xP` : `xP ${fmt.gw(h0)}–${h1}`, value: (r) => fmt.pts(r.xp_sum) },
        owned,
        cohort
          ? {
              label: 'top own',
              value: (r) => fmt.pct(r.top_own_pct),
              title: () => 'Ownership among the top managers (the solver’s ownership cohort)',
            }
          : null,
      ].filter(Boolean),
      { emptyText: 'No low-owned starters with predictions.' },
    ),
  });
}

export function marketCard(ctx, d, priceUpdateTitle) {
  const col = (title, rows, metric, emptyText) =>
    h(
      'div.dash-col',
      null,
      h('h3.dash-col-title', null, title),
      playerList(ctx, rows, [metric, owned], { fixture: false, emptyText }),
    );
  const pctMetric = {
    label: 'FPL pred.',
    value: (r) => `${fmt.signed(r.price_change_pct)}%`,
    tone: (r) => (r.price_change_pct > 0 ? 'gain' : 'loss'),
    title: () => 'FPL’s price-change projection (offset 0)',
  };
  const nextChange = d.next_price_change_epoch;
  return card({
    title: 'Transfer market',
    sub: [d.criteria?.transfers, d.criteria?.prices].filter(Boolean).join(' · '),
    actions: nextChange
      ? h(
          'span.dash-next-change',
          { title: priceUpdateTitle(nextChange) },
          'Next price update:',
          countdown(nextChange, { passed: 'due now' }),
        )
      : null,
    body: h(
      'div.dash-market',
      null,
      col(
        'Most transferred in',
        d.most_transferred_in,
        { label: 'in', value: (r) => `+${fmt.compact(r.transfers_in_event)}`, tone: () => 'gain' },
        'No transfer data.',
      ),
      col(
        'Most transferred out',
        d.most_transferred_out,
        { label: 'out', value: (r) => `−${fmt.compact(r.transfers_out_event)}`, tone: () => 'loss' },
        'No transfer data.',
      ),
      col(
        'Price risers',
        d.price_risers,
        pctMetric,
        d.live ? 'No projected rises.' : 'Price projections are live data only.',
      ),
      col(
        'Price fallers',
        d.price_fallers,
        pctMetric,
        d.live ? 'No projected falls.' : 'Price projections are live data only.',
      ),
    ),
  });
}

export function flaggedCard(ctx, d) {
  const all = d.flagged?.players || [];
  const SHOW = 8;
  const list = h('div');
  let open = false;
  const toggle =
    all.length > SHOW
      ? h('button.btn.sm.ghost', {
          type: 'button',
          onClick: () => {
            open = !open;
            paint();
          },
        })
      : null;
  const paint = () => {
    list.replaceChildren(
      playerList(ctx, open ? all : all.slice(0, SHOW), [owned], {
        fixture: false,
        rank: false,
        emptyText: 'Nobody is flagged.',
        note: (r) => r.news || statusInfo(r.status, r.chance).label,
      }),
    );
    if (toggle) toggle.textContent = open ? 'Show fewer' : `Show all ${all.length}`;
  };
  paint();
  return card({
    title: 'Flagged players',
    sub: `${fmt.int(d.flagged?.count)} not fully available · most owned first`,
    actions: toggle,
    body: list,
  });
}
