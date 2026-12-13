import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as E from './engine.js';
import { test, skip, close, sameSet } from './engine-test-kit.mjs';
import { FH_FIXTURE, fixtureResult } from './engine-test-free-hit.mjs';

test('roadFromResult → roadToDraft: a compact Road replays the free-hit solve', () => {
  const result = fixtureResult(FH_FIXTURE);
  result.meta.w = 5;
  const road = E.roadFromResult(result, { key: 'base', job: 'j1' });
  assert.deepEqual(
    road.weeks.map((w) => w.gw),
    [6, 7, 8, 9],
  );
  assert.deepEqual(
    Object.keys(road.weeks[0]).sort(),
    ['bank', 'bench', 'captain', 'chip', 'ft_avail', 'ft_used', 'gw', 'hits', 'in', 'out', 'pred', 'vice', 'xi'].sort(),
  );
  assert.deepEqual([road.key, road.job, road.argv], ['base', 'j1', FH_FIXTURE.meta.argv]);
  const base0 = E.baseFromSolverResult(result);
  const pl = E.playersFromSolverResult(result);
  const draft = E.roadToDraft(road, base0, { players: pl });
  const ref = E.draftFromSolverResult(result, base0);
  assert.deepEqual([draft.moves, draft.chips, draft.lineups], [ref.moves, ref.chips, ref.lineups]);
  assert.deepEqual(draft.solver.pred, ref.solver.pred);
  assert.equal(draft.solver.w, 5, 'the solver window is independent of the four committed weeks');
  const r = E.evaluate({ base: base0, players: pl, draft, horizon: [6, 7, 8, 9] });
  r.gws.forEach((s, i) => {
    const w = road.weeks[i];
    assert.equal(s.captain, w.captain);
    assert.equal(s.hits, w.hits);
    assert.equal(s.ft, w.ft_avail);
    close(s.bank, w.bank, 0.05);
    close(s.gross, w.pred, 1e-6);
  });
  // a Road scores itself (pred − hits) like its evaluation
  close(E.planPoints(road).total, r.total, 1e-6);
  // without players the buys cannot be paired: the draft says so
  assert.ok(E.roadToDraft(road, base0).solver.warnings.length > 0);
});

// ---------------------------------------------------------------- real phone data (FSS_FIXTURES)

const FIX = process.env.FSS_FIXTURES;
if (FIX && fs.existsSync(path.join(FIX, 'result_base.json'))) {
  const J = (f) => {
    const j = JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
    return j.data ?? j;
  };
  const entry = J('entry.json'),
    pl = J('players.json'),
    seeds = J('seeds.json');
  const L = E.playerLookup({ base: entry, players: pl });
  const keys = fs
    .readdirSync(FIX)
    .filter((f) => /^result_.+\.json$/.test(f))
    .map((f) => f.slice(7, -5));
  const roads = Object.fromEntries(keys.map((k) => [k, E.roadFromResult(J(`result_${k}.json`), { key: k })]));
  const noise = E.noiseFloor(J('result_base.json').meta, entry.gw);

  test(`real seeds (${pl.pool}, ${seeds.runs} runs): their mean is the /api/players xP the solver plans with`, () => {
    const S = E.decodeSeeds(seeds);
    let n = 0;
    for (const p of pl.players)
      for (const g of S.gws) {
        const m = S.mean(p.id, g),
          x = L.xp(p.id, g);
        if (m !== null && x !== null) {
          close(m, x, 0.0051, `${p.name} GW${g}`);
          n++;
        }
      }
    assert.ok(n > 1000, `${n} cells`);
  });

  for (const k of keys) {
    test(`real road ${k} (entry ${entry.entry_id}, GW${entry.gw}): roadToDraft replays it; runs average to its pred`, () => {
      const road = roads[k];
      const draft = E.roadToDraft(road, entry, { players: pl });
      assert.deepEqual(draft.solver.warnings, []);
      const r = E.evaluate({ base: entry, players: pl, draft, horizon: road.weeks.map((w) => w.gw) });
      r.gws.forEach((s, i) => {
        const w = road.weeks[i];
        sameSet(s.squad, [...w.xi, ...w.bench]);
        sameSet(s.xi, w.xi);
        assert.equal(s.captain, w.captain);
        assert.equal(s.ft, w.ft_avail);
        assert.equal(s.hits, w.hits);
        close(s.bank, w.bank, 0.05);
        close(s.gross, w.pred, 0.005 * (s.chip === 'bb' ? 16 : 12), `GW${s.gw} pred`); // API xp is 2 dp
      });
      // the seed matrix holds the members the solver averaged: the runs' mean is the road's own pred
      const t = E.runTotals(road, seeds, { xp: L.xp });
      close(t.reduce((a, b) => a + b, 0) / t.length, E.planPoints(road).total, 0.002, 'mean of runs');
      // one scoring rule: an evaluation run by run equals runTotals on it
      const tr = E.runTotals(r, seeds);
      for (const i of [0, Math.floor(t.length / 2), t.length - 1]) {
        const run = E.evaluate({
          base: entry,
          players: pl,
          draft,
          horizon: r.gws.map((s) => s.gw),
          xp: E.runXp(seeds, i, L.xp),
          fixedLineups: true,
        });
        close(run.total, tr[i], 1e-3, `run ${i}`);
      }
    });
  }

  test(`real compareRoads (noise ${noise?.toFixed(3)})`, () => {
    const S = E.decodeSeeds(seeds);
    for (const k of keys.filter((x) => x !== 'base')) {
      const c = E.compareRoads(roads.base, roads[k], { seeds, noise, xp: L.xp });
      // the one measure: both roads scored on the same mean xP (the API's, 2 dp), never one side's solver pred
      close(c.delta, E.planPoints(roads.base, { xp: L.xp }).total - E.planPoints(roads[k], { xp: L.xp }).total, 1e-9);
      assert.equal(c.label, E.verdictLabel(c.delta, noise));
      assert.ok(c.votes + c.against <= S.runs);
      console.log(
        `     base vs ${k}: ${c.delta >= 0 ? '+' : ''}${c.delta.toFixed(2)} pts, ${c.votes}/${S.runs} runs, ${c.label}, ${c.payback.text}`,
      );
    }
  });
} else
  skip(
    'real phone data',
    'set FSS_FIXTURES to a directory with entry.json, players.json, seeds.json, result_base.json',
  );
