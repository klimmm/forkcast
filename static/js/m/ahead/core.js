// ahead.js: the plan view: context, Ahead's own state, the plan as drawn, phone estimates, pins and solves

import * as E from '../../plan/engine.js';
import { h, chipName } from '../../ui.js';
import { COPY, clockText, waitedText, horizonFeature, waitLines, stepShare } from '../calls.js';
import { attach, makePin, squadInto, composePins, findRoad, solveKept } from '../memory.js';
import { asksOf, changedOf } from './edits.js';
import { bump, pairedMoves, plan } from './plan-view.js';
import { squadWeek } from './pieces.js';
import { TAP_IN } from './screen.js';

export { clockText, waitedText, stepShare };

export const LONG_MS = 430; // long-press to lift a shirt
export const SWIPE_PX = 90; // a row swiped left past this rules its buy out
export const SWIPE_MS = 260; // the Why sheet's row travels left (vetoFromWhy: --dur), then the veto
export const GRIP_MS = 150; // a short hold: the C badge's drag (a move before it scrolls)
export const TC_MS = 600; // the C held still this long: the Triple Captain (a move before it drags the armband)
export const EDGE_PX = 16; // §5.5: a swipe or scrub starts ≥ 16 pt from the screen edges (the iOS back-swipe: atEdge)
export const SPENT_PX = 24; // a spent gesture's click lands this near its point
export const MINUS = '−';
/** fn in its own task once the frame in flight is painted, so a tap's feedback draws first. Without frames (hidden
 *  page, node tests): at once. */
export const afterPaint = (fn) =>
  typeof requestAnimationFrame === 'function' && globalThis.document?.visibilityState === 'visible'
    ? requestAnimationFrame(() => setTimeout(fn, 0))
    : fn();
export const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
export const ids = (xs) => (Array.isArray(xs) ? xs.map(Number).filter(Number.isFinite) : []);
export const sum = (xs) => xs.reduce((s, x) => s + x, 0);
export const span = (gws) => COPY.span(gws);
/** The forecast weeks in the active solver scoring window (`--w`). */
export function solverWeeks(P, from, weeks = P.d.players.horizon) {
  const lookahead = P.d.lookahead ?? P.b?.meta?.lookahead ?? 4;
  return weeks.filter((gw) => gw >= from && gw <= E.LAST_ROUND).slice(0, lookahead);
}
/**
 * The wait line (owner, 2026-10-28), every wait told one way: verb in ink at 600 ("Planning", "Planning"), then what,
 * how far and the clock, the longest that fits whole, never an ellipsis (calls.waitLines); a bar on the container's
 * edge, determinate where a count or time left is known. → {t: the words, bar}
 */
export function waitView() {
  return {
    t: h('span.m-wl', { 'aria-hidden': 'true' }, h('b'), h('span')),
    bar: h('span.m-wlb', { 'aria-hidden': 'true' }, h('i')),
    key: null,
  };
}
/** Draws wait W {key, word, scope, long, prog, so, p: 0..1 | null} as wait line `v` (waitView): longest words that fit
 *  whole, bar at p, else (p null) a sweep once per wait (W.key), ended after three. */
export function paintWaitView(v, W) {
  const [b, r] = v.t.children,
    i = v.bar.firstChild;
  if (b.textContent !== W.word) b.textContent = W.word;
  for (const x of waitLines(W)) {
    r.textContent = x;
    if (v.t.scrollWidth <= v.t.clientWidth + 0.5) break;
  }
  if (W.p != null) {
    i.classList.remove('sweep');
    i.style.width = `${(100 * Math.min(1, W.p)).toFixed(1)}%`;
  } else if (v.key !== W.key) {
    i.classList.remove('sweep');
    i.style.width = '';
    void i.offsetWidth;
    i.classList.add('sweep');
  }
  v.key = W.key;
}
export const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
export const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
/** "instead of Palmer" → "Instead of Palmer": words that lead their line. */
export const capFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------------------------------------------------------------- context

/** The bundle-derived facts every plan function needs (null before a bundle with an entry); base: the solver's plan with
 *  none of your rules (memory model), null until it lands, its noise the plan's. */
export function info(ctx) {
  const b = ctx.bundle,
    d = ctx.data;
  if (!b?.entry || !d?.base) return null;
  const gws = d.horizon,
    base = (ctx.store.get('memory') ?? memPlan(ctx))?.model ?? null;
  return {
    // reach: the GWs the longest plan reaches; those past gws show locked (Settings → Plan ahead)
    b,
    d,
    A: d.gw,
    gws,
    reach: d.reach ?? gws,
    end: gws[gws.length - 1],
    L: E.playerLookup({ base: d.base, players: d.players }),
    seeds: d.seeds,
    noise: num(base?.noise) ?? d.noise ?? 0,
    base,
    entry: String(b.entry.id),
    owned: ids(d.base.squad.map((s) => s.id)),
    season: d.base.season,
  };
}
/** Plans of n weeks or more are locked for this browser (the bundle's meta.locked): the reach's n-th GW can't be
 *  planned. */
export const lockedFrom = (I, n) =>
  I.reach.slice(n - 1).every((_, i) => (I.b.meta?.locked || []).includes(horizonFeature(n + i)));
/** While Settings → Plan ahead asks a different length than the plan on screen (ctx.weeks, kept at the tap; bundle on
 *  the way: app.js setWeeks), no background solve is asked (forkPump, pumpPreps, optionsRef). */
export const leftBehind = (ctx, I) => {
  const n = ctx.weeks?.();
  return n != null && n !== I.gws.length;
};
export const OFFLINE_EDIT = 'Edits need a connection. Your plan is unchanged.';
export const memOf = (ctx) => attach(ctx);
export const memPlan = (ctx) => memOf(ctx)?.getPlan() ?? null;

// ---------------------------------------------------------------- what Ahead keeps beside memory

/** A sheet's ask to open GW g's Your rules on Ahead (openRules), taken by the screen's next draw of that week. */
let RULES_ASK = null;
/** Opens GW g's Your rules on Ahead on the screen's next draw of that week (a sheet's toast action, e.g. Replace's). */
export function openRules(ctx, g) {
  RULES_ASK = g;
  bump(ctx);
}
/** Whether a sheet asked for GW g's Your rules (openRules); the ask is taken. */
export function takeRulesAsk(g) {
  if (RULES_ASK !== g) return false;
  RULES_ASK = null;
  return true;
}
/** The last landing, drawn once by mount's render (the screen reads it, never a plan view): {gws (weeks changed), at,
 *  rows ({gw: [`${out}>${in}`]}: transfers made), cards ({gw: [id]}: players brought in or moved, changedCards), chg
 *  (weeks keeping a mark until shown), undo (an Undo brought it)}. */
export let FLASH = null;
export function adjacentWeek(ctx, step) {
  const d = ctx.data;
  if (!d) return null;
  const weeks = [...(ctx.bundle?.entry?.history ?? []).filter((w) => w.gw < d.gw).map((w) => w.gw), ...d.horizon];
  const i = weeks.indexOf(ctx.store.get('gw') ?? d.gw);
  return i < 0 ? null : (weeks[i + step] ?? null);
}

/** The week the screen shows of plan view P: the address's GW when the plan has it, else GW A (mount's gwNow). */
export const viewedGw = (ctx, P) => {
  const g = Number(ctx.store?.get?.('gw'));
  return P?.gws.includes(g) ? g : (P?.A ?? ctx.data?.gw);
};
/** The Why sheet shown (owner, 2026-11-02: "hide Why sheet and its tests"): off, a transfer's or plan's Why opens its
 *  buy's player sheet and a take's toast has no Why. */
export const WHY_SHEET = false;
/** A take's toast action before its Undo (addPlan; owner, 2026-10-21): GW g's buy `id`'s transfer Why sheet; toast and
 *  Undo stay until it closes (ui.toast `keep`). */
export const whyAct = (g, id) => ({ label: COPY.whyAct, keep: true, onClick: () => TAP_IN?.(g, id) });
/** A sheet opening (ctx.openSheet's promise) → a promise settled once it has closed (its onClose, kept), at once when
 *  none opened. */
export const closedOf = (p) =>
  Promise.resolve(p).then(
    (sh) =>
      sh &&
      new Promise((done) => {
        const was = sh.onClose;
        sh.onClose = () => {
          was?.();
          done();
        };
      }),
  );
/** An edit made at once (a lineup edit, Reset plan, "Without your rules") landed: what it changed against plan view
 *  `prevP` (changedOf: tiles, rows, cards) flashed once by mount's render, `more` over it (its own weeks: … */
export function flashLanding(ctx, prevP, more = {}) {
  bump(ctx);
  const P = plan(ctx);
  const ch = P && prevP ? changedOf(P, prevP) : { gws: [], rows: {}, cards: {} };
  setFlash(P, { ...ch, ...more });
}
/** A landing's changes (changedOf) for mount's render to flash once, stamped with P's team and GW A (`team`) so a team
 *  switch doesn't show them on another team's tiles. */
export const setFlash = (P, x) => {
  FLASH = { ...x, team: P ? `${P.entry}|${P.A}` : null, at: Date.now() };
};
/** Moves taken off this session ("removed by you"; removeMove), per entry and GW A: {key, by: {gw: [`${out}>${in}`]}}.
 *  A choice selling and buying only such players carries the label (plansOf `removed`) but keeps its rank (owner,
 *  2026-10-26). Its Undo restores the record. */
export let REMOVED = { key: null, mem: null, by: {} };
export const removedBy = (I) => {
  // this page's memory's: a sign-out takes them with it, as it takes your choices
  const k = `${I.entry}:${I.A}`,
    mem = attach();
  if (REMOVED.key !== k || REMOVED.mem !== mem) REMOVED = { key: k, mem, by: {} };
  return REMOVED.by;
};
/** Moves `ms` ([{gw, out, in}]) noted as removed by you, or forgotten (on false). */
export function noteRemoved(I, ms, on = true) {
  const by = removedBy(I);
  for (const m of ms) {
    const k = `${m.out}>${m.in}`,
      rest = (by[m.gw] || []).filter((x) => x !== k);
    by[m.gw] = on ? [...rest, k] : rest;
  }
}
/** The moves you took off GW g this session, `${out}>${in}` each. */
export const removedAt = (I, g) => new Set(removedBy(I)[g] || []);
/** Phone-only lineups for GWs after A: {gw: {captain?, vice?, xi?, bench?}} (per entry and window). */
let LU = { key: null, local: null, by: {} };
/** GW g's phone lineup, its own key (B9: keyed by GW A, a later GW's captain was gone once GW A's deadline passed). */
const luKey = (I, g) => `fc:ahead:lu:${I.entry}:${g}`;
const laterGws = (I) => I.gws.filter((g) => g > I.A);
const luWindow = (I) => `${I.entry}:${I.gws.join()}`;
/** This browser's (ctx.api.local; failures only forget): the price watch put away by "Hide" (signature: team, night,
 *  verdict, amount; a new verdict shows again), and the counted players' prices while it shows (calls.priceMorning's
 *  `kept`). */
export const WAIT_KEY = 'fc:ahead:pwait';
export const NIGHT_KEY = 'fc:ahead:pwnight';
/** Hints done, kept like WAIT_KEY (JSON list of LEARNT's names; owner, 2026-10-13: "fading hints"): each shows until
 *  you've done its action once. 'row' a transfer row swiped left, 'pitch' a shirt held or the C/V dragged, 'chips' a
 *  chip played from the pitch or Chips… opened. */
export const LEARN_KEY = 'fc:ahead:learnt';
/** Help's "Show tips on the screen again": forgets the learnt hints; a mounted Ahead redraws them ('learnt'). */
export function showTipsAgain(ctx) {
  ctx.api?.local?.set?.(LEARN_KEY, null);
  ctx.store.set('learnt', Date.now());
}
export function lineups(ctx, I) {
  const k = luWindow(I),
    local = ctx.api.local;
  if (LU.key !== k || LU.local !== local) {
    // old format: GW A's key held all later GWs' lineups ({gw: lineup}); each moves to its own key, never over a newer
    // one
    const old = local.json(luKey(I, I.A));
    if (old && typeof old === 'object' && Object.keys(old).every((g) => /^\d+$/.test(g))) {
      for (const [g, lu] of Object.entries(old))
        if (Number(g) > I.A && lu && local.get(luKey(I, g)) == null) local.set(luKey(I, g), JSON.stringify(lu));
      local.set(luKey(I, I.A), null);
    }
    LU = {
      key: k,
      local,
      by: Object.fromEntries(
        laterGws(I)
          .map((g) => [g, local.json(luKey(I, g))])
          .filter(([, lu]) => lu),
      ),
    };
  }
  return LU.by;
}
/** `by` the later GWs' lineups: each GW's key written, a GW absent from it removed. */
export function setLineups(ctx, I, by) {
  const local = ctx.api.local;
  LU = {
    key: luWindow(I),
    local,
    by: Object.fromEntries(
      laterGws(I)
        .filter((g) => by[g])
        .map((g) => [g, by[g]]),
    ),
  };
  for (const g of laterGws(I)) local.set(luKey(I, g), LU.by[g] ? JSON.stringify(LU.by[g]) : null);
  bump(ctx);
}

export {
  editable,
  bump,
  baseOf,
  roadDraft,
  pairsOf,
  pairedMoves,
  viewOfRoadWeek,
  viewOfState,
  frozenOf,
  isFrozen,
  asYours,
  sameView,
  plan,
  valuesKey,
} from './plan-view.js';

export const weekOf = (P, g) => P?.weeks?.find((w) => w.gw === Number(g)) ?? null;
export const freeTransfersLeft = (w) => (w.ft == null ? null : Math.max(0, w.ft - (squadWeek(w) ? 0 : (w.used ?? 0))));

/** The squad going into GW g's moves (memory.squadInto: a free hit's squad is thrown away, team.py:161, 175). */
export const squadBefore = (P, g) => squadInto((x) => weekOf(P, x), g, P.A, P.owned);

/** The players "in your team" for a buy in GW g (Replace's "In team"): the squad going in plus the week's own, never
 *  the week's alone (its sales would be buyable again). → Set(id) */
export const inTeamAt = (P, g) => new Set([...squadBefore(P, g), ...(weekOf(P, g)?.squad ?? [])]);

/** Who takes whose place between lists `was` and `now`: of his own position first. → [[out, in]] */
const placesTaken = (was, now, pos) => {
  const outs = was.filter((x) => !now.includes(x));
  return now
    .filter((x) => !was.includes(x))
    .map((x) => {
      const i = Math.max(
        0,
        outs.findIndex((o) => pos(o) === pos(x)),
      );
      return [outs.splice(i, 1)[0], x];
    })
    .filter(([o]) => o != null);
};
/** What the card's swap changes on the pitch, week view `w` to `after` (paintBoard): `place`, the one he stands where in the
 *  team as it is; `sold`, who a transfer sells for him, null for a player only changing places; `kind`: 'in' bought, 'up'
 *  bench to pitch, 'down' pitch to bench. Use the offer's pairs for its transfer labels. → [{place, id, sold, kind}] */
export function boardMarks(w, after, pos, moves = []) {
  const before = [...w.xi, ...w.bench],
    next = [...after.xi, ...after.bench];
  const sells = new Map();
  const knownSales = new Set();
  for (const { out, in: id } of moves) {
    if (before.includes(out) && !next.includes(out) && next.includes(id) && !before.includes(id)) {
      sells.set(id, out);
      knownSales.add(out);
    }
  }
  for (const [out, id] of placesTaken(
    before.filter((id) => !knownSales.has(id)),
    next.filter((id) => !sells.has(id)),
    pos,
  )) {
    sells.set(id, out);
  }
  return [...placesTaken(w.xi, after.xi, pos), ...placesTaken(w.bench, after.bench, pos)].map(([place, id]) => {
    const sold = sells.get(id) ?? null;
    return { place, id, sold, kind: sold != null ? 'in' : w.xi.includes(id) ? 'down' : 'up' };
  });
}
/** Transfers already reflected in the imported squad, for display only. */
export function importedMoves(P, gw) {
  const entry = P.b?.entry;
  return gw === P.A && entry?.imported_out?.length ? pairedMoves(entry.imported_out, entry.imported_in, P.L) : [];
}

/** {id: name} for the players week w buys, each with the player he replaces (pitch.js). A Wildcard or Free Hit week is
 *  a new squad, not swaps: each buy is just "IN" (owner, 2026-10-07). */
export function inFor(P, w) {
  const out = {};
  for (const m of importedMoves(P, w?.gw)) out[m.in] = P.L.name(m.out);
  const squad = w?.chip === 'wc' || w?.chip === 'fh';
  for (const m of w?.moves || []) out[m.in] = squad ? true : P.L.name(m.out);
  return out;
}

/** {id: gw} for players of GW g's squad not in the real squad (the pitch's IN marker): the GW each was bought in. */
export function boughtIn(P, g) {
  const out = {};
  for (const id of weekOf(P, g)?.squad ?? []) {
    if (!P.owned.includes(id)) out[id] = P.weeks.filter((x) => x.gw <= g && x.in.includes(id)).at(-1)?.gw ?? g;
  }
  return out;
}

export {
  draftOf,
  estimate,
  inputsOf,
  inputs,
  compare,
  decisionPoints,
  compareDecision,
  ownCount,
  baseline,
  clubCounts,
  problemsOf,
  problemOf,
  problemText,
  problemShort,
  flatMoves,
  withMoves,
  withLaterChipSquads,
  sameMove,
  addMove,
  bestOf,
  movedFrom,
  dropMove,
  dropDrafted,
} from './plan-estimates.js';

// ---------------------------------------------------------------- pins and solves

/** "Him from GW g" (Wish): memory's wish pin plus "not before g", so each arrival pill is its week. */
export function wishPin(P, id, g) {
  // a Wildcard or Free Hit week: him in that week's chip squad, the rest the solver's (owner, 2026-10-12)
  const chip = squadWeek(weekOf(P, g));
  if (chip)
    return makePin({
      id: `wish:${id}`,
      kind: 'wish',
      chip,
      player: Number(id),
      gw: g,
      label: `${P.L.name(id)} in your GW${g} ${chipName(chip)}`,
      must: [[id, g, g]],
    });
  return makePin({
    id: `wish:${id}`,
    kind: 'wish',
    player: Number(id),
    gw: g,
    label: `${P.L.name(id)} in GW${g}`,
    must: [[id, g, g]],
    excl: g > P.A ? [[id, P.A, g - 1]] : [],
  });
}

/** Whether pin p is a Wildcard or Free Hit week's pick (wishPin's `chip`: him in that week's chip squad alone). */
export const isPick = (p) => p?.kind === 'wish' && !!p.chip;
/** The wish of player `id` an edit buying him drops ([id]), but never a chip week's pick: that stands beside the buy,
 *  or goes named where they clash (clashing; review 5, 2026-10-12: a later buy, a Replace or a plan's + … */
export const wishDrop = (P, id) => (isPick(asksOf(P).find((p) => p.id === `wish:${id}`)) ? [] : [`wish:${id}`]);
/** Your picks (isPick) of the GWs `gws`: [Pin]. */
export const picksAt = (P, gws) => asksOf(P).filter((p) => isPick(p) && gws.includes(Number(p.gw)));

/** memory.values() for your pins after an edit adding `extra` and dropping `drop` (ids): the POST /api/m/solve values
 *  its heal sends. */
export const valuesFor = (ctx, extra = [], drop = []) => memOf(ctx).values({ extra, drop });

/** One solve of your pins plus `extra`, less `drop` (ids) → memory.solveKept (api.solve): resolves {state, road,
 *  error}; a road that drops a rule it was solved for is an error. */
export function solveFor(ctx, extra, purpose, drop = []) {
  const I = info(ctx);
  const go = () => solveKept(ctx.api, { entry: Number(I.entry), purpose, values: valuesFor(ctx, extra, drop) });
  // one user-class solve per browser, a newer superseding the older (api/mobile.py solve_post): wait for a pending plan
  // heal, never cancel it
  if (ctx.api.SOLVE_CLASS[purpose] !== 'user') return go();
  let inner = null,
    stopped = false;
  const p = memOf(ctx)
    .settled()
    .then(() => {
      if (stopped) return { key: null, state: 'cancelled', road: null, error: null };
      inner = go();
      return inner;
    });
  p.cancel = () => {
    stopped = true;
    inner?.cancel?.();
  };
  return p;
}

/** The model's plan when it already is your plan with `extra` pinned too and the pins `drop` (ids) taken off
 *  (memory.findRoad), else null. */
export function baked(ctx, extra = [], drop = [], P = plan(ctx)) {
  const c = composePins([...P.pins.filter((p) => !drop.includes(p.id)), ...extra], { from: P.A, to: P.end });
  return findRoad(P.base, { ...c, lookahead: ctx.data?.lookahead, hitCost: ctx.data?.hitCost }, P.gws);
}

export const FLY_EASE = 'cubic-bezier(.2, .8, .2, 1)';
