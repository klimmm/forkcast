import assert from 'node:assert/strict';
import * as E from './engine.js';
import { test, close, SQUAD, HORIZON, base, players, ev, gwOf, draft0 } from './engine-test-kit.mjs';

// ---------------------------------------------------------------- free transfers and hits

test('FT roll and cap: no moves roll one a GW up to 5 (rules.py:176-177)', () => {
  assert.deepEqual(
    ev(draft0()).gws.map((s) => s.ft),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    ev(draft0(), { ft: 4 }).gws.map((s) => s.ft),
    [4, 5, 5, 5, 5],
  );
  assert.equal(E.nextFt(5, 0), 5);
  assert.equal(E.nextFt(3, 2), 2);
});

test('hits: two moves on one FT cost 4 and leave 1 FT', () => {
  let d = E.applyMove(draft0(), 10, 12, 26);
  d = E.applyMove(d, 10, 7, 23);
  const r = ev(d),
    s = gwOf(r, 10);
  assert.equal(s.transfers, 2);
  assert.equal(s.used, 1);
  assert.equal(s.hits, 1);
  assert.equal(s.hitCost, 4);
  close(s.points, s.gross - 4, 1e-9);
  assert.equal(gwOf(r, 11).ft, 1);
  assert.equal(gwOf(r, 12).ft, 2);
});

test('banked FTs: one move on 2 FT leaves 2', () => {
  const r = ev(E.applyMove(draft0(), 10, 12, 26), { ft: 2 });
  assert.equal(gwOf(r, 10).hits, 0);
  assert.equal(gwOf(r, 11).ft, 2);
});

test('2025 GW16 grant tops FTs up to 5 (rules.py:148-149), later GWs grant 1', () => {
  assert.equal(E.ftGrant(2025, 16), 5);
  assert.equal(E.ftGrant(2025, 17), 1);
  assert.equal(E.ftGrant(2026, 16), 1);
  const b = { ...base({ season: 2025, gw: 15, ft: 2, horizon: [15, 16, 17, 18, 19] }) };
  const pl = { horizon: [15, 16, 17, 18, 19], players: players.players };
  let d = E.applyMove(draft0(), 15, 12, 26);
  d = E.applyMove(d, 15, 7, 23);
  d = E.applyMove(d, 16, 11, 20);
  d = E.applyMove(d, 16, 6, 3 /* owned: skipped */);
  const r = E.evaluate({ base: b, players: pl, draft: d, horizon: 3 });
  assert.deepEqual(
    r.gws.map((s) => s.ft),
    [2, 5, 5],
  ); // 2-2+5 = 5; then 5-1+1 = 5
});

test('wildcard: moves are free, no hits, FTs kept (team.py:88-89)', () => {
  let d = E.setChip(draft0(), 10, 'wc');
  for (const [o, i] of [
    [12, 26],
    [7, 23],
    [11, 20],
  ])
    d = E.applyMove(d, 10, o, i);
  const r = ev(d, { ft: 2 }),
    s = gwOf(r, 10);
  assert.equal(s.transfers, 3);
  assert.equal(s.hits, 0);
  assert.equal(s.used, 1);
  assert.equal(gwOf(r, 11).ft, 2); // min(5, 2 - 1 + 1)
  assert.equal(gwOf(r, 11).squad.includes(26), true); // a wildcard's squad carries on
});

test('free hit: GW-only squad, next GW reverts squad and bank, FTs carried (team.py:161,175)', () => {
  let d = E.setChip(draft0(), 11, 'fh');
  d = E.applyMove(d, 11, 12, 24); // 5.0 -> 12.0
  d = E.applyMove(d, 11, 15, 22); // 5.0 -> 9.0
  const r = ev(d);
  const g10 = gwOf(r, 10),
    g11 = gwOf(r, 11),
    g12 = gwOf(r, 12);
  assert.equal(g11.bank, 0.5 + 5 - 12 + 5 - 9);
  assert.ok(g11.warnings.some((w) => /over budget by £10\.5m/.test(w)));
  assert.equal(g11.hits, 0);
  assert.equal(g11.used, 1);
  assert.deepEqual(g12.squad, g10.squad);
  assert.equal(g12.bank, g10.bank);
  assert.deepEqual([g10.ft, g11.ft, g12.ft, gwOf(r, 13).ft], [1, 2, 2, 3]);
  assert.equal(g12.bought.length, 0);
  // a later move selling a free-hit buy no longer applies
  const r2 = ev(E.applyMove(d, 12, 24, 20));
  assert.equal(gwOf(r2, 12).moves[0].ok, false);
  assert.match(gwOf(r2, 12).moves[0].reason, /not in the squad/);
});

// ---------------------------------------------------------------- points

test('points: XI + captain; TC doubles the captain bonus; BB adds the bench (team.py:256-264)', () => {
  const plain = gwOf(ev(draft0()), 10);
  const xi = plain.xi.map((p) => plain.xp[p]).reduce((a, b) => a + b, 0);
  assert.equal(plain.captain, 13); // 8 xP
  close(plain.points, xi + 8, 1e-9);
  const tc = gwOf(ev(E.setChip(draft0(), 10, 'tc')), 10);
  close(tc.points, plain.points + 8, 1e-9);
  const bb = gwOf(ev(E.setChip(draft0(), 10, 'bb')), 10);
  const bench = plain.bench.map((p) => plain.xp[p]).reduce((a, b) => a + b, 0);
  close(bb.points, plain.points + bench, 1e-9);
  assert.equal(bb.gross, bb.points);
});

test('blank fixtures count 0 and are benched by the best XI', () => {
  const g11 = gwOf(ev(draft0()), 11); // P15 blanks in GW11
  assert.equal(g11.xp[15], 0);
  assert.ok(g11.bench.includes(15));
});

test('missing forecast: a squad player with no xp counts 0 and is warned', () => {
  const pl = {
    horizon: HORIZON,
    players: [...players.players.filter((p) => p.id !== 2), { ...SQUAD[1], xp: [null, 1, 1, 1, 1] }],
  };
  const r = E.evaluate({
    base: { ...base(), squad: base().squad.map((p) => (p.id === 2 ? { ...p, xp: [] } : p)) },
    players: pl,
    draft: draft0(),
    horizon: 2,
  });
  assert.ok(gwOf(r, 10).warnings.some((w) => /no forecast for P2/.test(w)));
  assert.equal(gwOf(r, 11).warnings.length, 0);
});

// ---------------------------------------------------------------- squad rules

test('club limit: a 4th ARS player is flagged', () => {
  const r = ev(E.applyMove(draft0(), 10, 12, 21));
  assert.ok(gwOf(r, 10).warnings.some((w) => /4 players from ARS/.test(w)));
});

test('club limit: a team already holding four (a club change) may keep them, never add (solve.py:834-845)', () => {
  const pl4 = { horizon: HORIZON, players: players.players.map((p) => (p.id === 12 ? { ...p, club: 'ARS' } : p)) };
  const b4 = { ...base(), squad: base().squad.map((p) => (p.id === 12 ? { ...p, club: 'ARS' } : p)) };
  assert.deepEqual(gwOf(E.evaluate({ base: b4, players: pl4, draft: draft0(), horizon: 2 }), 10).warnings, []);
  const five = E.evaluate({ base: b4, players: pl4, draft: E.applyMove(draft0(), 10, 11, 21), horizon: 2 });
  assert.ok(gwOf(five, 10).warnings.some((w) => /5 players from ARS/.test(w)));
  // a wildcard holds nobody: four is one over
  const wc = E.evaluate({ base: b4, players: pl4, draft: E.setChip(draft0(), 10, 'wc'), horizon: 2 });
  assert.ok(gwOf(wc, 10).warnings.some((w) => /4 players from ARS/.test(w)));
});

test('budget: a GW10 move costing £0.5m net leaves every later GW short', () => {
  // GW11 already spends to £0.0m; a GW10 move costing £0.5m net is fine at GW10 (bank 0.5) but not at GW11
  const d = E.applyMove(draft0(), 11, 9, 20); // 8.0 -> 6.5: bank 2.0 ... make GW11 end at 0.0
  const d2 = E.applyMove(d, 11, 14, 22); // 7.0 -> 9.0: bank 0.0
  assert.equal(gwOf(ev(d2), 11).bank, 0);
  assert.deepEqual(
    ev(E.applyMove(d2, 10, 7, 23)).gws.map((s) => s.bank),
    [0, -0.5, -0.5, -0.5, -0.5],
  );
});

test('prices: owned players sell at their sale price, plan buys at the current price, rebuys at it too', () => {
  let d = E.applyMove(draft0(), 10, 13, 22); // sells 13 for 13.6 (bought cheaper), buys 22 at 9.0
  d = E.applyMove(d, 12, 22, 13); // sells 22 for 9.0, rebuys 13 at 14.0
  const r = ev(d);
  assert.equal(gwOf(r, 10).bank, 5.1);
  assert.equal(gwOf(r, 10).sell[22], 9.0);
  assert.equal(gwOf(r, 12).bank, 0.1);
  assert.equal(gwOf(r, 12).sell[13], 14.0);
  assert.deepEqual(gwOf(r, 10).moves[0], {
    out: 13,
    in: 22,
    ok: true,
    reason: '',
    sell: 13.6,
    buy: 9,
    xpDelta: (6.5 - 8) * 5,
  });
});

test('invalid moves are skipped with a reason', () => {
  const r = ev(E.applyMove(draft0(), 10, 99, 26));
  assert.equal(gwOf(r, 10).moves[0].ok, false);
  assert.equal(gwOf(r, 10).transfers, 0);
  assert.equal(r.ok, false);
  assert.ok(r.warnings[0].startsWith('GW10: move'));
});

// ---------------------------------------------------------------- lineups
