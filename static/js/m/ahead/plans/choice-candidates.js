// Offer the week's transfer, chip, and reference candidates before dispatch.

import { refusedMoves, matchesRefusedMoves } from '../../memory/pins.js';
import { isFrozen, valuesFor, valuesKey, weekOf } from '../core.js';
import { barred, chainOf, chipEdit, keptCells, keptFrom } from '../edits.js';
import { addYours, extraWeek, owedAt, owedRoad, ownAltsOf, pinOfMove, refusalRoads } from '../presolve.js';
import { chipPreps, chipWeekOf, chipsAsked, chipsAvail, keptBest, plannedAt, prepItems, squadWeek } from '../pieces.js';
import { FORK_MAX, PLACE_ALTS, SQUAD_CHIPS, earlyOf, movesSig, placesAsked, suggestionsOf } from './suggest.js';
import { fitsAt, forkKey, rebought } from './choice-fit.js';
import { forkRead, forkValues, measurePlan, planOfRoad, takenBy } from './forks.js';
import { wildcardRollAvailable } from './fork-options.js';
import { answersSales, pendingSales } from '../suggestion-visibility.js';
import { transferGroups } from './groups.js';

export function choiceCandidates(ctx, P, g, { w, peek, prep, d0, before, mine, asIs, chipMine }) {
  const ownMoves = mine.filter((m) => pinOfMove(P, m)); // your transfers: their sales start a buy back's window (rebought)
  const squadAt = (x) => !!squadWeek(weekOf(P, x));
  // your own GW-g choice (no row: it is your plan), and your plan's moves from g (a plan that repeats them is yours)
  const now = chipMine ? [] : w.moves.map((m) => ({ gw: g, out: m.out, in: m.in }));
  // a choice's moves that the week doesn't make yet
  const unmade = (c) => c.moves.filter((m) => !now.some((y) => sameMove(y, m)));
  const yours = forkKey({ moves: now, chips: chipMine ? { [g]: chipMine } : {} }, g);
  // while Forkcast makes your transfers (the node tests' planDefault 'model') a row's number is its solve's against your
  // plan; under the hold against the roll's (vsRef, below)
  const followed = !P.mem?.hold;
  // a Wildcard row keeps your later weeks as they are (forkValues: the squad its + lands lasts): its plan is always its
  // own solve (a bake road solved with Forkcast's later moves would heal another squad), set against a roll that keeps
  // them too (`held`)
  const heldOf = (c) => !followed && c.chips?.[g] === 'wc';
  const mineFrom = movesSig(mine.filter((m) => m.gw >= g && P.gws.includes(m.gw) && !squadAt(m.gw)));
  const refusals = P.pins.filter((p) => p.kind === 'notfor' && Number(p.gw) === g).map(refusedMoves);
  const refusedChoice = (c) => {
    const adds = unmade(c).filter((m) => (m.gw ?? g) === g);
    return refusals.some((pairs) =>
      matchesRefusedMoves(
        pairs,
        adds.map((m) => m.out),
        adds.map((m) => m.in),
      ),
    );
  };
  const allowed = (p) => {
    // a chip week's changes are the chip's squad, no sale rule of yours: only the other weeks' sales are one per player
    const sold = p.moves.map((m) => m.out);
    return (
      new Set(sold).size === sold.length &&
      !p.moves.some((m) => isFrozen(P, m.gw) || barred(P, m.gw).has(m.in) || keptFrom(P, m.gw).has(m.out))
    );
  };
  // Settings → Hits (P.mem.hitsMax): no plan week takes more hits than it allows or your plan already takes there (bake
  // roads used the solver's cap; fork solves, memory's derived 'hits' pin)
  const most = P.mem?.hitsMax ?? null;
  const hitsAt = (e, x) => e.gws.find((s) => s.gw === x)?.hits ?? 0;
  const withinHits = (m) => most === null || m.ev.gws.every((s) => s.hits <= Math.max(most, hitsAt(before, s.gw)));
  // every player your Keeps hold from g on is in the plan's squad then (keptCells, by the chip played in GW g), as the
  // row's own solve keeps him (forkValues): a chip's changes are no moves allowed sees (planOfRoad leaves them out), so
  // a bake road solved without your rules is never the row's plan when it drops one
  const keptBy = new Map();
  const keepsAll = (m) => {
    const chip = m.chips?.[g] ?? null;
    if (!keptBy.has(chip)) keptBy.set(chip, keptCells(P, g, chip));
    return keptBy.get(chip).every(([id, x]) => m.ev.gws.find((s) => s.gw === x)?.squad.includes(id) ?? true);
  };
  const measured = (p) => {
    // in your chip week a choice without the chip is never your plan (owner, 2026-10-13)
    if (!p || !allowed(p) || (!chipMine && movesSig(p.moves) === mineFrom && !Object.keys(p.chips).length)) return null;
    const m = measurePlan(ctx, P, g, p, asIs, false);
    return m && withinHits(m) && keepsAll(m) && !rebought(P, m.moves, m.ev, ownMoves) ? m : null;
  };
  const exactRoads = g === P.A ? new Set([P.base].filter(Boolean)) : new Set();
  const choices = new Map(); // forkKey → GW g's choice {moves, chips}, in the order they are offered
  // never your plan's own GW-g choice (your transfers or chip there; Forkcast's moves there when it makes your
  // transfers; else a roll). A Wildcard or Free Hit row only in that chip's best week of the window, and only where it
  // beats not playing it beyond the noise (owner, 2026-10-12): the best week of the chip preparations (chipBests over
  // chipPreps), its gain clearGain's; never a week still unknown or one that only ties the next (honestBest,
  // keptBest). The week line's Chips… plays it in any week (chipsDoor)
  const chipSrc = chipPreps(ctx, P);
  const chipBest = chipSrc.best;
  const squadOk = (c) => !SQUAD_CHIPS.has(c.chips?.[g]) || chipWeekOf(P, chipSrc, c.chips[g], g)?.gw === g;
  // under the hold a week you roll offers its roll too, a choice as the others are (the Roll row: the reference the
  // rows count against; its + locks the week, addPlan), until its + has locked it (owner, 2026-10-19)
  const rollOffered = !followed && !now.length && !chipMine && !P.pins.some((p) => p.id === `roll:${g}`);
  // (never one a rule of yours forbids: a Keep of the player it sells, a veto of the one it buys); `e`: the 2026-10-18
  // bars it doesn't pass (earlyOf), kept with its first offer (`early`: forkKey → true | GW)
  const early = new Map();
  // the week's single moves (suggestionsOf; none in your chip week), each its choice with your GW-g transfers
  // (singleOf; in a week Forkcast re-picks, the move takes the place of one of its transfers: addYours' `instead`), and
  // choice c with move m on top (plus: m's sale or buy giving way)
  // (a sale your × asked, `asked`, is its place's alone: below)
  const sales = chipMine ? [] : suggestionsOf(ctx, P, g),
    singles = sales.filter((y) => !y.asked);
  const singleOf = (x, inn = x.in) => ({
    moves: [
      ...now.filter((y) => !(x.instead?.gw === g && y.out === x.instead.out && y.in === x.instead.in)),
      { gw: g, out: x.out, in: inn },
    ],
    chips: {},
  });
  const plus = (c, m) => ({
    moves: [...c.moves.filter((y) => y.out !== m.out && y.in !== m.in), { gw: g, out: m.out, in: m.in }],
    chips: {},
  });
  const keeps = (c) => now.every((y) => c.moves.some((m) => sameMove(m, y)));
  const groupOf = (gr) => gr.reduce(plus, { moves: now, chips: {} });
  const requiredSales = pendingSales(P, g);
  const groups = new Map(),
    split = new Map();
  const classify = (k, c) => {
    const adds = unmade(c);
    if (chipMine || adds.length < 2 || Object.keys(c.chips).length || !keeps(c)) return;
    const viable = transferGroups(adds, (gr) => answersSales(requiredSales, gr) && fitsAt(ctx, P, g, groupOf(gr), d0));
    groups.set(k, viable);
    if (!viable.some((gr) => gr.length === adds.length)) split.set(k, viable);
  };
  // (the solver's own moves for the week split too, each move its own plate and take where it fits alone: owner,
  // 2026-11-02, "why Rice, Evanilson combined and not independent"; was one take since cb793a4f that morning)
  const add = (c, e = null) => {
    const k = forkKey(c, g);
    if ((k !== yours || rollOffered) && squadOk(c) && !refusedChoice(c) && allowed(c) && !choices.has(k)) {
      choices.set(k, c);
      if (e) early.set(k, e);
      classify(k, c);
    }
  };
  // what a choice is expected to gain before its own solve: the chip pre-solve's number, the phone's estimate of its
  // move (suggestionsOf, ownAltsOf), or its bake road's measured one (rankOf): the order its solve is asked and its
  // waiting row drawn in (owner, 2026-10-12)
  const est = new Map();
  const guess = (c, v) => {
    if (Number.isFinite(v)) {
      const k = forkKey(c, g);
      est.set(k, Math.max(est.get(k) ?? -Infinity, v));
    }
  };
  const known = new Map(),
    seen = new Set(); // forkKey → the road plans of that choice, measured
  const rankOf = (k) =>
    Math.max(est.get(k) ?? -Infinity, ...(known.get(k) ?? []).map((p) => p.cmp?.delta ?? -Infinity));
  // under the hold a road's GW-g transfers on top of yours meet the suggestions' bars (owner, 2026-10-18): more than
  // 0.05 over your plan, the week alone measured as its + takes it, and more than made next week (earlyOf). Not once
  // the week's free transfers are used (extraWeek), in your chip week, for a chip's choice, nor for one that changes a
  // transfer of yours. One that doesn't pass is offered after the single moves that do (`late`)
  const extra = extraWeek(P, g),
    measureBy = takenBy(ctx, P);
  const sameMove = (a, b) => a.out === b.out && a.in === b.in;
  const earlyAt = (c) => {
    if (
      followed ||
      extra ||
      chipMine ||
      Object.keys(c.chips).length ||
      !now.every((y) => c.moves.some((m) => sameMove(m, y)))
    )
      return null;
    const ms = c.moves.filter((m) => !now.some((y) => sameMove(m, y)));
    if (!ms.length) return null;
    let d = d0,
      ev = null;
    for (const m of ms) {
      const r = addYours(ctx, P, g, m.out, m.in, d, measureBy);
      if (r.problem) return null; // the week alone can't make it: its row says so ('nofit')
      ({ draft: d, ev } = r);
    }
    return earlyOf(ctx, P, g, ms, ev, before, d0, measureBy);
  };
  const late = []; // [{c, e}]: the choices offered after those that pass the bars
  // a week your plan leaves short of money (owedAt): Forkcast's way to pay it back (owedRoad), offered at once like the
  // model's own (owner, 2026-10-28); else the solver's moves refusal by refusal (refusalRoads: the week's best, then
  // the next best once it is refused, Show another's, two refusals ahead (owner, 2026-11-05, "is this move and the next
  // one or two presolved"); the best alone for a week prepared ahead), each offered at once (owner, 2026-11-02)
  const owed = owedAt(P, w) ? owedRoad(ctx, P, g, { peek, prep }) : null;
  // (read here; asked after the roll's and the rows' own solves, below: rolling's count first)
  // (none ahead with Settings → Solve ahead off: Show another asks the next when tapped)
  const depth = prep || !ctx.presolveOn?.() ? 0 : 2,
    tree = owed || followed ? [] : refusalRoads(ctx, P, g, { peek: true, depth });
  // (the root as read here, what `roots` is built from: one answered later in this call (an ask below kept it at once)
  // is the next draw's, never a settled list with no solver row: Reset all weeks drew GW11's Save card a frame before
  // its move; j-card-reset, 2026-11-11)
  const rootIn = !!tree[0] && forkRead(tree[0].key) != null;
  // (the best transfers of a week rolling is best in, refusalRoads': Show a transfer's)
  // (Show a transfer's row: the chain's first alone, the solver's pick under the refusals made, the card; the next is
  // only solved ahead (refusalRoads). Two rows, the card lit the better-numbered: a pick for the week alone counted over
  // the window can number the next one higher, the card skipped the solver's pick and Show another refused another than
  // the one solved ahead (qa-tk113 flashes); owner, 2026-11-09, "fix so it shows suggestions exactly suggested by solver")
  const chain = tree.filter((n) => n.forced).slice(0, 1);
  const solverRoads = new Set(
    [owed?.road, ...tree.filter((n) => !n.forced || chain.includes(n)).map((n) => n.road)].filter(Boolean),
  );
  const forcedRoads = new Set(chain.map((n) => n.road)),
    forced = new Set();
  // (your GW-g transfers' own plan, the reference `yours` counts against, where a solver road makes no move beside
  // them: that road, never a fork of its own; owner, 2026-11-02, at most 6 solves after an action)
  const selfRoads = new Map();
  // (the solver's own week, refusalRoads' root or owedRoad: `roots`; its moves split, each asked as its own move,
  // `parts`: owner, 2026-11-02, "why Rice, Evanilson transfers combined and not independent")
  const roots = new Set(),
    parts = new Set();
  // (the solver's own roads first: a choice it and the model's plan both make is counted from its solve, as what it
  // counts against (the roll, a keep) is: one kind of solve on both sides; 2026-11-02, the model's road against the
  // keep's read Murillo → Hill −0.03 where the solver's own read it best)
  // (a transfer you refused is no choice here, the first plan's own move included: it was listed under your rule)
  for (const r of [...solverRoads, ...(P.base ? [P.base] : [])]) {
    const x = planOfRoad(ctx, P, r, g, d0);
    if (!x || refusedChoice(x.choice)) continue;
    // (…never in place of the roll's own solve already in: a refusal ahead that rolls the week landed after the card was
    // drawn on that solve, became the reference, and every number moved (GW12 "0.0 / 0.0" then "-0.5 / +0.1", the same
    // roll solved twice 0.08 apart); the first in stays; qa-zero trace, 2026-11-08)
    const rollIn =
      !x.choice.moves.length &&
      !Object.keys(x.choice.chips ?? {}).length &&
      forkRead(valuesKey(P, forkValues(ctx, P, g, x.choice))) != null;
    if (solverRoads.has(r) && forkKey(x.choice, g) === yours && !selfRoads.has(yours) && x.plan && !rollIn) {
      // (your plan itself where its later moves are yours too, else the plan it is, Forkcast's later moves counted)
      const own = !chipMine && movesSig(x.plan.moves) === mineFrom && !Object.keys(x.plan.chips).length,
        m = own ? null : measurePlan(ctx, P, g, x.plan, asIs, false);
      if (own || m) selfRoads.set(yours, { road: r, m });
    }
    if (r === tree[0]?.road || tree.some((n) => n.single && n.road === r) || r === owed?.road)
      roots.add(forkKey(x.choice, g));
    if (forcedRoads.has(r)) forced.add(forkKey(x.choice, g));
    if (!choices.has(forkKey(x.choice, g))) {
      const e = earlyAt(x.choice);
      if (e && !solverRoads.has(r)) late.push({ c: x.choice, e });
      else add(x.choice, e);
    }
    const s = x.plan && `${movesSig(x.plan.moves)}|${JSON.stringify(x.plan.chips)}`;
    if (!s || seen.has(s)) continue;
    seen.add(s);
    const m = measured(x.plan);
    const k = forkKey(x.choice, g);
    // (a solver road of your plan's, refusalRoads' or owedRoad's, solved on your plan as it stands: its GW-g choice
    // exactly, in any week; never solved again as a fork)
    if (m && !heldOf(x.choice))
      known.set(k, [
        ...(known.get(k) ?? []),
        { ...m, road: r, model: r === P.base, exact: exactRoads.has(r) || solverRoads.has(r) },
      ]);
  }
  // a Wildcard and a Free Hit this week when you have them (never crowded out), none planned in their half; add keeps
  // it only in its best week (squadOk)
  for (const chip of chipsAvail(P, g).filter((c) => SQUAD_CHIPS.has(c))) {
    if (plannedAt(P, chip, g) == null) {
      const c = { moves: [], chips: { [g]: chip } };
      add(c);
      guess(c, (keptBest(P, chipSrc, chip, g) ?? chipBest[chip])?.delta);
    }
  }
  // your transfers' other buys (best two each), then the best single moves on top of yours (transfer choices asked at
  // most FORK_MAX; a pair's move the week can't make alone, `needs`, is asked nothing), then a roll
  const pairOf = new Map();
  const placed = new Set(); // forkKey: a place's other buys asked beside FORK_MAX (placesAsked)
  const plain = () =>
    [...choices].filter(([k, c]) => c.moves.length && !Object.keys(c.chips).length && !split.has(k) && !placed.has(k))
      .length;
  const room = () => plain() < FORK_MAX - 1;
  // sale m's other buys (ownAltsOf: the best two while the week's choices have room), each the choice `choiceOf(buy)`;
  // `alts` and no `cap` for a place you opened (placesAsked: its buys beside FORK_MAX)
  const otherBuys = (m, choiceOf, alts = room() ? ownAltsOf(ctx, P, w, m).slice(0, 2) : [], cap = true) => {
    for (const a of alts) {
      if (cap && !room()) break;
      const c = choiceOf(a.in),
        k = forkKey(c, g);
      if (!choices.has(k)) add(c, earlyAt(c));
      // (a place you opened: each buy it deals is its own, one the week listed too: asked, never held back as the
      // week's own suggestion)
      if (!cap && choices.has(k)) placed.add(k);
      guess(c, a.cmp?.delta);
    }
  };
  // your GW-g transfer m with another buy
  const swapIn = (m, inn) => ({ moves: now.map((x) => (x === m ? { ...x, in: inn } : x)), chips: {} });
  // (none in your chip week: suggestionsOf's moves are on its squad, which goes with the chip); a move you took off
  // this session after them, whatever their count, its solve asked after theirs (no estimate: rankOf); yours, never
  // crowded out
  const single = (x) => {
    const c = singleOf(x);
    add(c, x.early);
    if (!x.removed) guess(c, x.cmp?.delta);
  };
  const offered = singles.filter((y) => !y.removed && !y.early);
  const singleRoad = tree[1]?.single ? tree[1].road : null;
  const singleWeek = singleRoad?.weeks.find((w) => Number(w.gw) === g);
  const singleRolled = !!singleWeek && (singleWeek.in?.length ?? 0) <= now.length;
  const offerGroups = (c) => {
    const key = forkKey(c, g);
    for (const gr of groups.get(key) ?? []) {
      const choice = groupOf(gr),
        k = forkKey(choice, g);
      if (k === key) continue;
      if (!roots.has(key) && !forced.has(key) && !room()) continue;
      add(choice, earlyAt(choice));
      // A split move can still be compared, but don't recommend it alone if the one-buy solve rolled.
      if (!singleRolled || unmade(choice).length !== 1) {
        if (roots.has(key) || forced.has(key)) parts.add(k);
        if (forced.has(key)) forced.add(k);
      }
      pairOf.set(k, key);
    }
  };
  for (const c of [...choices.values()]) offerGroups(c);
  for (const m of now) otherBuys(m, (inn) => swapIn(m, inn));
  // while the week has a free transfer, the best two suggestions (asked first: litOf lights the best single), then each
  // one's sale with its other buys, as your transfer's are once taken (owner, 2026-10-21), then the rest that pass the
  // bars
  const leads = extra ? [] : offered.slice(0, 2);
  for (const x of leads) if (room()) single(x);
  const leadK = leads[0] ? forkKey(singleOf(leads[0]), g) : null;
  for (const x of leads) otherBuys(x, (inn) => singleOf(x, inn));
  for (const x of offered) {
    if (!room()) break;
    single(x);
  }
  // then those the bars keep from being the week's suggestion, a road's and a single move's, best first by estimate (a
  // pair's moves alone after it)
  late.push(
    ...singles
      .filter((y) => !y.removed && y.early)
      .map((x) => {
        const c = singleOf(x);
        if (!choices.has(forkKey(c, g))) guess(c, x.cmp?.delta);
        return { c, e: x.early };
      }),
  );
  for (const { c, e } of late.sort((a, b) => rankOf(forkKey(b.c, g)) - rankOf(forkKey(a.c, g)))) {
    if (!room()) break;
    add(c, e);
    offerGroups(c);
  }
  for (const x of singles.filter((y) => y.removed)) single(x);
  // each place you opened (askPlace), its card's other buys beside the week's FORK_MAX, PLACE_ALTS of them, worse ones
  // too: your transfer's with that buy in its place, else his best single move's (suggestionsOf) with another buy, the
  // asked sale of a player no suggestion sells (his ×) first; none where no buy fits (a Keep of him, his money). Theirs alone: its place's cards and the Week sheet's rows, never a plate, the
  // corner or the week's best, so opening a place moves nothing else on the pitch (owner, 2026-10-29)
  const listed = new Set(choices.keys());
  for (const a of placesAsked(P, g)) {
    const m = now.find((y) => Number(y.in) === a),
      x = m ? null : sales.find((y) => Number(y.out) === a && !y.removed);
    if (m) otherBuys(m, (inn) => swapIn(m, inn), ownAltsOf(ctx, P, w, m, true).slice(0, PLACE_ALTS), false);
    else if (x)
      otherBuys(
        x,
        (inn) => singleOf(x, inn),
        [...(x.asked ? [x] : []), ...ownAltsOf(ctx, P, w, x, true).slice(0, PLACE_ALTS)],
        false,
      );
  }
  // (what those places added, and nothing listed after them: the roll below is the week's own)
  const placeOnly = new Set([...choices.keys()].filter((k) => !listed.has(k)));
  // a roll: your GW-g transfers (or your chip) taken back; never where it would be your plan itself (add)
  const roll = { moves: [], chips: {} };
  add(roll);
  // under the hold every row counts against rolling, Forkcast's best moves after it on both sides (owner, 2026-10-19):
  // the roll's plan (the reference) and your own GW-g transfers' (what every other row takes back: vsMine, rollOf),
  // each solved first, a row or not
  const rollK = forkKey(roll, g);
  // in your Wildcard or Free Hit week your chip's plan too, solved as its row was (owner, 2026-10-22): the week line's
  // number is the pitch token's, your chip against the week's roll plan (chipWeekGain)
  const chipOwn = chipMine ? { moves: [], chips: { [g]: chipMine } } : null;
  /** @typedef {import('./choice-dispatch.js').WeekChoice} WeekChoice */
  /** @type {Map<string, WeekChoice>} */
  const refs = new Map();
  if (!followed) {
    refs.set(rollK, roll);
    if (now.length && !chipMine) refs.set(yours, { moves: now, chips: {} });
    if (chipOwn) refs.set(yours, chipOwn);
  }
  // a row that sells a player a transfer of yours bought before g counts against rolling with him free from g too, as
  // its + leaves your rules (chainOf: that transfer's hold ending at g − 1). `ends`: the sales whose holds that roll
  // ends
  const endsOf = (c) => (SQUAD_CHIPS.has(c.chips?.[g]) ? [] : c.moves.filter((m) => m.gw === g));
  const refKeyOf = (c) => {
    if (heldOf(c)) return `${rollK}|held`;
    const ids = [...chainOf(P, g, endsOf(c)).chain.keys()].sort();
    return ids.length ? `${rollK}|${ids.join(',')}` : rollK;
  };
  // (only for a choice that can be made: none is asked for a row that is never listed)
  if (!followed)
    for (const c of [...[...choices].filter(([k]) => !split.has(k)).map(([, c]) => c), ...(chipOwn ? [chipOwn] : [])]) {
      const k = refKeyOf(c);
      if (!refs.has(k) && fitsAt(ctx, P, g, c, d0))
        refs.set(k, heldOf(c) ? { ...roll, held: true } : { ...roll, ends: endsOf(c) });
    }
  // a Wildcard you could play here that the week lists no row of (Chips…: chipOf) counts against the held roll as its
  // row would (owner, 2026-10-22): asked after the week's choices, never a row (no solve where you roll the week)
  const heldK = `${rollK}|held`,
    wcRow = { moves: [], chips: { [g]: 'wc' } };
  // (none with chips off, calls.js CHIPS_OFF: no Wildcard row or Chips… to count, a solve no one reads; after a take it
  // greyed the week 0.4-0.7 s, solve-budget 2026-11-11)
  /** @type {[string, WeekChoice][]} */
  const apart =
    wildcardRollAvailable(P, g) && !refs.has(heldK) && chipMine !== 'wc' && fitsAt(ctx, P, g, wcRow, d0)
      ? [[heldK, { ...roll, held: true }]]
      : [];
  // owner, 2026-10-26 (fhland): under the hold a Wildcard or Free Hit row's squad is the plan Chips…'s tap lands, your
  // rules' preparation of it (prepItems: chipEdit's values, memory.offer), asked as the row's own `land` solve where
  // Chips… hasn't prepared it yet, never a solve of its own that picks another squad. Not in a week with your
  // transfers: the row's + takes them back and the preparation keeps them (planTake's `gone`), so its + lands neither
  const landOf = (c) => {
    const chip = c.chips?.[g];
    if (followed || now.length || c.moves.length || !SQUAD_CHIPS.has(chip)) return null;
    const it = prepItems(ctx, P).find((x) => x.chip === chip && x.gw === g);
    if (it) return it;
    const e = chipEdit(P, g, chip),
      values = valuesFor(ctx, e.pins, e.drop);
    return { chip, gw: g, values, key: valuesKey(P, values) };
  };
  // …and a Free Hit the week lists no row of, or one whose row is its preparation (landOf), its own solve (`fhLater`:
  // Forkcast's later moves after it, which Chips…, its toast and its row count it on, as the week line does once
  // played: chipApart, `ours`)
  const fhK = forkKey({ moves: [], chips: { [g]: 'fh' } }, g),
    fhRow = { moves: [], chips: { [g]: 'fh' } },
    fhLater = `${fhK}|later`;
  // (a Free Hit's later weeks solved only once Chips… was opened on g: chipsAsked)
  if (
    !followed &&
    !chipMine &&
    (!choices.has(fhK) || landOf(choices.get(fhK))) &&
    chipsAvail(P, g).includes('fh') &&
    plannedAt(P, 'fh', g) == null &&
    chipsAsked(ctx).includes(g) &&
    fitsAt(ctx, P, g, fhRow, d0)
  )
    apart.push([fhLater, fhRow]);
  return {
    apart,
    chain,
    chipOwn,
    choices,
    depth,
    early,
    fhK,
    fhLater,
    followed,
    forced,
    heldK,
    heldOf,
    known,
    landOf,
    leadK,
    measured,
    mineFrom,
    now,
    owed,
    pairOf,
    parts,
    placed,
    placeOnly,
    rankOf,
    refKeyOf,
    refs,
    rollK,
    rollOffered,
    room,
    rootIn,
    roots,
    sameMove,
    selfRoads,
    split,
    tree,
    yours,
  };
}
