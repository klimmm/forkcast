// ahead/edits.js: an edit: its words, toasts, Undo, its landing and failures

import { COPY, withForced } from '../../calls.js';
import { composePins } from '../../memory.js';
import {
  OFFLINE_EDIT,
  REMOVED,
  bump,
  clone,
  editable,
  info,
  lineups,
  memOf,
  memPlan,
  noteRemoved,
  num,
  plan,
  removedBy,
  setFlash,
  setLineups,
} from '../core.js';
import { DRY, boughtBy, soldBy } from '../presolve.js';
import { plainRule, rowName } from '../buys.js';
import { asksOf, ruleOf, windowOf } from './rules.js';
import { changedOf, dirOf, withPoints } from './plan-diff.js';
import { dismissVerdict, reopenPending, say, sayPending, toastOf, undoOf } from './feedback.js';

export {
  cardUndo,
  pendingTick,
  saidNow,
  say,
  sayAgain,
  sayCheer,
  subjectOf,
  takingBack,
  toastOf,
  undoOf,
} from './feedback.js';

export {
  plannerFor,
  vsPrev,
  withPoints,
  vsPrevOr,
  changedOf,
  weekChanged,
  tickWas,
  totalShift,
  changedCards,
  sideEffects,
  hitAfter,
  hitsLater,
} from './plan-diff.js';

// ---------------------------------------------------------------- edits: rules now, the solver's plan, the verdict

/** The edit being healed: {mem, entry, A, from (chain's first edited GW), prevP (plan before it), text, plain, more,
 *  take (newest edit's own), chain, armed}. */
let OV = null;
/** OV when it is an edit of this page's memory, team and GW A (a released memory takes its edit along), else null. */
export const ovOf = (ctx, I) => (OV && OV.mem === memOf(ctx) && OV.entry === I?.entry && OV.A === I?.A ? OV : null);
/** OV for `chain`, the edits made while the full plan checks them: the newest one's own (the plan before it and its
 *  verdict), its weeks from the chain's first edited GW. */
const ovFor = (ctx, I, chain) => ({
  mem: memOf(ctx),
  entry: I.entry,
  A: I.A,
  ...chain.at(-1).own,
  from: Math.min(...chain.map((c) => c.own.from)),
  chain,
  armed: false,
});

/** The full plan checks edit `ov`: its receipt (memory.noteEdit: survives a reload) names the whole chain and takes all
 *  back; plus the newest edit's pending toast. */
function checkEdit(ctx, ov) {
  const mem = memOf(ctx),
    chain = ov.chain;
  mem.noteEdit({
    what: chainSaid(chain),
    dir: dirOf(info(ctx), chain[0].snap.pins, mem.getPlan().pins),
    pins: chain[0].snap.pins,
    edit: ov.from,
  });
  pendingSay(ctx, chain);
}
export function pendingAgain(ctx, gp = memPlan(ctx)) {
  const e = gp?.pending?.edit;
  if (!e || ovOf(ctx, info(ctx))) return;
  reopenPending(ctx, e);
}

/** The state an edit can be undone to: memory's pins and plan, Settings → Hits (hitsMax), GW A's lineup, the later GWs'
 *  lineups and the moves you removed. */
export function snapshot(ctx) {
  const I = info(ctx),
    gp = memPlan(ctx);
  // (road only where it is the plan solved for these rules, so an Undo never stamps an older plan as theirs)
  return {
    pins: clone(gp?.pins || []),
    road: gp?.source === 'yours' && !gp.pending && !gp.error ? clone(gp.road) : null,
    hitsMax: gp?.hitsMax ?? null,
    lineup: clone(gp?.lineup ?? null),
    lus: clone(lineups(ctx, I)),
    removed: clone(removedBy(I)),
  };
}
/** Memory's derived pins (the hold's, Settings → Hits'): never removed or added by an Undo, made again from the rest. */
export const derivedPin = (p) => p.id === 'hold' || p.id === 'hits';

// (a Roll's caps too: the Undo of a move taken under "No transfers · GW8" brings that back)
const pinSig = (p) =>
  JSON.stringify([
    p.id,
    p.must,
    p.excl,
    p.max_hits ?? 0,
    p.hits ?? null,
    p.chips ?? null,
    p.cash ?? null,
    p.funds ?? null,
    p.caps ?? null,
  ]);

/** Undo: memory's pins, plan and lineup back as they were (memory's own undo stops at the next write, a heal landing
 *  included), plus the phone lineups and removed moves. */
export function restore(ctx, snap) {
  const mem = memOf(ctx);
  OV = null;
  mem.batch(() => restoreIn(ctx, mem, snap));
}
/** restore's changes, planned once (memory.batch). */
function restoreIn(ctx, mem, snap) {
  const I = info(ctx);
  removedBy(I);
  REMOVED.by = clone(snap.removed ?? {});
  const want = new Map(snap.pins.map((p) => [p.id, p]));
  // the hits setting first (rules then read as made under it); the hold's and the setting's pins are derived from the
  // rest (memory.holdOf, withHits): never removed or added here
  if ((mem.getPlan().hitsMax ?? null) !== (snap.hitsMax ?? null)) mem.setHitsMax(snap.hitsMax ?? null);
  for (const p of mem.getPlan().pins)
    if (p.id !== 'road' && !derivedPin(p) && (!want.has(p.id) || pinSig(want.get(p.id)) !== pinSig(p)))
      mem.removePin(p.id);
  const have = new Map(mem.getPlan().pins.map((p) => [p.id, p]));
  for (const p of snap.pins)
    if (!derivedPin(p) && (!have.has(p.id) || pinSig(have.get(p.id)) !== pinSig(p))) mem.addPin(p);
  // in their order too: a rule Undo brings back sits where it was, not on top
  const now = new Map(mem.getPlan().pins.map((p) => [p.id, p]));
  const order = (ps) =>
    ps
      .filter((p) => !derivedPin(p))
      .map((p) => p.id)
      .filter((id) => id !== 'road')
      .join();
  if (order(mem.getPlan().pins) !== order(snap.pins)) {
    mem.restorePins([
      ...mem.getPlan().pins.filter((p) => !want.has(p.id)),
      ...snap.pins.map((p) => now.get(p.id) ?? p),
    ]);
  }
  if (snap.road) mem.setPlan(snap.road, { why: 'undo' });
  mem.markSeen();
  if (JSON.stringify(mem.getPlan().lineup ?? null) !== JSON.stringify(snap.lineup))
    mem.setLineup(Object.fromEntries(['xi', 'bench', 'captain', 'vice'].map((k) => [k, snap.lineup?.[k] ?? null])));
  setLineups(ctx, I, snap.lus || {});
}

let listening = null;
/** Memory tells Ahead when its heal lands ('plan') or fails ('error'); Ahead then speaks (once per page). */
function listen(ctx) {
  const mem = memOf(ctx);
  if (!mem || listening === mem) return;
  listening = mem;
  mem.onChange((gp, why) => {
    // (never another team's or GW's landing: a switch mid-solve)
    if (!OV?.armed || OV.mem !== mem || OV.entry !== String(gp.entry) || OV.A !== gp.gw) return;
    if (why === 'plan' && !gp.pending) land(ctx);
    else if (why === 'error') fail(ctx, gp.error);
    else if (why === 'heal' && !gp.pending) {
      // a heal with neither a plan nor an error (cancelled or superseded): once its re-plan has had its turn, the edit
      // lands on its rules' plan or says it couldn't finish (Try again); never "Planning…" for ever
      const ov = OV;
      setTimeout(() => {
        const now = memPlan(ctx);
        if (OV !== ov || !ov.armed || !now || now.pending) return;
        if (now.error) fail(ctx, now.error);
        else if (now.current) land(ctx);
        else fail(ctx, { code: 'solver', plain: COPY.unfinished });
      }, 0);
    }
  });
}

/** The edit's plan has landed: its verdict. instant: landed in the edit's own tap (a baked or prepared road fitted), so
 *  it says what happened plainly (ov.plain). */
function land(ctx, { instant = false } = {}) {
  const ov = OV;
  forgetEdit();
  bump(ctx);
  const P = plan(ctx);
  setFlash(P, changedOf(P, ov.prevP));
  // landed at once: the edit's words and ending (ov.plain); after a check: its points
  const verdict = instant && ov.plain ? ov.plain : ov.text;
  // a hit the new plan takes that its rules don't allow is said with it, plainly
  const line = withForced(verdict(P, ov.prevP), P.forced, ov.prevP?.forced);
  memOf(ctx).markSeen(); // your own edit is not "new data re-planned your pencil weeks" (§5.5)
  memOf(ctx).claimEdit(); // this toast is its receipt
  // the newest edit's verdict, against the plan before it (ov.prevP); its Undo takes back that one only (undoOf), other
  // actions before it (edit's `more`)
  say(
    ctx,
    line,
    undoOf(ctx, chainSaid(ov.chain.slice(-1)), () => undoNewest(ctx, ov.chain)),
    'info',
    null,
    ov.more ?? [],
    ov.take?.(P, ov.prevP) ?? null,
  );
}
/** "Groß in and Schade in": the edits of a chain by name (noteEdit's receipt); one edit's own name for its toast. */
const chainSaid = (chain) => {
  const names = chain.map((c) => c.said).filter(Boolean);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? 'Your edit');
};

/**
 * The heal couldn't keep every rule (RULES_V2 §5): the rules stay, the plan stays the solver's last; the toast gives
 * the solver's answer (clashParts) with the choice that broke it; Undo takes back the newest; the Week sheet's status
 * row says the same (clashLine).
 */
function fail(ctx, error) {
  const ov = OV;
  OV = null;
  memOf(ctx).claimEdit();
  bump(ctx);
  const newest = ov.chain?.at(-1);
  const P = plan(ctx);
  const rules = aboutRules(error);
  // the rule that first broke the set stays the one named while it is still yours
  if (!CLASH || !P.pins.some((p) => p.id === CLASH.id))
    CLASH = rules && newest?.id ? { id: newest.id, what: newest.what } : null;
  // an edit adding no rule (a removal, Reset plan, "Without …") is named by its own words, then what the remaining
  // rules can't keep
  const c = P ? clashParts(P, CLASH) : { what: null };
  // an edit adding no rule is always named by its own words
  const why = COPY.clashWhy(error?.why, error?.gw);
  const text = !rules
    ? error?.plain || COPY.unfinished
    : newest?.id
      ? COPY.rulesClash(c.what ?? null, CLASH?.what ?? newest.what, why)
      : COPY.dropClash(newest?.said ?? null, c.what, why);
  // a failure not about your choices (the solver's own, the connection's) offers "Try again": the same check at once
  // (memory.heal), the edit armed again; Undo stays beside it
  const again = rules
    ? []
    : [
        {
          label: 'Try again',
          onClick: () => {
            OV = ov;
            memOf(ctx).heal({ now: true });
            if (!memPlan(ctx)?.pending) return land(ctx); // nothing to solve: as edit lands it
            checkEdit(ctx, ov);
            bump(ctx);
          },
        },
      ];
  say(
    ctx,
    text,
    newest ? undoOf(ctx, chainSaid([newest]), () => undoNewest(ctx, ov.chain)) : null,
    'warn',
    null,
    again,
  );
}
/** The rule named when the full plan can't keep them all: {id, what} (cleared once a plan lands). */
let CLASH = null;
/** No edit being healed, no rule named for it. */
export function forgetEdit() {
  OV = null;
  CLASH = null;
}
/** A heal's error about your choices (no plan keeps them all), not the solver's own or the connection's. */
export const aboutRules = (error) => !error?.code || error.code === 'infeasible' || error.code === 'pins';
/**
 * What the solver couldn't keep, while memory's error about your choices stands: the player its plan dropped
 * (memory.solveKept's error.dropped, the first) as "Groß in GW6", with your choice that holds him then; else the week
 * it found no plan for (the server's error.gw) and your choices there ("your GW9 choices"). `clash`: the choice fail
 * named (CLASH). → {what: string | null, pins: [Pin]}
 */
export function clashParts(P, clash = CLASH) {
  const err = P.mem?.error;
  const asks = asksOf(P);
  const by = asks.find((p) => p.id === clash?.id) ?? null;
  const d = err?.dropped?.[0] ?? null;
  const cell = d && composePins(asks, { from: P.A, to: P.end }).cells.get(Number(d.id))?.get(Number(d.gw));
  const held = cell?.want === 'in' ? (asks.find((p) => p.id === cell.pin) ?? null) : null;
  const g = num(err?.gw) ?? num(d?.gw);
  const at = (p) => num(p.gw) === g || ((w) => !!w && w[0] <= g && g <= w[1])(windowOf(p));
  const there = !d && g != null ? asks.filter((p) => p !== by && at(p)) : [];
  const what =
    d && !(by && held === by)
      ? `${P.L.name(d.id)} in GW${d.gw}`
      : there.length
        ? COPY.choicesAt(
            g,
            there.map((p) => plainRule(P, p)),
          )
        : null;
  const rest = !what && !by ? asks : [];
  const pins = [by, what ? held : null, ...there, ...rest].filter(
    (p, i, xs) => p && xs.indexOf(p) === i && ruleOf(P, p).removable,
  );
  return { what, pins };
}
/**
 * The Week sheet's status row while memory's error stands (not while an edit is checked): "No plan keeps Groß in GW6
 * with Keep Scott · GW6. Remove one." What the solver couldn't keep (clashParts) with the choice fail named (CLASH),
 * each with a Remove (`pins`); "all of these" when nothing is known. → {text, pins: [Pin]} | null
 */
export function clashLine(P, clash = CLASH) {
  const err = P.mem?.error;
  if (!err || P.healing) return null;
  if (!aboutRules(err)) return { text: err.plain || COPY.unfinished, pins: [] };
  const by = asksOf(P).find((p) => p.id === clash?.id) ?? null;
  const { what, pins } = clashParts(P, clash);
  return { text: COPY.rulesStuck(what, by ? rowName(P, by) : null, COPY.clashWhy(err.why, err.gw)), pins };
}

/**
 * One edit: `pins` added to memory (after `drop`, the ids it replaces); rules only. The plan drawn stays the solver's
 * last (the edit's weeks waiting, pending toast "Planning…") until its plan for the new rules lands: at once when a
 * bundle road fits or `road` is offered (memory.offer), else memory heals (one solve); the verdict says when it lands
 * (land) or what the solver couldn't keep (fail). Verdict: `text(Q, prev)`, else `what` with its points as what your
 * total moves by ("total +3.3": withPoints), then `ending(Q, prev)` (endingOf); landed at once, `what` and its ending
 * alone. Nothing goes with it that it doesn't name (RULES_V2 §5). `more`: actions before its Undo; `take(Q, prev)`: a
 * take's receipt, the clauses that may clip.
 */
export function edit(
  ctx,
  {
    pins = [],
    drop = [],
    road = null,
    from,
    text = null,
    what = null,
    also = null,
    inPlace = null,
    ending = null,
    taken: _taken = [],
    more = [],
    take = null,
    hitsMax = undefined,
  },
) {
  if (!editable(ctx)) {
    toastOf(ctx)(OFFLINE_EDIT, 'warn');
    return false;
  }
  const ink = memOf(ctx).inkOf(pins); // GW A under way is FPL's (B7)
  if (ink) {
    toastOf(ctx)(ink.text, 'warn');
    return false;
  }
  // made dry (presolve): the rules it would make, recorded, nothing changed
  if (DRY) {
    DRY.got = { pins, drop, inPlace, hitsMax, was: memPlan(ctx)?.pins.map((p) => p.id) ?? [] };
    return true;
  }
  // the verdict toast goes; an edit's pending toast stays for what replaces it (say)
  dismissVerdict();
  listen(ctx);
  const I = info(ctx);
  const f = from ?? I.A;
  const prevP = plan(ctx);
  // each edit of a chain still healing keeps its own way back and verdict (undoNewest); under a chain memory holds the
  // plan before the first edit, so this Undo leaves memory to re-plan (restore sets no road)
  const cur = ovOf(ctx, I);
  const here = cur ? { ...snapshot(ctx), road: null } : snapshot(ctx);
  const said = what ?? (pins.length ? ruleOf(I, pins[0]).text : null);
  const verdict = text ?? (ending ? withPoints(ctx, what, ending, { total: true }) : null);
  const plain = text || !ending ? null : (Q, prev) => `${what}${ending(Q, prev)}`;
  const chain = [
    ...(cur?.chain || []),
    {
      snap: here,
      id: pins[0]?.id ?? null,
      what: pins.length ? rowName(I, pins[0]) : null,
      said,
      own: { from: f, prevP, text: verdict, plain, more, take },
    },
  ];
  OV = ovFor(ctx, I, chain);
  bump(ctx);
  const mem = memOf(ctx);
  // a transfer the edit's rules make exact (a sale with its buy, a slide: a +, Bring in…, a pick, a move to another
  // week) is yours again, no longer "removed by you"; after the snapshot, so Undo restores the mark
  noteRemoved(
    I,
    pins
      .filter((p) => soldBy(p) != null && boughtBy(p) != null)
      .map((p) => ({ gw: Number(p.gw), out: Number(soldBy(p)), in: Number(boughtBy(p)) })),
    false,
  );
  also?.(); // a phone-only part of the edit (a lineup reset, removed moves), after the snapshot Undo goes back to
  if (road) mem.offer(road);
  mem.batch(() => {
    if (hitsMax !== undefined) mem.setHitsMax(hitsMax);
    for (const id of drop) if (mem.getPlan().pins.some((p) => p.id === id)) mem.removePin(id);
    for (const p of pins) mem.addPin(p);
    if (inPlace) {
      const now = mem.getPlan().pins,
        was = here.pins.map((p) => p.id);
      const ordered = inPlaceOf(now, inPlace, was);
      if (ordered.some((p, i) => p !== now[i])) mem.restorePins(ordered);
    }
  });
  OV.armed = true;
  if (!mem.getPlan().pending)
    landNow(ctx); // a baked, offered or pre-solved road fitted, or nothing to solve
  // the newest edit's toast at once with its Undo while the full plan solves; the receipt names the whole chain
  // (checkEdit); the verdict changes the toast in place (land, fail)
  else checkEdit(ctx, OV);
  return true;
}

/** The armed edit's plan memory has with no wait: a baked or offered road (`instant`), or the answer of a solve of
 *  exactly its values asked before the tap (memory's Plan.ahead: presolve), said as that heal's would be (land, fail). */
const landNow = (ctx) => {
  const gp = memPlan(ctx);
  if (gp?.ahead && gp.error) fail(ctx, gp.error);
  else land(ctx, { instant: !gp?.ahead });
};

/** The newest edit's toast while the full plan checks it, with its Undo; the verdict replaces it (land, fail). Names
 *  that edit only. */
const pendingSay = (ctx, chain) => sayPending(ctx, chainSaid(chain.slice(-1)), () => undoNewest(ctx, chain));

/**
 * Undo takes back only the newest edit, everywhere (owner, 2026-10-10): the newest of `chain`, by its snapshot. The
 * edits before it are checked again without it: the one before becomes the edit again (OV) with its own Undo. →
 * 'again' then
 */
function undoNewest(ctx, chain) {
  restore(ctx, chain.at(-1).snap);
  const rest = chain.slice(0, -1);
  if (!rest.length) return;
  OV = { ...ovFor(ctx, info(ctx), rest), armed: true };
  bump(ctx);
  if (!memOf(ctx).getPlan().pending) landNow(ctx);
  else pendingSay(ctx, rest);
  return 'again';
}

/** Pins `list` with pin `id` back in its place in id order `was` (before the first pin that followed it there and is
 *  still in `list`, else at the end). → [Pin] */
export function inPlaceOf(list, id, was) {
  const p = list.find((x) => x.id === id);
  if (!p || !was.includes(id)) return list;
  const rest = list.filter((x) => x !== p);
  const next = was.slice(was.indexOf(id) + 1).find((x) => rest.some((q) => q.id === x));
  const at = next == null ? rest.length : rest.findIndex((q) => q.id === next);
  return [...rest.slice(0, at), p, ...rest.slice(at)];
}
