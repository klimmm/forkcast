// Pin kinds, solver window encoding, and the shared constraint primitives.

import * as E from '../../plan/engine.js';
import { fin } from '../../ui.js';

export const SQUAD = Object.values(E.POS_LIMITS).reduce((s, [n]) => s + n, 0); // 15: engine.POS_LIMITS' squad counts

export const num = (v) => (fin(v) ? Number(v) : null);
export const ids = (xs) => (Array.isArray(xs) ? xs.map(Number).filter(Number.isFinite) : []);
export const range = (a, b) => (b >= a ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []);

/** A pin's kind (an older 'fork' is a Roll when its id is 'roll:<gw>', else a hits rule). */
export const kindOf = (p) => (p?.kind === 'fork' ? (String(p.id).startsWith('roll:') ? 'roll' : 'hits') : p?.kind);
/** Whether a pin is a Roll ('roll:<gw>'). */
export const isRoll = (p) => !!p && (kindOf(p) === 'roll' || String(p.id).startsWith('roll:'));
/** One of your exact moves (a sale with its buy, a slide): what the hold keeps in its week (holdOf, pinRoll's cap). */
export const isExact = (p) => (kindOf(p) === 'sell' && p.in != null) || kindOf(p) === 'slide';
/** Your exact moves of `list` made in GW g → [Pin]. */
export const exactAt = (list, g) => (list || []).filter((p) => p && isExact(p) && num(p.gw) === Number(g));
/** The exact moves of yours a Roll keeps in its GW (pinRoll's k); 0: no transfers. */
export const rollKeeps = (p) => num(p?.caps?.[p.gw]) ?? 0;

const TOKEN = /^(\d{1,10})@(\d{1,2})-(\d{1,2})$/; // api/mobile.py _TOKEN: a scoped id@a-b window

/** "id@a-b,…" (or [[id, a, b]]) → [[id, a, b]]. A bare "@g" would mean g..38 (player_data.py:960-964): refused. */
export function parseSpans(spec) {
  if (Array.isArray(spec)) return spec.map(([p, a, b]) => [Number(p), Number(a), Number(b)]);
  const out = [];
  for (const tok of String(spec ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)) {
    const m = TOKEN.exec(tok);
    if (!m) throw new Error(`pins: ${tok} is not an id@a-b window`);
    out.push([Number(m[1]), Number(m[2]), Number(m[3])]);
  }
  return out;
}

/** [[id, a, b]] → "id@a-b,…" sorted by (id, a), touching windows joined (as api/mobile.py pins(): equal plans give
 *  equal argv). */
export function spanString(spans) {
  const merged = [];
  const sorted = parseSpans(spans).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  for (const [p, a, b] of sorted) {
    const last = merged.at(-1);
    if (last && last[0] === p && a <= last[2] + 1) last[2] = Math.max(last[2], b);
    else merged.push([p, a, b]);
  }
  return merged.map(([p, a, b]) => `${p}@${a}-${b}`).join(',');
}

/** A pin's hit caps over GW from..to: [[gw, cap]] (its `hits` map; an older window-wide `max_hits`: every GW). */
export const capsOf = (pin, from, to) =>
  (pin.hits
    ? Object.entries(pin.hits).map(([g, n]) => [Number(g), num(n) ?? 0])
    : (num(pin.max_hits) ?? 0) > 0
      ? range(from, to).map((g) => [g, Number(pin.max_hits)])
      : []
  ).filter(([g]) => g >= from && g <= to);

/** A transfer refused, `out` for `inn` in GW g alone (Show another; owner, 2026-11-05, "not rice for mbeumo"): no window
 *  of its own, so `inn` can still come for someone else and `out` go for someone else (values.not_for: --not-for-gw). */
export const refusedMoves = (p) => p.moves ?? [{ out: p.out, in: p.player }];
export const refusalKey = (moves) =>
  moves
    .map((m) => `${m.out}:${m.in}`)
    .sort()
    .join('+');

/** The bank the newest cash pin of `list` plans from (tenths), or null. */
export const cashOf = (list) =>
  list.reduce((cash, pin) => (pin && num(pin.cash) !== null ? num(pin.cash) : cash), null);
