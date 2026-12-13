import { attach } from '../memory.js';
import { draftOf, leftBehind, memOf, plan, sameMove, sameView, valuesKey, weekOf } from './core.js';
import {
  FORK_FLIGHTS,
  answeredBy,
  forkAgain,
  forkFlights,
  forkKept,
  forkPump,
  forkRead,
  forkValues,
  planOfRoad,
  noteAnswered,
} from './plans/forks.js';
import { fitsAt } from './plans/choice-fit.js';
import { transferGroups } from './plans/groups.js';
import { SQUAD_CHIPS } from './plans/suggest.js';
import { singleTransferValues } from './refusal-roads.js';
import { AHEAD, PAIR, pairChanged, preparedFork } from './presolve-state.js';

// and at most PRESOLVE_RATE distinct solves a minute on a page, the week's at most its share, so an open sheet's taps
// (the likelier) always have room
const PRESOLVE_RATE = { all: 30, week: 16 },
  PRESOLVE_WINDOW_MS = 60000;

/** Exact choices from the post-tap root that can be compared on the current draft. */
function sheetComparisons(ctx, P, g, accepted, root) {
  if (weekOf(P, g)?.moves.length) return [];
  const draft = draftOf(ctx);
  const own = planOfRoad(ctx, P, accepted, g, draft)?.choice;
  const next = planOfRoad(ctx, P, root, g, draft)?.choice;
  if (
    own?.moves.length !== 1 ||
    !next ||
    Object.keys(next.chips).length ||
    !next.moves.some((m) => sameMove(m, own.moves[0]))
  )
    return [];
  const added = next.moves.filter((m) => !sameMove(m, own.moves[0]));
  const choice = (group) => ({ moves: [...own.moves, ...group], chips: {} });
  return transferGroups(added, (group) => fitsAt(ctx, P, g, choice(group), draft))
    .filter((group) => group.length < added.length)
    .map((group) => forkValues(ctx, P, g, choice(group)));
}

/** Prepare the next individual offer and its exact comparisons after a take. */
function prepareFollowups(ctx, P, mem, source, sheet) {
  for (const take of source.made) {
    if (!take.root) continue;
    const g = take.gw;
    const roadWeek = (road) => road?.weeks?.find((w) => Number(w.gw) === g);
    const accepted = mem.solvedRoad(take.values);
    const root = forkRead(take.root.key);
    const own = roadWeek(accepted);
    const suggested = roadWeek(root);
    if (!own || !suggested || SQUAD_CHIPS.has(own.chip)) continue;
    const buys = new Set((own.in ?? []).map(Number));
    if ((suggested.in ?? []).filter((id) => !buys.has(Number(id))).length < 2) continue;
    const add = (values, kind) => {
      const key = valuesKey(P, values);
      if (source.asks.some((ask) => ask.key === key) || forkRead(key) != null) return;
      source.asks.push({ ...take, key, values, kind, take: take.key, root: null, ref: null });
    };
    add(singleTransferValues(take.root.values, g, buys.size), 'root');
    if (sheet && buys.size === 1) for (const values of sheetComparisons(ctx, P, g, accepted, root)) add(values, 'ref');
  }
}

/** Ask the next solves of the sources, a sheet's first, each in order (forkPump: in a lane the view leaves free) →
 *  whether any is still to land. A source of another plan view asks nothing (presolve replaces it); the week's waits
 *  while another week is viewed. */
export function pumpAhead(ctx) {
  const P = plan(ctx),
    mem = memOf(ctx);
  if (P?.healing) {
    urgentRoots(ctx, P);
    return false;
  }
  if (!P || leftBehind(ctx, P)) return false;
  let left = false;
  // (PRESOLVE_RATE a minute: the window's asks, all and the week's, made once a pump and again only when a solve asked
  // here adds one; each ask's own filter and two Sets were the suites' hottest path)
  const now = Date.now();
  AHEAD.asked = AHEAD.asked.filter((x) => x.at > now - PRESOLVE_WINDOW_MS);
  // (a solve asked here only appends: the Sets take the new asks alone)
  let seen = 0;
  const all = new Set(),
    week = new Set();
  const counts = () => {
    for (; seen < AHEAD.asked.length; seen++) {
      const x = AHEAD.asked[seen];
      all.add(x.key);
      if (x.src === 'week') week.add(x.key);
    }
  };
  // (sheet first: while it is up its buttons are what a tap can reach)
  for (const src of ['sheet', 'week', 'next']) {
    const s = AHEAD.srcs.get(src);
    if (!s || !sameView(s.P, P)) continue;
    if (src !== 'sheet' && (!sameView(AHEAD.at?.P, P) || AHEAD.at.g !== s.gw)) continue;
    prepareFollowups(ctx, P, mem, s, src === 'sheet');
    for (const a of s.asks) {
      // (`landed`: its answer came on this page, for these values on this bundle (the key is the version's): never asked
      // again even where memory keeps it under the plan service's version, not the bundle's (a re-bake serving the
      // previous code's roads); else every landing pumped the same solve again at once, 19,000 times in a suite run.
      // `landed` keeps the version it came for: one for this bundle that memory no longer holds (its store reset or full)
      // is asked again, else the card waited on it for ever, "planning…" with nothing solving (owner, 2026-11-08, TORPEDO
      // Tavernier → Dewsbury-Hall)
      const held = mem.solved(a.values) || (preparedFork(a) && forkRead(a.key) != null);
      const lost = !held && AHEAD.landed.get(a.key) === (ctx.bundle?.version ?? null);
      if (AHEAD.failed.has(a.key) || held || (AHEAD.landed.has(a.key) && !lost)) continue;
      // (one a road in hand answers already, no solve: answeredBy)
      const sent = answeredBy(P, a.key, a.values);
      if (sent) {
        noteAnswered(ctx, P, { ...a, ahead: true }, sent);
        if (preparedFork(a)) forkKept(a.key, sent);
        if (a.kind !== 'root') mem.offer(sent, { values: a.values, version: P.b?.version });
        AHEAD.landed.set(a.key, P.b?.version ?? null);
        continue;
      }
      left = true;
      if (forkFlights().some(([, f]) => f.key === a.key)) continue;
      // (the rest waits for the window to move on, a re-draw then asks it; one asked again, an Undo back to its rules,
      // counts once)
      counts();
      const again = all.has(a.key);
      if (!again && (all.size >= PRESOLVE_RATE.all || (src === 'week' && week.size >= PRESOLVE_RATE.week))) {
        forkAgain(ctx, AHEAD.asked[0].at + PRESOLVE_WINDOW_MS - now);
        continue;
      }
      forkPump(ctx, P, a);
    }
  }
  return left;
}

/** A tap made on a take asked ahead (its heal waits on that solve: memory's pending.ahead): the plan after it, the take's
 *  root asked ahead too, is the card's next wait, so it goes first in the solver's queue now: asked as the card's own
 *  where not yet asked, raised where in flight (api.urgentSolve), never left at the presolve's lowest priority until the
 *  card asks it after the heal (card-audit 1110 cold check: "After the swap" asked at the tap solved 6.9 s at IDLE, the
 *  card waited on it; owner, 2026-11-11, "one wait no more than 5 seconds"). */
function urgentRoots(ctx, P) {
  const take = memOf(ctx)?.getPlan().pending?.ahead;
  if (!take) return;
  for (const [, s] of AHEAD.srcs) {
    for (const a of s.asks) {
      if (a.kind !== 'root' || a.take !== take || AHEAD.urgent.has(a.key) || forkRead(a.key) != null) continue;
      const f = forkFlights().find(([, x]) => x.key === a.key);
      // (raised by the plan service's key of it, once its ask is answered; till then the next draw tries again)
      if (f && !f[1].sk) continue;
      AHEAD.urgent.add(a.key);
      if (f) ctx.api.urgentSolve?.(f[1].sk).catch(() => {});
      else forkPump(ctx, P, { ...a, ahead: true, card: true, urgent: true });
    }
  }
}
/** Whether fork flight f is a solve asked ahead that a source of plan view P still asks for week g, or the one your
 *  rules' heal now waits on (letting it go would cancel the job under the heal) → plansOf's L5 and stopAhead keep it. */
export const aheadAsks = (f, P, g) => {
  if (!f.ahead) return false;
  if (aheadWaited(f)) return true;
  // (by key, not plan view object: a view drawn anew for the same rules asks the same solves; one for other rules
  // replaces the source before the next draw lets the flight go)
  const s = AHEAD.srcs.get(f.src);
  return (
    !!s &&
    s.P.entry === P.entry &&
    s.P.A === P.A &&
    (f.src === 'sheet' || s.gw === g) &&
    s.asks.some((a) => a.key === f.key)
  );
};
/** Fork flight f is the solve asked ahead your rules' heal waits on (memory's pending heal of those values). */
export const aheadWaited = (f) => !!f.ahead && !!AHEAD.ctx && memOf(AHEAD.ctx)?.getPlan().pending?.ahead === f.key;

/** The solves asked ahead of source `src` (every source: null) let go, its taps forgotten. */
export function stopAhead(src = null) {
  for (const k of src ? [src] : [...AHEAD.srcs.keys()]) AHEAD.srcs.delete(k);
  let gone = 0;
  for (const [lane, f] of forkFlights()) {
    if (!f.ahead || (src && f.src !== src) || aheadWaited(f)) continue;
    f.cancel?.();
    if (lane) FORK_FLIGHTS.delete(lane);
    else PAIR.flight = null;
    gone++;
  }
  // (lanes freed: the choices re-draw, so the next week's preparation a sheet's tap took a lane from asks again)
  if (gone && AHEAD.ctx && attach()?.ctx === AHEAD.ctx) forkAgain(AHEAD.ctx, 0);
}

/** The page hidden: every solve asked ahead let go; shown again, the choices re-drawn, which asks them again. */
export function watchPage(ctx) {
  AHEAD.ctx = ctx;
  if (AHEAD.watching || typeof document === 'undefined' || !document.addEventListener) return;
  AHEAD.watching = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopAhead();
    else if (AHEAD.ctx && attach()?.ctx === AHEAD.ctx) pairChanged(AHEAD.ctx);
  });
}
