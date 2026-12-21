// ahead.js: small shared view pieces (sheets reuse them)

import * as E from '../../plan/engine.js';
import { fmt } from '../../ui.js';
import { shirt } from '../../plan/kits.js';
import { COPY } from '../calls.js';
import { weekOf } from './core.js';
import { asksOf } from './edits.js';
import { SQUAD_CHIPS, approxAt, plansOf, weekRollOf } from './plans.js';
import { chipPins } from './rule-views.js';
import {
  CHIP_ROW,
  chipBests,
  chipCompare,
  chipSettled,
  halfEnd,
  plannedAt,
  squadWeek,
  withoutScoringChip,
} from './chip-evaluation.js';
import { chipPreps } from './chip-prep.js';

export { chipsAsked, chipBests, halfEnd, squadWeek, chipCompare, plannedAt, chipCheck } from './chip-evaluation.js';
export { PREPS, PREP, PREP_TIMING, prepKeep, prepItems, chipPreps, prepsWaiting } from './chip-prep.js';

// ---------------------------------------------------------------- small shared view pieces (sheets reuse them)

/** A kit shirt for a player id (kits.js; the GK kit by position). */
export const shirtOf = (L, id, size = 28) => shirt({ club: L.club(id), gk: L.pos(id) === 'GK', size });

/** A gain that beats the forecast's noise: green, a solid +, a filled button, a "Best". cmp {delta, label}: a compare
 *  result (its label: engine.verdictLabel against the noise), or a bare gap g as {delta: g, label: E.verdictLabel(g,
 *  noise)}. */
export const clearGain = (c) => !!c && c.delta > 0 && c.label !== 'coin';
/** A suggested plan row's green, solid + and filled Why button (plansOf's rows): the solver's own move for the week
 *  under your rules (plansOf `solver`: refusalRoads' root, or a move of it offered alone), the roll's row where the
 *  solver rolls; no threshold of any kind (owner, 2026-11-02: "remove all threshold and suggest what solver suggests"). */
export const plPays = (pl) => pl?.state === 'ready' && !!pl.solver;
/** What a checked choice's row, its spoken line and its card's note in his place say of the 2026-10-18 bar it doesn't
 *  pass where its number may not show it (plansOf `early`, a GW: "as good in GW9"; one that adds next to nothing when
 *  taken says so by its number, or by its Why sheet's "Your total" where that differs), else null. Pure. */
/** The head of GW g's row when it has no transfer says who left it empty, the week's status beside the goal
 *  (statusTok): no edit reaches it (`ink`: inkAt) "No transfers"; your Roll (`lock`: rollingAt) "Rolling ✓"; under the
 *  hold (`hold`) the week you roll, "Rolling" ("Rolling is best" is the corner's token: tokensOf), never "No transfers
 *  yet" (owner, 2026-10-26) nor "No transfer pays this week" (owner, 2026-10-18); off the hold (`off`: rollFacts;
 *  gwMode 'roll' too) a week Forkcast adds no transfer to "No transfers", one its plan leaves empty "Forkcast rolls
 *  GW8". Pure. */
export const emptyHead = (g, { ink = false, hold = false, off = false, lock = false } = {}) =>
  ink
    ? COPY.noTransfers
    : lock
      ? COPY.rollingOn
      : hold
        ? COPY.noTransferMade
        : off
          ? COPY.noTransfers
          : COPY.forkcastRolls(g);
/** The facts under a week with no transfer (the week line's second line, rollFacts), each with its spoken words: GW
 *  `gw`'s free transfers (`ft`), then its bank after the week's moves (owner, 2026-10-21; `bank`: w.bank, as Replace's
 *  header counts it) in FPL's word, "£0.8m ITB", then what rolling makes next week (`next`; none in the window's last
 *  GW): "2 FT · £0.8m ITB · 3 FT in GW10", read "2 free transfers, £0.8 million in the bank, 3 free transfers in
 *  gameweek 10". No bank below 0: a short one is bankWarn's words (after these, never both). Pure. → [[text, said]] */
export function factsWords({ gw, ft, next = null, bank = null }) {
  return [
    [COPY.ftNow(ft), COPY.ftNowSaid(ft)],
    itbWords(bank),
    next != null ? [COPY.rollKeeps(next, gw + 1), COPY.rollKeepsSaid(next, gw + 1)] : null,
  ].filter(Boolean);
}
/** A week's bank in FPL's word with its spoken words (factsWords; the week line's lead where its facts aren't drawn:
 *  bankLead), "£0.8m ITB": the solver's plan's, never an edit's ≈ estimate (owner, 2026-10-26); null for none or a
 *  short one (bankWarn's words). Pure. → [text, said] | null */
export function itbWords(bank) {
  const money = bank != null && bank >= -1e-9 ? fmt.money(Math.max(0, bank)) : null;
  return money ? [COPY.itb(money), COPY.itbSaid(money)] : null;
}
/** A roll's Why sheet line (openPlanWhy: a choice with no move or chip in GW g; owner, 2026-10-22): what it leads to
 *  next GW, "4 FT in GW9" (engine.nextFt with next week's grant), at the cap that rolling adds none; none in the
 *  window's last GW. Pure. → [text] */
export function rollFt(P, g, pl) {
  const w = weekOf(P, g),
    nx = P.gws.find((x) => x > g);
  if (pl.choice.moves.some((m) => m.gw === g) || pl.choice.chips?.[g] || !w || nx == null) return [];
  const ft = w.ft ?? 1,
    next = E.nextFt(ft, 0, E.ftGrant(P.season, nx));
  return [next > ft ? COPY.rollKeeps(next, nx) : COPY.rollCapped(ft, nx)];
}
/** GW w's facts on plan view P (factsWords): its free transfers, its bank, and the free transfers rolling makes next
 *  week (engine.nextFt, with next week's grant). Pure. → [[text, said]] */
export function weekFacts(P, w) {
  return factsWords({ gw: w.gw, ft: w.ft ?? 1, next: nextFts(P, w), bank: w.bank });
}
/** Next week's free transfers after week `w`; null in the window's last GW. */
export const nextFts = (P, w) =>
  w.gw < P.end ? E.nextFt(w.ft ?? 1, w.used ?? 0, E.ftGrant(P.season, w.gw + 1)) : null;

/** A chip's honest best GW: final and clear, else null. The one rule for its choice's week (plansOf) and the chip
 *  toast's "less than GW9" (owner, 2026-10-10: no mark on a week that only ties the next). */
export const honestBest = (src, c) => (src.best[c]?.final && src.best[c].clear ? src.best[c] : null);
/** A new forecast's preparations come in after its plan, and while any week of a chip's still solves it has no honest
 *  best week. So the last one seen for the team and GW A (entry:GW A → {chip: best}) stands until the newer
 *  preparations of that chip are all in; then their own verdict. The
 *  suggested plans' chip week (plansOf) → the honest best | null */
const CHIP_KEPT = new Map();
export const keptBest = (P, src, c, g) => {
  // over GW g's half of the window, as every chip's best week is (halfBests)
  const { here, best } = halfBests(P, src, g);
  const k = `${P.entry}:${P.A}:${here[0]}`;
  if (!CHIP_KEPT.has(k)) CHIP_KEPT.set(k, {});
  const kept = CHIP_KEPT.get(k);
  if (here.some((x) => src.at(c, x).state === 'solving')) return here.includes(kept[c]?.gw) ? kept[c] : null;
  kept[c] = honestBest({ best }, c);
  return kept[c];
};
/** The week the pitch offers Wildcard or Free Hit `c` in (plansOf's squadOk: its kept honest best of the preparations
 *  `src`, where it beats not playing it past the noise) → that best | null. One rule for the pitch's chip week and the
 *  Chips sheet's best week (chipStates). */
export const chipWeekOf = (P, src, c, g) => {
  const b = keptBest(P, src, c, g);
  return b && clearGain(b) ? b : null;
};
/** GW g's half of the window (`here`) and each chip's best week inside it (chipBests over src.at): the Chips sheet's
 *  and the chip toast's rival weeks, a chip being one per half. */
export const halfBests = (P, src, g) => {
  const half = halfEnd(P);
  const here = P.gws.filter((x) => x <= half === g <= half);
  return { here, best: src ? chipBests(src.at, here, P.noise) : null };
};

/** The GW a chip played in GW g comes back (the second half's first, halfEnd), null in the second half: Chips…'s "back
 *  GW20" and a Wildcard's or Free Hit's Why sheet's "next one GW20" (COPY.chipUses). */
export const chipBack = (P, g) => (g <= halfEnd(P) ? halfEnd(P) + 1 : null);
/** The chips GW g may play: each one still available in g's half (a used one is left out), in CHIP_ROW's order. The
 *  entry's chips_available is GW A's half's stock (the solver's ChipAuto.stock), so it counts only there
 *  (engine.canUseChip); in the other half only the chips played there do. */
export const chipsAvail = (P, g) => {
  const e = P.b.entry;
  if (g === P.A && e.active_chip) return [];
  const half = halfEnd(P);
  const here = (x) => x <= half === g <= half;
  return CHIP_ROW.filter(
    (c) =>
      !(e.chips_used || []).some((u) => u.chip === c && here(u.gw)) &&
      (!here(P.A) || (e.chips_available || []).includes(c)),
  );
};
/**
 * A Free Hit or Wildcard week's gain against the shared no-chip plan (chipPreps), with the edit's previous plan
 * (chipTold) available while the comparison is prepared and your rules stand. Under
 * your team as it is, against rolling instead (chipWeekGain; owner, 2026-10-22). Bench Boost and Triple Captain
 * compare the current lineup with the same lineup without that chip, using the shared points calculation. They
 * need neither a separate solve nor the temporary edit receipt, including after a reload or a lineup change.
 */
const CHIP_GAINS = new WeakMap();
// entry:GW A → {sig, by: Map(g → the chip toast's cmp)}: kept while your rules and the hold stand (keyed on them, not
// the plan memory, which every emit makes afresh)
const CHIP_TOLD = new Map();
const toldSig = (P) => JSON.stringify([P.b.version, P.gws, !!P.mem?.hold, asksOf(P)]);
export const chipTold = (Q, g, cmp) => {
  if (!Q?.mem || typeof Q.mem !== 'object') return;
  const k = `${Q.entry}:${Q.A}`,
    sig = toldSig(Q);
  if (CHIP_TOLD.get(k)?.sig !== sig) CHIP_TOLD.set(k, { sig, by: new Map() });
  CHIP_TOLD.get(k).by.set(g, cmp);
};
const toldOf = (P, g) => {
  const t = CHIP_TOLD.get(`${P.entry}:${P.A}`);
  return t?.sig === toldSig(P) ? t.by.get(g) : null;
};
export function chipGain(ctx, P, g) {
  const w = weekOf(P, g);
  if (squadWeek(w)) {
    const ref = chipPreps(ctx, P).baseline?.(g);
    return (ref?.state === 'ready' && chipCompare(ctx, P, g, P, ref.plan)) || toldOf(P, g);
  }
  if (w?.chip !== 'bb' && w?.chip !== 'tc') return null;
  let by = CHIP_GAINS.get(P);
  if (!by) {
    by = new Map();
    CHIP_GAINS.set(P, by);
  }
  if (!by.has(g)) by.set(g, chipCompare(ctx, P, g, P, withoutScoringChip(P, g)));
  return by.get(g);
}
/** Your Wildcard or Free Hit week's number (the week line's, Chips…'s row; owner, 2026-10-22): under your team as it is
 *  your chip's plan against the week's roll plan, Forkcast's later moves on both sides (weekRollOf, weekGain; vsRollOf
 *  in plansOf's chipOf), `wait` while either still solves (plansOf `pending`); off the hold against not playing it
 *  (chipGain). `listed`: the week's list (plansOf; Chips…: plansListed, no solve asked) → {cmp | null, wait, vs: its
 *  baseline's words | null} */
export function chipWeekGain(ctx, P, g, listed = (x) => plansOf(ctx, P, x)) {
  if (!P.mem?.hold) return { cmp: chipGain(ctx, P, g), wait: false, vs: null };
  const r = weekRollOf(ctx, P, weekOf(P, g), listed);
  return { cmp: r, wait: !r && !approxAt(P, g) && !!listed(g)?.pending, vs: r ? COPY.planVsRoll : null };
}
/** A player's forecast for GW g as the pitch draws it (pitch.xpAt on the bundle's row, fmt.pts), '–' when none: the
 *  why line, the week line and the player sheet's rows read this one number. */
export const xpShown = (ctx, id, g) => {
  const d = ctx.data;
  const x = ctx.pitch?.xpAt?.(d?.byId?.get(Number(id)), g, d?.xpGws);
  return x == null ? '–' : fmt.pts(x);
};
/** The Chips sheet's rows, in stable order. Every gain compares with the same plan with no chip in GW g,
 * over that week's forecast window. The source also uses that baseline to choose each chip's best week.
 * Selected BB/TC need no solve; selected FH/WC wait for the shared no-chip reference. */
export function chipStates(ctx, P, g, src = null) {
  const w = weekOf(P, g),
    half = halfEnd(P),
    avail = chipsAvail(P, g);
  const used = P.b.entry?.chips_used || [];
  const { here, best } = halfBests(P, src, g);
  const last = here[here.length - 1],
    after = last < (g <= half ? half : E.LAST_ROUND) ? last : null;
  return CHIP_ROW.map((c) => {
    if (g === P.A && c === P.b.entry?.active_chip) return { chip: c, state: 'on', fixed: true };
    if (w?.chip === c) {
      const mine = chipPins(P).some((x) => x.chip === c && x.gw === g);
      if ((P.mark ?? P.approx).has(g)) return { chip: c, state: 'on', mine, solving: true };
      if (!SQUAD_CHIPS.has(c)) return { chip: c, state: 'on', mine, cmp: chipGain(ctx, P, g) };
      const base = src?.baseline?.(g);
      return {
        chip: c,
        state: 'on',
        mine,
        cmp: base?.state === 'ready' ? chipCompare(ctx, P, g, P, base.plan) : null,
        solving: base?.state === 'solving',
      };
    }
    if (!avail.includes(c)) {
      const u = used.find((x) => x.chip === c && x.gw <= half === g <= half);
      return { chip: c, state: 'off', at: u?.gw ?? null, back: chipBack(P, g) };
    }
    const at = plannedAt(P, c, g);
    if (at != null) return { chip: c, state: 'moved', at };
    const pre = src?.at(c, g);
    return {
      chip: c,
      state: w?.chip ? 'swap' : 'free',
      instead: w?.chip ?? null,
      cmp: pre?.state === 'ready' ? pre.cmp : null,
      solving: pre?.state === 'solving',
      best: best ? honestBest({ best }, c) : null,
      top: best?.[c] ?? null,
      final: !!src && here.every((x) => chipSettled(src.at(c, x))) && here.some((x) => src.at(c, x).state === 'ready'),
      wait: src ? chipWait(src, c, here) : null,
      after,
    };
  });
}
/** Chip c's checks over the weeks `here` while any still runs, as Add a player's line counts its own: the week out (one
 *  already asked, else the first still waiting), its place among the weeks checked (measured, running or failed with a
 *  reason), and when the first went out (src.asked, ms; null before any has) → {g, i, n, t0} | null. */
function chipWait(src, c, here) {
  const need = here.filter((x) => {
    const s = src.at(c, x);
    return s.state !== 'none' || !!s.error;
  });
  const left = need.filter((x) => src.at(c, x).state === 'solving');
  if (!left.length) return null;
  const asked = need.map((x) => src.asked?.(c, x)).filter((t) => t != null);
  // (`part`: a week of the span nobody asked for, so no best week can come of these checks: chipSettled)
  return {
    g: left.find((x) => src.asked?.(c, x) != null) ?? left[0],
    i: need.length - left.length + 1,
    n: need.length,
    t0: asked.length ? Math.min(...asked) : null,
    ...(here.some((x) => src.at(c, x).unasked) ? { part: true } : {}),
  };
}
