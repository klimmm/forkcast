import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from './engine.js';
import { suite } from '../m/fixtures.test.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNS = path.resolve(HERE, '../../../runs');

const { test, skip, close, done } = suite();
const sameSet = (a, b, msg) =>
  assert.deepEqual(
    [...a].map(Number).sort((x, y) => x - y),
    [...b].map(Number).sort((x, y) => x - y),
    msg,
  );
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
}

// ---------------------------------------------------------------- a synthetic team (GW10, 2026)
// id, pos, club, price, xp for GW10..14, sell price when owned
const P = (id, pos, club, price, xp, sell) => ({
  id,
  name: `P${id}`,
  pos,
  club,
  price,
  xp,
  ...(sell !== undefined ? { sell_price: sell } : {}),
});
const flat = (v) => [v, v, v, v, v];
const SQUAD = [
  P(1, 'GK', 'ARS', 5.0, flat(4)),
  P(2, 'GK', 'BHA', 4.0, flat(1)),
  P(3, 'DEF', 'ARS', 6.0, [5, 5, 2, 5, 5]),
  P(4, 'DEF', 'ARS', 5.5, flat(4.5)),
  P(5, 'DEF', 'CHE', 5.0, flat(4)),
  P(6, 'DEF', 'LIV', 4.5, flat(3)),
  P(7, 'DEF', 'EVE', 4.0, flat(2)),
  P(8, 'MID', 'MCI', 10.0, flat(7)),
  P(9, 'MID', 'LIV', 8.0, flat(6)),
  P(10, 'MID', 'CHE', 7.0, flat(5)),
  P(11, 'MID', 'NEW', 6.0, flat(4)),
  P(12, 'MID', 'FUL', 5.0, flat(2)),
  P(13, 'FWD', 'MCI', 14.0, flat(8), 13.6),
  P(14, 'FWD', 'NEW', 7.0, flat(5)),
  P(15, 'FWD', 'BRE', 5.0, [3, 0, 3, 3, 3]),
];
const POOL = [
  P(20, 'MID', 'TOT', 6.5, flat(6)),
  P(21, 'MID', 'ARS', 6.5, flat(5.5)),
  P(22, 'FWD', 'CHE', 9.0, flat(6.5)),
  P(23, 'DEF', 'TOT', 4.5, flat(3.5)),
  P(24, 'MID', 'SUN', 12.0, flat(9)),
  P(25, 'GK', 'CRY', 4.5, flat(3)),
  P(26, 'MID', 'BOU', 4.5, flat(5)),
  P(27, 'FWD', 'SUN', 6.0, [6, 0, 6, 6, 6]),
];
const HORIZON = [10, 11, 12, 13, 14];
const base = (over = {}) => ({
  season: 2026,
  entry_id: 1,
  gw: 10,
  next_gw: 10,
  bank: 0.5,
  ft: 1,
  horizon: HORIZON,
  chips_available: ['wc', 'fh', 'bb', 'tc'],
  chips_used: [],
  squad: SQUAD.map((p) => ({ ...p, sell_price: p.sell_price ?? p.price, purchase_price: p.price })),
  ...over,
});
const players = { horizon: HORIZON, players: [...SQUAD, ...POOL].map(({ sell_price, ...p }) => p) };
const ev = (draft, over = {}, horizon = 5) => E.evaluate({ base: base(over), players, draft, horizon });
const gwOf = (r, gw) => r.gws.find((s) => s.gw === gw);
const draft0 = () => E.createDraft();

export {
  RUNS,
  test,
  skip,
  close,
  done,
  sameSet,
  deepFreeze,
  P,
  flat,
  SQUAD,
  POOL,
  HORIZON,
  base,
  players,
  ev,
  gwOf,
  draft0,
};
