// Read and compare the choices that the Ahead pitch and sheets share.

import { COPY } from '../../calls.js';
import { compareDecision, ownCount, weekOf } from '../core.js';
import { PAIR, sameWindow, tookCmp } from '../presolve.js';
import { PREP, chipWeekGain, plPays, squadWeek } from '../pieces.js';
import { plansOf } from './choices.js';
import { mineAny } from './lit.js';
import { PLANS, SQUAD_CHIPS } from './suggest.js';

/** GW g's choices on plan view P, never a solve asked: as plansOf last listed them (its memo), else as the solves in
 *  stand (plansOf's peek), so the same words whichever week is drawn. */
export const plansListed = (ctx, P, g) => {
  const by = PLANS.get(P);
  const got = by?.rev === PAIR.rev ? by.gw.get(g) : null;
  if (got) return got;
  // a peek kept per plan view until a solve lands (PAIR.rev) or a preparation lands (PREP.gen: a Wildcard or Free Hit
  // row is its preparation, plansOf's `land`), so a sheet drawn each second (Chips…: chipShown) peeks once
  let pk = PEEKS.get(P);
  if (!pk || pk.rev !== PAIR.rev || pk.gen !== PREP.gen) {
    pk = { rev: PAIR.rev, gen: PREP.gen, gw: new Map() };
    PEEKS.set(P, pk);
  }
  if (!pk.gw.has(g)) pk.gw.set(g, plansOf(ctx, P, g, { peek: true }));
  return pk.gw.get(g);
};
const PEEKS = new WeakMap();
/** What a choice's number counts against, in words (row, token, tab, plate, card, toast, Why sheet: planSaid,
 *  plNumSaid; Chips…: chipShown): your plan in a week with a transfer of yours or your Wildcard or Free Hit (plansOf
 *  `vsMine`), else rolling under the hold once the roll's plan is in (`vsRoll`), else your plan as it stands
 *  (COPY.planVs). */
export const choiceVs = (P, pl) =>
  pl.vsMine ? COPY.planVs(true) : pl.vsRoll ? COPY.planVsRoll : COPY.planVs(mineAny(P));
/** GW w has a transfer of yours or your Wildcard or Free Hit: under the hold its choices count against your plan
 *  (plansOf's `vsMine`, decision K); its plans heading and a place's bar say so (plansVs). */
export const yoursAt = (w) => !!w && (SQUAD_CHIPS.has(w.chip) || w.moves.length > 0);
/** The one Free Hit number (owner, 2026-10-22): Wildcard or Free Hit `c` in GW g as the pitch shows it, its choice
 *  there (plansOf, never a solve asked: plansListed) once ready → {cmp, pays (plPays: its token green), vs (choiceVs)}
 *  | {wait: true} while checked | null (the pitch offers it nowhere that week, or its check failed). Chips…'s number
 *  and best week read this (chipStates). */
export function chipShown(ctx, P, g, c) {
  if (!SQUAD_CHIPS.has(c) || !P.gws.includes(g)) return null;
  const pl = plansListed(ctx, P, g).find(
    (x) => x.choice.chips?.[g] === c && !x.choice.moves.length && x.state !== 'failed',
  );
  return !pl ? null : pl.state === 'ready' ? { cmp: pl.cmp, pays: plPays(pl), vs: choiceVs(P, pl) } : { wait: true };
}
/** The one Wildcard or Free Hit number of GW g under your team as it is (owner, 2026-10-22): the pitch's where it shows
 *  the chip (chipShown), else the plan of it solved apart (`pre`: chipPreps' at(c, g)) counted as a row of the week
 *  would be (plansOf's chipOf, never a solve asked: plansListed), on the week's roll plan either way → {cmp, vs, pays?}
 *  | {wait: true} (that plan or the roll plan still checked) | null. Off the hold the pitch's alone. Chips…'s rows and
 *  best week (chipStates) and the chip toast (chipPlan) read this; the week line's (chipWeekGain) uses the same measure
 *  (vsRollOf). */
export function chipNumber(ctx, P, g, c, pre = null) {
  if (P.mem?.hold && SQUAD_CHIPS.has(c) && weekOf(P, g)?.chip === c) {
    const v = chipWeekGain(ctx, P, g, (x) => plansListed(ctx, P, x));
    return v.cmp ? { cmp: v.cmp, vs: v.vs } : v.wait ? { wait: true } : null;
  }
  const shown = chipShown(ctx, P, g, c);
  if (shown || !P.mem?.hold || !SQUAD_CHIPS.has(c) || !P.gws.includes(g)) return shown;
  if (pre?.state === 'solving') return { wait: true };
  // Reuse the Free Hit preparation. A no-transfer plan can have a one-week solver window while FH has four:
  // subtract those only when their windows match, otherwise keep the comparison over their shared plan weeks.
  if (c === 'fh' && pre?.state === 'ready' && P.comparable && P.road) {
    return {
      cmp: sameWindow(pre.road, P.road, g) ? ownCount(ctx, pre.cmp, pre.road, P.road, g) : pre.cmp,
      vs: COPY.planVsRoll,
    };
  }
  return pre?.state === 'ready' ? (plansListed(ctx, P, g).chipOf?.(c, pre.road) ?? null) : null;
}
/** GW g of plan view P is the week of the edit the full plan is still checking, the plan before it drawn (the edited
 *  week alone is marked). */
export const approxAt = (P, g) => (P.mark ?? P.approx).has(g);
/** Your week w's transfers against rolling: your plan against the week's roll plan, Forkcast's later moves on both
 *  sides (plansOf's `mine`, `ref` from `listed(g)`: plansListed), as every choice counts (owner, 2026-10-19); null with
 *  none, under ≈, or off the hold. `ev` the roll's plan, `mine` yours. Mount's weekRoll; a × that rolls the week
 *  (removeMove). A Wildcard or Free Hit week (squadWeek): your plan's chip week against its own roll (`mine`,
 *  `mineRef`), the number its token said (chipWeekGain). */
export function weekRollOf(ctx, P, w, listed = (g) => plansOf(ctx, P, g)) {
  const sq = !!squadWeek(w);
  if ((!sq && !w.moves.length) || approxAt(P, w.gw)) return null;
  const L = listed(w.gw) ?? {};
  const ref = sq ? L.mineRef : L.ref;
  const r = ref && L.mine ? vsRollOf(ctx, P, L.mine, ref, w.gw, L.mineRoad, L.countRoad?.(ref)) : null;
  // (the move you took, its number as its token said it, while your plan is what the take made: tookCmp)
  const took = r && !sq && tookCmp(P, w);
  return took ? { ...r, delta: took.delta, ref: took.ref, shown: took.shown, label: took.label } : r;
}
/** Plan `mine` against roll plan `ref` ({ev, road}), the same later weeks on both sides: the one measure of a week's
 *  number against rolling (weekRollOf: the week line of your transfers, Wildcard or Free Hit; plansOf's chipOf: that
 *  chip in a week your plan doesn't play it, Chips… and its toast), counted as every choice is (ownCount: the solver's
 *  count over GW g's window where roads `a` (mine's) and `b` (the roll's) carry it; owner, 2026-10-29). → compare's {…,
 *  road, ev (the roll's), mine, counted ([a, b]: the two roads counted, sameWindow)} */
export const vsRollOf = (ctx, P, mine, ref, g, a, b) => ({
  ...ownCount(ctx, compareDecision(ctx, P, g, mine.ev, ref.ev), a, b, g),
  road: ref.road,
  ev: ref.ev,
  mine: mine.ev,
  counted: [a, b],
});
