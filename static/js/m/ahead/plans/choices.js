// ahead/plans.js: plansOf: a week's choices, listed, and the weeks' settling

import { COPY } from '../../calls.js';
import { compareDecision, draftOf, flatMoves, memOf, ownCount, sameView, weekOf } from '../core.js';
import { PAIR, refusalRoads, showingAt, tappedSuggestion, tapSpent, weekOnto } from '../presolve.js';
import { inkAt } from '../buys.js';
import { choiceCandidates } from './choice-candidates.js';
import { choiceRows } from './choice-rows.js';
import { dispatchChoices, rowsAreWanted } from './choice-dispatch.js';
import { vsRollOf } from './choice-comparison.js';
import { PLANS, SQUAD_CHIPS } from './suggest.js';
import { forkKey } from './choice-fit.js';
import { forkAgain, forkFlights, forkRead, planBaseline, planOfRoad } from './forks.js';

export function plansOf(ctx, P, g, { peek = false, prep = false } = {}) {
  const w = weekOf(P, g);
  // in both modes: the switch only decides who makes the rest of the plan (owner, 2026-10-13)
  if (inkAt(ctx, P, g) || !w) return [];
  // your Wildcard or Free Hit this week (owner, 2026-10-13): your choice is the chip, its changes its squad's; the
  // alternatives take it back (chipBackOf)
  const chipMine = SQUAD_CHIPS.has(w.chip) ? w.chip : null;
  // Settings → Solve ahead off (the default; owner, 2026-11-11, "solve ahead off but it still solves"): a week with
  // nothing of yours in it has no choices till you ask for its suggestion (Show suggestion, Show a transfer, a refusal of
  // its, its Week sheet open: ROWS_WANT), so no solve and no wait (its rows read but never asked held the week
  // "planning", the pitch greyed for good; owner, same day, "why grey field"); nor a week of your transfers: your plan
  // with them is its one solve, their number against your team's baked lineups (yoursLine's tabs), the card's Show
  // suggestion (free transfers left, a week short of money) asks the rest (owner, 2026-11-11, "why so many solves on a
  // transfer": the model's plan and the week's plan on top of yours asked unasked); your chip's week counts it as before
  if (
    !prep &&
    !ctx.presolveOn?.() &&
    !chipMine &&
    !tappedSuggestion(P, g) &&
    !showingAt(P, g) &&
    !rowsAreWanted(g) &&
    (w.moves.length || !P.pins.some((p) => p.kind === 'notfor' && Number(p.gw) === g))
  )
    return [];
  // (…and asked, its choices wait for the model's plan, asked now: what they are counted from (its hit cap, its move);
  // asked before it every row was asked twice, without the cap and then with it; owner, 2026-11-11, "why a pile of
  // solves on Show suggestion")
  // (not a week past its end: the plan's "hold" default solves GW A alone, so a later week has nothing of it to count
  // from, its cap its own (noHitsFrom); owner, 2026-11-11, "why GW11's plan when I'm on GW12")
  const lean = !prep && !ctx.presolveOn?.();
  const model = memOf(ctx)?.model?.();
  const modelTo = Number(model?.values?.to ?? Infinity);
  // If the model solve failed, let the week request its own plan.
  if (lean && !P.base && !model?.error && g <= modelTo) {
    memOf(ctx)?.wantModel?.();
    return Object.assign([], { pending: true });
  }
  let by = PLANS.get(P);
  if (!by || by.rev !== PAIR.rev) {
    by = { rev: PAIR.rev, gw: new Map() };
    PLANS.set(P, by);
  }
  if (by.gw.has(g)) {
    return by.gw.get(g);
  }
  const d0 = draftOf(ctx),
    before = planBaseline(ctx, P, g),
    mine = flatMoves(d0);
  // (the plans set against rolling measured alike on both sides, in the xP order: asTaken's `held` false; what a + gives,
  // `alone`, on the lineups the plan it lands plays, `before`'s)
  const asIs = planBaseline(ctx, P, g, false);
  const candidates = choiceCandidates(ctx, P, g, { w, peek, prep, d0, before, mine, asIs, chipMine });
  const {
    chain,
    choices,
    depth,
    fhLater,
    followed,
    heldK,
    measured,
    now,
    owed,
    parts,
    room,
    rootIn,
    roots,
    sameMove,
    tree,
    yours,
  } = candidates;
  // (chip plan p on plan r's later weeks: a Free Hit's week alone, its squad reverting after; a Wildcard's plan as it
  // is; chipApart's and a prepared row's on its own solve's)
  const chipOn = (chip, r, p) =>
    chip === 'fh' ? { ...r, chips: { [g]: chip }, draft: weekOnto(r.draft, p.draft, g) } : p;
  const dispatched = dispatchChoices(ctx, { ...candidates, P, g, peek, prep, d0, asIs, chipMine, lean, chipOn }, by);
  const { asks, solved } = dispatched;
  by = dispatched.by;
  // (its root now, beside the rows; the refusals ahead once the week has settled, below: background work never beside
  // what you wait on)
  const rootAsked = !peek && !owed && !followed ? refusalRoads(ctx, P, g, { prep, depth: 0 }) : null;
  const {
    list: rows,
    each,
    ref,
    mineRef,
    own,
    yoursToo,
    countRoad,
    yourRoad,
    alone,
  } = choiceRows(ctx, { ...candidates, P, g, asks, solved, before, chipMine, chipOn, d0 });
  /** @type {typeof rows & {chipOf?: (chip: string, road: object) => ReturnType<typeof chipApart>}} */
  const list = rows;
  // (and, for the week you view with no transfer of yours, the solver's own plan for it, refusalRoads' root: the
  // week's best is its move, so it never settles on another before it lands. Once you have one there the root only
  // looks for a further move: your numbers stand, nothing waits on it (owner, 2026-11-02: "why it grey out current gw
  // when solving"). A week prepared ahead asks it as a lane frees, never waiting on it)
  // (a Show a transfer road still solving: its row is to come; screen-head.js. Not one that failed or has no answer
  // ('error', 'infeasible'), nor one your tap's 6 leave unasked (tapSpent): the card would wait on it for ever)
  // (…the chain's first two, its rows: the third is solved ahead only, and the card waited on it too, "planning…" 2-4 s
  // on every Show another past the solver's own; journeys, 2026-11-08)
  // (…and, Show a transfer on, the root itself not in: refusalRoads reaches no forced node before the root's road is in,
  // so `chain` was empty and the card drew the roll's for the root's solve, 0.3-9.5 s cold; qa-cold-flash trace)
  // (…a road in flight waits whatever the cap: the tap's sixth solve asked is still to land, and tapSpent counts it, so the
  // card drew the roll's for 0.3 s before the forced transfer it was solving; qa-tk77 j-state-chain)
  const flying = (n) => forkFlights().some(([, f]) => f.key === n.key);
  const waitsOn = (n) => !n.road && forkRead(n.key) == null && (flying(n) || !tapSpent());
  const rootOut = showingAt(P, g) && !!tree[0] && !tree[0].forced && waitsOn(tree[0]);
  // (Show a transfer off: its forced rows are no rows of this view, so nothing waits on them; Reset all weeks drew roll →
  // planning… → roll on the rule-free forced road solved ahead; qa-tk78 trace d)
  const on = showingAt(P, g);
  // (…and a chain road in whose row is not listed yet: its measure not asked under the new refusal's keys, the row
  // 'idle' and filtered out (`all`), so nothing held the week and the card drew the roll's for ~60 ms between two
  // transfers. False once any forced row is listed, or the chain's roads answered nothing: never held for ever; qa-tk78
  // trace e)
  // (…only while such a row is on its way: listed 'idle' in `each` (its measure asked on the next draw), and not past the
  // tap's 6 with nothing in flight. A forced road whose plan doesn't measure is never asked (no `known`, dropped from
  // `asks`): no row comes, and the card waited on it for ever after a reload; qa-tk81 trace g)
  const rowOut =
    on &&
    chain.some((n) => n.road) &&
    !list.some((x) => x.forced) &&
    each.some((x) => x.forced && x.state === 'idle') &&
    (forkFlights().length > 0 || !tapSpent());
  // (…the card's own forced road alone, never the next one's: that one is its Show another's, solved ahead while the
  // card shows. Waiting on it too made every card past the solver's own three solves in a row, 26 s cold; owner,
  // 2026-11-09, "Card stops waiting", qa-tk100 GW13 Show another 3)
  list.forcedOut = rootOut || (on && !!chain[0] && waitsOn(chain[0])) || rowOut;
  // (…and any forced road of the week still in flight: while the week lists no forced row yet, it is what the card's next
  // transfer comes from, drawn as the roll's card for 0.3 s before it; qa-cold trace)
  list.forcedFlying = on && tree.some((n) => n.forced && !n.road && flying(n));
  // (a week your plan leaves short of money: its way to pay it back (owedRoad) still on its way, in flight or still to be
  // asked within the tap's 6 (waitsOn), or in with its row still measuring: the owed choice has no row until its road
  // lands, so nothing else held the week and the card drew your made card ~70 ms before the pay-back one. Never for
  // ever: a failed or infeasible solve, or one the 6 leave unasked, waits on nothing; qa-tk83 trace m)
  list.owedOut =
    !!owed &&
    (waitsOn(owed) || (!!owed.road && list.some((x) => x.state === 'solving' && roots.has(forkKey(x.choice, g)))));
  // (the root answered in this call, by a plan in hand (forkAsk's answeredBy): no solve lands to draw again, so the next
  // draw is asked here; without it the week stood pending for good, 383130's GW11 "planning…" on every first card, qa-tk126)
  // (…its fewest-transfers answer too, a one- or two-transfer solve answered so: your transfer's row waits on the root's
  // road (`root`), 41's GW11 "planning…" after Show another with nothing asked; owner, 2026-11-11, "why stuck")
  const rootNow =
    !!tree[0] && ((!rootIn && forkRead(tree[0].key) != null) || (!tree[0].road && !!rootAsked?.[0]?.road));
  if (rootNow) forkAgain(ctx, 0);
  list.pending =
    tree.some((n) => n.single && !n.answered) ||
    list.some((x) => parts.has(forkKey(x.choice, g)) && x.state === 'solving') ||
    list.owedOut ||
    (!followed &&
      ([ref, mineRef, solved.get(yours)].some((x) => x?.state === 'solving') ||
        (!prep && !now.length && !!tree.length && !rootIn)));
  // a Wildcard or Free Hit the week lists no row of (not its best week, or planned elsewhere) from a plan of it solved
  // apart (chipPreps' road: your rules' preparation, the plan its tap lands), counted against the week's roll plan
  // (owner, 2026-10-22) with the same later weeks on both sides, as the week line counts your chip once played
  // (vsRollOf: weekRollOf's `mine`, `mineRef`). A Free Hit's squad reverts after its week, so its week alone (weekOnto)
  // goes on the later weeks of its own solve (`fhK`), the roll plan's where that failed. A Wildcard's squad lasts: its
  // plan solved against the held roll, your later weeks as they are on both sides (heldOf; `apart` asks it). → {cmp,
  // vs} | {wait: true} (that roll still solves) | null (none, or not a plan of yours: planOfRoad). Once per road
  const counted = new Map();
  const chipApart = (chip, road) => {
    const p = planOfRoad(ctx, P, road, g, d0)?.plan;
    if (p?.chips?.[g] !== chip) return null;
    const r = chip === 'wc' ? solved.get(heldK) : ref;
    if (r?.state === 'solving') return { wait: true };
    if (r?.state !== 'ready') return null;
    const f = chip === 'fh' ? solved.get(fhLater) : null;
    if (f?.state === 'solving') return { wait: true };
    const m = measured(chipOn(chip, f?.state === 'ready' ? f : r, p));
    if (!m) return null;
    // in a week of yours against your plan, as its row would count (vsRef's `vsMine`): a Free Hit's plan against your
    // transfers' (Forkcast's later moves on both sides), a Wildcard's, or either in your chip week, by what its + gives
    // (`alone`)
    if (now.length && !chipMine && own?.state === 'solving') return { wait: true };
    if (chipMine || now.length) {
      const v =
        chip === 'fh' && !chipMine && yoursToo
          ? ownCount(ctx, compareDecision(ctx, P, g, m.ev, yoursToo.ev), road, countRoad(yoursToo), g)
          : ownCount(
              ctx,
              alone({ ...m, state: 'ready', choice: { moves: [], chips: { [g]: chip } } }).alone,
              road,
              yourRoad,
              g,
            );
      return v ? { cmp: v, vs: COPY.planVs(true) } : null;
    }
    return { cmp: vsRollOf(ctx, P, m, r, g, road, countRoad(r)), vs: COPY.planVsRoll };
  };
  list.chipOf = (chip, road) => {
    if (followed || !road || !SQUAD_CHIPS.has(chip)) return null;
    if (counted.get(chip)?.road !== road) counted.set(chip, { road, out: chipApart(chip, road) });
    return counted.get(chip).out;
  };
  // the roll's plan still solving: what the rows count against is not known yet (plansVs says none)
  list.refWait = ref?.state === 'solving';
  // the week's checks (weekKey): the solve of each choice listed, then of each only counted against, or the choice
  // where a bake road answers it exactly, on this bundle (sorted); a take makes other keys, its choice now counted
  // against (yours)
  list.sig = [P.b.version, ...asks.map((a) => `${choices.has(a.k) ? '' : 'ref:'}${a.ask?.key ?? a.k}`).sort()].join(
    '\n',
  );
  // the week's asked transfer choices full (FORK_MAX): a choice offered after it, a pair's move alone among them, isn't
  // listed (the QA's plan-week reads it: q2-pair-singles)
  list.full = !room();
  if (peek || prep) return list;
  by.gw.set(g, list);
  // its taps' solves asked ahead as its choices are checked (presolve), in the lanes its checks leave; the week settled
  // (none checks, nor what its rows count against), the next one prepared
  // the refusals ahead once the solver's own week and what the rows count against are in (`pending`), beside the
  // week's other checks: the ✕ is there as soon as the best is (owner, 2026-11-02, a new team's first ✕ greyed while
  // its other choices were still checked); the best token's move, weekBest's: the solver's row with the highest
  // number, its ✕ the likeliest tap (asked again with it as its rows land)
  if (!list.pending) {
    const best = list
      .filter((x) => x.solver && x.state === 'ready' && !x.refRow && !x.placeOnly)
      .reduce((m, x) => (!m || x.cmp.delta > m.cmp.delta ? x : m), null);
    const adds = best?.choice.moves.filter((m) => (m.gw ?? g) === g && !now.some((y) => sameMove(y, m))) ?? [];
    if (!owed && !followed && depth) refusalRoads(ctx, P, g, { prep, depth, offered: adds });
    // (the next week prepared once this week's own plan and roll are in, not after every row is checked: the band's
    // "Next transfers GW11: …" is tapped within seconds of a take; owner, 2026-11-03, "when move to gw 11 it grey out")
    // (…and once the solver's own rows, its week's parts, are in too: each one landing can change the week's best, and
    // the next week prepared under the one before is let go; 2026-11-03, a five-move GW10: GW11's asked seven times)
    if (!list.some((x) => x.solver && x.state === 'solving')) prepNext(ctx, P, g);
  }
  return list;
}
/** A week's choices (plansOf's list) settled: none checks, nor what its rows count against. */
/** The GW after g in the plan's window, or null at its end. */
const nextGw = (P, g) => P.gws.reduce((m, x) => (x > g && (m === null || x < m) ? x : m), null);
/**
 * The next week's choices solved in the background once the viewed week's have settled and its taps solved ahead
 * have landed (owner, 2026-10-22; every later week 2026-10-28 to 2026-11-02, the next alone since): plansOf in `prep`
 * mode (as a draw of GW g + 1 asks), at the lowest priority (purpose 'pairnext': the plan service's SPECULATIVE,
 * unmetered), in the fork lanes forkPump leaves free:
 * the viewed week's forks first in every lane; chip preparations (chipPreps) keep lane 0, one at a time, beside the
 * next week's forks in lanes 1..; lane 0 goes to the next week only once no chip preparation waits. Switching to GW g
 * + 1 draws what landed (FORK_ROADS) and joins the rest in flight; another week lets them go (plansOf's L5).
 */
function prepNext(ctx, P, g) {
  // (only with Settings → Solve ahead on: off, the default, no week is solved before you open it; owner, 2026-11-11)
  if (!ctx.presolveOn?.()) return;
  // the next week alone (owner, 2026-11-02: "make only next week prepared after this lands not all 3"; every later
  // week since 2026-10-28 before), once the viewed week's taps solved ahead have landed too (presolveSwap's, `ahead`):
  // never beside what you wait on
  if (forkFlights().some(([, f]) => f.ahead && sameView(f.P, P))) return;
  const nx = nextGw(P, g);
  if (nx !== null) plansOf(ctx, P, nx, { prep: true });
}
export { approxAt, chipNumber, chipShown, choiceVs, plansListed, weekRollOf, yoursAt } from './choice-comparison.js';
export { countedAfter, lineNotices, litEdges, planWeeks, squadChanges } from './choice-display.js';
export {
  keepNewest,
  plansWait,
  settleDue,
  settledList,
  settlesAt,
  weekKey,
  weekSettled,
  weekWait,
} from './choice-settling.js';
export { rowsWanted } from './choice-dispatch.js';
