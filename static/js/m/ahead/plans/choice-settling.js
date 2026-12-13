// Track pending choices and when a gameweek can reveal its settled choices.

import { PAIR_HOLD_MS } from '../presolve-state.js';

export const settledList = (list) => !list.pending && !list.some((x) => x.state === 'solving');

/** How far a week's listed choices (plansOf's rows) are checked, counted as Add a player counts its weeks
 *  (COPY.planningWeek): the one now checked, the rows ready or failed + 1, of them all; null once none waits. Pure. →
 *  {i, n} | null */
export function plansWait(plans) {
  // (a place's own cards, a card's × opened: its sheet's wait, never the week's or the pitch's dim)
  const of = plans.filter((x) => !x.placeOnly);
  const n = of.length,
    done = of.filter((x) => x.state !== 'solving').length;
  return done < n ? { i: done + 1, n } : null;
}
/** How far a week's checks are as its week line and Week sheet say them ("Planning GW8 · 3 of 9 plans": renderLine,
 *  drawWeek): plansWait over the list that settles it (`plans`: plansOf's whole list, not the ten listed), until one of
 *  its choices is lit on the pitch (`lit`: litOf's count). Pure. → {i, n} | null */
export const weekWait = (plans, lit) => (lit ? null : plansWait(plans.filter(lights)));
/** Whether a week's row can be its best (weekBest: the solver's own move, a chip beside it) or what the best is counted
 *  against (the roll's row), or one waiting on your edit's own solve: only these hold the week unsettled and grey
 *  (weekSettled, weekWait). A plain row, one an
 *  open Week sheet asks, is drawn as it lands; 2026-11-03, a take in the Week sheet greyed the pitch 2.8 s on its three
 *  other buys, none of which could be lit. Pure. */
const lights = (x) => !!x.solver || !!x.refRow || x.wait === 'heal' || Object.keys(x.choice?.chips ?? {}).length > 0;
/** Value `v` kept under key `k` of `map` as its newest, the oldest let go past `max` (an entry used again is kept
 *  longest). → v */
export const keepNewest = (map, k, v, max) => {
  map.delete(k);
  map.set(k, v);
  while (map.size > max) map.delete(map.keys().next().value);
  return v;
};
/** GW g's checks as one key: weekSettled's and settlesAt's, the checks' clock's and the lit fade's (weekModel). The
 *  solves of the week's choices (plansOf's `sig`), so a plan view made anew with the same ones (an Undo, a bundle poll,
 *  a lineup edit) is the same week, one with other solves (an edit's rules, a new forecast) a new one. → string */
const VIEWS = new WeakMap();
let VIEW_N = 0;
export function weekKey(P, g, plans) {
  if (plans?.sig != null) return `${g}|${plans.sig}`;
  if (!VIEWS.has(P)) VIEWS.set(P, `view:${++VIEW_N}`);
  return `${g}|${VIEWS.get(P)}`;
}
/** GW g's choices on plan view P are settled once none of them (`plans`: plansOf's whole list) still checks, the draw
 *  heldOrder re-sorts them in; or once PAIR_HOLD_MS has run since the week's last landing (or this visit's first draw
 *  of it) with one still checking (a fork solve lands in 8–25 s): the landed choices are lit then, the one still
 *  checking keeps its "planning…". From then on, for those checks (weekKey), they stay so (litOf lights them), a failed
 *  check asked again (forkAsk) taking nothing off, a plan view made anew with them too (an Undo to a settled week);
 *  never while a choice waits for your edit's check. `now` for the tests. → boolean */
const SETTLED = { last: null, by: new Map() }; // the week last drawn (weekKey), and weekKey → {settled, done: its rows in, at: its last landing}
const SETTLED_MAX = 64;
export function weekSettled(P, g, plans, now = Date.now()) {
  const k = weekKey(P, g, plans);
  const s = keepNewest(SETTLED.by, k, SETTLED.by.get(k) ?? { settled: false, done: 0, at: now }, SETTLED_MAX);
  const held = plans.filter(lights),
    done = held.filter((x) => x.state !== 'solving').length;
  // a visit's first draw (another week's let its forks go: plansOf's L5), or a landing, starts the bound again; an
  // edit's check that rows wait for (`wait` 'heal': its own toast and clock; its landing is a new plan view) holds it,
  // the week unsettled meanwhile
  const heal = plans.some((x) => x.state === 'solving' && x.wait === 'heal');
  if (SETTLED.last !== k || done > s.done || heal) s.at = now;
  SETTLED.last = k;
  s.done = done;
  // (never while the solver's own week or what the rows count against is still solving, plansOf's `pending`: the
  // rows in then were lit as the best, "Rolling is best" before the solver's move landed; owner, 2026-11-02, "after
  // silva refused it first showed rolling the best then greyed out and now shows van hecke")
  if (!plans.pending && (done === held.length || now - s.at >= PAIR_HOLD_MS)) s.settled = true;
  return s.settled && !heal && !plans.pending;
}
/** When GW g's choices on plan view P settle unless one lands first (weekSettled's bound), for tick() to draw them then
 *  (nothing else draws a week whose solve never ends); null once settled or before its first draw. */
export const settleDue = (k) => {
  const s = SETTLED.by.get(k);
  return s && !s.settled ? s.at + PAIR_HOLD_MS : null;
};
export const settlesAt = (P, g, plans) => settleDue(weekKey(P, g, plans));
