import * as C from './calls.js';
import { inputsOf } from './calls-test-kit.mjs';
import { BUNDLE_383130, TAVERNIER } from './fixtures.test.mjs';

// ---------------------------------------------------------------- price watch (FPL's price changes before GW A)

// Tue 6 Oct 2026 12:00 UTC; FPL's next three price changes (00:00 UK = 23:00 UTC in BST); GW6's deadline Sat 10:00 UTC
export const PW_NOW = Date.UTC(2026, 9, 6, 12) / 1000;
export const PW_NIGHTS = [6, 7, 8].map((d) => Date.UTC(2026, 9, d, 23) / 1000);
export const PW_DEADLINE = Date.UTC(2026, 9, 10, 10) / 1000;
export const MSK = 'Europe/Moscow'; // the viewer: 02:00 their time
/**
 * BUNDLE_383130 with FPL's projections (api/data.py _market: price_watch [[likelihood, %] offsets 0-2], lock, calibration),
 * the nights (meta) and the entry's stepped sale prices (api/entry.py: the solver's net_at at price ± £0.1m, given here
 * as the server computes them). watch {id: {l: [l0, l1, l2], locked, calib}}; sale {id: {sell, up, down}}; bank;
 * prices {id: £m}. Tavernier (the GW-A sale) is £6.1m bought at £6.0m: sells for £6.0m, £6.1m after a rise (profit 2,
 * half kept), still £6.0m after a fall (profit 0). fresh {watch, asOf}: the bundle's prices block (FPL's reading since
 * the snapshot, api/data.py price_block, the players it names) and its time (meta.prices_as_of).
 */
export function pwCtx({
  watch = {},
  sale = {},
  bank = null,
  prices = {},
  asOf = PW_NOW - 2 * 3600,
  fresh = null,
} = {}) {
  const b = structuredClone(BUNDLE_383130);
  Object.assign(b.meta, { deadline_epoch: PW_DEADLINE, price_change_deadlines: PW_NIGHTS, price_change_as_of: asOf });
  const f = b.players.fields;
  f.push('price_watch', 'price_locked_until', 'price_calibrating');
  const proj = (w) => (w.l || [0, 0, 0]).map((l) => [l, l * 20]);
  for (const r of b.players.rows) {
    const id = Number(r[0]);
    const w = watch[id] || {};
    if (prices[id] != null) r[f.indexOf('price')] = prices[id];
    r.push(proj(w), w.locked ?? null, w.calib ?? false);
  }
  if (fresh) {
    b.prices = {
      fields: ['id', 'price_change_pct', 'price_watch', 'price_locked_until', 'price_calibrating'],
      rows: Object.entries(fresh.watch).map(([id, w]) => [
        Number(id),
        proj(w)[0][1],
        proj(w),
        w.locked ?? null,
        w.calib ?? false,
      ]),
    };
    b.meta.prices_as_of = fresh.asOf;
  }
  const SALE = { [TAVERNIER]: { sell: 6.0, up: 6.1, down: 6.0 }, ...sale };
  for (const s of b.entry.squad)
    Object.assign(
      s,
      { sell_price_up: SALE[s.id]?.up ?? s.sell_price, sell_price_down: SALE[s.id]?.down ?? s.sell_price - 0.1 },
      SALE[s.id] ? { sell_price: SALE[s.id].sell } : {},
    );
  if (bank != null) b.entry.bank = bank;
  const ctx = inputsOf(b);
  return { ctx, draft: C.planFromRoad(ctx, ctx.roads.base).draft };
}
export const pw = (o, opts = {}) => {
  const { ctx, draft } = pwCtx(o);
  return C.priceWatch(ctx, draft, { now: PW_NOW, tz: MSK, ...opts });
};
export const ALL5 = { l: [5, 5, 5] };
