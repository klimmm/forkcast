// Read-only views of Ahead's pin windows, scope, and eligible players.

import { hitCap } from '../../calls.js';
import { barredAt, composePins, parseSpans, pinChip, pinConflicts, ruleText } from '../../memory.js';
import { solverWeeks, span, squadBefore, sum } from '../core.js';

/** A Keep's or a veto's two scopes in words, {gw, all}: Keep · "GW8 only" | "GW8–9" (COPY.span); Not · "Not in GW8" |
 *  "Never" (a rule chip's sheet). */
export const scopeLabels = (kind, g, end) =>
  kind === 'keep' ? { gw: `GW${g} only`, all: span([g, end]) } : { gw: `Not in GW${g}`, all: 'Never' };

/**
 * The buys the phone may guess for an edit: buyable players of `pos` the plan doesn't have, never one your rules keep
 * out from GW `from` on (barred) nor one of `not`, best xP over the solver window first: [id] (at most `limit`).
 */
export function buyCandidates(
  P,
  {
    pos,
    from,
    not = [],
    limit = 25,
  } = /** @type {{pos?: string, from?: number, not?: (string|number)[], limit?: number}} */ ({}),
) {
  const have = new Set(P.weeks.flatMap((w) => w.squad));
  const no = new Set([...barred(P, from), ...not.map(Number)]);
  const gws = solverWeeks(P, from ?? P.A);
  const gain = (r) => sum(gws.map((gw) => P.L.xp(Number(r.id), gw) ?? 0));
  return P.d.rows
    .filter((r) => r.buyable && P.L.pos(r.id) === pos && !have.has(Number(r.id)) && !no.has(Number(r.id)))
    .sort((a, b) => gain(b) - gain(a))
    .slice(0, limit)
    .map((r) => Number(r.id));
}

/** Your asks: every pin but the road's, oldest first. */
export const asksOf = (P) => (P?.pins || []).filter((p) => p.id !== 'road' && p.id !== 'hold' && p.id !== 'hits');
/** Your pins of `kind` about player `id` (vetoes, Nevers, Keeps, sales, wishes: F11 lets one GW's stand beside another). */
export const pinsOf = (P, kind, id) =>
  asksOf(P).filter((p) => Number(p.player) === Number(id) && [].concat(kind).includes(p.kind));
/** The GWs a pin holds its player in or keeps him out of: [a, b] (null without a window). */
export const windowOf = (p) => {
  const w = [...parseSpans(p.must || []), ...parseSpans(p.excl || [])].filter(([id]) => id === Number(p.player));
  return w.length ? [Math.min(...w.map(([, a]) => a)), Math.max(...w.map(([, , b]) => b))] : null;
};
/** Whether two pins' windows share a GW (F11: a GW6-only keep never clashes with a sale from GW8). */
export const overlaps = (p, q) => {
  const a = windowOf(p),
    b = windowOf(q);
  return !!a && !!b && a[0] <= b[1] && b[0] <= a[1];
};
/** Your pins of `kind` about `id` whose weeks meet `pin`'s, but `pin` itself: their ids. A Keep or a veto replaces
 *  these (one rule per player). */
export const meeting = (P, kind, id, pin) =>
  pinsOf(P, kind, id)
    .filter((q) => q.id !== pin.id && overlaps(q, pin))
    .map((q) => q.id);
/** Your asks `pin` contradicts: the older ones whose cells it takes the other way over the planned GWs
 *  (memory.pinConflicts) → [Pin]. They go with the edit. */
export const clashing = (P, pin, asks = asksOf(P)) => [
  ...new Set(
    pinConflicts(asks, pin, { from: P.A, to: P.end, into: (g) => squadBefore(P, g) })
      .map((c) => c.pin)
      .filter((q) => q && q.id !== 'hold'),
  ),
];
/** A rule in words (memory.ruleText) as the plan's chips say it, scoped against the planned GWs (P: a plan view or
 *  info). */
export const ruleOf = (P, p) =>
  ruleText(p, P.L.name, { end: P.end, start: P.A, cap: hitCap(P.base), hold: !!P.mem?.hold });
/** Your pin of `kind` about player `id` (a veto, Never, Keep, sale or wish) — one whose window covers GW `gw` when
 *  given — or null. */
export const pinOf = (P, kind, id, gw = null) =>
  pinsOf(P, kind, id).find((p) => gw == null || overlaps(p, { player: id, must: [[Number(id), gw, gw]] })) ?? null;
/** The players your pins keep out in any GW from..to (memory.barredAt), but not the player a sale of yours sells from a
 *  later GW (he can come in before it), nor its buy before it (laterBuys). */
/** The transfers you refused in GW g (memory.pinNotFor): "out>in". */
export const refusedAt = (P, g) =>
  new Set(
    P.pins.filter((p) => p.kind === 'notfor' && !p.moves && Number(p.gw) === g).map((p) => `${p.out}>${p.player}`),
  );
export const barred = (P, from, to = P.end) =>
  barredAt(
    P.pins.map((p) =>
      p.kind === 'sell' && Number(p.gw) > from
        ? { ...p, in: null, excl: (p.excl || []).filter(([id]) => Number(id) !== Number(p.player)) }
        : p,
    ),
    from,
    to,
  );
/** The players your Keeps hold in GW g or later: Map(id → the first such GW). A sale from GW g has him out from g on,
 *  so a Keep of him then or later forbids it, in every sale the phone picks itself; a sale you choose takes the Keep
 *  back, named. */
export function keptFrom(P, g) {
  const out = new Map();
  for (const id of new Set(
    asksOf(P)
      .filter((p) => p.kind === 'keep')
      .map((p) => Number(p.player)),
  )) {
    const x = P.gws.find((y) => y >= g && pinOf(P, 'keep', id, y));
    if (x != null) out.set(id, x);
  }
  return out;
}
/** The players your Keeps hold in each GW from g on of a plan that plays `chip` in GW g (null: none there, your own
 *  taken back) and your chip rules' chips in the other weeks (memory.composePins). A Wildcard's or Free Hit's squad
 *  keeps each of them. → [[id, GW]] */
export function keptCells(P, g, chip = null) {
  const asks = asksOf(P),
    keeps = new Set(asks.filter((p) => p.kind === 'keep').map((p) => p.id));
  if (!keeps.size) return [];
  const { cells } = composePins([...asks, pinChip(g, chip)], { from: g, to: P.end });
  return [...cells].flatMap(([id, by]) =>
    [...by].filter(([, c]) => c.want === 'in' && keeps.has(c.pin)).map(([x]) => [id, x]),
  );
}
/** The asks of yours that keep `id` out in GW g or after, or in any planned GW without g, newest first; barringRule,
 *  the newest | null: a list that leaves him out says why in that rule's chip words ("Not Groß · all weeks"). */
export const barringRules = (P, id, g = null) =>
  rulesOf(P).filter((p) =>
    parseSpans(p.excl || []).some(([x, a, b]) => x === Number(id) && a <= P.end && b >= (g ?? P.A)),
  );
export const barringRule = (P, id, g = null) => barringRules(P, id, g)[0] ?? null;

/** Your rules as the Week sheet lists them (RULES_V2 §4): every ask, newest first. */
export const rulesOf = (P) => [...asksOf(P)].reverse();
