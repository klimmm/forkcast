// The planner's pitch: kit shirts in formation rows, a bench strip, per-player xPts and opponent chips.
//   mountPitch(host, {...}) → host      Forkcast's phone pitch (static/m/)
// Player rows are /api/players rows ({name, club, pos, xp[], fixtures[][], status, chance, news}); xp[i] / fixtures[i]
// are for GW horizon[0] + i.

import { fin, fmt, h, posCode, posName, reduceMotion, svg } from '../ui.js';
import { asSetOrNull, fitFixtures, fplMarks, lookup, renderPitchCard } from './pitch-card.js';

/** @typedef {import('./pitch-card.js').PitchLineup} PitchLineup */
/** @typedef {import('./pitch-card.js').PitchCardOptions} PitchCardOptions */

export { fitFixtures, fplMarks, pitchCard, platePts } from './pitch-card.js';
export { availabilityAt, availabilityTone, fixturesAt, gwIndex, oppLabel, oppText, xpAt } from './pitch-player-data.js';

const ROWS = ['GK', 'DEF', 'MID', 'FWD'];
// ---------------------------------------------------------------- phone pitch (Forkcast, static/m/)
// Classes pm-*, styled by css/views/plan-pitch.css: FPL's pick-team look. Stable slots keep a changed player in his
// slot, where his shirt fades in (css/m.css: no flip; owner, 2026-10-10), and the armband hops (IPHONE_DESIGN §5.2,
// §6).

const PM_ROWS = [...ROWS, 'other'];
/** The pitch box and its rows: row tops in px of the 446 px box; unknown positions share FWD's. */
const PW = 390,
  PH = 446;
const ROW_TOP = { GK: 13, DEF: 120, MID: 226, FWD: 332, other: 332 };

/**
 * Stable slots: each position row keeps the last mount's order, and a player who replaces one in a row of the same
 * size takes his slot (flips: new id → old id), so a transfer morphs in place. This browser keeps the last order
 * across page loads (ORDER_KEY).
 */
const ORDER_KEY = 'fc:pitch:order';
function storedOrder() {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(ORDER_KEY) ?? 'null');
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}
function storeOrder(rows) {
  try {
    globalThis.localStorage?.setItem(ORDER_KEY, JSON.stringify(rows));
  } catch {
    /* private mode, blocked storage: the session's order only */
  }
}
function arrangeRows(prev, xi, posOf) {
  const rows = {};
  const flips = new Map();
  for (const r of PM_ROWS) {
    const now = xi.filter((id) => posOf(id) === r);
    const before = prev?.[r] || [];
    const incoming = now.filter((id) => !before.includes(id));
    const kept = [];
    for (const id of before) {
      if (now.includes(id)) kept.push(id);
      else if (before.length === now.length && incoming.length) {
        const n = incoming.shift();
        flips.set(n, id);
        kept.push(n);
      }
    }
    rows[r] = [...kept, ...incoming];
  }
  return { rows, flips };
}

/** The turf (stripes and markings in perspective) and the goal over its goal line, in the 390 × 446 box. */
function turf() {
  const bands = 11,
    bh = PH / bands;
  const box = { viewBox: `0 0 ${PW} ${PH}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' };
  const chalk = (tag, a) => svg(tag, { class: 'pm-chalk', ...a });
  const net = [];
  for (let x = 167; x <= 223; x += 5) net.push(svg('line', { x1: x, y1: 1, x2: x, y2: 25 }));
  for (let y = 5; y <= 25; y += 5) net.push(svg('line', { x1: 164, y1: y, x2: 226, y2: y }));
  return [
    h(
      'div.pm-turf',
      null,
      svg(
        'svg',
        { class: 'pm-lines', ...box },
        // the last band is turf-1, so it runs on into the bench's fade
        Array.from({ length: bands }, (_, i) =>
          svg('rect', {
            class: (bands - 1 - i) % 2 ? 'pm-band b' : 'pm-band',
            x: 0,
            y: i * bh,
            width: PW,
            height: bh + 0.5,
          }),
        ),
        chalk('path', { d: 'M-2 107 L44 25 H346 L392 107' }), // touchlines and goal line
        chalk('path', { d: 'M103 25 L84 66 H306 L287 25' }), // penalty area
        chalk('path', { d: 'M150 25 L147 45 H243 L240 25' }), // goal area
        chalk('path', { d: 'M155 66 Q195 84 235 66' }), // penalty arc
        chalk('path', { d: 'M51 25 Q49.2 34 40.6 31.1 M339 25 Q340.8 34 349.4 31.1' }), // corner arcs, 7 units round each corner
        chalk('line', { x1: 0, y1: 303, x2: PW, y2: 303 }), // halfway line, through the MID plates
        chalk('ellipse', { cx: 195, cy: 303, rx: 64, ry: 54 }),
      ),
    ),
    svg(
      'svg',
      { class: 'pm-goal', ...box },
      svg('rect', { class: 'pm-goal-in', x: 164, y: 0, width: 62, height: 25 }),
      svg('g', { class: 'pm-net' }, net),
      svg('path', { class: 'pm-goal-frame', d: 'M164 25 V1 H226 V25' }),
    ),
  ];
}

const benchLabel = (chipKey) => (chipKey === 'bb' ? 'Bench, in order (Bench Boost: it counts)' : 'Bench, in order');

/** Each sub's place in FPL's bench order: the outfield subs 1, 2, 3 as the bench lists them, the keeper none. posOf(id)
 *  → 'GK' | … → Map(id → n | null) */
export function subOrder(bench, posOf) {
  let n = 0;
  return new Map((bench || []).map(Number).map((id) => [id, posOf(id) === 'GK' ? null : ++n]));
}
/** A sub's label over his card: "1 · DEF" in its bench order (subOrder's n), "GKP" for the keeper (owner, 2026-10-21). */
export const benchTag = (pos, n) => (n == null ? (posCode(pos) ?? 'GKP') : `${n} · ${posCode(pos) ?? ''}`);
/** A sub's order as Ahead's bench label reads it, "1st", "2nd", "3rd" (owner, 2026-10-22), the keeper's none:
 *  benchTag's order with its ending (.pm-blo, drawn only where a host shows it). */
export const benchNth = (n) => (n == null ? '' : fmt.ordinal(n));
/** A sub's place as his card and his label say it: "substitute 1" (subOrder's n), "goalkeeper" for the keeper. */
const benchOrder = (n) => (n == null ? 'goalkeeper' : `substitute ${n}`);
/** A sub's label's spoken name: the label as it reads first, so voice control finds it by what it shows (WCAG 2.5.3),
 *  then his card's words and what a tap does: "1 · DEF, substitute 1: Thomas, pick who he replaces". */
export const benchTagSaid = (pos, n, name) => `${benchTag(pos, n)}, ${benchOrder(n)}: ${name}, pick who he replaces`;

/** The bench panel: a lighter panel over the turf's fade, GKP / 1 · DEF / 2 · DEF / 3 · FWD (benchTag) over full-size
 *  cards, in bench order; with `o.onBench` each label a button, the whole label its target. */
function benchPanel(bench, P, o, posOf, chipKey) {
  const nos = subOrder(bench, posOf);
  const bo = { ...o, captain: null, vice: null, animate: null };
  return h(
    'div.pm-benchzone',
    null,
    h(
      'div.pm-bench',
      { role: 'group', 'aria-label': benchLabel(chipKey) },
      bench.map((id) => {
        const n = nos.get(id),
          order = benchOrder(n),
          pos = P(id)?.pos;
        // its position's part (.pm-blp: "GKP", " · DEF") a host may leave out and its order's ending (.pm-blo: "st") a
        // host may show (Ahead: "1st"), its spoken name the whole label's
        const t = benchTag(pos, n),
          at = t.indexOf(' · ');
        const tag = h(
          'span',
          null,
          at < 0
            ? h('span.pm-blp', null, t)
            : [
                t.slice(0, at),
                h('span.pm-blo', null, benchNth(n).slice(String(n).length)),
                h('span.pm-blp', null, t.slice(at)),
              ],
        );
        return h(
          'div.pm-slot',
          null,
          o.onBench
            ? h(
                'button.pm-bl',
                {
                  type: 'button',
                  dataset: { id },
                  'aria-label': benchTagSaid(pos, n, P(id)?.name ?? `#${id}`),
                  onClick: (e) => o.onBench(id, e),
                },
                tag,
              )
            : h('span.pm-bl', { 'aria-hidden': 'true' }, tag),
          renderPitchCard(id, P, bo, { order }),
        );
      }),
    ),
  );
}

/** The C badge flies from the old captain's shirt to the new one along a 220 ms arc (§6). */
function armbandHop(root, fromRect, captain) {
  const to = root.querySelector(`.pm-pl[data-id="${captain}"] .pm-badge.c`);
  if (!to || !fromRect?.width) return;
  const box = root.getBoundingClientRect();
  const tr = to.getBoundingClientRect();
  const x0 = fromRect.left - box.left,
    y0 = fromRect.top - box.top;
  const x1 = tr.left - box.left,
    y1 = tr.top - box.top;
  const fly = h('span.pm-badge.c.pm-fly', { 'aria-hidden': 'true' }, to.textContent);
  root.append(fly);
  to.style.visibility = 'hidden';
  const at = (x, y, s = 1) => ({ transform: `translate(${x}px, ${y}px) scale(${s})` });
  const anim = fly.animate([at(x0, y0), at((x0 + x1) / 2, Math.min(y0, y1) - 34, 1.35), at(x1, y1)], {
    duration: 220,
    easing: 'cubic-bezier(.3, .7, .3, 1)',
  });
  anim.onfinish = anim.oncancel = () => {
    fly.remove();
    to.style.visibility = '';
    to.closest('.pm-pl')?.classList.add('bump');
  };
}

/**
 * mountPitch(host, opts) → host: Forkcast's phone pitch. Call again on the same host to update it (host._pm keeps the
 * slots and captain; host owns its children). Scales from its width.
 *   xi and bench are player IDs, with captain and vice IDs; chip is the chip key for gw.
 *   players is an ID-keyed object or Map; horizon gives the first forecast gameweek.
 *   first      gw is the next deadline's GW: WhoScored's preview feeds the flags
 * bought     {id: gw}: players not in the real squad and the GW each was bought in (ink name plate that GW, ink ring
 * later; a flag's colour wins)
 *   inFor      {id: name | true}: this GW's buys with the player each replaces; true in a Wildcard / Free Hit week
 * second     'both' (default, "LEE (H) 4.6"), 'fx', 'pts', or {label, text(id, row) → string, bar?} (read out as "<label>
 * <text>")
 *   sold       {id: gw}: players the plan sells after this GW: dark name plate and an "OUT GW8" tag
 *   approx     true or ids: "≈" before the points (an unconfirmed phone estimate)
 *   capPoints  (default false: owner, 2026-11-02, his own forecast) the captain's plate shows ×2, ×3 under TC
 *   animate    ids whose shirt pops in;  flip (default true): a changed slot keeps its place, his shirt fading in
 *   benchRow   the bench panel (benchTag labels)
 * fpl        {xi, bench, captain, vice}: your FPL team, to say where this lineup differs (fplMarks); only for the GW
 * it shows the team for (Ahead: GW A)
 *   why        ids whose tap opens their Why sheet (their card says "; shows why")
 *   gapRows    rows placed by the host's CSS, not ROW_TOP (m-ahead.css --pm-share; data-rows="gap")
 * onPlayer(id, evt) on tap; label overrides the field's aria-label. onBench(id, evt) on a sub's label (each a button)
 * Each card carries data-pts. Hooks: starters .pm-pl[data-id] (a button with onPlayer), the captain's badge
 * .pm-badge[data-badge="c"]; bench cards .pm-bs[data-id], labels .pm-bl (buttons with onBench).
 */
export function mountPitch(
  host,
  {
    xi = [],
    bench = [],
    kept = null,
    captain,
    vice,
    chip,
    players = {},
    gw,
    horizon,
    first = false,
    bought = null,
    inFor = null,
    second = 'both',
    liveScoring = false,
    fixtureRating = 'fdr',
    sold = null,
    approx = false,
    capPoints = false,
    animate,
    flip = true,
    benchRow = false,
    fpl = null,
    onPlayer,
    onBench = null,
    label,
    why = null,
    gapRows = false,
  } = /** @type {PitchCardOptions & {sold?: object, capPoints?: boolean, flip?: boolean, benchRow?: boolean, fpl?: PitchLineup, onBench?: (id: number, event: Event) => void, label?: string, why?: Iterable<number>, gapRows?: boolean, fixtureRating?: string}} */ ({}),
) {
  const P = lookup(players);
  host._pm ||= { rows: null, cap: null };
  const st = host._pm;
  const chipKey = chip ? String(chip).toLowerCase() : null;
  const o = {
    gw,
    horizon: horizon ?? gw,
    first,
    capPoints,
    liveScoring,
    sold,
    onPlayer,
    onBench,
    tc: chipKey === 'tc',
    bought,
    inFor,
    second,
    fixtureRating,
    captain: fin(captain) ? Number(captain) : null,
    vice: fin(vice) ? Number(vice) : null,
    why: asSetOrNull(why),
    kept: asSetOrNull(kept),
    animate: asSetOrNull(animate),
    approx: approx === true ? true : asSetOrNull(approx),
    // computed once over XI and bench: a bench card is drawn without the plan's armbands (benchPanel), never its marks
    marks: fplMarks(fpl, { xi: xi || [], bench: bench || [], captain, vice }),
  };
  const posOf = (id) => posName(P(id)?.pos) || 'other';
  const benchIds = (bench || []).map(Number);
  // the first mount takes this browser's last order (no flips then: nothing on the page changed)
  const previous = host.classList.contains('historical')
    ? (st.parked?.rows ?? storedOrder())
    : flip && (st.rows ?? storedOrder());
  const { rows, flips } = arrangeRows(previous, (xi || []).map(Number), posOf);
  if (!flip || !st.rows) flips.clear();
  const old = host.querySelector(':scope > .pm');
  const hop =
    old && !reduceMotion() && st.cap != null && o.captain != null && st.cap !== o.captain
      ? old.querySelector(`.pm-pl[data-id="${st.cap}"] .pm-badge.c`)?.getBoundingClientRect()
      : null;

  const rowsEl = h(
    'div.pm-rows',
    null,
    PM_ROWS.filter((r) => rows[r].length).map((r) =>
      h(
        'div.pm-row',
        {
          dataset: { pos: r, n: rows[r].length },
          style: { [gapRows ? '--pm-share' : 'top']: `${(ROW_TOP[r] / PH) * 100}%` },
        },
        rows[r].map((id) => renderPitchCard(id, P, o, { flipFrom: flips.get(id) ?? null })),
      ),
    ),
  );
  const root = old ?? h('div.pm');
  const field = root.querySelector(':scope > .pm-field') ?? h('div.pm-field', { role: 'group' }, turf());
  field.setAttribute('aria-label', label ?? `Starting eleven${fin(gw) ? `, GW${gw}` : ''}`);
  for (const child of [...field.children]) {
    if (!child.matches('.pm-turf, .pm-goal')) child.remove();
  }
  field.append(rowsEl);
  for (const child of [...root.children]) {
    if (child !== field) child.remove();
  }
  if (!field.parentNode) root.append(field);
  root.dataset.chip = chipKey || '';
  if (gapRows) root.dataset.rows = 'gap';
  else delete root.dataset.rows;
  if (benchRow && benchIds.length) root.append(benchPanel(benchIds, P, o, posOf, chipKey));
  if (!old) host.replaceChildren(root);
  // a fixture's fit is the card's width and the text's size: the pitch's width and a plate's height (--pm-plate grows
  // with the text size)
  const fitKey = (r) => `${host.clientWidth}|${r.querySelector('.pm-plate')?.offsetHeight}`;
  fitFixtures(root);
  st.fit = fitKey(root);
  // a web font landing after the first fit widens the text: fit again then
  document.fonts?.ready.then(() => {
    if (root.isConnected) fitFixtures(root);
  });
  // the cards scale with the pitch and their type with the text size: a new width or text size fits the fixtures again
  if (!st.ro && typeof ResizeObserver === 'function') {
    st.ro = new ResizeObserver(() => {
      const r = host.querySelector(':scope > .pm');
      if (r && fitKey(r) !== st.fit) {
        st.fit = fitKey(r);
        fitFixtures(r);
      }
    });
    st.ro.observe(host);
  }
  const plate = root.querySelector('.pm-plate');
  if (st.ro && plate) {
    if (st.plate) st.ro.unobserve(st.plate);
    st.ro.observe(plate);
    st.plate = plate;
  }
  const flipping = root.querySelectorAll('.pm-flip.from');
  if (flipping.length) {
    void root.offsetWidth; // style the back face first, so dropping .from transitions to the front
    for (const f of flipping) f.classList.remove('from');
  }
  if (hop) armbandHop(root, hop, o.captain);
  st.rows = rows;
  st.cap = o.captain;
  if (flip) storeOrder(rows);
  return host;
}

/** Exchange the lineup and its controls while the field, goal and turf stay on screen. */
export function switchPitchLineup(host, historical) {
  host.inert = false;
  if (host.classList.contains('historical') === historical) return;
  host.classList.toggle('historical', historical);
  const root = host.querySelector(':scope > .pm');
  const field = root?.querySelector(':scope > .pm-field');
  if (!field) return;
  const st = host._pm;
  const returning = st.parked;
  const take = (nodes) => {
    const fragment = document.createDocumentFragment();
    fragment.append(...nodes);
    return fragment;
  };
  st.parked = {
    players: take(field.querySelectorAll(':scope > :not(.pm-turf, .pm-goal)')),
    controls: take([...root.children].filter((child) => child !== field)),
    label: field.getAttribute('aria-label'),
    chip: root.dataset.chip,
    cap: st.cap,
    rows: st.rows,
  };
  if (st.plate) st.ro?.unobserve(st.plate);
  st.rows = returning?.rows ?? null;
  st.cap = returning?.cap ?? null;
  if (!returning) return;
  if (historical) {
    const cards = new Map([...returning.players.querySelectorAll('.pm-pl')].map((el) => [Number(el.dataset.id), el]));
    const { rows } = arrangeRows(
      st.parked.rows ?? storedOrder(),
      [...cards.keys()],
      (id) => cards.get(id).closest('.pm-row').dataset.pos,
    );
    for (const row of returning.players.querySelectorAll('.pm-row')) {
      row.append(...rows[row.dataset.pos].map((id) => cards.get(id)));
    }
    st.rows = rows;
  }
  field.append(returning.players);
  root.append(returning.controls);
  root.dataset.chip = returning.chip;
  field.setAttribute('aria-label', returning.label);
  st.plate = root.querySelector('.pm-plate');
  if (st.plate) st.ro?.observe(st.plate);
  fitFixtures(root);
}

/**
 * The chip of a pitch mounted on `host` changed to `chip`, and nothing else: the root's data-chip and the bench's
 * label, without redrawing shirts. A Triple Captain on either side changes the captain's badge and points: that takes
 * mountPitch, as does a host with no pitch. → whether it was done here
 */
export function setPitchChip(host, chip) {
  const root = host?.querySelector(':scope > .pm');
  const chipKey = chip ? String(chip).toLowerCase() : null;
  if (!root?.querySelector(':scope > .pm-field > .pm-rows') || [chipKey, root.dataset.chip].includes('tc'))
    return false;
  root.querySelector(':scope > .pm-benchzone > .pm-bench')?.setAttribute('aria-label', benchLabel(chipKey));
  root.dataset.chip = chipKey || '';
  return true;
}
