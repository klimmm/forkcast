import { fmt, h, roving } from '../../ui.js';
import { COPY } from '../calls.js';
import { RECENT, RECENT_SUFFIX } from './player-card.js';
import { WORD, esc, L, measure, svgEl, T } from './player-chart-common.js';

// stats' rows (api/stats_pick.json, tools/stats_pick.py ACTIONS): label, decimals; defensive contribution shortened,
// still in words, to fit the 124 px label column; calls.test.mjs checks each has one
export const STAT = {
  shots_inside_box: ['Shots in box', 1],
  touches_inside_box: ['Touches in box', 1],
  key_passes: ['Key passes', 1],
  xg_opta: ['xG', 2],
  xa_opta: ['xA', 2],
  xgi_opta: ['xGI', 2],
  clearances: ['Clearances', 1],
  interceptions: ['Interceptions', 1],
  aerial_duel_won: ['Aerials won', 1],
  total_saves: ['Saves', 1],
  saves_inside_box: ['Saves in box', 1],
  recoveries: ['Recoveries', 1],
  defensive_contribution: ['Def. contribution', 1],
  clean_sheets: ['Clean sheets', 2],
  goals_conceded: ['Goals conceded', 2],
  expected_goals_conceded: ['xG conceded', 2],
  tackles_successful: ['Tackles won', 1],
  bcc: ['Big chances made', 2],
  shots_on_target: ['Shots on target', 1],
  successful_dribbles: ['Dribbles', 1],
  passes_inside_box: ['Passes into box', 1],
  goals_scored: ['Goals', 2],
  assists: ['Assists', 2],
  blocked_shots: ['Blocks', 1],
  cross_completed: ['Crosses', 1],
  cross_completed_open_play: ['Open-play crosses', 1],
  cross_completed_set_piece: ['Set-piece crosses', 1],
  through_ball_completed: ['Through balls', 2],
  shots_six_yards: ['Six-yard shots', 2],
  shots_outside_box: ['Shots outside box', 1],
  shots_middle_side: ['Central shots', 1],
  shots_left_side: ['Shots from left', 1],
  shots_right_side: ['Shots from right', 1],
  penalties_scored: ['Penalties scored', 2],
  saves_outside_box: ['Saves outside box', 1],
  penalties_saved: ['Penalties saved', 2],
  clearances_off_line: ['Off-line clearances', 2],
  // the On the ball rows (api/card_play.py PLAY, the card's last rows; owner, 2026-11-13, "display more stats ... like
  // progressive_passes, carries, ... sca, gca, npxg"). Definitions and data sources are below.
  npxg: ['npxG (est.)', 2],
  sca: ['Shot-creating acts', 1],
  gca: ['Goal-creating acts', 2],
  progressive_passes: ['Prog. passes', 1],
  progressive_carries: ['Prog. carries', 1],
  progressive_received: ['Prog. received', 1],
  carries: ['Carries', 1],
  final_third_passes: ['Into final third', 1],
  take_ons: ['Take-ons tried', 1],
  pens_att: ['Penalties taken', 2],
  shots_total: ['Shots (no pens)', 1],
  touches: ['Touches', 1],
  passes_att: ['Passes tried', 1],
  passes_cmp: ['Passes completed', 1],
  passes_pct: ['Pass completion %', 1],
  tackles: ['Tackles attempted', 1],
  blocks: ['Shot/pass blocks', 1],
  yellow_cards: ['Yellow cards', 2],
  red_cards: ['Red cards', 2],
};
export const BALL = 'On the ball';
/** The server appends PLAY starting with npxg, after the chosen rows (which can share other PLAY keys). */
export const ballAt = (keys) => keys.indexOf('npxg');

/** Counting definitions shared by the player sheet and comparison table. */
export const STAT_HELP = {
  xg_opta:
    'Expected goals: how many goals the player’s chances would usually produce. Better chances add more to the total.',
  xa_opta: 'Expected assists: how likely the player’s passes were to lead to goals, whether or not a teammate scored.',
  xgi_opta:
    'Expected goal involvement: expected goals plus expected assists. Covers both scoring chances and chances made for teammates.',
  expected_goals_conceded:
    'How many goals the opposition’s chances would usually produce while this player was on the pitch.',
  npxg: 'Expected goals with penalties removed. This is an estimate because every penalty is given the same chance of being scored.',
  goals_scored: 'Goals scored, excluding own goals.',
  assists: 'The final pass or touch that set up a teammate’s goal. These totals can differ from fantasy assist points.',
  penalties_scored: 'Penalty kicks scored.',
  pens_att: 'Penalty kicks taken, scored or missed.',
  shots_total: 'Shots taken, excluding penalties and own goals.',
  shots_on_target: 'Shots that scored or were saved, including penalties.',
  sca: 'Passes, dribbles, shots, fouls won or balls won that helped create a shot. Up to two of these are counted before each shot. This is an estimate.',
  gca: 'The same as shot-creating actions, but only before a goal. Up to two are counted before each goal. This is an estimate.',
  touches:
    'Times the player was involved on the ball. A dribble counts as one involvement, rather than every touch of the ball.',
  passes_att: 'All passes tried, including crosses, through balls and throw-ins.',
  passes_cmp: 'Passes that reached a teammate, including crosses, through balls and throw-ins.',
  passes_pct:
    'The percentage of passes that reached a teammate. For example, 80% means 8 out of every 10 passes were completed.',
  progressive_passes:
    'Completed passes that move the ball significantly closer to goal or into the penalty area. Passes starting deep in the player’s own half and throw-ins are excluded.',
  progressive_received: 'Times the player received one of these forward passes. This is an estimate.',
  final_third_passes:
    'Completed passes into the third of the pitch nearest the opponent’s goal, from outside that area. Throw-ins are excluded.',
  carries:
    'Times the player moved with the ball before passing, shooting or making another play. Receiving the ball and playing it immediately does not count. This is an estimate.',
  progressive_carries:
    'Runs with the ball that move it significantly closer to goal or into the penalty area. Runs starting deep in the player’s own half are excluded. This is an estimate.',
  take_ons: 'Attempts to dribble past an opponent, successful or not.',
  successful_dribbles: 'Times the player successfully dribbled past an opponent.',
  tackles: 'Attempts to win the ball from an opponent with a tackle, successful or not.',
  interceptions: 'Opponent passes cut out before they reached their target.',
  blocks: 'Opponent shots, passes or crosses stopped by the player.',
  yellow_cards: 'Yellow cards received.',
  red_cards: 'Red cards received.',
};

/** A segmented control (m-seg radiogroup, arrow keys: ui.roving): opts [[key, text, spoken]], `current` key,
 *  onPick(key); named by `labelledBy` (an id), else `label`. Serves the stats' Per match / Per 90. */
export function segControl({
  opts,
  current,
  onPick,
  labelledBy = null,
  label = null,
  disabled = (_key) => false,
  cls = '',
}) {
  return roving(
    h(
      `div.m-seg${cls}`,
      {
        role: 'radiogroup',
        'aria-labelledby': labelledBy,
        'aria-label': labelledBy ? null : label,
        style: { '--n': opts.length, '--i': opts.findIndex(([k]) => k === current) },
      },
      h('span.m-seg-thumb'),
      opts.map(([k, l, said]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(k === current),
            'aria-label': said,
            disabled: disabled(k),
            onClick: () => onPick(k),
          },
          l,
        ),
      ),
    ),
    { pick: (b) => b.click() },
  );
}

/** The stats' view kept for this viewer (ctx.api.local): 'match' (the default) or 'p90'. */
const STATS_VIEW_KEY = 'fc:player:stats';
export const statsView = (ctx) => {
  try {
    return ctx.api?.local?.get?.(STATS_VIEW_KEY) === 'p90' ? 'p90' : 'match';
  } catch {
    return 'match';
  }
};
/** …kept as this viewer's pick (the card's switch and the Why sheet's table share it). */
function keepStatsPreference(ctx, key, value) {
  try {
    ctx.api?.local?.set?.(key, value);
  } catch {
    /* not kept */
  }
}
export const keepStatsView = (ctx, value) => keepStatsPreference(ctx, STATS_VIEW_KEY, value);
export const keepStatsAmong = (ctx, value) => keepStatsPreference(ctx, STATS_AMONG_KEY, value);
export const keepStatsPeriod = (ctx, value) => keepStatsPreference(ctx, STATS_SPAN_KEY, value);
/** The stats ranked among his position ('pos') or every position ('all'; owner, 2026-10-16): this viewer's last pick,
 *  as the view's. */
const STATS_AMONG_KEY = 'fc:player:among';
export const statsAmong = (ctx) => {
  try {
    return ctx.api?.local?.get?.(STATS_AMONG_KEY) === 'all' ? 'all' : 'pos';
  } catch {
    return 'pos';
  }
};
/** The stats over the season ('season') or his last 4 rounds ('l4'; owner, 2026-11-11, "a choice there between the season
 *  and the last 4"): this viewer's last pick, as the view's. The bundle's views of those rounds end in RECENT_SUFFIX. */
const STATS_SPAN_KEY = 'fc:player:span';
export const statsPeriod = (ctx) => {
  try {
    return ctx.api?.local?.get?.(STATS_SPAN_KEY) === 'l4' ? 'l4' : 'season';
  } catch {
    return 'season';
  }
};
/** FPL's own per-match figures among the stats (api/card.py FPL_STATS), named in the footnote. */

/** STATS: every peer of his position (faint), him in ink, his value and rank (ties share the better rank), on the stats
 *  the data chose for him (api/stats_pick.json, api/card.py _rows; owner, 2026-10-14), per match he played or per 90
 *  (owner, 2026-10-13: per match first). */
export function statsSection(
  card,
  W,
  { view, setView, among, setAmong, period = 'season', setPeriod = null, names = [] },
  two = false,
) {
  // (his last 4 rounds where the card has them, else the season's: no switch)
  const hasRecent = !!card?.stats?.[`${view}${RECENT_SUFFIX}`];
  const recent = hasRecent && period === 'l4',
    vk = recent ? `${view}${RECENT_SUFFIX}` : view;
  // among every position (api/card.py stats.all) or his own; no minute in the span: every figure 0, drawn (the card
  // sends none for him), never the section gone with its switches (owner, 2026-11-12, "why walle egeli missing stats",
  // "why not display just zero stats instead of hide section completely": 211 of 670 players had none)
  const zeros = (s) =>
    s?.min === 0
      ? { ...s, rows: Object.fromEntries(Object.entries(s.rows).map(([k, r]) => [k, { ...r, value: r.value ?? 0 }])) }
      : s;
  const of = (s) => zeros((among === 'all' ? s?.all?.[vk] : s?.[vk]) ?? null);
  const p = of(card?.stats);
  if (!p || !Object.values(p.rows).some((r) => r.value != null)) return null;
  // (two compared: the other's ring on each line, his value beside this one's, no ranks; owner, 2026-11-09, "fix so this
  // not take two rows")
  const o = two ? of(card?.stats?.vs) : null;
  const word = among === 'all' ? 'players' : (WORD[p.pos] ?? 'players');
  const per = view === 'p90' ? 'per 90 minutes' : 'a match';
  const labs = Object.keys(p.rows).map((k) => (STAT[k] ?? [k])[0]);
  const RK = o ? 0 : 44,
    SW = W - RK,
    AX = Math.min(124, Math.ceil(Math.max(...labs.map((s) => measure(s)))) + 10),
    RV = o ? 84 : 44,
    span = SW - AX - RV,
    hh = 26,
    y = hh / 2;
  const rows = Object.entries(p.rows).map(([k, r]) => {
    const [lab, dp] = STAT[k] ?? [k, 1];
    const vals = p.dist[k] ?? [];
    const ov = o?.rows[k]?.value ?? null;
    const hi = Math.max(...vals, r.value ?? 0, ov ?? 0) * 1.02 || 1;
    const sx = (v) => AX + (Math.min(Math.max(v, 0), hi) / hi) * span;
    const b = [L(AX, y, AX + span, y, 'var(--hair)'), T(0, y + 4.5, lab, { anchor: 'start' })];
    const ids = card.peers?.ids?.[vk]?.[among === 'all' ? 'ALL' : p.pos]?.[k] ?? [];
    const dotLabel = (name, value) => `${name} · ${lab}: ${value.toFixed(dp)} ${k === 'passes_pct' ? '%' : per}`;
    const tied = new Map();
    vals.forEach((v, i) => {
      const label = card.peers?.names?.[ids[i]];
      if (label) tied.set(v, [...(tied.get(v) ?? []), label]);
    });
    const namesAt = (value, name) => [...new Set([name, ...(tied.get(value) ?? [])])].join(', ');
    const clusters = new Map();
    vals.forEach((v, i) => {
      clusters.set(v, [...(clusters.get(v) ?? []), i]);
    });
    // Keep every peer's circle, sharing one title where values overlap.
    for (const [v, indices] of clusters)
      b.push(
        `<g class="peer-cluster"><title>${esc(dotLabel((tied.get(v) ?? ['Player']).join(', '), v))}</title>${indices.map((i) => `<circle class="peer" data-player="${ids[i] ?? ''}" cx="${sx(v).toFixed(1)}" cy="${y}" r="2.6" fill="var(--border-2)" opacity=".7"/>`).join('')}</g>`,
      );
    if (o && ov != null)
      b.push(
        `<circle class="vs" cx="${sx(ov).toFixed(1)}" cy="${y}" r="4.3" fill="var(--surface)" stroke="var(--pair-b)" stroke-width="2"><title>${esc(dotLabel(namesAt(ov, names[1] ?? 'Compared player'), ov))}</title></circle>`,
      );
    if (r.value != null)
      b.push(
        `<circle class="me" cx="${sx(r.value).toFixed(1)}" cy="${y}" r="5" fill="${o ? 'var(--pair-a)' : 'var(--ink)'}" stroke="var(--surface)" stroke-width="1.5"><title>${esc(dotLabel(namesAt(r.value, names[0] ?? 'This player'), r.value))}</title></circle>`,
      );
    b.push(
      T(o ? SW - 42 : SW, y + 4.5, r.value == null ? '–' : r.value.toFixed(dp), {
        anchor: 'end',
        fill: o ? 'var(--pair-a)' : 'var(--ink)',
        cls: 'v',
      }),
    );
    if (o)
      b.push(T(SW, y + 4.5, ov == null ? '–' : ov.toFixed(dp), { anchor: 'end', fill: 'var(--pair-b)', cls: 'v' }));
    const rank = r.rank == null ? '–' : fmt.ordinal(r.rank);
    const said = `${r.value == null ? 'none' : r.value.toFixed(dp)}, ${r.rank == null ? 'no rank' : `${fmt.ordinal(r.rank)} of ${p.n} ${word}`}`;
    return h(
      'div.ps-srow',
      { title: STAT_HELP[k] ?? '', 'data-key': k, 'data-rank': r.rank ?? '', 'data-value': r.value ?? '' },
      svgEl(SW, hh, b.join(''), `${lab} ${per}: ${said}`, 'ps-chart'),
      o ? null : h('span.ps-rk.m-num', null, rank),
    );
  });
  // (the On the ball rows under their head)
  const at = ballAt(Object.keys(p.rows));
  if (at >= 0) rows.splice(at, 0, h('h3.ps-group', null, BALL));
  const [s0, g1] = card.season_rounds ?? [];
  const g0 = recent && g1 != null ? Math.max(s0 ?? 1, g1 - RECENT + 1) : s0;
  return h(
    'div.m-sec.ps-stats',
    { 'data-view': view, 'data-among': among, 'data-span': recent ? 'l4' : 'season' },
    // the switches alone on one line, no title on screen (owner, 2026-11-11, "all in one line and remove this crap": the
    // "Stats · GW1–10" cap); its words the section's heading to assistive tech alone (COPY.statsHead)
    h(
      'div.ps-stathead',
      null,
      h('h3.sr-only', null, COPY.statsHead(g0, g1)),
      // the ranked-among switch left of the per-match / per-90 one (owner, 2026-10-16)
      // (the season or his last 4 rounds first, then whom he is ranked among, then per what: one row of three alike under
      // the title, each as wide as the others; owner, 2026-11-11, the Last 4 switch alone on a line of its own)
      h(
        'div.ps-segs',
        { class: { three: hasRecent && !!setPeriod } },
        hasRecent && setPeriod
          ? segControl({
              opts: [
                ['season', 'Season', 'This season'],
                ['l4', `Last ${RECENT}`, `Last ${RECENT} gameweeks`],
              ],
              current: recent ? 'l4' : 'season',
              onPick: setPeriod,
              label: 'Stats over the season or the last 4 gameweeks',
              cls: '.small',
            })
          : null,
        segControl({
          opts: [
            ['all', 'All', 'All positions'],
            ['pos', p.pos, WORD[p.pos] ?? p.pos],
          ],
          current: among,
          onPick: setAmong,
          label: 'Ranked among all positions or his own',
          cls: '.small.ps-among',
        }),
        // "Match" on a phone's one line ("Per match" its spoken name)
        segControl({
          opts: [
            ['match', 'Match', 'Per match'],
            ['p90', 'Per 90', 'Per 90 minutes'],
          ],
          current: view,
          onPick: setView,
          label: 'Stats per match or per 90 minutes',
          cls: '.small',
        }),
      ),
    ),
    rows,
    h(
      'details.ps-definitions',
      null,
      h('summary', null, 'What these stats mean'),
      Object.keys(p.rows)
        .filter((k) => STAT_HELP[k])
        .map((k) => h('p.m-foot', null, h('strong', null, `${STAT[k]?.[0] ?? k}: `), STAT_HELP[k])),
    ),
  );
}
