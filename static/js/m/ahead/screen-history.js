// Render historical lineup recaps and own their mounted cache.

import { chipName, fill, fmt, h, plural } from '../../ui.js';

export function historicalPitch(V, { fitPitch, pendingRail, render }) {
  const pastLineups = new Map();
  function showPitch(historical) {
    V.strip.inert = false;
    V.pitchHost.removeAttribute('aria-busy');
    V.ctx.pitch.switchPitchLineup(V.pitchHost, historical);
  }
  let mountedHistory, recap;
  function showHistorical(week, P) {
    const { S, ctx, pitchHost, strip } = V;
    const g = week.gw;
    S.M = S.reset = S.wait = S.slide = null;
    V.closePlace(false);
    pitchHost.classList.remove('band', 'ah-choosing');
    if (P) V.renderRail(P, g);
    else pendingRail(g);
    const previous = ctx.bundle.entry.history.find((row) => row.gw === g - 1);
    const key = `${ctx.bundle.meta.season}/${ctx.bundle.entry.id}/${g}`;
    if (recap?.key === key && recap.week === week && recap.previous === previous && recap.card.isConnected) return;
    const change =
      week.overall_rank != null && previous?.overall_rank > 0 ? previous.overall_rank - week.overall_rank : null;
    const transferTitle = h('div.ah-tktitle');
    const chip = chipName(week.chip);
    const transferChip = chip === 'Free Hit' || chip === 'Wildcard';
    function showTransfers(lineup) {
      const moves = lineup?.transfers;
      const changes = lineup?.squad_changes;
      const count = moves?.length || week.transfers;
      const label = transferChip
        ? changes
          ? `${chip} · ${plural(changes.in.length, 'squad change')}`
          : chip
        : count
          ? plural(count, 'transfer')
          : count == null && moves == null
            ? 'Transfers pending'
            : 'No transfer made';
      const details = transferChip
        ? changes?.in.length
          ? [`In: ${changes.in.join(', ')}`, h('br'), `Out: ${changes.out.join(', ')}`]
          : []
        : (moves ?? []).map((move) => `${move.out} → ${move.in}`).join(', ');
      const deduction = week.transfers > 0 && week.hit_cost > 0 ? ` (−${week.hit_cost} pts)` : '';
      fill(transferTitle, h('h2.ah-tkhead', null, label, deduction, h('span.ah-tkmine', null, details)));
    }
    const stat = (label, value) => (value == null ? null : h('div', null, h('dt', null, label), h('dd', null, value)));
    const card = h(
      'section.ah-block.ah-ticket.ah-historyfacts',
      { 'aria-label': `Gameweek ${g} recap` },
      h(
        'div.ah-tkbody',
        null,
        h(
          'div.ah-tkrow.ah-recaphead',
          null,
          h(
            'span.ah-recaprank',
            null,
            h(
              'b',
              { title: 'Overall rank' },
              'Rank ',
              week.overall_rank == null ? 'Pending' : fmt.int(week.overall_rank),
            ),
            change == null
              ? null
              : h(
                  'span',
                  { class: { gain: change > 0, loss: change < 0 } },
                  change === 0 ? 'Unchanged' : `${change > 0 ? '↑' : '↓'} ${fmt.int(Math.abs(change))}`,
                  ` (${fmt.pct((Math.abs(change) / previous.overall_rank) * 100)})`,
                ),
          ),
          h(
            'span.ah-tkx.m-num',
            null,
            week.bank == null ? null : h('span.ah-tkb', { title: 'Bank' }, fmt.money(week.bank)),
            h('b', null, week.points == null ? 'Points pending' : `${week.points} pts`),
          ),
        ),
        transferTitle,
      ),
      h(
        'dl.ah-recapstats',
        null,
        stat('Gameweek rank', week.rank == null ? null : fmt.int(week.rank)),
        stat('Season points', week.total_points == null ? null : fmt.int(week.total_points)),
        stat('Bench points', week.points_on_bench),
        stat('Chip played', transferChip ? null : chip),
      ),
    );
    recap = { key, week, previous, card };
    const mount = (lineup) => {
      fill(strip, card);
      showTransfers(lineup);
      showPitch(true);
      if (mountedHistory === lineup && pitchHost.dataset.historyChip === (week.chip ?? '')) return fitPitch();
      mountedHistory = lineup;
      pitchHost.dataset.historyChip = week.chip ?? '';
      ctx.pitch.mountPitch(pitchHost, {
        ...lineup,
        gw: g,
        horizon: [g],
        first: true,
        benchRow: true,
        gapRows: true,
        chip: week.chip,
        flip: false,
        second: { label: 'Points', text: (_, player) => player?.points ?? '—' },
      });
      fitPitch();
    };
    let result = pastLineups.get(key);
    if (result?.players) return mount(result);
    const selected = () =>
      recap?.card === card && strip.isConnected && ctx.store.get('gw') === g && ctx.bundle?.entry?.id === entryId;
    const entryId = ctx.bundle.entry.id;
    strip.inert = true;
    pitchHost.setAttribute('aria-busy', 'true');
    pitchHost.inert = true;
    if (!result) {
      result = ctx.api.getHistoricalLineup(ctx.bundle.entry.id, g);
      pastLineups.set(key, result);
    }
    result.then(
      (lineup) => {
        pastLineups.set(key, lineup);
        if (selected()) mount(lineup);
      },
      () => {
        if (pastLineups.get(key) === result) pastLineups.delete(key);
        if (selected()) {
          strip.inert = false;
          pitchHost.removeAttribute('aria-busy');
          showTransfers(null);
          fill(strip, card);
          card.append(
            h(
              'p.m-para',
              { role: 'status' },
              'Lineup unavailable. ',
              h(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    recap = null;
                    render();
                  },
                },
                'Retry',
              ),
            ),
          );
        }
      },
    );
    fitPitch();
  }

  return { showPitch, showHistorical };
}
