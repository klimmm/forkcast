import assert from 'node:assert/strict';
import * as E from './engine.js';
import { test, close, sameSet, deepFreeze, HORIZON, base, players, ev, gwOf, draft0 } from './engine-test-kit.mjs';

function brute(ids, xp, pos) {
  let best = -Infinity;
  const n = ids.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    let c = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) c++;
    if (c !== 11) continue;
    const xi = ids.filter((_, i) => mask & (1 << i));
    if (!E.validFormation(xi, pos)) continue;
    best = Math.max(
      best,
      xi.reduce((s, p) => s + xp(p), 0),
    );
  }
  return best;
}

test('bestXI: legal formation, optimal against brute force, bench GK first then xP (team.py:99-127,180)', () => {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const posList = ['GK', 'GK', ...Array(5).fill('DEF'), ...Array(5).fill('MID'), ...Array(3).fill('FWD')];
  for (let t = 0; t < 60; t++) {
    const ids = posList.map((_, i) => 100 + i);
    const xps = new Map(ids.map((p) => [p, Math.round(rnd() * 100) / 10]));
    const pos = (p) => posList[p - 100];
    const xp = (p) => xps.get(p);
    const { xi, bench, total } = E.bestXI(ids, xp, pos);
    assert.equal(xi.length, 11);
    assert.ok(E.validFormation(xi, pos));
    sameSet([...xi, ...bench], ids);
    close(total, brute(ids, xp, pos), 1e-9, 'optimal');
    assert.equal(pos(bench[0]), 'GK');
    for (let i = 2; i < bench.length; i++) assert.ok(xp(bench[i - 1]) >= xp(bench[i]));
  }
});

test('validFormation: limits 1 GK, 3-5 DEF, 2-5 MID, 1-3 FWD, 11 players', () => {
  const pos = (p) => ({ 1: 'GK', 2: 'GK' })[p] || (p < 8 ? 'DEF' : p < 13 ? 'MID' : 'FWD');
  assert.ok(E.validFormation([1, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14], pos)); // 3-5-2
  assert.ok(!E.validFormation([1, 2, 3, 4, 5, 8, 9, 10, 11, 13, 14], pos)); // 2 GK
  assert.ok(!E.validFormation([1, 3, 4, 8, 9, 10, 11, 12, 13, 14, 15], pos)); // 2 DEF
  assert.ok(!E.validFormation([1, 3, 4, 5, 8, 9, 10, 11, 12, 13], pos)); // 10 players
});

test('captain override, vice override, and a benched captain falls back', () => {
  const d = E.setLineup(draft0(), 10, { captain: 9, vice: 8 });
  const s = gwOf(ev(d), 10),
    plain = gwOf(ev(draft0()), 10);
  assert.equal(s.captain, 9);
  assert.equal(s.vice, 8);
  close(s.points, plain.points - 8 + 6, 1e-9);
  const benched = gwOf(ev(E.setLineup(draft0(), 10, { captain: 2 })), 10);
  assert.equal(benched.captain, 13);
  assert.equal(plain.vice, 8); // next best xP
  assert.deepEqual(E.setLineup(d, 10, { vice: null }).lineups['10'], { captain: 9 });
  assert.equal(E.setLineup(d, 10, null).lineups['10'], undefined);
});

test('swapLineup / swapCandidates and a saved lineup', () => {
  const L = E.playerLookup({ base: base(), players });
  const s = gwOf(ev(draft0()), 10);
  const benchDef = s.bench.find((p) => L.pos(p) === 'DEF');
  const xiDef = s.xi.find((p) => L.pos(p) === 'DEF');
  const sw = E.swapLineup(s, xiDef, benchDef, L.pos);
  assert.ok(sw.xi.includes(benchDef) && sw.bench.includes(xiDef));
  assert.equal(E.swapLineup(s, 1, benchDef, L.pos), null); // GK for an outfielder
  assert.ok(E.swapLineup(s, 1, 2, L.pos)); // GK for GK
  const cands = E.swapCandidates(s, xiDef, L.pos);
  assert.ok(cands.includes(benchDef) && !cands.includes(2));
  const d = E.setLineup(draft0(), 10, sw);
  const s2 = gwOf(ev(d), 10);
  sameSet(s2.xi, sw.xi);
  close(s2.points, s.points - s.xp[xiDef] + s.xp[benchDef], 1e-9);
});

test("a saved lineup survives a transfer: the new player takes the old one's slot", () => {
  const s = gwOf(ev(draft0()), 11);
  let d = E.setLineup(draft0(), 11, { xi: s.xi, bench: s.bench, captain: 8 });
  d = E.applyMove(d, 10, 11, 26); // P11 (in the GW11 XI) sold in GW10
  const s2 = gwOf(ev(d), 11);
  assert.ok(s2.xi.includes(26) && !s2.xi.includes(11));
  assert.equal(s2.xi.length, 11);
  assert.equal(s2.captain, 8);
  assert.equal(s2.warnings.length, 0);
});

// ---------------------------------------------------------------- drafts

test('applyMove is immutable and nets chains', () => {
  const d0 = deepFreeze(draft0());
  const d1 = deepFreeze(E.applyMove(d0, 10, 12, 26));
  assert.deepEqual(d0.moves, {});
  assert.deepEqual(d1.moves['10'], [{ out: 12, in: 26 }]);
  assert.deepEqual(E.applyMove(d1, 10, 26, 20).moves['10'], [{ out: 12, in: 20 }]); // A→B, B→C = A→C
  assert.equal(E.applyMove(d1, 10, 26, 12).moves['10'], undefined); // A→B, B→A = none
  assert.deepEqual(E.applyMove(d1, 10, 11, 12).moves['10'], [{ out: 11, in: 26 }]); // buy back A for X = X→B
});

test('setChip: one chip per half moves, other halves keep theirs; canUseChip', () => {
  let d = E.setChip(draft0(), 10, 'wc');
  d = E.setChip(d, 12, 'wc');
  assert.deepEqual(d.chips, { 12: 'wc' });
  d = E.setChip(E.setChip(draft0(), 18, 'wc'), 20, 'wc');
  assert.deepEqual(d.chips, { 18: 'wc', 20: 'wc' });
  assert.deepEqual(E.setChip(d, 18, null).chips, { 20: 'wc' });
  const b = base({ chips_available: ['bb', 'tc'] });
  assert.deepEqual(E.canUseChip({ base: b, draft: draft0(), gw: 11, chip: 'wc' }), {
    ok: false,
    reason: 'WC is already used this half',
  });
  assert.equal(E.canUseChip({ base: b, draft: draft0(), gw: 20, chip: 'wc' }).ok, true);
  assert.deepEqual(E.canUseChip({ base: b, draft: E.setChip(draft0(), 12, 'bb'), gw: 11, chip: 'bb' }), {
    ok: false,
    reason: 'BB is already planned for GW12',
  });
  const b24 = base({ season: 2024, chips_available: ['wc', 'bb', 'tc'] }); // 2024: fh once a season
  assert.equal(E.canUseChip({ base: b24, draft: draft0(), gw: 25, chip: 'fh' }).ok, false);
  assert.equal(E.canUseChip({ base: b24, draft: E.setChip(draft0(), 11, 'bb'), gw: 25, chip: 'bb' }).ok, false);
  const r = ev(E.setChip(draft0(), 11, 'wc'), { chips_available: ['bb'] });
  assert.ok(gwOf(r, 11).warnings.includes('WC is already used this half'));
});

test('pairMoves: by position, dearest first, leftovers unpaired', () => {
  const pm = E.pairMoves([12, 3, 8], [26, 23, 24], players);
  assert.deepEqual(pm, [
    { out: 3, in: 23 },
    { out: 8, in: 24 },
    { out: 12, in: 26 },
  ]);
  assert.deepEqual(E.pairMoves([3], [26], players), [
    { out: 3, in: null },
    { out: null, in: 26 },
  ]);
});

test("pairMoves: one price by id, so the same players pair alike whatever order they come in (the user, 2026-10-21: fix the known issues: a Free Hit's Why sheet and its Week sheet once taken paired two £6.2m sellers apart)", () => {
  const tie = { horizon: HORIZON, players: players.players.map((p) => (p.id === 12 ? { ...p, price: 6.0 } : p)) }; // 11 and 12 both £6.0m
  const want = [
    { out: 11, in: 20 },
    { out: 12, in: 26 },
  ];
  for (const [outs, ins] of [
    [
      [11, 12],
      [20, 26],
    ],
    [
      [12, 11],
      [26, 20],
    ],
    [
      [12, 11],
      [20, 26],
    ],
  ])
    assert.deepEqual(E.pairMoves(outs, ins, tie), want, `${outs} → ${ins}`);
  // two buys of one price (20 and 21, £6.5m): the dearer seller takes the lower id
  for (const ins of [
    [20, 21],
    [21, 20],
  ])
    assert.deepEqual(
      E.pairMoves([11, 10], ins, players),
      [
        { out: 10, in: 20 },
        { out: 11, in: 21 },
      ],
      `${ins}`,
    );
  assert.deepEqual(
    E.pairMoves([12, 11], [26, 20], tie, [{ out: 12, in: 20 }]),
    [
      { out: 11, in: 26 },
      { out: 12, in: 20 },
    ],
    "keep's pairs as given",
  );
});

// ---------------------------------------------------------------- solver constraints
