// Build a fork's solve constraints and measure the resulting choice on the current plan.

import * as E from '../../../plan/engine.js';
import { CHIPS_OFF, hitCap } from '../../calls.js';
import { makePin, pinSell, pinHits, pinRoll, solvedLineup } from '../../memory.js';
import {
  baseOf,
  compareDecision,
  draftOf,
  flatMoves,
  info,
  num,
  problemOf,
  roadDraft,
  sameMove,
  valuesFor,
  valuesKey,
  weekOf,
  withLaterChipSquads,
  withMoves,
} from '../core.js';
import { chainOf, chipBackOf, chipEdit, chipOffParts } from '../edits.js';
import { madeEarlier, noHitsFrom, pinOfMove, repicks } from '../presolve.js';
import { chipsAvail, plannedAt, squadWeek } from '../pieces.js';
import { SQUAD_CHIPS, ownAfter } from './suggest.js';

/** Road r as a plan from GW g on, on your plan (d0: draftOf): its moves from g (roadDraft), your weeks before g as they
 *  are, and a Wildcard or Free Hit it plays in GW g. No plan of yours (solved without your other weeks): a road that
 *  plays a Wildcard or Free Hit after g that yours doesn't, or leaves out one yours plays, or has a transfer or Roll of
 *  yours after g; nor one that plays a Bench Boost or Triple Captain from g on other than yours (owner, 2026-10-28).
 *  Its GW-g choice stands either way, solved on its own.
 *  → {choice: {moves (GW g's), chips}, plan: {moves: [{gw, out, in}] (no chip squad's), chips: {gw: chip} (GW g's),
 *  yours: {gw: chip} (your Wildcard and Free Hit weeks after g), draft} | null} | null (r's weeks before g aren't
 *  yours) */
export function planOfRoad(ctx, P, r, g, d0) {
  // (GW g's choice on your plan: your moves and chips after it, whatever weeks its road solved, a choice's (forkValues
  // `to`) or the model's plan; owner, 2026-11-03, "fix bugs in fh / wc so they not use other weeks")
  const last = Math.min(roadLast(r), g);
  // (a later move of your plan that the road's own weeks make earlier goes from the later week: madeEarlier)
  const rd = roadDraft(ctx, r),
    mine = flatMoves(d0),
    made = flatMoves(rd).filter((m) => m.gw <= last),
    own = made.filter((m) => m.gw >= g);
  const chipAt = (d, x) => (d === rd && x > last ? d0 : d).chips?.[x] ?? null;
  const sq = SQUAD_CHIPS.has(chipAt(rd, g));
  // (in your Wildcard week a choice without it keeps none of your later moves: they were made on the Wildcard's squad,
  // which it never has; its weeks after it roll. Owner, 2026-11-03, "fix wildcard bug": the Wildcard's held roll sold
  // players it never had in GW8, never a plan, so the week line had no number)
  const wcBack = !sq && chipAt(d0, g) === 'wc';
  const theirs = [...made, ...(wcBack ? [] : mine.filter((m) => m.gw > last && !madeEarlier(own, m)))];
  const at = (ms, x) =>
    ms
      .filter((m) => m.gw === x)
      .map((m) => `${m.out}>${m.in}`)
      .sort()
      .join(',');
  if (P.gws.some((x) => x < g && at(theirs, x) !== at(mine, x))) return null;
  const choice = { moves: sq ? [] : theirs.filter((m) => m.gw === g), chips: sq ? { [g]: chipAt(rd, g) } : {} };
  const later = P.gws.filter((x) => x > g);
  const yours = Object.fromEntries(later.map((x) => [x, squadWeek(weekOf(P, x))]).filter(([, c]) => c));
  // (a Bench Boost or Triple Captain from g on that your plan doesn't play there, or yours left out)
  const otherBoost = [g, ...later].some(
    (x) => !SQUAD_CHIPS.has(chipAt(rd, x)) && chipAt(rd, x) !== (SQUAD_CHIPS.has(chipAt(d0, x)) ? null : chipAt(d0, x)),
  );
  if (
    otherBoost ||
    later.some((x) => (SQUAD_CHIPS.has(chipAt(rd, x)) || yours[x]) && chipAt(rd, x) !== (yours[x] ?? null)) ||
    (!wcBack && ownAfter(P, g).some((m) => !theirs.some((y) => sameMove(y, m))))
  )
    return { choice, plan: null };
  const moves = theirs.filter((m) => m.gw >= g && P.gws.includes(m.gw) && !(sq && m.gw === g) && !yours[m.gw]);
  let draft = withMoves(d0, [
    ...mine.filter((m) => m.gw < g),
    ...theirs.filter((m) => m.gw >= g && P.gws.includes(m.gw) && !yours[m.gw]),
  ]);
  if (sq) draft = E.setChip(draft, g, chipAt(rd, g));
  else if (SQUAD_CHIPS.has(chipAt(d0, g))) draft = E.setChip(draft, g, null); // your chip week, its choice no chip (chipBackOf)
  if (!wcBack) draft = withLaterChipSquads(ctx, P, g, draft);
  return { choice, plan: { moves, chips: choice.chips, yours, draft } };
}

/** A road's last committed week: its values' `to` (a choice's own week, forkValues), else its last week; past it a
 *  plan is your plan's (planOfRoad). */
const roadLast = (r) => num(r?.values?.to) ?? Math.max(...(r?.weeks || []).map((w) => Number(w.gw)), -Infinity);
/** Draft d played as taking a plan makes it, from GW `from` on: the engine's best XI in each week, your saved lineup
 *  (engine.applyLineup) where you made one. Under the hold (`held`) a week's XI, bench and armband the solve's where a
 *  model's plan holds that week's squad, as the plan a take lands plays them (memory.holdRoad's solvedLineup; owner,
 *  2026-10-23), else a + says less than it gave. `held` false: the xP order. `score`: evaluate's {xp, fixedLineups}. →
 *  evaluate's state */
export function asTaken(ctx, P, d, from, score = {}, held = true) {
  const I = info(ctx);
  let x = d;
  for (const g of P.gws) if (g >= from && !weekOf(P, g)?.lineup && x.lineups?.[g]) x = E.setLineup(x, g, null);
  const run = (y) => E.evaluate({ base: baseOf(ctx), players: I.d.players, draft: y, horizon: I.gws, ...score });
  const ev = run(x);
  if (!held || !P.mem?.hold) return ev;
  let y = x;
  for (const s of ev.gws) {
    // the solve's lineup for that squad: your plan's own road first (the solver's, memory's), then the model's plan's
    const lu =
      s.gw >= from && P.gws.includes(s.gw) && !weekOf(P, s.gw)?.lineup
        ? solvedLineup([P.road, P.base], s.gw, s.squad, s.chip ?? null)
        : null;
    if (lu) y = E.setLineup(y, s.gw, lu);
  }
  return y === x ? ev : run(y);
}
/** Your plan from GW g as asTaken plays it: what a plan's number counts against (plansOf, its Why sheet); `held`
 *  false: in the xP order (asTaken's). Once per plan view, GW and order. */
const PLAN_BASE = new WeakMap();
export function planBaseline(ctx, P, g, held = true) {
  let m = PLAN_BASE.get(P);
  if (!m) {
    m = new Map();
    PLAN_BASE.set(P, m);
  }
  const k = `${g}:${held}`;
  if (!m.has(k)) m.set(k, asTaken(ctx, P, draftOf(ctx), g, {}, held));
  return m.get(k);
}
/** asTaken as addMove's `measure` (not estimate, which drops your saved lineups, so after a sub the number beat what
 *  the tap gave): your transfer rows, Add a player's pills and Replace price a single move as the plan rows are,
 *  against planBaseline. */
export const takenBy = (ctx, P) => (d, from) => asTaken(ctx, P, d, from);

/** A plan from GW g measured as taking it makes it (asTaken: best XI each week but where you saved a lineup, or under
 *  the hold its solve's, `held`; its hits counted) against your plan `before` (planBaseline(g) of the same `held`): {…p, ev, cmp, hits: {gw: FPL hits it brings there}} | null (it
 *  doesn't fit: problemOf). */
export function measurePlan(ctx, P, g, p, before, held = true) {
  const ev = asTaken(ctx, P, p.draft, g, {}, held);
  if (problemOf(ctx, ev, g)) return null;
  const hitsAt = (e, x) => e.gws.find((s) => s.gw === x)?.hits ?? 0;
  const hits = Object.fromEntries(
    P.gws.map((x) => [x, Math.max(0, hitsAt(ev, x) - hitsAt(before, x))]).filter(([, n]) => n > 0),
  );
  return { ...p, ev, cmp: compareDecision(ctx, P, g, ev, before), hits };
}

export function earlierWeeksPin(P, g, rolled = new Set()) {
  const must = P.gws
    .filter((x) => x < g && !rolled.has(x))
    .flatMap((x) => (weekOf(P, x)?.squad ?? []).map((id) => [id, x, x]));
  return must.length ? [makePin({ id: 'fork:before', kind: 'road', label: 'Your weeks before', gw: P.A, must })] : [];
}

/** The solve of GW g's choice c ({moves, chips}) with Forkcast's best plan after it, on your plan as it stands (owner,
 *  2026-10-11): your pins; each week before g held to your plan's squad (so planOfRoad keeps it); your GW-g transfers
 *  (and a hits rule there) giving way to c's moves as exact transfers (memory.pinSell) or its chip (chipEdit); each
 *  week after g the planner's up to the bake's cap (Settings → Hits: memory's derived 'hits' pin) or an older plan's
 *  hits rule's (memory.holdOf), your exact transfers there kept (composePins). A transfer of yours that bought a player
 *  its GW-g moves sell (or `c.ends`'s) held only to g − 1 (chainOf); `c.held`: your later weeks kept (a Wildcard row's
 *  roll). → solve values */
export function forkValues(ctx, P, g, c, more = []) {
  const squad = SQUAD_CHIPS.has(c.chips?.[g]);
  const drop = [...new Set((weekOf(P, g)?.moves || []).map((m) => pinOfMove(P, { ...m, gw: g })?.id).filter(Boolean))];
  if (!squad && repicks(P, g)) drop.push(...P.pins.filter((p) => p.id === `hits:${g}`).map((p) => p.id));
  // (`more`: rules a tap not yet made adds, its plan view's solve asked ahead: refusalRoads; your weeks before GW g, held
  // as your plan has them, go in front of the rest once known: `held` below)
  const extra = [...more];
  // GW g is exactly the choice in both modes (a Roll capping it at the choice's moves, as the + stores it: addPlan):
  // under the hold the derived hold caps it so already; while Forkcast makes your transfers nothing else would, and the
  // solve would add its own GW-g moves (owner, 2026-10-13)
  if (!squad) {
    const now = c.moves.filter((m) => m.gw === g);
    extra.push(
      ...chainOf(P, g, c.ends ?? now).chain.values(),
      ...now.map((m) => pinSell(m.out, g, P.end, { in: m.in })),
      pinRoll(g, now.length),
    );
  }
  for (const [x, chip] of Object.entries(c.chips || {})) {
    const e = chipEdit(P, Number(x), chip);
    extra.push(...e.pins);
    drop.push(...e.drop);
  }
  // your Wildcard or Free Hit there, a choice that plays none: taken off as chipOff takes it (chipBackOf)
  if (chipBackOf(P, g, c)) {
    const o = chipOffParts(P, g, { locked: true });
    extra.push(...o.pins);
    drop.push(...o.drop);
  }
  const cap = hitCap(P.base) ?? 2;
  // a later week with a hits rule of yours keeps it (the bake's cap has the same id, so it would replace "FT only" in
  // the fork's solve and the + take it back)
  const ruled = (y) => P.pins.some((p) => p.id === `hits:${y}`);
  // (none for a Wildcard under the hold: its squad lasts, so it is solved with your later weeks as they are, the squad
  // the + gets; nor for the roll it counts against, `held`: like with like, plansOf)
  const follow = !(P.mem?.hold && (c.chips?.[g] === 'wc' || c.held));
  if (follow)
    for (const x of P.gws.filter(
      (y) => y > g && !SQUAD_CHIPS.has(c.chips?.[y]) && !squadWeek(weekOf(P, y)) && !ruled(y),
    ))
      extra.push(pinHits(cap, x));

  // every choice's solve commits its own week only (`to`; owner, 2026-10-28): its number is the solver's count over GW
  // g's window (calls.counted), which later weeks never change, and its later weeks are your plan's (planOfRoad). A
  // roll's and a chip's too (owner, 2026-11-03, "why anytime goes to GW11–13", "fix bugs in fh / wc so they not use
  // other weeks")
  // (a week after GW A without hits from g on, its own week the choice's: noHitsFrom)
  // your weeks before GW g held as your plan has them (each player there), except a week its values already allow no buy
  // in (no_buys_gw): its squad is the week before's, which GW A's history or a held week fixes; owner, 2026-11-09, "why
  // it add all players in must have instead of using state if it solving from 11": GW12's roll ahead pinned all 15 of a
  // rolled GW11
  const rolled = new Set(
    String(valuesFor(ctx, extra, drop).no_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map(Number),
  );
  const all = [...more, ...earlierWeeksPin(P, g, rolled), ...extra.slice(more.length)];
  return { ...noHitsFrom(P, g, valuesFor(ctx, all, drop), true), to: g };
}

export const wildcardRollAvailable = (P, g) =>
  !CHIPS_OFF && !!P.mem?.hold && chipsAvail(P, g).includes('wc') && plannedAt(P, 'wc', g) == null;

/** Comparisons that a single-transfer offer will need once it becomes your transfer. */
export function swapComparisons(ctx, P, g, choice) {
  if (!P.mem?.hold || choice?.moves.length !== 1 || Object.keys(choice.chips).length || weekOf(P, g)?.moves.length)
    return [];
  const comparisons = [choice];
  if (wildcardRollAvailable(P, g)) comparisons.push({ moves: [], chips: {}, held: true });
  return comparisons.map((c) => {
    const values = forkValues(ctx, P, g, c);
    return { key: valuesKey(P, values), values };
  });
}
