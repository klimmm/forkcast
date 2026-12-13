// ahead.js: a buy does only what it says

import { h, reduceMotion } from '../../ui.js';
import { COPY, priceWatch, hitCap } from '../calls.js';
import { isRoll, composePins, parseSpans } from '../memory.js';
import {
  OFFLINE_EDIT,
  REMOVED,
  clone,
  draftOf,
  editable,
  flashLanding,
  info,
  inputs,
  lineups,
  memOf,
  plan,
  removedBy,
  setLineups,
  weekOf,
} from './core.js';
import { derivedPin, edit, forgetEdit, ruleOf, say, subjectOf, toastOf, undoOf, vsPrev } from './edits.js';
import { AHEAD, pairChanged } from './presolve.js';
import { stopChoosing } from './bring-in.js';

export {
  bringIn,
  choosing,
  pitchChoice,
  setChoice,
  previousChoice,
  choiceCanReset,
  stopChoosing,
  replaceable,
  choosable,
  canChooseSub,
  chooseSub,
  chooseOnPitch,
  suggestPurchase,
  purchaseOffer,
  placedAt,
  placedDone,
  replaceWith,
  freedBy,
  wishSolve,
  bringInTakes,
  removesText,
  holdBuy,
  weekWith,
  inWords,
  buyProblem,
  fitsLater,
  bringInFrom,
  sayBuyProblem,
  solvesRound,
} from './bring-in.js';
export { buyPlan, saleBuy, saleOptions } from './buy-plan.js';

export { deadlineInfo, fplOf, fplSets, fplSubs, inkAt, isLive, liftFrom, liftsLive, sellWeek } from './live-week.js';

/** " · Saka captain" when GW g's armband is another player's after an edit (A1: an edit never moves it unsaid). */
export const captainMoved = (Q, prev, g) => {
  const c = weekOf(Q, g)?.captain,
    was = weekOf(prev, g)?.captain;
  return c != null && was != null && c !== was ? ` · ${COPY.captainNow(Q.L.name(c))}` : '';
};
/** …and who the re-picked lineup of GW g benches that started before (still in the squad): " · Muharemović to bench"
 *  (review 7, 2026-11-02: a change the system makes is said), then the armband (captainMoved). */
export const lineupMoved = (Q, prev, g) => {
  const w = weekOf(Q, g),
    was = weekOf(prev, g);
  const benched = w && was ? (w.bench || []).map(Number).filter((id) => (was.xi || []).map(Number).includes(id)) : [];
  return `${benched.length ? ` · ${COPY.toBench(benched.map((id) => Q.L.name(id)))}` : ''}${captainMoved(Q, prev, g)}`;
};

/** "Reset all weeks" (the You sheet; owner, 2026-10-10; the pitch's pill, 2026-10-21): this GW's plan as a new team's
 *  (memory.reset) and this browser's lineups of the later GWs gone; the bundle's solves stay. At once, its toast with
 *  Undo (both back). You land on the first week, where the plan starts again, and Undo brings you back to the week you
 *  were on (owner, 2026-11-05). → bool */
export function resetPlan(ctx) {
  if (!editable(ctx)) {
    toastOf(ctx)(OFFLINE_EDIT, 'warn');
    return false;
  }
  const I = info(ctx);
  const lus = clone(lineups(ctx, I)),
    gone = clone(removedBy(I));
  const prevP = plan(ctx),
    at = ctx.store.get('gw');
  forgetEdit();
  stopChoosing(ctx);
  // (…and every week's suggestion shown taken back to its choice; owner, 2026-11-09, "why it still displays suggestions
  // after i clicked reset all weeks")
  AHEAD.showing.clear();
  AHEAD.suggested.clear();
  // (…and where your plan has nothing of yours, no lineup either, only those views go back: no reset made, no Undo that
  // brings the suggestion back; owner, 2026-11-09, "why when i click reset it shows undo and when i click undo it shows
  // first screen")
  if (!planHasYours(prevP) && !Object.keys(lus).length) {
    if (prevP) ctx.store.set('gw', prevP.A);
    pairChanged(ctx);
    return true;
  }
  const r = memOf(ctx).reset();
  setLineups(ctx, I, {});
  REMOVED.by = {}; // nothing of yours: no move "removed by you" either (B129)
  flashLanding(ctx, prevP, { gws: I.gws });
  say(
    ctx,
    COPY.planReset,
    undoOf(ctx, subjectOf(COPY.planReset), () => {
      if (!r.undo()) return false;
      setLineups(ctx, I, lus);
      REMOVED.by = gone;
      ctx.store.set('gw', at);
    }),
  );
  if (prevP) ctx.store.set('gw', prevP.A);
  return true;
}
/** Plan view P holds a transfer, chip or rule of yours (any pin but the derived ones: the hold's and Settings → Hits'),
 *  or a move you took off this session ("removed by you"), which Reset plan takes off: the pitch's Reset plan pill
 *  shows (owner, 2026-10-21; 2026-10-26). A lineup of yours alone is Reset lineup's. → bool */
export const planHasYours = (P) =>
  (P?.pins || []).some((p) => !derivedPin(p)) || Object.values(removedBy(P)).some((x) => x.length > 0);

/** Settings → Hits (owner, 2026-10-12): the hits Forkcast may take a week, one setting for every week, its choices [[n,
 *  label]]: None, then each cap up to the solver's own (meta.hit_cap: "−4", "−8"), and the one in force (`at`: memory's
 *  Plan.hitsMax, else the solver's cap; none known, None and −4). */
/** The solver's own hit cap: its model plan's, else the bundle's (meta.hit_cap: the server's, read back from a plan of
 *  this team it solved), so a plan still out (a gap changed, Solve ahead off) never shows "−4" alone. → number | null */
const solverCap = (P) => hitCap(P?.base) ?? (Number.isInteger(P?.b?.meta?.hit_cap) ? P.b.meta.hit_cap : null);
export function hitsChoices(P) {
  const cap = solverCap(P);
  const top = cap ?? 1;
  const at = P?.mem?.hitsMax ?? top;
  return { at: Math.min(at, top), choices: Array.from({ length: top + 1 }, (_, n) => [n, COPY.hitsSeg(n)]) };
}
/** Set Settings → Hits to n (an edit: its toast, its verdict against the plan before, Undo; the solver's own cap is no
 *  setting). → bool */
export function setHitsMaxWithUndo(ctx, n) {
  const P = plan(ctx);
  const { at } = hitsChoices(P);
  if (n === at) return false;
  const cap = solverCap(P);
  const what = COPY.hitsMax(n);
  return edit(ctx, { from: info(ctx)?.A, what, text: vsPrev(ctx, what), hitsMax: cap !== null && n >= cap ? null : n });
}

/** The chip GW g's plan plays when it is a Wildcard or Free Hit ('wc' | 'fh'), else null: such a week says over its
 *  squad what the chip does there (COPY.chipWeek). */
export function chipWeek(P, g) {
  const c = weekOf(P, g)?.chip ?? P?.mem?.chips?.[g] ?? null;
  return c === 'wc' || c === 'fh' ? c : null;
}

/** GW g's transfer mode: 'roll' (Forkcast adds no transfer that GW: the hold's, or a Roll rule, memory.pinRoll: a
 *  suggested plan's +), 'free' (no hits: a cap of 0, Settings → Hits' None or an older plan's pinHits 0), 'h<n>' (at
 *  most n hits, below the default), else 'auto' (no cap: the solver's own default, meta.hit_cap). */
export function gwMode(P, g) {
  // a Roll of yours, or the hold's (no transfer unless you add one: memory.holdOf)
  if (P.pins.some((p) => p.id === `roll:${g}` || (p.id === 'hold' && (p.rolls || []).includes(g)))) return 'roll';
  // a hits rule of GW g (pinHits: an older plan's) is its setting whatever the hold keeps there: a week under a hits
  // rule is the planner's (holdOf), the hold only keeps a player you sell later through it
  const mine = P.pins.some((p) => p.id === `hits:${g}`);
  // a week the hold keeps to your own moves (it holds the squad they make) is still 'roll': Forkcast adds no transfer
  // of its own there, so adding one of yours never changes the week's mode
  if (!mine && P.pins.some((p) => p.id === 'hold' && parseSpans(p.must || []).some(([, a, b]) => a <= g && g <= b)))
    return 'roll';
  // …and one it caps at your moves after a week the planner chose (holdOf's caps): 'roll' too
  if (!mine && P.pins.some((p) => p.id === 'hold' && p.caps?.[g] != null)) return 'roll';
  const n = composePins(P.pins, { from: g, to: g }).hits[g];
  const cap = hitCap(P.base);
  if (n === undefined || (cap !== null && n >= cap)) return 'auto';
  return n === 0 ? 'free' : `h${n}`;
}

/** Rules of yours `pins` a choice takes back, as one clause: {pins, text (COPY.altClash: "Roll · GW6, Groß from GW7
 *  removed", each named as its chip says it, ruleOf)} | null when there are none. */
// A week's freeze (a take's Roll with its moves, "GW8 frozen") goes unnamed beside a sale of that week said as what a
// Keep undoes (`gone`: "Saka kept in GW8 instead of Palmer"; owner, 2026-10-22: two lines at most; the take's toast
// named it as it was made); the × names it
export const takenBack = (P, pins, gone = []) => {
  const sold = [...pins, ...gone].filter((q) => q?.kind === 'sell').map((q) => Number(q.gw));
  const said = pins.filter((q) => !(isRoll(q) && Number(q.caps?.[q.gw] ?? 0) > 0 && sold.includes(Number(q.gw))));
  return said.length ? { pins, text: COPY.altClash(said.map((q) => plainRule(P, q))) } : null;
};
/** A rule as a toast names it, plainly: a transfer as its move ("Chilwell → Bassey"), a buy as "Saka in", any other as
 *  its chip says it. */
export const plainRule = (P, q) => {
  const nm = P.L.name;
  if (q.kind === 'sell' && q.in != null) return `${nm(q.player)} → ${nm(q.in)}`;
  if (q.kind === 'slide') return `${nm(q.out)} → ${nm(q.player)}`;
  return ruleOf(P, q).text;
};
/** A choice of yours as its row in the plan says it: a transfer as its move and GW ("Scott → Groß · GW6", plainRule),
 *  any other as its chip ("Keep Scott · GW6", "Up to −4 · GW8", "BB · GW9"). */
export const rowName = (P, q) =>
  `${plainRule(P, q)}${(q.kind === 'sell' && q.in != null) || q.kind === 'slide' ? ` · GW${q.gw}` : ''}`;

/** GW A's price watch (calls.priceWatch: FPL's price changes before the deadline, what waiting costs and puts out of
 *  reach) for the plan as drawn (draftOf: the solver's) from the bank it starts from (inputs: baseOf), per plan view
 *  and minute (a night passing changes it). */
const WATCHES = new WeakMap();
export function watchOf(ctx) {
  const P = plan(ctx);
  if (!P) return null;
  const minute = Math.floor(Date.now() / 60000);
  let c = WATCHES.get(P);
  if (!c || c.minute !== minute) {
    c = { minute, watch: priceWatch(inputs(ctx), draftOf(ctx)) };
    WATCHES.set(P, c);
  }
  return c.watch;
}

/** A price watch drawn (a GW-A transfer row's details): with `move` {out, in}, that move's line (each player's arrow in
 *  FPL's colours: green rises, red drops) | null; without, the foot: the call to act (or what waiting costs or gains)
 *  and how old FPL's reading is, with a "Hide" when `wait` is given (it puts the watch away) | null. */
export function watchView(watch, { move = null, cls = '', wait = null } = {}) {
  if (!watch) return null;
  if (move) {
    const m = watch.moves.find((x) => x.out === Number(move.out) && x.in === Number(move.in));
    if (!m?.parts.length) return null;
    // the arrow is colour and shape only: the words after it say the direction ("very likely to rise")
    return h(
      `span.pw-move${cls}`,
      null,
      m.parts.flatMap((p, i) => [
        i ? ' · ' : null,
        h(
          'span',
          { 'aria-hidden': 'true', class: { 'pw-up': p.dir > 0, 'pw-down': p.dir < 0, 'pw-maybe': !p.sure } },
          p.text.slice(0, 1),
        ),
        p.text.slice(1),
      ]),
    );
  }
  if (!watch.line) return null;
  return h(
    `div.pw-foot${cls}`,
    { class: { act: watch.tone === 'act' }, role: watch.tone === 'act' ? 'status' : null },
    // the reading's time as the line's quiet tail, after its sentence without the full stop ("… gains £0.1m · as of 00:50")
    h(
      'p.pw-line',
      null,
      watch.note ? watch.line.replace(/\.$/, '') : watch.line,
      watch.note ? h('span.pw-note', null, ` · ${watch.note}`) : null,
    ),
    wait
      ? h('button.ah-lnk.pw-wait', { type: 'button', 'aria-label': COPY.watchWaitSaid, onClick: wait }, COPY.watchWait)
      : null,
  );
}

/** The avatar's letters (Ahead's header and the You sheet): the manager's initials, else the team's. */
export function initials(e) {
  const words = String(e?.manager || e?.team_name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const str = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2);
  return str.toUpperCase();
}

/** The rail's "reroute like Apple Maps" sweep from GW g on (after a Wish lands). */
export function reroute(g) {
  const ticks = [...document.querySelectorAll('.ah-tick[data-gw]')].filter(
    /** @returns {t is HTMLElement} */ (t) => t instanceof HTMLElement && Number(t.dataset.gw) >= g,
  );
  ticks.forEach((t, i) => {
    setTimeout(
      () => {
        t.classList.remove('reroute');
        void t.offsetWidth;
        t.classList.add('reroute');
      },
      (reduceMotion() ? 0 : 140) * i,
    );
  });
}
