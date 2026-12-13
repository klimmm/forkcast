// Turn the week’s solved choices into rows and comparison baselines.

import { compareDecision, flatMoves, ownCount, removedAt } from '../core.js';
import { planTakeDraft, showingAt } from '../presolve.js';
import { clearGain } from '../pieces.js';
import { asTaken, measurePlan } from './forks.js';
import { byGain } from './lit.js';
import { forkKey } from './choice-fit.js';

export function choiceRows(
  ctx,
  {
    P,
    g,
    asks,
    choices,
    solved,
    rollOffered,
    followed,
    before,
    rollK,
    yours,
    refs,
    chipMine,
    refKeyOf,
    now,
    heldOf,
    sameMove,
    roots,
    parts,
    placeOnly,
    early,
    placed,
    forced,
    chipOwn,
    chipOn,
    d0,
  },
) {
  // (the Roll row of a week you roll stays where rolling, Forkcast's later moves after it, is your plan itself: no move
  // after it)
  const out = asks
    .filter((a) => choices.has(a.k))
    .map((a) => solved.get(a.k))
    .filter((x) => x && (!x.self || rollOffered));
  // your team as it is (the hold): what a row's + gives is GW g's choice alone on your plan as it stands
  // (planTakeDraft: `taken`), measured as your plan is (measurePlan: `alone`, the total's change; `ev`, the weeks it
  // draws), its best known plan with Forkcast's later moves kept as `full` / `fullEv`. One the week alone can't make
  // fails
  const alone = (x) => {
    if (followed || x.state !== 'ready') return x;
    const draft = planTakeDraft(
      ctx,
      P,
      g,
      x.draft,
      flatMoves(x.draft).filter((m) => m.gw === g),
    );
    const m = measurePlan(ctx, P, g, { ...x, draft }, before);
    return m
      ? { ...x, taken: draft, ev: m.ev, alone: m.cmp, full: x.cmp, fullEv: x.ev }
      : { state: 'failed', choice: x.choice, why: 'nofit' };
  };
  // a row's number (`cmp`) is its plan against the roll's, Forkcast's later moves on both sides; the roll's own row
  // (`refRow`) is the reference: no number, its + solid only when its own plan beats the best other row's past the
  // noise (`vsBest`, that row `best`). While the roll's plan solves the rows wait for it; with none (failed, or rolling
  // can't be made: fitsAt) each is what its + gives (`alone`). In a week with your transfer, Wildcard or Free Hit each
  // row is also set against your own choice (`vsMine`: its + solid only when it beats that too). The Roll row of a week
  // you roll (`rolls`: rollOffered) locks the week as a roll (addPlan)
  const ref = followed ? null : (solved.get(rollK) ?? null);
  const ours = solved.get(yours)?.state === 'ready' ? solved.get(yours) : null;
  const yoursToo = ours && yours !== rollK ? ours : null;
  // a row's own roll (refKeyOf), the plain one where its own failed
  const refOf = (c) => {
    const r = solved.get(refKeyOf(c));
    return r && r.state !== 'failed' ? r : ref;
  };
  const own = refs.has(yours) && yours !== rollK && !chipMine ? solved.get(yours) : null; // your own transfers' plan (a week of yours)
  // the road a row is counted against (ownCount: the solver's own count over GW g's window; owner, 2026-10-28): its
  // own, else, where it is your plan, its own solve's (`counts`), else your plan's road where it is of these data
  const mineRoad = P.comparable ? P.road : null;
  const countRoad = (x) => x?.road ?? (x?.self ? (x.counts ?? mineRoad) : null);
  // (your plan's: your choice's own solve this week, else your plan's road)
  const yourRoad = ours ? countRoad(ours) : mineRoad;
  const vsRef = (x) => {
    if (followed || x.state !== 'ready') return x;
    const r = refOf(x.choice);
    if (r?.state === 'solving') return { state: 'solving', choice: x.choice, wait: r.wait };
    // (a row of a week with your transfers waits for their plan too: its colour sets it against them)
    if (r?.state !== 'ready') return { ...x, cmp: x.alone };
    if (own?.state === 'solving' && !heldOf(x.choice)) return { state: 'solving', choice: x.choice, wait: own.wait };
    // (vsMine by what its + gives, the week alone against your plan, where both keep your later weeks: in a chip week,
    // a Wildcard row, or when your transfers' plan failed) (the solver's own count over GW g's window where both sides
    // are solved roads carrying it: ownCount; your plan's own road where set against your plan)
    const vsMine =
      chipMine || (now.length && (heldOf(x.choice) || !yoursToo))
        ? ownCount(ctx, x.alone, x.road, yourRoad, g)
        : yoursToo
          ? ownCount(ctx, compareDecision(ctx, P, g, x.fullEv, yoursToo.ev), x.road, countRoad(yoursToo), g)
          : null;
    // decision K (owner, 2026-10-25: compare the points to the transfer made, not to rolling): in a week of yours the
    // number shown (order, plates, cards, rows, toast) is `vsMine`, what the choice changes on your plan as it stands
    // (in place of your transfer −0.2 there, a 2nd transfer what it adds); a week with none of yours, your plan the
    // roll. There the rows count against your plan, not the roll: the roll that takes yours back is a choice as any,
    // its number yours turned round (`refRow` only with none of yours)
    return {
      ...x,
      cmp: vsMine ?? ownCount(ctx, compareDecision(ctx, P, g, x.fullEv, r.ev), x.road, countRoad(r), g),
      refEv: r.ev,
      refRoad: countRoad(r),
      vsRoll: true,
      refRow: !vsMine && forkKey(x.choice, g) === rollK,
      ...(vsMine ? { vsMine } : {}),
    };
  };
  const rolls = (x) => rollOffered && !x.choice.moves.length && !Object.keys(x.choice.chips).length;
  // a choice whose + makes again only what you took off GW g this session (every move of it your plan doesn't make
  // there sells a player one of your removed moves sold and buys one of the removed buys: sales and buys pair by
  // position), whichever road or move offers it, is yours: `removed`. One touching anyone else beside it is another
  // plan, offered as it comes (owner, 2026-10-22)
  const gone = [...removedAt(P, g)].map((k) => k.split('>'));
  const goneOut = new Set(gone.map(([o]) => o)),
    goneIn = new Set(gone.map(([, i]) => i));
  const yoursAgain = (x) => {
    const adds = x.choice.moves.filter((m) => m.gw === g && !now.some((y) => sameMove(y, m)));
    return adds.length > 0 && adds.every((m) => goneOut.has(String(m.out)) && goneIn.has(String(m.in)));
  };
  // (`solver`: the solver's own move for the week under your rules, refusalRoads' root or owedRoad, or a move of it
  // offered alone (`parts`): what lights, plPays)
  const each = out
    .map(alone)
    .map(vsRef)
    .map((x) => (roots.has(forkKey(x.choice, g)) || parts.has(forkKey(x.choice, g)) ? { ...x, solver: true } : x))
    .map((x) => (rolls(x) ? { ...x, rolls: true } : x))
    .map((x) => (placeOnly.has(forkKey(x.choice, g)) ? { ...x, placeOnly: true } : x))
    .map((x) => (yoursAgain(x) ? { ...x, removed: true } : x))
    // (a row numbered by the solver's own count that beats the roll is no early one: its window counts making it next
    // week instead, so a count past the 0.05 bar says now; owner, 2026-10-28)
    .map((x) =>
      early.has(forkKey(x.choice, g)) && !(x.cmp?.count && x.cmp.delta > 0.05)
        ? { ...x, early: early.get(forkKey(x.choice, g)) }
        : x,
    )
    .map((x) => (placed.has(forkKey(x.choice, g)) ? { ...x, placed: true } : x))
    // (a forced one a row only once Show a transfer asks: the week rolls)
    .filter((x) => !forced.has(forkKey(x.choice, g)) || showingAt(P, g))
    .map((x) => (forced.has(forkKey(x.choice, g)) ? { ...x, forced: true } : x));
  const all = each.filter((x) => x.state !== 'idle');
  const done = all.filter((x) => x.state === 'ready');
  // the Roll row against the hardest of: the best transfer row's plan (Forkcast's later moves on both sides) and the
  // best Wildcard row's (your later weeks kept on both: its held roll) → {vsBest, best, bestFrom (the Roll side's
  // plan)}; never one the 2026-10-18 bars keep from being the week's suggestion (`early`); by the solver's count where
  // it carries one (ownCount)
  const gainOf = (x) => (x.cmp?.count ? x.cmp.delta : x.full.delta);
  const top =
    done
      .filter((x) => !x.refRow && !x.early && x.vsRoll && !heldOf(x.choice))
      .sort((a, b) => gainOf(b) - gainOf(a))[0] ?? null;
  const topHeld = done.filter((x) => x.vsRoll && heldOf(x.choice)).sort(byGain)[0] ?? null;
  // (one it doesn't clear first, else the narrowest by the gap its label reads: compare's `ref`)
  const against = (x) => {
    const cs = [
      top && {
        vsBest: ownCount(ctx, compareDecision(ctx, P, g, x.fullEv, top.fullEv), countRoad(x), top.road, g),
        best: top,
        bestFrom: x.fullEv,
      },
      topHeld && {
        vsBest: ownCount(
          ctx,
          compareDecision(ctx, P, g, topHeld.refEv, topHeld.fullEv),
          topHeld.refRoad,
          topHeld.road,
          g,
        ),
        best: topHeld,
        bestFrom: topHeld.refEv,
      },
    ].filter(Boolean);
    return (
      cs.find((c) => !clearGain(c.vsBest)) ??
      cs.sort((a, b) => (a.vsBest.ref ?? a.vsBest.delta) - (b.vsBest.ref ?? b.vsBest.delta))[0] ??
      {}
    );
  };
  const ranked = [
    ...done.map((x) => (x.refRow ? { ...x, ...against(x) } : x)).sort(byGain),
    ...all.filter((x) => x.state === 'failed'),
    ...all.filter((x) => x.state === 'solving'),
  ];
  // (a move you removed in its rank, "removed by you" its words alone)
  /** @type {typeof ranked & {mineRef?: ReturnType<typeof solved.get>, mine?: ReturnType<typeof solved.get>,
   * forcedOut?: boolean, forcedFlying?: boolean, owedOut?: boolean, pending?: boolean,
   * refWait?: boolean, sig?: string, full?: boolean}} */
  const list = ranked;
  // the two plans your week's transfer row sets side by side (rollOf): the roll's and your own choice's, each with
  // Forkcast's later moves; `pending` while either solves (the row says so, never the week alone)
  if (ref?.state === 'ready') Object.assign(list, { ref, mine: ours });
  // (the roads weekRollOf counts these two by, as the rows are: ownCount)
  Object.assign(list, { mineRoad: yourRoad, countRoad });
  // …in your Wildcard or Free Hit week your chip's plan against its own roll (refOf: a Wildcard's keeps your later
  // weeks, `held`), as the pitch's token set that chip's (weekRollOf's `mineRef`). Its week is your plan's own, the
  // squad its tap landed, as Chips… and its toast counted it (the chip's own solve picks its squad afresh). A Free
  // Hit's week on that solve's later weeks, a Wildcard's your plan as it is (its later weeks yours, as its held roll's)
  const mineRef = chipOwn ? refOf(chipOwn) : ref;
  if (chipOwn && mineRef?.state === 'ready') list.mineRef = mineRef;
  // (a Free Hit's later weeks the roll's where its own solve failed, as chipApart's)
  const onto = chipMine === 'fh' ? (ours ?? (solved.get(yours)?.state === 'failed' ? mineRef : null)) : mineRef;
  // (your plan as it is: never dropped for a problem of its own, measurePlan's problemOf)
  if (chipOwn && onto?.state === 'ready') {
    const p = chipOn(chipMine, onto, { draft: d0 });
    list.mine = { ...p, ev: asTaken(ctx, P, p.draft, g, {}, false) };
  }
  return { list, each, ref, mineRef, own, yoursToo, countRoad, yourRoad, alone };
}
