// Ahead edit toasts, pending feedback, and the card's Undo action.

import { cardSaysIt, toast } from '../../../ui.js';
import { COPY, clockText, waitFact, waitFacts } from '../../calls.js';
import { FLASH, bump, memOf, memPlan, plan, setFlash, viewedGw } from '../core.js';
import { DRY } from '../presolve.js';
import { GO_GW } from '../screen.js';
import { changedOf } from './plan-diff.js';

/** The shell's toast (ctx.ui; the node tests a recorder); none while a tap's edit is made dry (DRY: presolve). */
export const toastOf = (ctx) => (DRY ? () => () => {} : (ctx.ui?.toast ?? toast));
let lastSay = null; // the verdict toast on screen: a newer edit replaces it (UX-7)
// the newest edit's Undo, the card's to offer once no black tab shows it ({entry, gw, fn}: the card of the week it was made
// on, never another's: owner, 2026-11-05, "why 'undo' ... in other gws cards when last action is on othe gw"); backing: the card is taking
// something back, and what that edit says is no Undo to offer next (its Undo would make the swap again), till the next tap
let lastUndo = null,
  backing = false,
  watching = false;
export const cardUndo = (ctx, g) =>
  lastUndo?.entry === ctx.store.get('entry') && lastUndo.gw === g ? lastUndo.fn : null;
/** `fn`, a take-back of the card's own, as a tap's handler. */
export const takingBack = (fn) => () => {
  backing = true;
  lastUndo = null;
  return fn();
};
/** The verdict toast on screen (its dismiss, whose .update rewrites its words in place) | null: a toast whose number
 *  lands after it (addPlan's) keeps it and rewrites it while it is still the one up (sayAgain). */
export const saidNow = () => lastSay;
export const sayAgain = (was, text) => {
  if (was && was === lastSay) was.update?.(text);
};
/** An edit's pending toast while the full plan checks it: {said, toast (its dismiss), text}, for pendingTick. */
let PENDING = null;
export function say(ctx, text, undo, kind = 'info', tag = null, more = [], take = null) {
  // the pending toast is never dismissed first: what follows (verdict, failure, chained edit) changes it in place, so
  // its Undo stays tappable. `more`: actions before Undo ("Try again"); `take`: a take's receipt (addPlan)
  if (lastSay !== PENDING?.toast) lastSay?.();
  const action = undo ? { label: 'Undo', onClick: undo } : undefined;
  // (with the week's ticket up the card says it and its Undo takes it back: no black tab over the header, its words for
  // VoiceOver alone, a problem's still drawn; owner, 2026-11-05, "remove the black undo tab from top")
  // (…with a sheet up the card is under it, so the tab stays: its Undo has no other place)
  const doc = globalThis.document,
    quiet = cardSaysIt(kind);
  if (doc && !watching) {
    watching = true;
    doc.addEventListener(
      'click',
      () => {
        backing = false;
      },
      { capture: true, passive: true },
    );
  }
  if (undo && !backing) {
    const P = plan(ctx);
    lastUndo = {
      entry: ctx.store.get('entry'),
      gw: P ? viewedGw(ctx, P) : null,
      fn: () => {
        lastUndo = null;
        undo();
      },
    };
    if (doc) queueMicrotask(() => bump(ctx));
  }
  lastSay = toastOf(ctx)(text, kind, {
    timeout: kind === 'info' ? 6500 : 9000,
    action,
    actions: more.length ? [...more, action].filter(Boolean) : undefined,
    tag,
    replaces: 'pending',
    take,
    quiet,
  });
  PENDING = null;
}
/** An edit's pending toast ("Planning Groß in…", tag 'pending'), its Undo `back` (undoOf), kept as PENDING for
 *  pendingTick; `more`: PENDING's other fields (reopened: B141's). */
export function sayPending(ctx, said, back, more = {}) {
  say(ctx, COPY.pendingEdit(said), back ? undoOf(ctx, said, back) : null, 'info', 'pending');
  PENDING = { said, toast: lastSay, text: COPY.pendingEdit(said), ...more };
}
// Keep the pending toast until the verdict replaces it.
export function dismissVerdict() {
  if (lastSay !== PENDING?.toast) lastSay?.();
  lastSay = null;
}

/**
 * Every Undo `say` hands out. `fn` goes back; the plan it brings is marked an Undo's (FLASH.undo) and lands as an
 * edit's does (changedOf); one buttonless toast says "Undone: Groß in your plan" (COPY.undone). If the week on screen
 * shows none of it, the first week it changed is shown (GO_GW) and the toast adds "· GW7". The pending toast goes
 * first. `fn` → false (memory's undo after another change): nothing said; → 'again' (undoNewest remade the edit before
 * it): that edit's toast stays.
 */
export const undoOf = (ctx, words, fn) => () => {
  const t = Date.now();
  const before = plan(ctx);
  const r = fn();
  if (r === false) return;
  bump(ctx);
  const after = plan(ctx);
  const ch = before && after ? changedOf(after, before) : { gws: [], rows: {}, cards: {} };
  setFlash(after ?? before, { ...(FLASH?.at >= t ? FLASH : ch), undo: true });
  // the edit before it made again ('again') speaks for itself: no switch under its toast
  const g = r === 'again' || !after ? null : viewedGw(ctx, after);
  const to = g != null && !ch.gws.includes(g) ? (after.gws.find((x) => ch.gws.includes(x)) ?? null) : null;
  if (to != null) (GO_GW ?? ((x) => ctx.store.set('gw', x)))(to);
  if (r === 'again') return;
  if (PENDING) {
    PENDING.toast?.();
    PENDING = null;
  }
  say(ctx, COPY.undone(words, to), null);
};
/** A sentence toast's act, its words before the first ": " ("Plan reset": COPY.planReset's): what its Undo names. */
export const subjectOf = (text) => text.split(': ')[0];
const PENDING_AGE_S = 5;
/** The pending toast as its check goes on (mount's tick, each second; changes in place): its age after the ellipsis
 *  from PENDING_AGE_S, and while the server is away the wait it is in (pending.state 'offline'). */
export function pendingTick(ctx) {
  const p = PENDING && memPlan(ctx)?.pending;
  if (PENDING?.reopened && !p?.edit) PENDING = null; // B141: its check is over (memory.receipt spoke in its place)
  if (!p || !PENDING) return;
  const s = (Date.now() - p.since) / 1000;
  const text =
    p.state === 'offline'
      ? COPY.pendingOffline(PENDING.said)
      : COPY.pendingEdit(PENDING.said, s >= PENDING_AGE_S ? clockText(s) : null);
  if (text === PENDING.text) return;
  PENDING.text = text;
  PENDING.toast?.update?.(text);
}
let REOPENED = null; // the receipt (its `at`) pendingAgain raised its toast for: once per page
/** After a reload mid-check: an edit noted before it whose check is the one running (memory's pending.edit) gets its
 *  pending toast again, its Undo restoring your rules from before it (memory.restorePins); its verdict takes this
 *  toast's place (memory.receipt). */
export function reopenPending(ctx, e) {
  if (REOPENED === e.at) return;
  REOPENED = e.at;
  const mem = memOf(ctx);
  sayPending(
    ctx,
    e.what,
    Array.isArray(e.pins)
      ? () => {
          mem.claimEdit();
          return mem.restorePins(e.pins);
        }
      : null,
    { reopened: true },
  );
}

/** The line every GW (COPY.cheerLine; owner, 2026-10-21): CHEER_KEY(entry) {s: season, gw: GW last said} in this
 *  browser, plus CHEERED, the GW said on this page. */
const CHEER_KEY = (entry) => `fc:cheer:${entry}`;
const CHEER_MS = 8000;
let CHEERED = { local: null, said: null };
/** The bundle's rank.cheer (api/cheer.py) in `el`, under the status bar over the GW tiles (m-ahead.css .ah-cheer;
 *  owner, 2026-10-27: never over the status bar). While it waits (`planning`: a bake, a new forecast's, the forecast
 *  updating; on a first load also the checks after) it shows the wait's lines that fit the panel (app.js factPanel;
 *  owner, 2026-10-29), else the one for its act (calls.waitFact; `act` 0 while planning: your rank's move; 1 while
 *  checking: this line); else this line alone, once per GW and team (CHEER_KEY) for CHEER_MS, while no sheet is open.
 *  Live bundle only. → whether it shows */
export function sayCheer(ctx, P, el, planning = false, act = 0, { linger = false } = {}) {
  const c = P?.b?.rank?.cheer,
    local = ctx.api?.local,
    cs = ctx.store.get('conn');
  const show = (on) => {
    clearTimeout(el._cheerT);
    return !!ctx.factPanel?.(el, on ? waitFacts(P.b) : null, on ? waitFact(P.b, planning ? act : 1) : null);
  };
  if (!el) return false;
  if (!c || !local || cs?.snapshot || cs?.state === 'offline') return show(false);
  const k = CHEER_KEY(P.entry),
    s = P.season,
    sig = `${P.entry}:${s}:${c.gw}`;
  const was = local.json(k);
  const said = (was?.s === s && was.gw === c.gw) || (CHEERED.local === local && CHEERED.said === sig);
  if (!planning && (said || ctx.sheets?.depth?.())) return el.dataset.planning ? show(false) : !el.hidden;
  // (`linger`: a wait's act said after its wait ended, up for CHEER_MS, surviving the next draw)
  el.dataset.planning = planning && !linger ? '1' : '';
  if (!said) {
    CHEERED = { local, said: sig };
    local.set(k, JSON.stringify({ s, gw: c.gw }));
  }
  const up = show(true);
  if (!planning || linger) el._cheerT = setTimeout(() => show(false), CHEER_MS);
  return up;
}
