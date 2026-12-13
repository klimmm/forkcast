// Ahead plan comparisons, edit verdict wording, and changed pitch and rail markers.

import { fmt } from '../../../ui.js';
import { COPY, changeText, plannerOf, transfersOf } from '../../calls.js';
import { pinsDir } from '../../memory.js';
import { compare, sameSet, weekOf } from '../core.js';

/** The roads version a plan view's road was solved on (the model's road: the roads'), for like-with-like counts. */
const roadVersion = (P) => (P?.mem?.source === 'yours' ? (P.mem.road?.version ?? null) : (P?.mem?.version ?? null));
/** The planner's own count of solved road `road` (roads version v) against plan view prev (calls.plannerOf), when both
 *  solve the same data. */
const plannerVs = (road, v, prev) =>
  prev?.comparable && v && v === roadVersion(prev) ? plannerOf(road, prev.road) : null;
/** …of plan view Q against prev. */
export const plannerFor = (Q, prev) => (Q?.comparable ? plannerVs(Q.road, roadVersion(Q), prev) : null);
/** Which way pins `before` → `after` move the planner's freedom (memory.pinsDir: 'restrict' | 'relax' | null; a chip,
 *  cash or a change both ways is null). */
export const dirOf = (I, before, after) => pinsDir(before, after, { from: I.A, to: I.end });
/** An edit's verdict against the plan before it (calls.changeText: points, and the planner's count where it differs,
 *  read against the way your pins moved: dirOf); `total`: its number as what your total moves by. */
export const vsPrev =
  (ctx, what, { total = false } = {}) =>
  (Q, prev) =>
    changeText(typeof what === 'function' ? what(Q) : what, compare(ctx, { weeks: Q.weeks }, { weeks: prev.weeks }), {
      dir: dirOf(Q, prev.pins, Q.pins),
      gws: Q.gws,
      transfers: [transfersOf(prev), transfersOf(Q)],
      planner: plannerFor(Q, prev),
      noise: Q.noise,
      total,
    });
/** An edit's verdict with points and ending (endingOf) even when it lands at once: for an edit whose row leaves the
 *  screen. `total`: vsPrev's. */
export const withPoints =
  (ctx, what, ending, { total = false } = {}) =>
  (Q, prev) =>
    `${vsPrev(ctx, what, { total })(Q, prev)}${ending(Q, prev)}`;
/** Verdict of a rule that may leave the plan as it is (a Keep of a player it doesn't sell then, a Never of one it
 *  doesn't buy): `same(Q)` when no rule of yours came off (`drop`: ids) and the full plan kept every week's squad and
 *  points, else `changed(Q, prev)`. A Keep words its own weeks ("kept in GW8"). */
export const vsPrevOr = (ctx, same, drop, changed) => (Q, prev) => {
  const kept =
    !drop.length &&
    Q.weeks.every((w) => sameSet(w.squad, weekOf(prev, w.gw)?.squad ?? [])) &&
    Math.abs(compare(ctx, { weeks: Q.weeks }, { weeks: prev.weeks }).delta) < 1e-6;
  return kept ? same(Q) : changed(Q, prev);
};

/** The weeks plan view Q changes against `prev` (weekChanged): their new transfers and changed cards (changedCards). →
 *  {gws, rows: {gw: [`${out}>${in}`]}, cards: {gw: [id]}} */
export function changedOf(Q, prev) {
  const gws = [],
    rows = {},
    cards = {};
  for (const w of Q.weeks) {
    const b = weekOf(prev, w.gw);
    const fresh = freshMoves(w, b);
    if (fresh.length) rows[w.gw] = fresh;
    const moved = b ? changedCards(w, b) : [];
    if (moved.length) cards[w.gw] = moved;
    if (weekChanged(w, b)) gws.push(w.gw);
  }
  return { gws, rows, cards };
}
/** The transfers of week `w` the same week `b` before didn't make. */
const freshMoves = (w, b) => {
  const key = (m) => `${m.out}>${m.in}`;
  const was = new Set((b?.moves || []).map(key));
  return w.moves.map(key).filter((k) => !was.has(k));
};
/** Week `w` changed against the same week `b` before (none: changed): a squad, move, chip, captain or points by 0.05 or
 *  more. Pure. */
export const weekChanged = (w, b) =>
  !b ||
  freshMoves(w, b).length > 0 ||
  w.moves.length !== b.moves.length ||
  !sameSet(w.squad, b.squad) ||
  (w.chip ?? null) !== (b.chip ?? null) ||
  w.captain !== b.captain ||
  Math.abs(w.points - b.points) >= 0.05;
/** The struck points of week `w`'s tile (renderRail; owner, 2026-10-26): week `was`'s points (your team as it is:
 *  P.bare, bareRef) where they differ from `w`'s, else null. The week's own forecast, no sign: not a choice's number
 *  (DECISION.md). → string | null */
export const tickWas = (w, was) => {
  const then = was ? fmt.pts(was.points, 1) : null;
  return then != null && then !== fmt.pts(w.points, 1) ? then : null;
};
/** The window's total as a draw shows it (renderTotal): `tot` the last drawn ({v, before: totals of earlier changes})
 *  or null, `v` this draw's, `undo` an Undo brought it. shift: null, 'back' (an Undo to the total before the change it
 *  takes back) or the change. → {before, shift} */
export function totalShift(tot, v, undo) {
  const before = tot?.before ?? [];
  if (!tot || Math.abs(tot.v - v) < 0.05) return { before, shift: null };
  if (undo && before.length && Math.abs(before.at(-1) - v) < 0.05)
    return { before: before.slice(0, -1), shift: 'back' };
  return { before: [...before, tot.v], shift: v - tot.v };
}
/** The cards of week `w` differing from the same week `b` before (the landing's pitch tint): players of its XI or bench
 *  in neither, or moved between them, XI first. → [id] */
export function changedCards(w, b) {
  const was = new Map([
    ...(b?.xi || []).map((id) => [Number(id), 'xi']),
    ...(b?.bench || []).map((id) => [Number(id), 'bench']),
  ]);
  return [...(w.xi || []).map((id) => [Number(id), 'xi']), ...(w.bench || []).map((id) => [Number(id), 'bench'])]
    .filter(([id, at]) => was.get(id) !== at)
    .map(([id]) => id);
}
/** Clauses after an own pick in GW g saying what it did to the rest of that GW (plan view before → after): suggested
 *  moves it replaced, moves it brought, hits there (" · replaces Scott → Groß · no hit"). `own`: the player the pick
 *  sells. */
export function sideEffects(prev, Q, g, own) {
  const nm = Q.L.name;
  const key = (m) => `${m.out}>${m.in}`;
  const was = weekOf(prev, g)?.moves || [],
    now = weekOf(Q, g)?.moves || [];
  const gone = was.filter((m) => m.out !== own && !now.some((x) => key(x) === key(m)));
  const came = now.filter((m) => m.out !== own && !was.some((x) => key(x) === key(m)));
  const list = (ms) => ms.map((m) => `${nm(m.out)} → ${nm(m.in)}`).join(', ');
  return [gone.length ? COPY.replaces(list(gone)) : null, came.length ? COPY.adds(list(came)) : null]
    .filter(Boolean)
    .map((x) => ` · ${x}`)
    .join('');
}
/** " after a −4" when an edit brought GW g a hit (its points count it). */
export const hitAfter = (Q, prev, g) => {
  const n = Math.max(0, (weekOf(Q, g)?.hits ?? 0) - (weekOf(prev, g)?.hits ?? 0));
  return n ? ` ${COPY.afterHit(n)}` : '';
};
/** "−4 in GW8" per GW after g whose weeks `a` take more hits than weeks `b`: a hit a move brings to a later week. */
export const hitsLater = (a, b, g) =>
  a
    .filter((w) => w.gw > g)
    .map((w) => [w.gw, (w.hits ?? 0) - (b.find((x) => x.gw === w.gw)?.hits ?? 0)])
    .filter(([, n]) => n > 0)
    .map(([x, n]) => `${COPY.hitsIn(n)} in GW${x}`);
