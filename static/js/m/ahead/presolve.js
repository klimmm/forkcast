// ahead.js: a tap's solve asked before the tap; When; a suggested plan's solve in the speculative slot

import * as E from '../../plan/engine.js';
import { windowWeeks } from '../calls.js';
import { SWAPS } from '../memory.js';
import { asYours, solverWeeks, leftBehind, memOf, num, pairedMoves, plan, sameView, valuesKey } from './core.js';
import { derivedPin, inPlaceOf, removeRule, ruleOf } from './edits.js';
import { pumpAhead, stopAhead, watchPage } from './presolve-scheduler.js';
import { AHEAD, preparedFork, rulesKey } from './presolve-state.js';
import { addPlan } from './transfer-edits.js';
import { rootValues } from './refusal-roads.js';
import { coversPlanWeeks } from './plans/forks.js';
export {
  manualSales,
  pendingSales,
  showingAt,
  showSuggestion,
  showTransfer,
  tappedSuggestion,
} from './suggestion-visibility.js';
export { clearRoots, noHitsFrom, owedAt, owedRoad, paysBack, refusalRoads, rootValues } from './refusal-roads.js';
export {
  OWN_ALTS,
  addYours,
  cheaperFirst,
  extraWeek,
  moveTo,
  otherUseOf,
  ownAltsOf,
  repicks,
  tiedBuy,
  whenOf,
} from './transfer-alternatives.js';
export {
  addPlan,
  boughtBy,
  fundingOf,
  goneIds,
  madeEarlier,
  movesInOrder,
  pinOfMove,
  planTake,
  planTakeDraft,
  removeMove,
  rollingAt,
  soldBy,
  takenKeep,
  undoLastTransfer,
  weekOnto,
  wishWeeks,
  yoursTakenBack,
} from './transfer-edits.js';
export { ifMisses, onBase, pairOf, rowGains, whenOnBase, whyFacts, withFlag } from './move-impact.js';
export { aheadAsks, aheadWaited, pumpAhead, stopAhead } from './presolve-scheduler.js';
export { AHEAD, PAIR, PAIR_AGAIN_MS, PAIR_HOLD_MS, PAIR_TAKES, PREP_BESIDE, pairChanged } from './presolve-state.js';
export { tapNow, tapSpent } from './tap-budget.js';
export { ROOT_NARROW, mayAnswer, rootStill } from './solve-constraints.js';
import { byGain, forkAsk, forkFlights, forkKey, forkRead, forkValues, planOfRoad, rollOnly } from './plans.js';
import { inkAt } from './buys.js';
import { swapComparisons } from './plans/fork-options.js';
import { plPays } from './pieces.js';
import { rulesOf } from './rule-views.js';

// ---------------------------------------------------------------- a tap's solve asked before the tap
/**
 * Owner, 2026-10-26: "fix speed so all pre solved and done without no cost". A tap that changes your plan lands at
 * once on the solver's plan for its rules, because that solve was asked before the tap: the tap's edit made dry
 * (dryEdit), the values its heal would send (memory.values), asked in the fork lanes the view leaves free (forkPump
 * `prep`, purpose 'presolve': speculative, unmetered, pre-empted by any solve someone waits on, joined by the heal in
 * flight), the answer offered to memory (memory.offer) so the heal lands it with no wait (memory.replan, landNow). An
 * Undo needs none.
 * Asked most likely first, at most PRESOLVE_MAX a source (each solve costs a plan's worth of solver time:
 * presolve_report.md), a sheet's before the week's: 'week' (presolveSwap): once its choices are settled, the week's
 * best's take; 'sheet' (presolveTaps): the taps of an
 * open sheet's buttons, until it closes.
 * Never while your plan heals or the bundle is behind. A source is made again for each plan view; a flight no source
 * asks is let go (plansOf's L5), as is every one when the page is hidden (stopAhead), except the one your rules' heal
 * waits on (aheadWaited).
 */
// (the week's: Make the swap alone, the one take on its card (owner, 2026-11-05: "delete all solves which are not
// needed"; a row of the Week sheet is asked while that sheet is open, `sheet`); a Remove's own week answers from memory,
// an Undo needs none)
// (…and the next card's: Show another's next transfer, its Make the swap asked once that card's own solve is in, so its
// number is in when the tap lands; qa-tk116 j-ahead-presolve, a card 5.7 s on the swap it asked only at the tap)
const PRESOLVE_MAX = { week: 1, next: 1, sheet: 5 };
// the tap's edit made dry (dryEdit): {got} while one is, edit's args then
export let DRY = null;
/** Whether the shown card of GW g on view P has asked its own Make the swap (presolveSwap, the 'week' source): till it
 *  has, a week prepared ahead leaves it a place among your tap's 6 (forkPump), drawn after the week settles as it is
 *  (qa-tk125 j-state-cascade: 3 card, 3 pairnext, the swap 7th). */
export const swapAsked = (P, g) => {
  const own = AHEAD.srcs.get('week');
  return !!own && sameView(own.P, P) && own.gw === g;
};
/** A week's moves as one key ("out>in" sorted): the take's (addPlan, AHEAD.took) against the week's (weekRollOf). */
export const movesKey = (ms) =>
  ms
    .map((m) => `${m.out}>${m.in}`)
    .sort()
    .join(',');
/** The take's number for week w while your plan is what the take made (AHEAD.took: its rules landed, none changed
 *  since, its GW-g moves the week's) → its cmp | null. */
/** Your rules as one key (the derived hold and Settings → Hits' cap left out: the take's landing re-derives them). */
export function tookOf(P, w) {
  const t = AHEAD.took;
  if (!t || t.g !== w.gw || t.team !== `${P.entry}|${P.A}` || t.version !== P.b.version) return null;
  const pins = rulesKey(P);
  if (pins === t.before) return null; // not landed yet (or taken back by its Undo)
  if (t.pins === null) t.pins = pins;
  if (t.pins !== pins) {
    AHEAD.took = null;
    return null;
  }
  return movesKey(w.moves) === t.sig ? t : null;
}
export const tookCmp = (P, w) => tookOf(P, w)?.cmp ?? null;
/** Keep the pre-transfer forecasts as the reference for the accepted offer. */
export function tookSaid(g, said) {
  if (AHEAD.took?.g === g) AHEAD.took.said = said;
}

/** The rules tap `run` (an edit call: addPlan, removeRule, keep…) would make, made dry → edit's args {pins, drop,
 *  inPlace, hitsMax, was} | null (changes nothing, or refused: no solve). */
function dryEdit(run) {
  const was = DRY;
  const mine = { got: null };
  DRY = mine;
  try {
    return run() ? mine.got : null;
  } catch (e) {
    console.warn('Forkcast: a tap made dry', e);
    return null;
  } finally {
    DRY = was;
  }
}

/** Tap t ({kind, gw, run} | {kind: 'reset'}) as the solve its heal would ask on plan view P: {key, values, version, gw,
 *  kind, src, prep, ahead} | null. Reset plan is no edit: all rules off, Settings → Hits the solver's own
 *  (memory.reset). */
function askOf(ctx, P, t, src) {
  const a =
    t.kind === 'reset'
      ? { pins: [], drop: P.pins.filter((p) => !derivedPin(p)).map((p) => p.id), hitsMax: null }
      : dryEdit(t.run);
  if (!a) return null;
  let values;
  // (`extra`: rules the tap's view will have that this one hasn't, before the tap's own: the next card's refusal, presolveNext)
  try {
    values = memOf(ctx).values({
      extra: [...(t.extra ?? []), ...a.pins],
      drop: a.drop,
      hitsMax: a.hitsMax,
      hold: t.hold,
      order: a.inPlace ? (list) => inPlaceOf(list, a.inPlace, a.was) : null,
    });
    if (t.to != null) values = { ...values, to: t.to };
  } catch {
    return null;
  }
  // (a take's: the week's choices its plan will ask first, refusalRoads' root under its rules, solved ahead too, so the
  // pitch after it never waits on a solve: 2026-11-02, Raketa GW10 Murillo → Hill greyed 8 s on a cold cache)
  let root = null;
  if (t.kind === 'take' && !t.bare)
    try {
      const v = rootValues(ctx, P, t.gw ?? P.A, a.pins, a.drop);
      root = { key: valuesKey(P, v), values: v };
    } catch {}
  // (…and what its week's rows count against after it, the roll ("No transfer") under the take's other-week rules: asked
  // at the tap it greyed GW14 13.9 s on a cold server, a 14.5 s solve; qa-tk91 trace o)
  let ref = null;
  if (t.kind === 'take' && !t.bare)
    try {
      const g = t.gw ?? P.A,
        v = forkValues(
          ctx,
          P,
          g,
          { moves: [], chips: {} },
          a.pins.filter((p) => num(p.gw) !== g),
        );
      ref = { key: valuesKey(P, v), values: v };
    } catch {}
  return {
    key: valuesKey(P, values),
    values,
    gw: t.gw ?? P.A,
    kind: t.kind,
    src,
    prep: true,
    ahead: true,
    root,
    ref,
    ...(src === 'next' && t.kind === 'take' ? { said: 'Transfer preview' } : {}),
  };
}

/** Source `src`'s taps (most likely first) on plan view P: the first PRESOLVE_MAX[src] that make a solve asked; those
 *  memory has (memory.solved) or that failed are not asked again. `sig`: what the taps were made from (once per it). */
function presolve(ctx, P, src, taps, { gw = P.A, sig = '', owner = null } = {}) {
  // (none from inside a tap made dry: a draw it reads settling)
  if (DRY || !ctx.api?.solve || ctx.store.get('conn')?.state === 'offline') return;
  // Settings → Solve ahead off (the default; owner, 2026-11-11, "every solve on request", "turn off every solve-ahead case
  // when it is off"): nothing asked before a tap, the shown card's own Make the swap ('week') neither: the card's own
  // solve brings it back with its answer where the lineups give it (forkPump's `swap`: api/mobile_bundle.py _swap; owner,
  // 2026-11-12, "make the solve itself return lineups if requested so it is not a separate request"), else asked at its
  // tap (lineups.extend, no solve); a card whose number is that swap's (windows not the same, swapGain) draws without it
  // till then
  if (!ctx.presolveOn?.()) return;
  watchPage(ctx);
  let cur = AHEAD.srcs.get(src);
  // taps with ids (the week's: a take's choice, a Remove's rule) of the same view add to what it asked as more are
  // ready, each made dry once (tried); another view's are asked afresh
  const grows = taps.every((t) => t.id != null);
  if (!(sameView(cur?.P, P) && cur.gw === gw && cur.owner === owner && (cur.sig === sig || grows))) {
    cur = { P, gw, sig: null, owner, asks: [], made: [], tried: new Set() };
    AHEAD.srcs.set(src, cur);
  }
  if (cur.sig !== sig) {
    cur.sig = sig;
    // (none another source asks, nor one memory has: a sheet's taps besides the week's)
    const others = [...AHEAD.srcs]
      .filter(([k, x]) => k !== src && sameView(x.P, P))
      .flatMap(([, x]) => x.asks.map((a) => a.key));
    // (the room counts every tap made, its solve asked or memory's already: one solved before never makes room for the
    // next likeliest; 2026-11-03, a new team's load asked the Swap of Barry and of Hill, the band's best Evanilson's
    // solved, a new plan view later: 22 solves)
    const room = () => cur.made.length < PRESOLVE_MAX[src];
    for (const t0 of taps) {
      const t = typeof t0 === 'function' ? t0() : t0;
      if (!t || !room() || (t.id != null && cur.tried.has(t.id))) continue;
      if (t.id != null) cur.tried.add(t.id);
      const a = askOf(ctx, P, t, src);
      if (a) cur.made.push(a); // (every tap's, asked here or not: presolveTaps)
      if (a && !cur.asks.some((x) => x.key === a.key) && !others.includes(a.key) && !memOf(ctx).solved(a.values))
        cur.asks.push({ ...a, pri: t.pri ?? cur.asks.length });
      // (its root after it, just after it: never counted in the source's room)
      if (
        a?.root &&
        !cur.asks.some((x) => x.key === a.root.key) &&
        !others.includes(a.root.key) &&
        !forkRead(a.root.key)
      )
        cur.asks.push({
          ...a,
          ...a.root,
          kind: 'root',
          root: null,
          take: a.key,
          pri: (t.pri ?? cur.asks.length) + 0.5,
        });
      // The comparisons follow the root and do not count as additional taps.
      const refs = [a?.ref, ...(a?.root && src === 'week' ? swapComparisons(ctx, P, a.gw, t.choice) : [])];
      for (const [i, ref] of refs.entries()) {
        if (ref && !cur.asks.some((x) => x.key === ref.key) && !others.includes(ref.key) && !forkRead(ref.key))
          cur.asks.push({
            ...a,
            ...ref,
            kind: 'ref',
            root: null,
            ref: null,
            pri: (t.pri ?? cur.asks.length) + 0.6 + i / 10,
          });
      }
    }
    cur.asks.sort((x, y) => x.pri - y.pri);
  }
  pumpAhead(ctx);
}

/** GW g's taps on plan view P (`list`: plansOf's choices): ready choices' takes (addPlan), those that pay first by
 *  number (the week's best, the lit plates: litShown), and the Removes of your rules (removeRule: that week's first,
 *  newest first). → {takes, removes, sig} */
export function weekTaps(ctx, P, g, list) {
  const ready = list
    .filter((pl) => pl.state === 'ready' && !pl.self && !rollOnly(pl) && !pl.removed)
    .sort((a, b) => Number(plPays(b)) - Number(plPays(a)) || byGain(a, b));
  // (`pri`: ask order, takes first by number; `id`: one tap of the view's, made dry once)
  const takes = ready.map((pl, i) => ({
    kind: 'take',
    gw: g,
    id: `take:${forkKey(pl.choice, g)}`,
    pri: i,
    solver: !!pl.solver,
    choice: pl.choice,
    run: () => addPlan(ctx, g, pl),
  }));
  const rules = rulesOf(P).filter((p) => ruleOf(P, p).removable);
  const removes = [...rules.filter((p) => num(p.gw) === g), ...rules.filter((p) => num(p.gw) !== g)].map((p, i) => ({
    kind: 'remove',
    gw: g,
    id: `rm:${p.id}`,
    pri: 100 + i,
    run: () => removeRule(ctx, p.id),
  }));
  return {
    takes,
    removes,
    sig: `${ready.map((pl) => forkKey(pl.choice, g)).join(';')}|${rules.map((p) => p.id).join(',')}`,
  };
}
/** Make the swap on GW g's card, solved ahead: the move the card shows (screen-ticket.js paintTicket; of a week's several
 *  moves the one highest on the pitch, so never read from the rows' order), in the fork lanes its own checks leave free. */
export function presolveSwap(ctx, P, g, pl) {
  if (P.healing || leftBehind(ctx, P) || inkAt(ctx, P, g)) return;
  const [take] = weekTaps(ctx, P, g, [pl]).takes;
  if (!take) return;
  const a = swapAsk(ctx, P, g, take);
  const cached = a ? forkRead(a.key) : null;
  if (a && !memOf(ctx).solved(a.values) && cached !== 'infeasible' && !coversPlanWeeks(P, cached)) {
    // A restored suggestion may have no bundled swap. Its displayed forecast is an on-screen request.
    forkAsk(ctx, P, {
      key: a.key,
      values: a.values,
      gw: g,
      card: true,
      side: true,
      transferPreview: true,
      said: 'Transfer preview',
    });
    return;
  }
  presolve(ctx, P, 'week', [take], { gw: g, sig: take.id, owner: take.id });
}
/** The card's Transfer as the solve that suggested it brought it back (memory SWAPS: its weeks, then GW g's squad rolled,
 *  no solve), kept under the values the tap will ask, Settings → Solve ahead on or off: the tap lands with no request
 *  (owner, 2026-11-12, "fix so lineups are provided by solve suggested this transfer not by some other make the swap
 *  request and in both ahead and no ahead modes"), found by the solve the card's plan came from (`from`, where it was
 *  re-keyed). Only where the tap rolls every week after g (its values' no_buys_gw; an earlier week of no transfers too,
 *  as the suggesting solve kept it; the window's last week has none after it), the one plan the rolled road is: with a
 *  transfer of yours in a later week the tap asks as before. The bundled road has no chips (lineups.then_rolled),
 *  so a plan with a scheduled chip also needs its own solve. */
function swapKept(ctx, P, g, pl, a) {
  const from = pl.road?.from ?? pl.road?.key,
    got = SWAPS.get(from),
    road = got?.weeks?.[g]?.road,
    mem = memOf(ctx);
  if (!road || !a || DRY) return;
  if (!coversPlanWeeks(P, road)) return;
  if (E.CHIPS.some((chip) => a.values[chip]?.some((gw) => Number(gw) > 0))) return;
  const after = P.gws.filter((x) => x > g),
    rolled = new Set(
      String(a.values.no_buys_gw ?? '')
        .split(',')
        .map(Number),
    );
  if (!after.every((x) => rolled.has(x)) || mem.solved(a.values)) return;
  mem.offer({ ...road, from, key: a.key, values: a.values }, { values: a.values, version: got.version });
}
/** Make the swap of Show another's next card, solved ahead (refusalRoads, once that card's own road `road` is in): its
 *  one transfer taken as the card will take it, with the refusal the tap adds (`refusals`), so the next card's number
 *  (swapGain) is in memory when the tap lands, never asked only then (qa-tk116: 1.3-5.7 s on a cloud server). */
/** The shown card's own Make the swap (presolveSwap, the 'week' source) and its root and roll reference asked for GW g
 *  on view P and in (solved, or failed): what a solve asked ahead of a later card waits for, so it never takes the room
 *  of your tap's 6 the card on screen needs for its number (qa-tk117 j-card-reset). Never a gate on the refusal walk:
 *  the card is drawn once the week settles, which waits on that walk, so the card's swap was never asked (a deadlock,
 *  design_1109b capture, 2026-11-10). */
const ownIn = (mem, a) =>
  mem.solved(a.values) || (preparedFork(a) && forkRead(a.key) != null) || AHEAD.failed.has(a.key);
const ownSwapIn = (ctx, P, g) => {
  const own = AHEAD.srcs.get('week'),
    mem = memOf(ctx);
  return swapAsked(P, g) && !own.asks.some((a) => !ownIn(mem, a));
};
/** The places among your tap's 6 a week prepared ahead leaves the shown card of GW g on view P (forkPump): one till its
 *  Make the swap is asked (swapAsked), then one for each of its own asks (the swap, its root and roll reference) neither
 *  in, in flight nor failed. GW14's preparation took the place of GW13's swap root and the take greyed the week 0.4 s
 *  (solve-budget, 2026-11-11). */
export const ownLeft = (ctx, P, g) => {
  if (!swapAsked(P, g)) return 1;
  const mem = memOf(ctx),
    flying = new Set(forkFlights().map(([, f]) => f.key));
  return AHEAD.srcs.get('week').asks.filter((a) => !ownIn(mem, a) && !flying.has(a.key)).length;
};
export function presolveNext(ctx, P, g, road, refusals, d0) {
  if (P.healing || leftBehind(ctx, P) || inkAt(ctx, P, g) || DRY) return;
  // (after the shown card's own Make the swap and its root are in, never in their place among your tap's 6: the card
  // on screen waited for ever on a swap the 6 no longer had room for; qa-tk117 j-card-reset)
  if (!ownSwapIn(ctx, P, g)) return;
  const plan = planOfRoad(ctx, P, road, g, d0)?.plan;
  if (!plan) return;
  const key = valuesKey(P, rootValues(ctx, P, g, refusals));
  presolve(
    ctx,
    P,
    'next',
    [
      {
        kind: 'take',
        gw: g,
        id: `next:${key}`,
        bare: true,
        extra: refusals,
        run: () => addPlan(ctx, g, { ...plan, state: 'ready' }),
      },
    ],
    { gw: g, sig: key, owner: key },
  );
}

/** What Make the swap on GW g's card moves your weeks' xP by, so what the tabs' numbers change by (the plan its solve
 *  brings less the plan on screen, both yours with no later transfers; owner, 2026-11-05: the card counted against a roll
 *  that makes later transfers, "+2.7" for tabs that moved +10.9). → number | null till its solve is in */
export function swapGain(ctx, P, g, pl) {
  return swapForecast(ctx, P, g, pl).pts;
}

/** Difference between the week-header forecasts over exactly the requested weeks. */
export function forecastGain(gws, before, after) {
  if (!gws.length) return null;
  let gain = 0;
  for (const g of gws) {
    const points = (weeks) => weeks.find((w) => Number(w.gw) === g)?.points;
    const a = points(before),
      b = points(after);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    gain += b - a;
  }
  return gain;
}
/** The rounds the card's numbers count for GW g: the window the solver committed it from (road.windows[g], every term's
 *  rounds), never the weeks left in the header's span: GW14 said "over the next week" counting GW14-17 (books review,
 *  2026-11-08). 0 where the road has none. */
/** The rounds two roads' windows of GW g share where they are the same rounds, else 0: a week that makes no transfer is
 *  counted over itself alone (a plan that rolls every week: GW13's window GW13), and such a count against a plan's
 *  GW13-16 read +160.5 for three transfers (owner, 2026-11-11). */
export const sameWindow = (a, b, g) => {
  const ra = windowWeeks(a, g);
  const rb = windowWeeks(b, g);
  return ra.length === rb.length && ra.every((r, i) => r === rb[i]) ? ra.length : 0;
};
export const windowRounds = (road, g) => windowWeeks(road, g).length;
export const cardGain = (_ctx, _P, _g, pl) => (pl?.state === 'ready' && pl.cmp ? pl.cmp.delta : null);
/** What Show a transfer's row pl is ordered by (cardGain): -Infinity where no number will come, no swap of it to solve, its
 *  solve failed or your tap's 6 spent. → number | null while its solve is out */
export function shownGain(ctx, P, g, pl) {
  const gain = cardGain(ctx, P, g, pl);
  if (gain != null) return gain;
  return swapComing(ctx, P, g, pl) ? null : -Infinity;
}
/** Whether choice pl's Make the swap solve will come: in memory, out already, or still to ask with your tap's 6 not
 *  spent; false where none will (no swap of it to solve, its solve failed, or the 6 spent and it not out: asked after
 *  your next tap). */
export function swapComing(ctx, P, g, pl) {
  const [take] = weekTaps(ctx, P, g, [pl]).takes,
    a = take ? askOf(ctx, P, take, 'week') : null;
  if (!a || AHEAD.failed.has(a.key)) return false;
  // (the card's own number is asked whatever your tap's 6 (forkPump): it comes unless its solve failed; owner,
  // 2026-11-10, "27 of 103 suggestions have no number - fix bug")
  return true;
}
/** The plan Make the swap brings, as yours. → {weeks} | null till its solve is in */
const swapAsk = (ctx, P, _g, take) => askOf(ctx, P, { ...take, bare: true }, 'week');
const swapRoad = (ctx, P, g, pl) => {
  const [take] = weekTaps(ctx, P, g, [pl]).takes;
  if (!take) return null;
  const a = swapAsk(ctx, P, g, take);
  if (!a) return null;
  const mem = memOf(ctx);
  if (!mem.solved(a.values)) {
    swapKept(ctx, P, g, pl, a);
    const forecast = forkRead(a.key);
    if (!mem.solved(a.values) && coversPlanWeeks(P, forecast))
      mem.offer(forecast, { values: a.values, version: P.b.version });
  }
  return mem.solvedRoad(a.values);
};
/** The preview and its gain come from the same accepted-transfer simulation. */
export function swapForecast(ctx, P, g, pl) {
  const road = swapRoad(ctx, P, g, pl);
  const weeks = road ? asYours(ctx, road).weeks : [];
  const gws = solverWeeks(P, g, P.gws);
  return { preview: weeks.find((w) => Number(w.gw) === g), pts: forecastGain(gws, P.weeks, weeks), rounds: gws.length };
}

/** An open sheet's taps, asked ahead while it is open (presolve 'sheet'): each {kind, gw, run} (or a function making
 *  one when its turn comes), most likely first; `taps` null when it closes. `owner`: the sheet. → each tap's solve
 *  ({key, values, kind, …}) */
export function presolveTaps(ctx, taps, { gw = null, sig = '', owner = null } = {}) {
  const P = plan(ctx);
  if (!taps || !P) {
    if (!owner || AHEAD.srcs.get('sheet')?.owner === owner) stopAhead('sheet');
    return [];
  }
  if (P.healing || leftBehind(ctx, P)) return [];
  presolve(ctx, P, 'sheet', taps, { gw: gw ?? P.A, sig, owner });
  return AHEAD.srcs.get('sheet')?.made ?? [];
}

// ---------------------------------------------------------------- a suggested plan's solve in the speculative slot

/** GW g's moves on a solved `road` that your plan doesn't make yet: its sales and buys there less the plan's own moves
 *  `have` ([{out, in}]), paired by position (pairedMoves). Pure. → [{out, in}] */
export function pairMovesOf(road, g, have = [], L = null) {
  const w = (road?.weeks || []).find((x) => Number(x.gw) === Number(g));
  if (!w) return [];
  const outs = (w.out || []).map(Number).filter((id) => !have.some((m) => Number(m.out) === id));
  const ins = (w.in || []).map(Number).filter((id) => !have.some((m) => Number(m.in) === id));
  return pairedMoves(outs, ins, L);
}
