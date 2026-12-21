// ahead/plans.js: a choice as a plan of yours; the fork roads asked in the background

import { attach, solveKept } from '../../memory.js';
import { noteAnswer } from '../../memory/values.js';
import { keepChipRoad } from '../../memory/chip-cache.js';
import { leftBehind, memOf, num, plan, valuesKey } from '../core.js';
import {
  AHEAD,
  PAIR,
  PAIR_AGAIN_MS,
  PAIR_HOLD_MS,
  PAIR_TAKES,
  PREP_BESIDE,
  aheadAsks,
  aheadWaited,
  clearRoots,
  pairChanged,
  pumpAhead,
  mayAnswer,
  rootStill,
  ownLeft,
  tapSpent,
} from '../presolve.js';
import { preparedFork } from '../presolve-state.js';
import { prepItems, prepsWaiting } from '../pieces.js';
import { keepNewest } from './choices.js';
import { forkSaid } from './fork-wording.js';

export { rulesWords } from './fork-wording.js';

export {
  planOfRoad,
  asTaken,
  planBaseline,
  takenBy,
  measurePlan,
  earlierWeeksPin,
  forkValues,
} from './fork-options.js';

// (the newest FORK_ROADS_MAX by their last use, keepNewest: a week drawn before an edit asked its solves first, and an
// Undo back to it needs them all again; twice 48)
const FORK_ROADS = new Map(); // valuesKey → Road | 'infeasible' | {failedAt}
const FORK_ROADS_MAX = 96;
export const coversPlanWeeks = (P, road) =>
  road?.weeks?.length === P.gws.length && P.gws.every((gw, i) => road.weeks[i]?.gw === gw);
const fullTransfer = (ask) => ask.transferPreview || (ask.ahead && ask.kind === 'take' && ask.values.to == null);
/** A fork's solve ({key: valuesKey, values}): its road, 'infeasible' (no plan keeps your rules with the choice: kept
 *  for the forecast), 'error' (it failed, or no solve service / offline: the road plans stand), or null while it is
 *  asked (forkPump). A failure is asked again PAIR_HOLD_MS after it, the choices re-drawn then. */
/** A road already in hand that answers an ask of `values` (key `key`) with no solve: the model's plan (P.base) or one
 *  this page's solves brought (FORK_ROADS, the same data version), solved for exactly those values, or for fewer rules
 *  that it keeps already (rootStill: the best under looser rules that keeps the
 *  stricter ones is their best too) → road | null. 2026-11-03: the week's plan asked again as "already solved"; a
 *  Swap's "buy Evanilson, sell João Pedro GW10" solved though the plan makes that move; GW11's preparation solved again
 *  after each ✕ in GW10 though its GW10 squad, all 15 kept, had neither player ("why they not hit cache"). */
export function answeredBy(P, ask) {
  const { key, values } = ask;
  const usable = (road) => road?.weeks?.length && road.values && (!fullTransfer(ask) || coversPlanWeeks(P, road));
  const v = `${P.b?.version}|`,
    solved = [...FORK_ROADS].filter(([k, r]) => k.startsWith(v) && usable(r)).map(([, r]) => r);
  const model = usable(P.base) ? [P.base] : [];
  // (a road solved past the ask's last week answers it only with its own window for that week: cut to none, every card
  // counted against it lost the solver's count (counted fell back to bare points); the GW12 roll's answer read Raya →
  // Trafford −0.4 on the root, +0.4 after Previous on the cut, "0.0 / 0.0" between; qa-tk81 trace j)
  const to = num(values.to),
    past = (x) => to != null && (x.values?.to == null || num(x.values.to) > to);
  const r =
    model.find((x) => valuesKey(P, x.values) === key) ??
    [...model, ...solved].find((x) => (!past(x) || x.windows?.[to] != null) && rootStill(x.values, values, x));
  if (r) globalThis.__fcTrace?.('answered', r.key); // (the QA's solve audit: which solves were ever used)
  // (a road solved past the ask's last week (rootStill) answers it as its own solve would: those weeks and their terms,
  // its last week's window alone, as api/mobile_roads.road_cut)
  const cut = (o) =>
    Object.fromEntries(
      Object.entries(o ?? {})
        .map(([t, by]) => [t, Object.fromEntries(Object.entries(by ?? {}).filter(([x]) => Number(x) <= to))])
        .filter(([, by]) => Object.keys(by).length),
    );
  const own =
    r && past(r)
      ? {
          weeks: r.weeks.filter((w) => Number(w.gw) <= to),
          ...(r.objective ? { objective: cut(r.objective) } : {}),
          ...(r.windows
            ? { windows: Object.fromEntries(Object.entries(r.windows).filter(([x]) => Number(x) === to)) }
            : {}),
        }
      : {};
  // (`from`: the answering road's own key, the server's solve key, as the ?solves=1 panel names it: ANSWERED)
  return r ? { ...r, ...own, key, values, from: r.from ?? r.key } : null;
}
/** `ask` answered by `road` (a solve this page asked, or the plan's own kept on this device) with no solve, written
 *  down for the panel (ANSWERED). */
export function noteAnswered(ctx, P, ask, road) {
  try {
    noteAnswer(ask.key, forkSaid(ctx, P, ask, !!ask.prep), road);
  } catch {
    /* the panel's words only */
  }
}
function existingAnswer(P, ask) {
  return FORK_ROADS.has(ask.key) ? null : answeredBy(P, ask);
}

export function forkAsk(ctx, P, ask) {
  const { key } = ask;
  const sent = existingAnswer(P, ask);
  if (sent) {
    noteAnswered(ctx, P, ask, sent);
    return keepNewest(FORK_ROADS, key, sent, FORK_ROADS_MAX);
  }
  const got = FORK_ROADS.get(key);
  if (got?.failedAt != null) {
    const left = got.failedAt + PAIR_HOLD_MS - Date.now();
    if (left > 0) {
      forkAgain(ctx, left);
      return 'error';
    }
    FORK_ROADS.delete(key);
  } else if (ask.transferPreview && got?.weeks && !coversPlanWeeks(P, got)) {
    FORK_ROADS.delete(key);
  } else if (got) {
    globalThis.__fcTrace?.('drawn', got.key);
    return keepNewest(FORK_ROADS, key, got, FORK_ROADS_MAX);
  }
  if (!ctx.api?.solve || ctx.store.get('conn')?.state === 'offline') return 'error';
  forkPump(ctx, P, ask);
  return null;
}
/** Whether the model's plan, still solving, may answer an ask of `values` once in (answeredBy: its values, or rules it
 *  can keep already, presolve.mayAnswer): the ask waits for it, its landing draws again (owner,
 *  2026-11-11, "why it asks no transfers solve if the plan has none anyway": GW11's No transfer and the week's plan asked
 *  beside the plan solving, each answered by it). Not in hand once landed: answeredBy, or the ask's own solve. */
function modelMayAnswer(ctx, values) {
  const m = memOf(ctx)?.model?.();
  return !!m?.values && !m.road && !m.error && m.since != null && mayAnswer(m.values, values);
}
/** …or the week's plan in flight (refusalRoads' root of the same week: beside its No transfer: GW12's made no transfer,
 *  the same road solved twice; owner, 2026-11-11): its landing draws again, answeredBy then, else the ask's own solve. */
const ROOT_FIRST = new Set(); // No transfer asks held once for their week's plan to be asked (forkPump)
// (never past ROOT_WAIT_MS of it: a week's plan slow to come, the reference asked then beside it; the owner's "one wait
// no more than 5 seconds", 2026-11-11)
const ROOT_WAIT_MS = 5000;
const flightMayAnswer = (ask) =>
  forkFlights().find(
    ([, f]) =>
      f.root &&
      f.gw === ask.gw &&
      f.key !== ask.key &&
      f.values &&
      Date.now() - f.at < ROOT_WAIT_MS &&
      mayAnswer(f.values, ask.values),
  )?.[1] ?? null;
/** …as solved so far, never asked (plansOf's peek): its road, 'infeasible', 'error' (failed), or null (not solved). */
/** A road kept under `key` as if its solve had answered it (refusalRoads' root still the best under rules it already
 *  keeps: rootStill). */
export const forkKept = (key, road) => keepNewest(FORK_ROADS, key, road, FORK_ROADS_MAX);
/** Each week's references' last solves (plansOf: the roll, your transfers'), `${entry}|${g}|${forkKey}` → {version,
 *  values, road}: a reference under rules its last road already keeps (presolve.rootStill) is that road, no solve
 *  (2026-11-02: a card's lock in GW13 re-solved the roll that already kept him: 2 s greyed on a cold cache). */
export const FORK_REFS = new Map();
export const forkRead = (key) => {
  const got = FORK_ROADS.get(key);
  return got?.failedAt != null ? 'error' : (got ?? null);
};
/** The on-screen solves, the suggested plans' forks (purpose 'pair': queued above every prefetch, chip preparation and
 *  bake, jobs.VIEWED): lane 0 is PAIR.flight, in the speculative slot; a fork's ask also goes in lanes 1.. up to the
 *  bundle's meta.pair_lanes (api/mobile.py PAIR_LANES), each its own slot. A landing re-draws the choices
 *  (pairChanged), which asks the next; your plan's heal goes first; a sheet's solve keeps the speculative slot and
 *  every lane waits for it (api.whenFree); a refused or cancelled ask waits (PAIR.until). The next week's preparation
 *  (prepNext: `ask.prep`, purpose 'pairnext') takes only what the viewed week leaves: free lanes 1.., lane 0 only with
 *  the speculative slot free and no chip preparation waiting (prepsWaiting), never beside a Wish or options solve, with
 *  its own pause (PAIR.prepUntil). A viewed ask finding every lane busy takes one from another week's flight, or joins
 *  a preparation's solve in flight (asked again as 'pair', the job raised to VIEWED: api/mobile.py _ensure_solve,
 *  jobs.raise_priority), never solved twice. */
export const FORK_FLIGHTS = new Map(); // lane (1..) → {key, fork, cancel, gw, P, prep}
/** Every fork solve in flight as [lane, flight]: lane 0 while a fork holds PAIR.flight, then lanes 1.. */
export const forkFlights = () => [...(PAIR.flight?.fork ? [[0, PAIR.flight]] : []), ...FORK_FLIGHTS];
export function forkPump(ctx, P, ask) {
  const prep = !!ask.prep;
  const same = forkFlights().find(([, f]) => f.key === ask.key);
  if (same && (prep || !same[1].prep)) return;
  // (while your tap's heal solves: nothing asked but the plan after it, raised or asked as the card's: pumpAhead's urgentRoots)
  if (P.healing && !ask.urgent) {
    pumpAhead(ctx);
    return;
  }
  // (one the model's plan, still solving, may answer: asked after it lands, if it doesn't; its landing draws again)
  if (modelMayAnswer(ctx, ask.values)) return;
  // (Settings → Solve ahead off alone: every solve on request, none twice; on, the week's references go beside its plan,
  // the card first)
  const lean = ctx.presolveOn?.() === false;
  const by = lean ? flightMayAnswer(ask) : null;
  if (by) {
    forkAgain(ctx, by.at + ROOT_WAIT_MS - Date.now());
    return;
  }
  // (a week's No transfer, asked in the draw before its week's plan (the reference first: plansOf), lets that draw ask
  // the week's plan, then waits on it in flight (flightMayAnswer) the next; owner, 2026-11-11, GW12's No transfer sent
  // 20 ms before the week's plan that made no GW12 transfer. Once: a week that asks no plan (an owed week) asks it then)
  if (lean && ask.said === 'No transfer' && !ROOT_FIRST.has(ask.key)) {
    ROOT_FIRST.add(ask.key);
    forkAgain(ctx, 0);
    return;
  }
  // (…and one a road in hand answers now, the plan as it stands rather than the view the ask was drawn on: kept as its
  // answer, never sent; owner, 2026-11-11, "why two same requests": GW11's No transfer and the week's plan sent 0.4 s
  // after the plan they equal had landed)
  const now = plan(ctx) ?? P,
    sent = existingAnswer(now, ask);
  if (sent) {
    noteAnswered(ctx, now, ask, sent);
    keepNewest(FORK_ROADS, ask.key, sent, FORK_ROADS_MAX);
    forkAgain(ctx, 0);
    return;
  }
  // (asked again after your next tap: its draw asks it); never the card on screen's own number, its Make the swap
  // (presolveSwap: the 'week' source's take): the tap's 6 spent on the week's answer, its halves and the cards ahead
  // left the card with words and no number; owner, 2026-11-10, "27 of 103 suggestions have no number - fix bug"
  // (a week prepared ahead leaves the viewed card's own Make the swap, its root and roll reference their places among
  // the 6 till they are asked: ownLeft)
  if (
    prep &&
    tapSpent(ask.src || !AHEAD.at ? 0 : ownLeft(ctx, AHEAD.at.P, AHEAD.at.g)) &&
    !(ask.src === 'week' && ask.kind === 'take')
  )
    return;
  // The new bundle redraws the choices and asks its own.
  if (leftBehind(ctx, P)) return;
  const holder = ctx.api.slotHolder?.('spec') ?? (ctx.api.slotBusy?.('spec') ? 'busy' : null);
  const free = Array.from({ length: (P.b?.meta?.pair_lanes ?? 1) - 1 }, (_, i) => i + 1).find(
    (i) => !FORK_FLIGHTS.has(i),
  );
  // (refusalRoads' solves, `side`: the lanes 1.. alone where the plan service gives more than one, never lane 0,
  // whose speculative slot your team's own solves need (core.specRoad: P.bare, the tiles' "without your transfers");
  // none free: asked again on the next draw)
  const side = !!ask.side && (P.b?.meta?.pair_lanes ?? 1) > 1;
  // (…with every lane busy, the next week's preparation gives its lane up to them: the viewed week's ✕ first; owner,
  // 2026-11-02, "why nothing then after wait": Not Gibbs-White's next best asked only after the tap, GW11's
  // preparation in the lanes)
  // (never a prepared week's `need`, its roll and refs: the week it names next draws at once, owner, 2026-11-03)
  const sideYield =
    side && free === undefined
      ? (forkFlights().find(([, f]) => f.prep && !f.side && !f.ahead && !f.need && f.gw !== ask.gw) ?? null)
      : null;
  // (a viewed ask with every lane busy: another week's flight, the next week's preparation, or a tap's solve asked ahead
  // gives its lane up)
  const other =
    !same && !prep && !side && PAIR.flight && free === undefined
      ? forkFlights().find(([, f]) => (f.gw !== ask.gw || f.ahead) && !aheadWaited(f))
      : null;
  // (a tap's solve asked ahead with every lane busy: the next week's preparation gives its lane up, asked again once
  // the taps' are in: prepNext; then a refusal solved ahead (refusalRoads, not its root: owner, 2026-11-02, a take's
  // own solve waited behind them); then one asked ahead that no source asks any more (its rules replaced: L5); for an open
  // sheet's, a week's tap asked ahead too: the sheet covers its plates)
  const yielded =
    !same && ask.ahead && free === undefined
      ? (forkFlights().find(([, f]) => f.prep && !f.ahead && !f.need) ??
        forkFlights().find(([, f]) => f.side && !f.root) ??
        forkFlights().find(([, f]) => f.ahead && !aheadWaited(f) && !aheadAsks(f, P, ask.gw)) ??
        (ask.src === 'sheet' ? forkFlights().find(([, f]) => f.ahead && f.src === 'week' && !aheadWaited(f)) : null) ??
        null)
      : null;
  const lane = same
    ? same[0]
    : side
      ? (free ?? sideYield?.[0])
      : prep
        ? (free ?? (!PAIR.flight && !holder && !prepsWaiting(ctx, P) ? 0 : yielded?.[0]))
        : // (…a free lane beside lane 0 while its speculative slot holds a solve of yours (P.bare's "without your transfers"):
          // taken, lane 0 superseded it and the made card's number waited on it asked again from zero; card-audit 1110 load
          // check, 43 GW11 Transfer: "without your transfers" let go at 5.8 s by "A choice", asked again at 7.3 s, 15.7 s in all)
          !PAIR.flight
          ? holder && free !== undefined
            ? free
            : 0
          : (free ?? other?.[0]);
  // Every lane is busy. A landing redraws the choices and asks again.
  if (lane === undefined) return;
  // (a refusal solved ahead in a fork lane of its own, `side`, is never in the spec slot: it goes beside your rules'
  // speculative solve as the card's own ask does. It waited out Show another 1's "without your transfers" solve, 5 s on a
  // cold server, and the next card waited on it; qa-tk81 trace h)
  if (holder && !(prep && !(side && lane) ? PREP_BESIDE : PAIR_TAKES).has(holder)) {
    const f = ctx.api.whenFree?.('spec');
    if (f) f.then(() => forkAgain(ctx, 0));
    else forkAgain(ctx, PAIR_AGAIN_MS);
    return;
  }
  const pause = prep ? 'prepUntil' : 'until';
  const wait = Math.max(0, PAIR.until - Date.now(), prep ? PAIR.prepUntil - Date.now() : 0);
  if (wait > 0) {
    forkAgain(ctx, wait);
    return;
  }
  if (other) other[1].cancel?.();
  if (yielded && yielded[0] === lane) yielded[1].cancel?.();
  if (sideYield && sideYield[0] === lane) sideYield[1].cancel?.();
  const flight = {
    key: ask.key,
    values: ask.values,
    at: Date.now(),
    fork: true,
    card: !!ask.card,
    cancel: null,
    gw: ask.gw,
    P,
    prep,
    need: !!ask.need,
    ahead: !!ask.ahead,
    root: !!ask.root,
    side,
    src: ask.src ?? null,
  };
  if (lane) FORK_FLIGHTS.set(lane, flight);
  else PAIR.flight = flight;
  const ours = () => (lane ? FORK_FLIGHTS.get(lane) : PAIR.flight) === flight;
  // (the card on screen's own solves, `card`: its week's plan, its halves, what its number counts against and an owed
  // week's: first in the solver's queue, ahead of every other team's other on-screen solves (card-audit 1110 cold check:
  // the week's plan solved in 2.2 s waited 8.4 s behind other teams' 'pair' solves at one priority); owner, 2026-11-11,
  // "one wait no more than 5 seconds")
  // (…and the card on screen's Transfer asked ahead, its Make the swap and the plan after it (the 'week' source): the tap
  // most likely next, so on-screen at VIEWED, never the presolve's IDLE, niced (jobs_run BG_NICE) for good: one a tap then
  // raised (urgentRoots) ran on at nice 10, 6.9 s for a 2.5 s solve; card-audit 1110 cold check)
  const purpose = ask.card
    ? 'card'
    : ask.ahead
      ? ask.src === 'week'
        ? 'pair'
        : 'presolve'
      : prep
        ? 'pairnext'
        : 'pair';
  if (ask.ahead) AHEAD.asked.push({ at: Date.now(), key: ask.key, src: ask.src });
  // (each named by the button or line it is for on the screen, owner 2026-11-05, "what means next x"; a week prepared
  // before you open it, "ahead", never "next week": its GW says which; owner, 2026-11-03, "what means gw11 and 'next
  // week' in same line")
  // (the plan service's own key of the solve, `sk`, once it answered the ask: what urgentRoots raises; the page's key is
  // its values' and the service answered 400 to it)
  const p = solveKept(
    ctx.api,
    { entry: Number(P.entry), purpose, values: ask.values, ...(lane ? { lane } : {}), swap: true },
    {
      ...(lane ? { slot: `fork${lane}` } : {}),
      onUpdate: (s) => {
        if (s?.key) flight.sk = s.key;
      },
    },
    forkSaid(ctx, P, ask, prep),
  );
  flight.cancel = () => p.cancel?.();
  p.then(
    (res) => {
      const currentVersion = res.version != null && res.version === P.b.version;
      const wrongVersion = res.version != null && !currentVersion;
      const incomplete = res.road && fullTransfer(ask) && !coversPlanWeeks(P, res.road);
      const invalidPreview = ask.transferPreview && (res.version == null || incomplete);
      if (!ask.ahead && res.road && (wrongVersion || invalidPreview)) {
        keepNewest(FORK_ROADS, ask.key, { failedAt: Date.now() }, FORK_ROADS_MAX);
        return;
      }
      if (ask.ahead && incomplete) {
        AHEAD.failed.add(ask.key);
        return;
      }
      // A chip prepared by the suggestion lane is the same saved option as one prepared by Chips… itself.
      if (res.road && currentVersion && prepItems(ctx, P).some((x) => x.key === ask.key)) {
        keepChipRoad(ctx.api?.local, P.entry, ask.key, res.road);
      }
      // a tap's solve asked ahead: its answer memory's for exactly those values (presolve); one that failed for another
      // reason than your rules is never asked again on this page (no cost: the tap heals as before)
      if (ask.ahead && (res.road || res.state === 'error')) {
        AHEAD.landed.set(ask.key, res.version ?? null);
        // (kept for the data version the plan service solved it on, never the one the view was drawn on (an older
        // code's roads could be served while it solved on the newer); none told, none kept)
        if (res.version != null)
          memOf(ctx).offer(res.road, { values: ask.values, error: res.error, version: res.version });
        // (one that can't be kept, an error not your rules' or no version told, is never asked again on this page)
        if (res.version == null || (!res.road && res.error?.code !== 'infeasible')) AHEAD.failed.add(ask.key);
        // The card reads the prepared root and roll comparison by the same keys after the tap.
        if (preparedFork(ask) && res.road && currentVersion) forkKept(ask.key, res.road);
      } else if (res.road || res.state === 'error') {
        keepNewest(
          FORK_ROADS,
          ask.key,
          res.road ?? (res.error?.code === 'infeasible' ? 'infeasible' : { failedAt: Date.now() }),
          FORK_ROADS_MAX,
        );
      } else if (ours() && res.state === 'cancelled') {
        // (one the plan service dropped for another's room, never let go here: asked once more after the pause, then never
        // again on this page, no churn)
        if (ask.ahead && AHEAD.dropped.set(ask.key, (AHEAD.dropped.get(ask.key) ?? 0) + 1).get(ask.key) > 1)
          AHEAD.failed.add(ask.key);
        else PAIR[pause] = Date.now() + PAIR_AGAIN_MS;
      }
    },
    () => {
      // (a request that failed (the server refused it, the network dropped it): written down as a failure, as a solve's
      // error is, so the card says it did not finish and asks it again after the pause; kept as nothing, the card waited
      // on "planning…" for an answer never coming (owner, 2026-11-11, "fix so errors never cause hangs": a 'card' ask a
      // server started before that purpose refused with a 400))
      if (ask.ahead) AHEAD.failed.add(ask.key);
      else keepNewest(FORK_ROADS, ask.key, { failedAt: Date.now() }, FORK_ROADS_MAX);
      if (ours()) PAIR[pause] = Date.now() + PAIR_HOLD_MS;
    },
  ).finally(() => {
    if (!ours()) return;
    if (lane) FORK_FLIGHTS.delete(lane);
    else PAIR.flight = null;
    // (a solve asked ahead changes nothing drawn: the next one asked in its lane, the choices re-drawn only once none
    // is left, so the next week's preparation takes the lane: prepNext)
    // (…but the card on screen's own number does (its Make the swap, the 'week' source's take): drawn at once; with an
    // ask the 6 never let go left, "after the swap"'s root, the card waited on "planning…" with its number in memory;
    // owner, 2026-11-10, "27 of 103 suggestions have no number - fix bug")
    const more = ask.ahead ? pumpAhead(ctx) : false;
    if (!ask.ahead || !more || (ask.src === 'week' && ask.kind === 'take')) pairChanged(ctx);
  });
}
/** The block re-drawn in `ms` (one timer), so its plans ask their next solve. */
let FORK_TIMER = null,
  FORK_DUE = 0;
export function forkAgain(ctx, ms) {
  if (FORK_TIMER) return;
  FORK_DUE = Date.now() + ms;
  FORK_TIMER = setTimeout(() => {
    FORK_TIMER = null;
    if (attach()?.ctx === ctx) pairChanged(ctx);
  }, ms);
}
/** When the block's re-draw (forkAgain) is due, null with none (the QA's solve-budget: the page quiet). */
export const forkDue = () => (FORK_TIMER ? FORK_DUE : null);
/** The fork solves' state (flights, landed roads, the pause, the retry timer) cleared: between the node tests
 *  (memory.test.mjs), where a solve one test's shell never answers would hold a lane the next test asks. */
export function resetForks() {
  for (const [, f] of forkFlights()) f.cancel?.();
  FORK_FLIGHTS.clear();
  PAIR.flight = null;
  PAIR.until = PAIR.prepUntil = 0;
  clearTimeout(FORK_TIMER);
  FORK_TIMER = null;
  FORK_ROADS.clear();
  FORK_REFS.clear();
  clearRoots();
  AHEAD.srcs.clear();
  AHEAD.failed.clear();
  AHEAD.showing.clear();
  AHEAD.at = null;
  AHEAD.asked = [];
  AHEAD.dropped.clear();
  AHEAD.landed.clear();
}
