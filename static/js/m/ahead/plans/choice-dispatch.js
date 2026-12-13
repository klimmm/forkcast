// Build and dispatch Ahead choice solve requests in their established order.

import { compareDecision, sameView, valuesKey } from '../core.js';
import { AHEAD, PAIR, aheadAsks, rootStill } from '../presolve.js';
import { PREPS, prepKeep } from '../pieces.js';
import { PLANS, movesSig } from './suggest.js';
import { byGain, fitsAt, forkKey } from './lit.js';
import {
  FORK_FLIGHTS,
  FORK_REFS,
  forkAsk,
  forkFlights,
  forkKept,
  forkRead,
  forkValues,
  noteAnswered,
  planOfRoad,
} from './forks.js';

/** @typedef {{moves: {gw: number, out: number, in: number}[], chips: Record<number, string>,
 * held?: boolean, ends?: {gw: number, out: number, in: number}[]}} WeekChoice */

/** The weeks whose plain rows (a choice that is no solver road's, roll, ref, part or place's ask) are solved: their
 *  Week sheet open (rowsWanted). Elsewhere they wait unasked, so a ✕ or a Keep asks only what its next tap needs
 *  (owner, 2026-11-03: "fix: fires 10-16 background solves"; his 6-a-tap budget, 2026-11-02). */
const ROWS_WANT = new Set();
export function rowsWanted(g, on) {
  if (ROWS_WANT.has(g) === !!on) return;
  if (on) ROWS_WANT.add(g);
  else ROWS_WANT.delete(g);
  PAIR.rev++; // (plansOf's memo: drawn again with them)
}
export const rowsAreWanted = (g) => ROWS_WANT.has(g);

export function dispatchChoices(ctx, options, by) {
  const {
    P,
    g,
    peek,
    prep,
    d0,
    asIs,
    choices,
    refs,
    apart,
    split,
    now,
    chipMine,
    landOf,
    selfRoads,
    yours,
    rollK,
    tree,
    known,
    fhLater,
    fhK,
    parts,
    placeOnly,
    placed,
    early,
    pairOf,
    rankOf,
    owed,
    roots,
    lean,
    forced,
    leadK,
    chipOn,
    mineFrom,
    measured,
  } = options;
  // (a road solved for exactly this choice before one of other rules that makes it too, whatever the phone measures:
  // 2026-11-02, the roll's own road and a slide's, Murillo kept to GW11 and Hill from GW12, both GW10's roll; the
  // slide's measured more and the roll counted on it drew Murillo → Hill +2.8 until the keep's road came in, +1.9)
  const ready = (list, c) => {
    const ex = list.filter((p) => p.exact);
    return { ...(ex.length ? ex : list).sort(byGain)[0], state: 'ready', choice: c };
  };
  // a reference whose solve makes no move your plan doesn't is your plan itself (never a row: L1)
  // (`counts`: its own solve's road, where it was solved, for the solver's own count against it: countRoad)
  const self = (c, counts = null) => ({
    state: 'ready',
    choice: c,
    self: true,
    moves: [],
    chips: c.chips,
    draft: d0,
    ev: asIs,
    cmp: compareDecision(ctx, P, g, asIs, asIs),
    hits: {},
    road: null,
    model: false,
    ...(counts ? { counts } : {}),
  });
  // each choice's solve, unless a road solved it exactly; a fork in flight that this view no longer asks is let go (L5;
  // a choice that splits: none)
  /** @typedef {{k: string, c: WeekChoice, roads: object[], same?: boolean,
   * land?: {key: string, values: ReturnType<typeof forkValues>, chip: string}, counts?: {road, m}, root?: boolean,
   * ask?: {key: string, values: ReturnType<typeof forkValues>, gw: number, prep?: boolean, card?: boolean, need?: boolean, said?: string}}} ChoiceRequest */
  const asks = [...new Map([...choices, ...refs, ...apart])]
    .filter(([k]) => !split.has(k))
    .flatMap(
      /** @returns {ChoiceRequest[]} */ ([k, c]) => {
        if (c.held && !now.length && !chipMine) return [{ k, c, roads: [], same: true }]; // rolling, your later weeks as they are: your plan
        // (a pair's move the week can't make alone: its row, no solve)
        if (!fitsAt(ctx, P, g, c, d0)) return [];
        const land = choices.has(k) ? landOf(c) : null;
        if (land)
          return [
            { k, c, roads: [], land, ask: { key: land.key, values: land.values, gw: g, ...(prep ? { prep } : {}) } },
          ];
        if (selfRoads.has(k)) return [{ k, c, roads: [], counts: selfRoads.get(k) }];
        // (…its root not in yet: it waits for it, asked below, rather than a solve of its own beside it)
        if (k === yours && k !== rollK && refs.has(k) && tree[0] && !tree[0].road && !prep)
          return [{ k, c, roads: [], root: true }];
        const roads = known.get(k === fhLater ? fhK : k) ?? [];
        if (roads.some((p) => p.exact)) {
          // (the week's No transfer a solver road of your plan's makes exactly, the week's plan with no GW-g move: answered
          // with no ask, said in the solves panel as one forkPump answers is; owner, 2026-11-11, "why No transfer is not
          // among the answered")
          if (k === rollK && !prep) {
            const values = forkValues(ctx, P, g, c);
            noteAnswered(
              ctx,
              P,
              { key: valuesKey(P, values), values, gw: g, said: 'No transfer' },
              roads.find((p) => p.exact).road,
            );
          }
          return [{ k, c, roads }];
        }
        // (a week prepared ahead, prepNext: its best alone, refusalRoads' root. Owner, 2026-11-02: "no action in any week
        // can trigger more than 6 solves after it ... nothing is greyed out after any choice made")
        // (and what its rows count against, and the root's moves offered alone, so the week viewed next draws at once:
        // owner, 2026-11-02, "why gw 11 display not solved on background and grey out when clicked")
        if (prep && !refs.has(k) && !parts.has(k)) return [];
        const values = forkValues(ctx, P, g, c),
          key = valuesKey(P, values);
        // a transfer choice of the week's own, not the solver's (refusalRoads' roads answer theirs exactly: known), nor
        // what a choice counts against (refs), nor a place you opened: listed once solved (a road kept, or its solve in
        // flight), never asked, so an action asks only the solver's moves and nothing waits on the rest
        if (
          !refs.has(k) &&
          !parts.has(k) &&
          !placeOnly.has(k) &&
          !placed.has(k) &&
          c.moves.length &&
          !Object.keys(c.chips).length &&
          !forkRead(key) &&
          !forkFlights().some(([, f]) => f.key === key)
        )
          return [];
        // (a week prepared ahead: its roll and refs, what it needs to draw with nothing grey, `need`: never given up for
        // another week's refusal or tap ahead, forks.js; owner, 2026-11-03, "when move to gw 11 it grey out")
        return [
          {
            k,
            c,
            roads,
            ask: {
              key,
              values,
              gw: g,
              ...(parts.has(k) && !prep ? { card: true } : {}),
              said: k === rollK ? 'No transfer' : parts.has(k) ? 'Independent transfer choice' : 'A choice',
              ...(prep ? { prep, ...(refs.has(k) ? { need: true } : {}) } : k === rollK ? { card: true } : {}),
            },
          },
        ];
      },
    );
  // (stable: choices with no estimate keep their offered order; those the bars keep from being the week's suggestion go
  // after the rest, so a lit-able choice never waits behind one; a pair's move alone after the rest of its pair's kind)
  // (a part of a choice that splits is asked as a single move: its choice is asked nothing)
  const tier = (k) =>
    (early.has(k) || (early.has(pairOf.get(k)) && !split.has(pairOf.get(k))) ? 2 : 0) +
    (pairOf.has(k) && !split.has(pairOf.get(k)) ? 1 : 0);
  asks.sort((x, y) => tier(x.k) - tier(y.k) || rankOf(y.k) - rankOf(x.k));
  let letGo = false;
  // (the later weeks' flights of this plan view stay: their preparation, prepNext, or their own draw's; every later
  // week since owner, 2026-10-28)
  // (…and the week's refusals ahead, the band's ✕ and Keep (refusalRoads): the tree above is read without the band's
  // move, so its Keep could be missing from it and was let go and asked again at every draw; 2026-11-03, six asks)
  if (!peek && !prep) AHEAD.at = { P, g };
  // (…and, while the week's new root still solves, this week's Show another solved ahead: the tree reaches no node past
  // the root until it lands, so the next card's forced road, asked ahead, was let go at every tap and asked again from
  // nothing 0.2 s later, 6.6 s in; qa-tk102 cold, GW13 Show another 5)
  const rootOn = !!tree[0] && !tree[0].road;
  for (const [lane, f] of peek || prep ? [] : forkFlights()) {
    if (
      asks.some((a) => a.ask?.key === f.key) ||
      f.key === owed?.key ||
      f.root ||
      tree.some((n) => n.key === f.key) ||
      (rootOn && f.side && f.gw === g && !f.ahead) ||
      (sameView(f.P, P) && (f.gw > g || (f.side && f.gw === g)) && !f.ahead) ||
      aheadAsks(f, P, g)
    )
      continue;
    f.cancel?.();
    if (lane) FORK_FLIGHTS.delete(lane);
    else PAIR.flight = null;
    letGo = true;
  }
  // a week whose flight was let go draws "planning…" from no flight: every memo goes (this draw asks its own), so going
  // back to it asks again
  if (letGo) {
    by = { rev: ++PAIR.rev, gw: new Map() };
    PLANS.set(P, by);
  }
  /** @param {ChoiceRequest} request */
  const solveOf = ({ k, c, roads, ask, same, land, counts, root }) => {
    if (same) return self(c);
    if (counts)
      return counts.m
        ? ready([{ ...counts.m, road: counts.road, model: false, exact: true }], c)
        : self(c, counts.road);
    if (root) return { state: 'solving', choice: c, wait: 'flight' };
    if (!ask) return ready(roads, c);
    const key = ask.key;
    // (a row of its preparation: Chips…'s where it has prepared it, else asked here and kept as that preparation, so
    // Chips… and its tap find it: one solve)
    const kept = land ? PREPS.get(key) : null;
    const refAt = refs.has(k) ? `${P.entry}|${g}|${k}` : null,
      last = refAt && FORK_REFS.get(refAt);
    if (last && !forkRead(key) && last.version === P.b.version && rootStill(last.values, ask.values, last.road))
      forkKept(key, { ...last.road, key, values: ask.values });
    // (a plain row while its Week sheet is shut: not asked, not listed, ROWS_WANT; one solved before still shows)
    if (
      !peek &&
      !prep &&
      !kept &&
      c.moves.length &&
      !Object.keys(c.chips).length &&
      !refs.has(k) &&
      !parts.has(k) &&
      !placed.has(k) &&
      !roots.has(k) &&
      !ROWS_WANT.has(g) &&
      !forkRead(key) &&
      !forkFlights().some(([, f]) => f.key === key)
    )
      return { state: 'idle', choice: c };
    // (Solve ahead off: the card's own row alone, the week's best, and what it counts against (refs, roots); Show another
    // asks the next when tapped, ROWS_WANT the rest)
    if (
      lean &&
      !peek &&
      !kept &&
      !refs.has(k) &&
      !roots.has(k) &&
      !parts.has(k) &&
      !forced.has(k) &&
      !ROWS_WANT.has(g) &&
      k !== leadK &&
      !forkRead(key) &&
      !forkFlights().some(([, f]) => f.key === key)
    )
      return { state: 'idle', choice: c };
    const got = kept?.weeks ? kept : peek ? forkRead(key) : forkAsk(ctx, P, ask);
    if (land && !peek && got?.weeks && kept !== got) prepKeep(key, got);
    const row = rowOf(c, k, got, roads, land);
    // (a reference remembers the road its row is counted from, a solver road's where the row is that road's, so the
    // rootStill keep above copies that one under the next refusal: Show another and Previous count against the same
    // "saving" as the card before; qa-tk78 trace c, GW12 Raya → Trafford −0.43 then Gabriel → Virgil +0.04)
    const from = row?.road?.weeks ? row.road : row?.counts?.weeks ? row.counts : got?.weeks ? got : null;
    if (refAt && from && (got?.weeks || !FORK_REFS.has(refAt)))
      FORK_REFS.set(refAt, { version: P.b.version, values: ask.values, road: from });
    return row !== undefined
      ? row
      : {
          state: 'solving',
          choice: c,
          wait: forkFlights().some(([, f]) => f.key === key) ? 'flight' : P.healing ? 'heal' : 'queue',
        };
  };
  // (a row from its solve's answer `got` and the solver roads that answer it exactly; undefined while its solve is out)
  const rowOf = (c, k, got, roads, land) => {
    if (got && typeof got === 'object') {
      const x = planOfRoad(ctx, P, got, g, d0);
      let p = x?.plan && forkKey(x.plan, g) === forkKey(c, g) ? x.plan : null;
      // its solve made no move after the choice your plan doesn't: the choice is your plan, or a road's
      if (p && !chipMine && movesSig(p.moves) === mineFrom && !Object.keys(p.chips).length)
        return roads.length ? ready(roads, c) : refs.has(k) ? self(c, got) : null;
      // a Free Hit row of its preparation: its week on its own solve's later weeks, as chipApart counts it (the roll
      // plan's where that failed)
      if (p && land?.chip === 'fh') {
        const f = solveK(fhLater),
          r = f?.state === 'ready' ? f : solved.get(rollK);
        if (f?.state === 'solving' || r?.state === 'solving')
          return { state: 'solving', choice: c, wait: (f?.state === 'solving' ? f : r).wait };
        if (r?.state === 'ready') p = chipOn('fh', r, p);
      }
      const m = measured(p);
      if (m) return ready([...roads, { ...m, road: got, model: false }], c);
    }
    const why =
      got === 'infeasible'
        ? 'infeasible'
        : got !== 'error'
          ? 'nofit'
          : ctx.store.get('conn')?.state === 'offline' || !ctx.api?.solve
            ? 'offline'
            : 'error';
    if (got) return roads.length ? ready(roads, c) : { state: 'failed', choice: c, why };
    return undefined;
  };
  // the references asked first, each row still waiting in its own place (a Free Hit row of its preparation asks its
  // later weeks with it: solveK)
  const solved = new Map(),
    byK = new Map(asks.map((a) => [a.k, a]));
  const solveK = (k) => {
    if (!solved.has(k) && byK.has(k)) solved.set(k, solveOf(byK.get(k)));
    return solved.get(k);
  };
  for (const a of [...asks.filter((x) => refs.has(x.k)), ...asks.filter((x) => !refs.has(x.k))]) solveK(a.k);
  return { asks, solved, by };
}
