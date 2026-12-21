// Player cards and their fixture plates, shared by the pitch and Ahead player places.

import { fin, fmt, h, icon, posName, svg, xpNum } from '../ui.js';
import { shirt } from './kits.js';
import {
  availabilityAt,
  availabilityTone,
  availabilityWords,
  chanceText,
  fixturesAt,
  oppLabel,
  oppSpoken,
  oppText,
  xpAt,
} from './pitch-player-data.js';

const DASH = fmt.dash;

export const lookup = (players) => (id) =>
  players instanceof Map ? (players.get(Number(id)) ?? players.get(String(id))) : players?.[id];
const asSet = (s) => (s == null ? null : new Set([...s].map(Number)));

/** @typedef {{xi?: (number | string)[], bench?: (number | string)[], captain?: number | string, vice?: number | string}} PitchLineup */
/** @typedef {PitchLineup & {
 *   players?: object, gw?: number, horizon?: number | number[], chip?: string,
 *   onPlayer?: (id: number, event: Event) => void, animate?: Iterable<number>, liveScoring?: boolean
 * }} PitchOptions */
/** @typedef {PitchOptions & {
 *   second?: string | object, bought?: object, inFor?: object, approx?: boolean | Iterable<number>, first?: boolean,
 *   kept?: Iterable<number>
 * }} PitchCardOptions */

const POS_WORD = { GK: 'goalkeeper', DEF: 'defender', MID: 'midfielder', FWD: 'forward' };
export const asSetOrNull = (s) => (s ? asSet(s) : null);

/** A shirt on the turf: a green-family goalkeeper colour turns grey there (kits.js `turf`); in FPL's 220 × 290 frame
 *  (`tall`), so a drawn and an official shirt sit the same. */
const face = (p, side) =>
  h(
    `span.pm-face.${side}`,
    null,
    shirt({ club: p?.club, gk: posName(p?.pos) === 'GK', size: 64, turf: true, tall: true }),
  );

/** FPL's flag at the tile's top-right: a yellow (doubt) warning triangle, or a red (out, ≤ 25%) no-entry disc, and his
 *  chance ("75%"). */
const flag = (tone, words) =>
  h(
    'span.pm-flag',
    { class: tone, 'aria-hidden': 'true' },
    svg(
      'svg',
      { class: 'pm-flag-g', viewBox: '0 0 15 13' },
      ...(tone === 'red'
        ? [
            svg('circle', { class: 'pm-flag-t', cx: 7.5, cy: 6.5, r: 6.1 }),
            svg('rect', { class: 'pm-flag-i', x: 3.9, y: 5.5, width: 7.2, height: 2, rx: 0.4 }),
          ]
        : [
            svg('path', { class: 'pm-flag-t', d: 'M7.5 .8 14.3 12.3H.7z' }),
            svg('rect', { class: 'pm-flag-i', x: 6.8, y: 4.3, width: 1.4, height: 4.2, rx: 0.5 }),
            svg('circle', { class: 'pm-flag-i', cx: 7.5, cy: 10.2, r: 0.85 }),
          ]),
    ),
    words ? h('span.pm-flag-w', null, words) : null,
  );

/**
 * Where the plan's lineup differs from your FPL team (mountPitch `fpl`, GW A only) → Map(id → {move, arm}): move
 * 'start' for one the plan starts who sits on your FPL bench, 'bench' for one it benches who starts in FPL; arm 'c' on
 * your FPL captain where the plan's armband is elsewhere (no mark for your FPL vice: owner, 2026-10-13). None for a
 * buy, a player the plan sells, or the bench order.
 */
export function fplMarks(fpl, { xi = [], bench = [], captain = null } = /** @type {PitchLineup} */ ({})) {
  const out = new Map();
  if (!fpl || !Array.isArray(fpl.xi)) return out;
  const n = (v) => (fin(v) ? Number(v) : null);
  const fxi = new Set(fpl.xi.map(Number)),
    fbench = new Set((fpl.bench || []).map(Number));
  const ids = { xi: xi.map(Number), bench: bench.map(Number) };
  const put = (id, k, v) => out.set(id, { move: null, arm: null, ...out.get(id), [k]: v });
  for (const id of ids.xi) if (fbench.has(id)) put(id, 'move', 'start');
  for (const id of ids.bench) if (fxi.has(id)) put(id, 'move', 'bench');
  const shown = new Set([...ids.xi, ...ids.bench]);
  const fc = n(fpl.captain);
  if (fc != null && fc !== n(captain) && shown.has(fc)) put(fc, 'arm', 'c');
  return out;
}
// each difference is spoken (FPL_MOVE_SAID, FPL_ARM_SAID), not drawn (owner, 2026-10-09, 2026-10-15)
const FPL_MOVE_SAID = {
  start: 'on your FPL bench: the plan starts him',
  bench: 'starts in your FPL team: the plan benches him',
};
const FPL_ARM_SAID = { c: 'your FPL captain' };
/** A planned buy, spoken as the lineup's differences are: "not in your FPL team: the plan buys him in GW6", " for
 *  Scott" with the player he replaces. */
const fplBuySaid = (gw, by = null) => `not in your FPL team: the plan buys him in GW${gw}${by ? ` for ${by}` : ''}`;
/** …one of your FPL team the plan sells and buys back this GW (tagged IN: inFor), said as his tag is drawn. */
const buyBackSaid = (gw, by = null) => `the plan buys him back in GW${gw}${by && by !== true ? ` for ${by}` : ''}`;

/** A card's points as its plate shows them: his forecast (two decimals) times the armband's `mult`, so the captain's is
 *  twice the figure shown for him; "—" unknown. */
export const platePts = (xp, mult = 1) => (xp == null ? DASH : fmt.pts(Number(xp.toFixed(2)) * mult));

/** The second plate's content (mountPitch `second`): fixture and points, one of them, or a caller's text ({label,
 *  text(id, p)}, bar(id, p) → {tone, fill, locked} its plate a bar as FPL's pitch draws it: a locked price the lock alone)
 *  → [kids, the words it adds to the card's label]. */
function secondPlate(id, p, o, fx, pts, approx) {
  // Both rating sources use the same five colours. A blank or unrated fixture stays plain.
  const fxEl = () =>
    h(
      'span.pm-fx',
      null,
      !fx?.length
        ? oppLabel(fx) || DASH
        : fx.map((f, i) => [
            i ? ', ' : null,
            h('span.pm-opp', { class: f.fdr ? `fdr-${f.fdr}` : null, dataset: { fdr: f.fdr ?? '' } }, oppText(f)),
          ]),
    );
  // his forecast in the plate's blue, "xP" after it where the plate has room (ui.js xpNum; fitFixtures drops the marker first)
  const ptsEl = () =>
    p?.points !== undefined ? h('b.pm-px', null, p.points ?? DASH) : xpNum(pts, 'b.pm-px', { class: { approx } });
  const pointsLabel = p?.points !== undefined ? `Points ${p.points ?? DASH}` : null;
  const s = o.second ?? 'both';
  const live = fx?.some((fixture) => fixture.status === 'live');
  const upcoming = fx?.length && fx.every((fixture) => fixture.status === 'upcoming');
  if (o.liveScoring && s !== 'fx' && upcoming)
    return [h('span.pm-pf.pm-upcoming', null, fxEl()), `Upcoming: ${oppSpoken(fx)}`];
  if (o.liveScoring && s !== 'fx' && fx?.length === 0) return [h('span.pm-pf.pm-upcoming', null, fxEl()), 'No fixture'];
  if (o.liveScoring && live && (s === 'pts' || s === 'both'))
    return [h('span.pm-pf.pm-live', null, s === 'both' ? fxEl() : null, ptsEl()), `Live: ${pointsLabel}`];
  if (s === 'fx') return [h('span.pm-pf', null, fxEl()), null];
  if (s === 'pts') return [h('span.pm-pf', null, ptsEl()), pointsLabel];
  if (typeof s === 'object') {
    const text = s.text(id, p) ?? DASH,
      bar = s.bar?.(id, p);
    const plate = h(
      'span.pm-pf.data',
      bar ? { class: `bar t${bar.tone}` } : null,
      h('b.pm-px', null, bar?.locked ? icon('lock', { size: 9 }) : text),
    );
    if (bar) plate.style.setProperty('--pm-fill', `${bar.fill}%`);
    return [plate, `${s.label} ${text}`];
  }
  return [h('span.pm-pf', null, fxEl(), ptsEl()), pointsLabel];
}

/** A fixture that doesn't fit beside its points (a double's two) takes a line of its own over them, its venue kept
 *  (.pm-pf.two: plan-pitch.css); one still too wide ellipsises. Measured on every box that ellipsises (.pm-fx, .pm-pf)
 *  and on its text's own width (a Range: scrollWidth rounds a sub-pixel overflow away). */
/** Each card's fixture beside its points where it fits, else on a line of its own. The points' "xP" marker goes first
 *  where the line is short (.nomark) and comes back on a points line of its own (owner, 2026-10-22: the number is never
 *  cut); gone on one card, gone on every card of `root`. Exported for a host drawing pitchCard's cards. */
export function fitFixtures(root) {
  const range = document.createRange();
  const over = (fx) => {
    const boxes = [fx, fx.closest('.pm-pf')].filter(Boolean);
    if (boxes.some((b) => b.scrollWidth > b.clientWidth)) return true;
    range.selectNodeContents(fx);
    const r = fx.getBoundingClientRect();
    return r.width > 0 && range.getBoundingClientRect().width > r.width + 0.01;
  };
  // every fixture beside its points on one line, then read once (one layout, not one a plate): the ones too wide take two
  const fxs = [...root.querySelectorAll('.pm-fx')].filter(
    (fx) => fx.querySelector('.pm-opp') && fx.nextElementSibling?.matches('.pm-px'),
  );
  for (const fx of fxs) fx.parentElement.classList.remove('two', 'nomark');
  const short = fxs.filter(over);
  for (const fx of short) fx.parentElement.classList.add('nomark');
  for (const fx of short.filter(over)) fx.parentElement.classList.replace('nomark', 'two');
  // a points-only plate whose marker doesn't fit its card
  const lone = [...root.querySelectorAll('.pm-pf:not(:has(.pm-fx)):has(.xp-u)')];
  for (const pf of lone) pf.classList.remove('nomark');
  for (const pf of lone.filter((x) => x.scrollWidth > x.clientWidth + 0.5)) pf.classList.add('nomark');
  // one look across the cards (owner, 2026-10-27): dropped on one card, dropped on all (ahead.js renderDecks oneXp)
  const marked = [...root.querySelectorAll('.pm-pf:has(.xp-u)')];
  if (marked.some((pf) => pf.classList.contains('nomark'))) for (const pf of marked) pf.classList.add('nomark');
}

/**
 * One player card, on the pitch (.pm-pl) or the bench (.pm-bs, `order` = 'goalkeeper' | 'substitute n'): a shirt tile
 * (C / V top-left, a flag top-right, "OUT GW8" bottom-right when a caller passes `sold`; where the plan differs from
 * your FPL team, `fpl`: said on the card, not drawn), the name plate (flag-coloured when flagged, else ink when bought
 * this GW, ink-ringed when bought earlier in the plan, dark when sold later) and the second plate.
 */
export function renderPitchCard(id, P, o, { flipFrom = null, order = null } = {}) {
  const p = P(id);
  const kept = o.kept?.has(id);
  const pos = posName(p?.pos);
  const name = p?.name ?? `#${id}`;
  const fx = fixturesAt(p, o.gw, o.horizon, o.fixtureRating);
  const xp = xpAt(p, o.gw, o.horizon);
  const isCap = id === o.captain,
    isVice = id === o.vice;
  const mult = isCap && o.capPoints ? (o.tc ? 3 : 2) : 1;
  const availability = availabilityAt(p, o.gw, o.horizon);
  const tone = availabilityTone(availability);
  const blank = Array.isArray(fx) && !fx.length;
  // (a forecast under 1 xP for the week, less than the point FPL gives any player who comes on: dimmed as a doubtful
  // player is, no flag (FPL's doubts keep theirs); a week with no fixture keeps its own look; owner, 2026-11-09, "why
  // walle egely opacity still full", "Yes, dim under 1 xP"); a flagged one too, his flag kept (owner, 2026-11-12, "why
  // thomas have full opacity despite 0.4 xp": a 50% flag at 0.4 xP stood full)
  const low = !blank && xp != null && xp < 1;
  const dgw = fx?.length > 1;
  const bought = o.bought?.[id] ?? null; // the GW he was bought in, when he is not in the real squad
  const sold = o.sold?.[id] ?? null; // the GW the plan sells him in, when it does after this one
  const approx = o.approx === true || !!o.approx?.has(id);
  // the captain's points doubled (tripled with a Triple Captain) only with `capPoints`, his spoken label then "6.1
  // times 2"; off by default (owner, 2026-11-02: his own forecast on his plate, the C badge says he is captain)
  const pts = platePts(xp, mult);
  // the ink plate a buy of this GW only (an earlier week's buy keeps `bought`: an ink ring inside his plain plate);
  // with `inFor` every buy of the week, one of your FPL team bought back too: his name plate ink (`is-in`: no badge, no
  // green; owner, 2026-10-25), the player he replaces in his spoken label and his Why sheet
  const by = o.inFor?.[id]; // the player he replaces, or true in a squad week (a Wildcard or Free Hit)
  const tagIn = p?.transferred_in || by != null || (bought != null && bought === o.gw) ? 'IN' : null;
  // where the plan differs from your FPL team (fplMarks, GW A only): your FPL captain, a sub or a start are spoken on
  // the card, not drawn
  const mk = o.marks?.get(id) ?? null;
  const [plate2, said] = secondPlate(id, p, o, fx, pts, approx);
  const spoken =
    [
      order ? `${order}: ${name}` : name,
      POS_WORD[pos],
      p?.club,
      kept ? `kept in GW${o.gw}` : null,
      isCap ? (o.tc ? 'triple captain' : 'captain') : isVice ? 'vice-captain' : null,
      FPL_ARM_SAID[mk?.arm] ?? null,
      FPL_MOVE_SAID[mk?.move] ?? null,
      xp == null
        ? null
        : `${approx ? 'about ' : ''}${mult > 1 ? `${fmt.pts(xp)} times ${mult}` : pts} expected points${dgw ? ', double gameweek' : ''}`,
      oppSpoken(fx),
      availabilityWords(availability, o.first),
      p?.transferred_in
        ? `transferred in for GW${o.gw}`
        : bought != null
          ? fplBuySaid(bought, tagIn && by !== true ? by : null)
          : by != null
            ? buyBackSaid(o.gw, by)
            : null,
      sold != null ? `sold in GW${sold}` : null,
      said,
    ]
      .filter(Boolean)
      .join(', ') + (o.why?.has(id) ? '; shows why' : '');
  const kids = [
    h(
      'span.pm-kit',
      null,
      h(
        'span.pm-flip',
        { class: { from: flipFrom != null } },
        face(p, 'front'),
        flipFrom != null ? face(P(flipFrom), 'back') : null,
      ),
      isCap || isVice
        ? h(
            'span.pm-badge',
            { class: isCap ? ['c', o.tc && 'tc'] : 'v', dataset: { badge: isCap ? 'c' : 'v' }, 'aria-hidden': 'true' },
            isCap ? (o.tc ? '3×' : 'C') : 'V',
          )
        : null,
      kept
        ? h('span.pm-badge.pm-keep', { 'aria-hidden': 'true', dataset: { player: id } }, icon('lock', { size: 10 }))
        : null,
      tone ? flag(tone, chanceText(availability)) : null,
      sold != null ? h('span.pm-out', { 'aria-hidden': 'true' }, `OUT GW${sold}`) : null,
    ),
    h(
      'span.pm-plate',
      { class: { chg: flipFrom != null }, 'aria-hidden': 'true' },
      h('span.pm-pn', null, name),
      plate2,
    ),
  ];
  const attrs = {
    class: [
      order ? 'pm-bs' : 'pm-pl',
      'pm-card',
      tone && `f-${tone}`,
      low && 'low',
      bought != null && 'bought',
      tagIn && 'is-in',
      sold != null && 'sold',
      blank && 'blank',
      o.animate?.has(id) && 'new',
    ],
    dataset: { id, pos: pos || '', pts },
    'aria-label': spoken,
  };
  return o.onPlayer
    ? h('button', { ...attrs, type: 'button', onClick: (e) => o.onPlayer(id, e) }, kids)
    : h('div', { ...attrs, role: 'img' }, kids);
}

/**
 * One card as mountPitch draws it, on its own (Ahead's place): the same tile, plates and marks for player `id` in GW
 * `gw`; `order` makes it a bench card; other options are mountPitch's. → the card's node
 */
export function pitchCard(
  id,
  {
    players = {},
    gw,
    horizon,
    second = 'both',
    bought = null,
    inFor = null,
    approx = false,
    onPlayer = null,
    order = null,
    first = false,
  } = /** @type {PitchCardOptions & {order?: number}} */ ({}),
) {
  const o = {
    gw,
    horizon: horizon ?? gw,
    first,
    capPoints: false,
    onPlayer,
    bought,
    inFor,
    second,
    captain: null,
    vice: null,
    approx: approx === true ? true : asSetOrNull(approx),
    marks: new Map(),
  };
  return renderPitchCard(Number(id), lookup(players), o, { order });
}
