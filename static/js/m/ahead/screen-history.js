// Render historical lineup recaps and own their mounted cache.

import { chipName, fill, fmt, h, plural } from '../../ui.js';

export function historicalPitch(V, { fitPitch, pendingRail, render }) {
  const pastLineups = new Map();
  function showPitch(historical) {
    V.strip.inert = false;
    V.pitchHost.removeAttribute('aria-busy');
    V.ctx.pitch.switchPitchLineup(V.pitchHost, historical);
  }
  const plateKey = 'fc:ahead:history-plate';
  const pointPlate = { label: 'Points', text: (_, player) => player?.points ?? '—' };
  let mountedHistory, recap, selectedPlate;
  function showHistorical(week, P) {
    const { S, ctx, pitchHost, strip } = V;
    const g = week.gw;
    S.M = S.reset = S.wait = S.slide = null;
    V.closePlace(false);
    pitchHost.classList.remove('band', 'ah-choosing');
    if (P) V.renderRail(P, g);
    else pendingRail(g);
    const previous = ctx.bundle.entry.history.find((row) => row.gw === g - 1);
    const live = ctx.bundle.meta.live_gw === g;
    const key = `${ctx.bundle.meta.season}/${ctx.bundle.entry.id}/${g}/${live}`;
    const latest = !ctx.bundle.entry.history.some((row) => row.gw > g);
    const minute = Math.floor(Date.now() / 60_000);
    let cached = pastLineups.get(key);
    const interval = latest || cached?.lineup?.provisional ? minute : null;
    if (interval != null && cached?.minute !== interval) cached = undefined;
    if (
      recap?.key === key &&
      recap.interval === interval &&
      recap.week === week &&
      recap.previous === previous &&
      recap.card.isConnected
    )
      return;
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
    const points = h('b', null, week.points == null ? 'Points pending' : `${week.points} pts`);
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
              {
                title:
                  live && week.points != null
                    ? `FPL published this rank at ${week.points} gameweek points`
                    : 'Overall rank',
              },
              'Overall rank ',
              week.overall_rank == null ? 'pending' : fmt.int(week.overall_rank),
            ),
            change == null
              ? null
              : h(
                  'span',
                  { class: { gain: change > 0, loss: change < 0 } },
                  change === 0 ? 'Unchanged' : `${change > 0 ? '↑' : '↓'} ${fmt.int(Math.abs(change))}`,
                  change === 0 ? null : ` (${fmt.pct((Math.abs(change) / previous.overall_rank) * 100)})`,
                ),
          ),
          h(
            'span.ah-tkx.m-num',
            null,
            week.bank == null ? null : h('span.ah-tkb', { title: 'Bank' }, fmt.money(week.bank)),
            points,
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
    recap = { key, interval, week, previous, card };
    const mount = (lineup) => {
      fill(strip, card);
      showTransfers(lineup);
      if (live && lineup.live_points != null) {
        if (week.points == null && week.overall_rank == null && week.rank == null) {
          points.textContent = `${lineup.live_points} pts`;
          points.title = 'Provisional lineup total before autosubs';
        } else if (lineup.live_points !== week.points) {
          points.title = `The live lineup has ${lineup.live_points} pts before autosubs`;
        }
      }
      showPitch(true);
      if (mountedHistory === lineup && pitchHost.dataset.historyChip === (week.chip ?? '')) return fitPitch();
      mountedHistory = lineup;
      pitchHost.dataset.historyChip = week.chip ?? '';
      const hasFixtures = Object.values(lineup.players).some((player) => Array.isArray(player.fixtures));
      const modes = new Map([
        ['pts', 'Points'],
        ['both', 'Points + opponent'],
        ['fx', 'Opponent'],
      ]);
      const saved = selectedPlate ?? ctx.api.local.get(plateKey);
      const mode = hasFixtures && modes.has(saved) ? saved : 'pts';
      ctx.pitch.mountPitch(pitchHost, {
        ...lineup,
        gw: g,
        horizon: [g],
        first: true,
        benchRow: true,
        gapRows: true,
        chip: week.chip,
        flip: false,
        liveScoring: live,
        second: mode === 'pts' && !live ? pointPlate : mode,
      });
      if (hasFixtures) {
        const switcher = h(
          'select.ah-pdbtn',
          {
            'aria-label': 'Player data',
            onChange: (event) => {
              selectedPlate = event.currentTarget.value;
              ctx.api.local.set(plateKey, selectedPlate);
              mountedHistory = null;
              mount(lineup);
              pitchHost.querySelector('select.ah-pdbtn')?.focus({ preventScroll: true });
            },
          },
          [...modes].map(([value, label]) => h('option', { value, selected: value === mode }, label)),
        );
        pitchHost.querySelector(':scope > .pm')?.prepend(h('div.ah-pp.ah-pdcontrols', null, switcher));
      }
      fitPitch();
    };
    if (cached?.lineup) return mount(cached.lineup);
    const selected = () =>
      recap?.card === card && strip.isConnected && ctx.store.get('gw') === g && ctx.bundle?.entry?.id === entryId;
    const entryId = ctx.bundle.entry.id;
    strip.inert = true;
    pitchHost.setAttribute('aria-busy', 'true');
    pitchHost.inert = true;
    if (!cached) {
      cached = { minute, request: ctx.api.getHistoricalLineup(entryId, g) };
      pastLineups.set(key, cached);
    }
    const loading = cached;
    loading.request.then(
      (lineup) => {
        loading.lineup = lineup;
        if (selected()) {
          recap.interval = latest || lineup.provisional ? loading.minute : null;
          mount(lineup);
        }
      },
      () => {
        if (pastLineups.get(key) === loading) pastLineups.delete(key);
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
