import assert from 'node:assert/strict';
import * as E from './engine.js';
import { test, close, SQUAD, POOL, HORIZON, base, players, ev, gwOf, draft0 } from './engine-test-kit.mjs';

// ---------------------------------------------------------------- phone logic (IPHONE_DESIGN §7.6)

/** A seed matrix {ids, gws, runs, f32} with run r of (id, gw) = fn(id, gw, r), as the plan service sends it. */
function seedsOf(pids, gws, runs, fn) {
  const a = new Float32Array(pids.length * gws.length * runs);
  pids.forEach((p, i) => {
    gws.forEach((g, j) => {
      for (let r = 0; r < runs; r++) a[(i * gws.length + j) * runs + r] = fn(p, g, r);
    });
  });
  const le = new DataView(new ArrayBuffer(a.length * 4));
  a.forEach((v, i) => {
    le.setFloat32(i * 4, v, true);
  });
  return { ids: pids, gws, runs, f32: Buffer.from(le.buffer).toString('base64') };
}
const ALL_IDS = [...SQUAD, ...POOL].map((p) => p.id);
const xpTable = new Map(players.players.map((p) => [p.id, p.xp]));
/** 25 runs around the synthetic xp: run r adds (r - 12) / 24 × the player's id parity sign. */
const SEEDS25 = seedsOf(ALL_IDS, HORIZON, 25, (p, g, r) => xpTable.get(p)[g - 10] + ((r - 12) / 24) * (p % 2 ? 1 : -1));

test("weekPoints is evaluate's scoring rule (XI + captain, ×2 TC, BB bench, − hits)", () => {
  let d = E.applyMove(draft0(), 10, 12, 26);
  d = E.applyMove(d, 10, 7, 23);
  for (const chip of [null, 'tc', 'bb']) {
    const s = gwOf(ev(chip ? E.setChip(d, 10, chip) : d), 10);
    close(
      E.weekPoints(s, (p) => s.xp[p]),
      s.points,
      1e-9,
      chip ?? 'plain',
    );
    close(
      E.weekPoints({ ...s, hits: 0 }, (p) => s.xp[p]),
      s.gross,
      1e-9,
    );
  }
});

test('decodeSeeds: base64 little-endian Float32 [player][gw][run], memoised, gaps read null', () => {
  const S = E.decodeSeeds(SEEDS25);
  assert.equal(E.decodeSeeds(SEEDS25), S);
  assert.equal(E.decodeSeeds(S), S);
  assert.equal(S.runs, 25);
  close(S.at(13, 10, 0), 8 + -12 / 24, 1e-6);
  close(S.at(8, 11, 24), 7 - 12 / 24, 1e-6);
  close(S.mean(13, 12), 8, 1e-6);
  assert.equal(S.at(13, 15, 0), null); // GW outside the matrix
  assert.equal(S.at(999, 10, 0), null); // player outside it
  assert.equal(S.at(13, 10, 25), null); // no run 25
  assert.ok(S.has(13) && !S.has(999));
  const gap = E.decodeSeeds({ ids: [1], gws: [10], runs: 2, data: [NaN, 3] });
  assert.deepEqual([gap.at(1, 10, 0), gap.at(1, 10, 1), gap.mean(1, 10)], [null, 3, 3]);
  assert.throws(() => E.decodeSeeds({ ids: [1, 2], gws: [10], runs: 2, data: [1, 2, 3] }), /3 values for 2 players/);
  assert.equal(E.decodeSeeds(null), null);
});

test('evaluate({xp: runXp, fixedLineups}) scores a run with the mean lineups; runTotals agrees per run', () => {
  const d = E.setChip(E.applyMove(E.applyMove(draft0(), 10, 12, 26), 10, 7, 23), 12, 'bb'); // a hit and a BB
  const mean = ev(d, {}, 4);
  const L = E.playerLookup({ base: base(), players });
  const totals = E.runTotals(mean, SEEDS25);
  assert.ok(totals instanceof Float32Array && totals.length === 25);
  for (const r of [0, 7, 24]) {
    const run = E.evaluate({
      base: base(),
      players,
      draft: d,
      horizon: 4,
      xp: E.runXp(SEEDS25, r, L.xp),
      fixedLineups: true,
    });
    run.gws.forEach((s, i) => {
      assert.deepEqual(
        [s.xi, s.bench, s.captain, s.vice],
        [mean.gws[i].xi, mean.gws[i].bench, mean.gws[i].captain, mean.gws[i].vice],
      );
    });
    close(run.total, totals[r], 1e-3, `run ${r}`);
  }
  // the runs average to the mean (the matrix is centred on it), hits included
  close(totals.reduce((a, b) => a + b, 0) / 25, mean.total, 1e-3);
  // without fixedLineups a run picks its own best XI (here: a run where the benched P7 scores 9)
  const skew = E.decodeSeeds({
    ids: ALL_IDS,
    gws: HORIZON,
    runs: 1,
    data: ALL_IDS.flatMap((p) => HORIZON.map((g) => (p === 7 ? 9 : xpTable.get(p)[g - 10]))),
  });
  const own = E.evaluate({ base: base(), players, draft: draft0(), horizon: 1, xp: E.runXp(skew, 0) });
  const kept = E.evaluate({
    base: base(),
    players,
    draft: draft0(),
    horizon: 1,
    xp: E.runXp(skew, 0),
    fixedLineups: true,
  });
  assert.ok(own.gws[0].xi.includes(7) && own.gws[0].captain === 7);
  assert.ok(!kept.gws[0].xi.includes(7) && kept.gws[0].captain === 13);
  close(kept.total, E.runTotals(ev(draft0(), {}, 1), skew)[0], 1e-4);
});

/** Two one-week plans differing in one starter: a's mean gain `delta`, run r's gain diffs[r]. */
function duel(delta, diffs) {
  const runs = diffs.length;
  const seeds = { ids: [1, 2], gws: [10], runs, data: [...diffs.map((x) => 5 + x), ...Array(runs).fill(5)] };
  const a = { weeks: [{ gw: 10, xi: [1], bench: [], captain: null, hits: 0, pred: 5 + delta }] };
  const b = { weeks: [{ gw: 10, xi: [2], bench: [], captain: null, hits: 0, pred: 5 }] };
  return { a, b, seeds };
}
const runsOf = (yes, n = 25, size = 1) => Array.from({ length: n }, (_, r) => (r < yes ? size : -size));

test('verdict gating: the pooled delta against the noise floor alone (Clear 2·noise, Lean noise); runs are information', () => {
  const v = (delta, yes) => {
    const d = duel(delta, runsOf(yes));
    return E.compareRoads(d.a, d.b, { seeds: d.seeds, noise: 0.3 });
  };
  assert.equal(v(0.2, 25).label, 'coin'); // 25/25 runs on a +0.2 move is still a Coin flip
  assert.equal(v(0.7, 25).label, 'clear');
  assert.equal(v(0.7, 13).label, 'clear', 'a split vote neither downgrades…');
  assert.equal(v(0.7, 0).label, 'clear');
  assert.equal(v(0.4, 25).label, 'lean');
  assert.equal(v(0.4, 3).label, 'lean');
  assert.equal(v(0.25, 25).label, 'coin', '…nor upgrades');
  const c = v(0.7, 19);
  assert.deepEqual([c.votes, c.against, c.lead, c.runs, c.winner], [19, 6, 19, 25, 'a']);
  // symmetric: b against a reads the same call, its leader's count being `against`
  const d = duel(0.7, runsOf(19));
  const back = E.compareRoads(d.b, d.a, { seeds: d.seeds, noise: 0.3 });
  assert.deepEqual(
    [back.delta < 0, back.votes, back.against, back.lead, back.label, back.winner],
    [true, 6, 19, 19, 'clear', 'b'],
  );
  // no seeds: the same label, no votes
  const bare = E.compareRoads(d.a, d.b, { noise: 0.3 });
  assert.deepEqual([bare.votes, bare.runs, bare.label], [null, 0, 'clear']);
  assert.equal(E.verdictLabel(0, 0.3), 'coin');
  assert.equal(E.verdictLabel(-0.7, 0.3), 'clear');
  assert.equal(E.verdictLabel(0.31, 0.3), 'lean');
  assert.deepEqual(E.VERDICT, { clear: 2, lean: 1 });
});

test('one measure: points minus hits plus the banked-transfer credit (solve.py ft_value), from one source', () => {
  // a rolls its last GW (2 FTs left → 2 carried), b spends one of them: b +0.4 points, a +rate banked
  const wk = (gw, xi, ft, used, pred) => ({
    gw,
    xi,
    bench: [],
    captain: null,
    hits: 0,
    ft_avail: ft,
    ft_used: used,
    pred,
  });
  const seeds = { ids: [1, 2], gws: [10], runs: 2, data: [5, 5, 5.4, 5.4] };
  const a = { weeks: [wk(10, [1], 2, 0, 5)] },
    b = { weeks: [wk(10, [2], 2, 1, 5.4)] };
  const c = E.compareRoads(a, b, { seeds, noise: 0.3, ftValue: 0.53 });
  close(c.points, -0.4, 1e-9);
  close(c.bank, 0.53, 1e-9);
  close(c.delta, 0.13, 1e-9);
  close(c.cum.at(-1), c.delta, 1e-9);
  c.diffs.forEach((x) => {
    close(x, 0.13, 1e-6);
  });
  assert.equal(c.label, 'coin');
  // no rate (an older bundle): plain points
  close(E.compareRoads(a, b, { noise: 0.3 }).delta, -0.4, 1e-9);
  // the credit: up to FT_CAP − 1 transfers, none under a WC / FH or at GW38
  assert.equal(E.bankCredit({ gw: 9, ft_avail: 5, ft_used: 0 }, 0.5), 2);
  assert.equal(E.bankCredit({ gw: 9, ft: 3, used: 1 }, 0.5), 1);
  assert.equal(E.bankCredit({ gw: 9, ft_avail: 2, ft_used: 0, chip: 'fh' }, 0.5), 0);
  assert.equal(E.bankCredit({ gw: 38, ft_avail: 2, ft_used: 0 }, 0.5), 0);
  assert.equal(E.bankCredit({ gw: 9, ft_avail: 2, ft_used: 0 }, null), 0);
  const pp = E.planPoints(a, { ftValue: 0.5 });
  assert.deepEqual([pp.points, pp.bank, pp.total], [[5], 1, 6]);
  // one source: with a mean accessor both sides are the engine's weekPoints, never one side's pred
  const xp = (id) => ({ 1: 5.04, 2: 5.36 })[id];
  close(E.compareRoads(a, b, { xp }).points, -0.32, 1e-9);
  close(E.planPoints(b, { xp }).total, 5.36, 1e-9);
});

test('payback: ahead / pays back / never / level', () => {
  const g = [6, 7, 8, 9];
  assert.deepEqual(E.payback([1, 2, 3, 4], g), { kind: 'ahead', gw: 6, text: 'Ahead from GW6' });
  assert.deepEqual(E.payback([0, 0.4, 1, 1], g), { kind: 'ahead', gw: 7, text: 'Ahead from GW7' });
  assert.deepEqual(E.payback([-2.2, -0.4, 1.4, 3.2], g), { kind: 'pays', gw: 8, text: 'Pays back GW8' });
  assert.deepEqual(E.payback([-1, 0, 0.5, 1], g), { kind: 'pays', gw: 7, text: 'Pays back GW7' }); // level counts
  assert.deepEqual(E.payback([-1, 0.5, -0.2, -0.1], g), { kind: 'never', gw: 9, text: "Doesn't pay back by GW9" });
  assert.deepEqual(E.payback([0.5, -0.2, 0.3, 0.6], g), { kind: 'pays', gw: 8, text: 'Pays back GW8' }); // ahead only from GW8 on
  assert.deepEqual(E.payback([0, 0, 0, 0], g).kind, 'level');
  assert.equal(E.payback([], []), null);
});

test('compareRoads: per-GW and cumulative deltas, per-run diffs and lines, hits in points', () => {
  // a sells P12 (2 xP) for P26 (5 xP) in GW10 with a hit: −4 + 3 then +3 a GW
  const roll = ev(draft0(), {}, 4);
  const hit = ev(E.applyMove(E.applyMove(draft0(), 10, 12, 26), 10, 7, 23), {}, 4);
  const c = E.compareRoads(hit, roll, { seeds: SEEDS25, noise: 0.3 });
  assert.deepEqual(c.gws, [10, 11, 12, 13]);
  c.perGw.forEach((x, i) => {
    close(x, hit.gws[i].points - roll.gws[i].points, 1e-9);
  });
  close(c.delta, hit.total - roll.total, 1e-9);
  assert.ok(c.perGw[0] < 0 && c.cum.at(-1) > 0);
  assert.equal(c.payback.kind, 'pays');
  assert.equal(c.cumRuns.length, 25);
  c.cumRuns.forEach((line, r) => {
    close(line.at(-1), c.diffs[r], 1e-4);
  });
  const ta = E.runTotals(hit, SEEDS25),
    tb = E.runTotals(roll, SEEDS25);
  c.diffs.forEach((x, r) => {
    close(x, ta[r] - tb[r], 1e-3);
  });
  assert.equal(c.votes + c.against, 25);
  // only the GWs both plans cover are compared
  assert.deepEqual(E.compareRoads(hit, ev(draft0(), {}, 2)).gws, [10, 11]);
  assert.deepEqual(
    E.planPoints(hit).points,
    hit.gws.map((s) => s.points),
  );
});

test('noiseFloor: meta.noise, else tau_by_anchor[gw], else tau', () => {
  assert.equal(E.noiseFloor({ noise: 0.3, tau_by_anchor: { 6: 0.2 }, tau: 0.4 }, 6), 0.3);
  assert.equal(E.noiseFloor({ tau_by_anchor: { 6: 0.2 }, tau: 0.4 }, 6), 0.2);
  assert.equal(E.noiseFloor({ tau_by_anchor: { 6: 0.2 }, tau: 0.4 }, 7), 0.4);
  assert.equal(E.noiseFloor({}, 6), null);
});

test('column-oriented players {fields, rows, horizon} read like row objects', () => {
  const fields = ['id', 'name', 'pos', 'club', 'price', 'xp'];
  const cols = { horizon: HORIZON, fields, rows: players.players.map((p) => fields.map((f) => p[f])) };
  const a = E.evaluate({ base: base(), players: cols, draft: E.applyMove(draft0(), 10, 12, 26), horizon: 4 });
  const b = E.evaluate({ base: base(), players, draft: E.applyMove(draft0(), 10, 12, 26), horizon: 4 });
  assert.deepEqual(
    a.gws.map((s) => [s.points, s.bank, s.xi]),
    b.gws.map((s) => [s.points, s.bank, s.xi]),
  );
  assert.equal(E.playerLookup({ players: cols }).pos(22), 'FWD');
});
