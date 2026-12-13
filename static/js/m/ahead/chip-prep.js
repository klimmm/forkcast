// Prepare chip plans and their no-chip references through one speculative solve queue.

import { attach, pinChip, solveKept } from '../memory.js';
import { chipRoads, keepChipRoad } from '../memory/chip-cache.js';
import { asYours, bump, isFrozen, leftBehind, memOf, plan, valuesFor, valuesKey, weekOf } from './core.js';
import { chipEdit, chipOffParts } from './edits.js';
import {
  CHIP_ROW,
  chipBests,
  chipCheck,
  chipCompare,
  chipsAsked,
  plannedAt,
  squadWeek,
  withoutScoringChip,
} from './chip-evaluation.js';

/** Preparations, per values key (valuesKey): the Road, or 'error' (not asked again). PREP: the plan memory they serve
 *  (`mem`), the one in flight ({key}), the look-again timer, and when a refused ask may go again (`until`, ms).
 *  PREP_ASKED: when each was first asked (ms; chipWait's clock). */
export const PREPS = new Map();
const PREP_ASKED = new Map();
export const PREP = { mem: null, flight: null, timer: null, due: 0, until: 0, gen: 0 }; // gen: bumped by each landing (chipPreps' views); due: the timer's
const PREPS_MAX = 96;
// your plan healing, this browser's speculative slot busy, a preparation superseded (Add a player's pill dropped too:
// sheets/wish.js askAgainWhileDropped)
// (an object, as memory.js TIMING: the suites shorten it; again: a Wish took the slot or the queue was full, hold: the
// plan service refused one, busy, or was away)
export const PREP_TIMING = { again: 1500, hold: 30000 };
/** A preparation landed (pumpPreps; a Wildcard or Free Hit row of it, plansOf's `land`): kept, the newest PREPS_MAX,
 *  and chipPreps' views made again (a landing counts only under the rules it was made for). */
export function prepKeep(key, got) {
  PREPS.set(key, got);
  while (PREPS.size > PREPS_MAX) PREPS.delete(PREPS.keys().next().value);
  PREP.gen++;
}

/** What the chip preparations of a plan view are made of besides the data (PREP_MEMO's key): its version, whether you may
 *  edit, GW A, your pins (what they ask: never when or in which words) and the chip each GW of your plan plays. */
const PREP_SIGS = new WeakMap();
function prepSig(P) {
  if (!PREP_SIGS.has(P)) {
    const pins = P.pins.map(({ at, label, ...p }) => p);
    PREP_SIGS.set(P, JSON.stringify([P.b.version, P.editable, P.A, pins, P.weeks.map((w) => w.chip ?? null)]));
  }
  return PREP_SIGS.get(P);
}
/** Per derived data and prepSig (the newest few): {slots, items} once made, so a re-draw under the same rules never
 *  makes them again (16 valuesFor each time the chip row drew). */
const PREP_MEMO = new WeakMap();
const PREP_MEMO_MAX = 8;
function prepMemo(ctx, P) {
  const sig = prepSig(P);
  let by = PREP_MEMO.get(ctx.data);
  if (!by) {
    by = new Map();
    PREP_MEMO.set(ctx.data, by);
  }
  let m = by.get(sig);
  if (!m) {
    m = { slots: null, items: null, made: null };
    by.set(sig, m);
    while (by.size > PREP_MEMO_MAX) by.delete(by.keys().next().value);
  }
  return m;
}

/** The chip × GW slots a tap may plan with your pins (prepItems without their values): every chip of the row your plan
 *  doesn't play (plannedAt) that chipCheck allows, in every GW → [{chip, gw, taken (your plan plays another chip that
 *  GW)}]; none off line. */
function prepSlots(ctx, P) {
  const m = prepMemo(ctx, P);
  if (m.slots) return m.slots;
  if (!P.editable || !ctx.api?.solve) {
    m.slots = [];
    return m.slots;
  }
  const taken = new Set(P.weeks.filter((w) => w.chip).map((w) => w.gw));
  // a frozen week's chip is held: nothing to prepare there (isFrozen)
  m.slots = P.gws
    .filter((g) => !isFrozen(P, g))
    .flatMap((g) => [
      ...(squadWeek(weekOf(P, g)) ? [{ chip: null, gw: g, reference: true }] : []),
      ...CHIP_ROW.filter((c) => plannedAt(P, c) == null && chipCheck(ctx, P, c, g).ok).map((c) => ({
        chip: c,
        gw: g,
        taken: taken.has(g),
      })),
    ]);
  return m.slots;
}

/** The chips a tap may plan, prepared with your pins (chipPreps): prepSlots with the values of exactly the tap's edit
 *  (chipEdit → valuesFor) and their key → [{chip, gw, taken, values, key}], memoised per rules (prepMemo). */
export function prepItems(ctx, P) {
  const m = prepMemo(ctx, P);
  if (m.items) return m.items;
  try {
    m.items = prepSlots(ctx, P).map((x) => {
      const e = x.reference ? chipOffParts(P, x.gw) : chipEdit(P, x.gw, x.chip);
      if (x.reference) e.pins = [...e.pins, pinChip(x.gw, null)];
      const values = valuesFor(ctx, e.pins, e.drop);
      return { ...x, edit: e, values, key: valuesKey(P, values) };
    });
    const keys = new Set(m.items.map((x) => x.key));
    for (const { key, road } of chipRoads(ctx.api?.local, P.entry)) {
      if (keys.has(key) && !PREPS.has(key)) prepKeep(key, road);
    }
  } catch (e) {
    console.error('Forkcast: chip preparations', e);
    m.items = [];
  }
  return m.items;
}

/**
 * Each chip × GW's plan (F12, F14), prepared with your rules (P.pins: yours, memory's derived hold or hits pin; none:
 * the model's plan with that chip): the phone solves, in the background, each chip × GW a tap may plan (prepItems: exactly the tap's pins, so the tap finds the road at once, memory.offer, or its heal joins
 * the solve in flight), the viewed GW's chips first, then from GW A on. One at a time (purpose 'chipprep':
 * speculative, not counted in the plan service's hourly quota), once your plan has landed and while no Wish or options
 * solve of this browser holds the speculative slot (a superseded or refused one is asked again later, never an error
 * toast). Kept per values (PREPS), so new rules start over. Each is measured against the same no-chip plan for its GW (baseline),
 * and reading it asks for the next. → {at(chip, gw) → {state: 'ready' (road, cmp) | 'solving' | 'none'}, best, items,
 * asked(chip, gw) → when first asked (ms) | null}
 */
const PREP_VIEW = new WeakMap();
export function chipPreps(ctx, P = plan(ctx)) {
  if (!P) return { at: () => ({ state: 'none' }), best: {}, items: [] };
  let r = PREP_VIEW.get(P);
  const ak = chipsAsked(ctx).join();
  if (r?.gen !== PREP.gen || r.ak !== ak) {
    const items = prepItems(ctx, P);
    const by = new Map(items.map((x) => [`${x.chip}@${x.gw}`, x]));
    // (never memoised: the one in flight was asked after this view was made)
    const asked = (c, g) => PREP_ASKED.get(by.get(`${c}@${g}`)?.key) ?? null;
    const bases = new Map();
    const baseline = (g) => {
      if (!bases.has(g)) {
        const it = by.get(`null@${g}`),
          got = it ? PREPS.get(it.key) : null;
        bases.set(
          g,
          !squadWeek(weekOf(P, g))
            ? { state: 'ready', plan: withoutScoringChip(P, g) }
            : got?.weeks
              ? { state: 'ready', plan: asYours(ctx, got) }
              : got
                ? { state: 'none', error: got }
                : { state: 'solving' },
        );
      }
      return bases.get(g);
    };
    const memo = new Map();
    const at = (c, g) => {
      const k = `${c}@${g}`;
      if (!memo.has(k)) {
        // (one of a GW whose chips nobody asked for: none, `unasked`)
        const asked = chipsAsked(ctx).includes(g),
          it = asked ? by.get(k) : null;
        const got = it ? PREPS.get(it.key) : null;
        const base = baseline(g);
        const cmp = got?.weeks && base.state === 'ready' ? chipCompare(ctx, P, g, asYours(ctx, got), base.plan) : null;
        memo.set(
          k,
          !it
            ? { state: 'none', ...(!asked && by.has(k) ? { unasked: true } : {}) }
            : P.healing
              ? { state: 'solving' }
              : cmp
                ? { state: 'ready', road: got, cmp }
                : (got && !got.weeks) || base.error
                  ? { state: 'none', error: base.error ?? got }
                  : got?.weeks && base.state === 'ready'
                    ? { state: 'none', error: 'Incomplete chip comparison' }
                    : { state: 'solving' },
        );
      }
      return memo.get(k);
    };
    r = { at, asked, baseline, best: chipBests(at, P.gws, P.noise), items, gen: PREP.gen, ak };
    PREP_VIEW.set(P, r);
  }
  pumpPreps(ctx, P, r.items);
  return r;
}

/** Ask for the next preparation not yet answered (chipPreps), unless one is in flight; else look again later. */
function pumpPreps(ctx, P, items) {
  // another page memory's flight or wait (the team was signed out of) never holds this one's back
  if (PREP.mem !== memOf(ctx)) Object.assign(PREP, { mem: memOf(ctx), flight: null, until: 0 });
  if (PREP.flight || leftBehind(ctx, P)) return;
  const viewed = Number(ctx.store.get('gw'));
  const order = (x) => (x.gw === viewed ? 0 : 4) + (x.reference ? 0 : x.taken ? 2 : 1);
  const asked = chipsAsked(ctx);
  // The viewed card needs its no-chip reference even when Chips hasn't been opened.
  const next = items
    .filter((x) => ((x.reference && x.gw === viewed) || asked.includes(x.gw)) && !PREPS.has(x.key))
    .sort((a, b) => order(a) - order(b) || a.gw - b.gw)[0];
  if (!next) return;
  // your plan's heal first; a Wish this browser is solving keeps the speculative slot (api.solve would
  // supersede it); a refused ask waits
  const wait = P.healing || ctx.api.slotBusy?.('spec') ? PREP_TIMING.again : Math.max(0, PREP.until - Date.now());
  if (wait > 0) {
    prepAgain(ctx, wait);
    return;
  }
  const flight = { key: next.key };
  PREP.flight = flight;
  const ours = () => PREP.flight === flight;
  if (!PREP_ASKED.has(next.key)) PREP_ASKED.set(next.key, Date.now());
  while (PREP_ASKED.size > PREPS_MAX) PREP_ASKED.delete(PREP_ASKED.keys().next().value);
  solveKept(ctx.api, { entry: Number(P.entry), purpose: 'chipprep', values: next.values })
    .then(
      (res) => {
        if (res.road || res.state === 'error') {
          prepKeep(next.key, res.road ?? 'error');
          if (res.road && res.version != null && res.version === P.b.version)
            keepChipRoad(ctx.api?.local, P.entry, next.key, res.road);
          if (next.reference && ours() && attach()?.ctx === ctx) bump(ctx);
        } else if (ours()) PREP.until = Date.now() + PREP_TIMING.again; // superseded (a Wish took the slot) or cancelled (a full queue)
      },
      () => {
        if (ours()) PREP.until = Date.now() + PREP_TIMING.hold;
      },
    ) // busy (429) or away: later
    .finally(() => {
      if (PREP.flight === flight) PREP.flight = null;
      prepAgain(ctx, 0); // and asks for the next
    });
}

/** A chip preparation of plan view P still to ask (chipPreps): the next week's preparation leaves it the speculative
 *  slot (forkPump, prepNext). */
export const prepsWaiting = (ctx, P) => prepItems(ctx, P).some((x) => !PREPS.has(x.key));

/** chipPreps again in `ms`, for this page's memory only (a sign-out, or a test's release, ends the loop). */
function prepAgain(ctx, ms) {
  clearTimeout(PREP.timer);
  PREP.due = Date.now() + ms;
  PREP.timer = setTimeout(() => {
    PREP.timer = null;
    if (attach()?.ctx === ctx) chipPreps(ctx);
  }, ms);
}
