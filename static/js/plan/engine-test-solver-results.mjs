import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as E from './engine.js';
import { RUNS, test, skip, close, sameSet, gwOf } from './engine-test-kit.mjs';
import { FH_FIXTURE, fixtureResult } from './engine-test-free-hit.mjs';

function checkSolve(result, label) {
  const base = E.baseFromSolverResult(result);
  const pl = E.playersFromSolverResult(result);
  const draft = E.draftFromSolverResult(result, base);
  const rows = [
    ...Object.entries(result.committed)
      .filter(([g, m]) => Number(g) >= result.meta.from && m.team?.xi?.length)
      .map(([g, m]) => [Number(g), m.team]),
    ...Object.entries(Object.values(result.anchors).at(-1)?.plan || {}).map(([g, t]) => [Number(g), t]),
  ].sort((a, b) => a[0] - b[0]);
  const r = E.evaluate({ base, players: pl, draft, horizon: rows.map(([g]) => g) });
  assert.deepEqual(draft.solver.warnings, [], label);
  for (const [gw, t] of rows) {
    const s = gwOf(r, gw),
      at = `${label} GW${gw}`;
    sameSet(s.squad, [...t.xi, ...t.bench], `${at} squad`);
    sameSet(s.xi, t.xi, `${at} xi`);
    assert.equal(s.captain, t.captain, `${at} captain`);
    assert.equal(s.chip, t.chip ?? null, `${at} chip`);
    assert.equal(s.ft, t.ft_avail, `${at} ft`);
    assert.equal(s.used, t.ft_used, `${at} ft used`);
    assert.equal(s.hits, t.hits, `${at} hits`);
    close(s.bank, t.bank, 0.05, `${at} bank`);
    // pred is calc_pts(): XI + captain × cap_w (+ bench under BB), without hits and without the bench
    // weights the LP's objective carries, so with the solver's own xp and lineup it is `gross`
    close(s.gross, t.pred, 1e-6, `${at} pred`);
    close(s.points, t.pred - E.HIT_COST * t.hits, 1e-6, `${at} points`);
    const build = base.fresh && gw === base.gw; // the base already holds a fresh build's fifteen
    sameSet(s.bought, build ? [] : t.in, `${at} in`);
    sameSet(s.sold, build ? [] : t.out, `${at} out`);
    // a plan from --int-rounds 1 rounds an LP relaxation and can overspend (solve_tap.py warnings)
    assert.equal(
      s.warnings.some((w) => /over budget/.test(w)),
      t.bank < -1e-9,
      `${at} budget`,
    );
    assert.deepEqual(
      s.warnings.filter((w) => !/over budget/.test(w)),
      [],
      `${at} warnings`,
    );
  }
  return { base, draft, r, rows };
}

test('real free-hit solve (383130): draft, FTs, hits, bank and pred reproduce the solver', () => {
  const result = fixtureResult(FH_FIXTURE);
  const { base, draft, r } = checkSolve(result, 'fixture');
  assert.equal(base.bank, 0.1);
  assert.equal(base.ft, 1);
  assert.deepEqual(base.chips_available, ['fh', 'bb', 'tc']); // WC played in GW4
  assert.deepEqual(draft.chips, { 8: 'fh' });
  assert.deepEqual(draft.moves['6'], [{ out: 344314, in: 71824 }]);
  assert.equal(draft.moves['8'].length, 8);
  assert.deepEqual(draft.moves['9'].map((m) => m.out).sort(), [334087, 367185, 369875]); // diffed vs the pre-FH squad
  assert.deepEqual(
    r.gws.map((s) => s.bank),
    [0.3, 0.3, 0, 1.8],
  );
  assert.deepEqual(
    r.gws.map((s) => s.hits),
    [0, 0, 0, 1],
  );
  assert.equal(draft.source, 'solver');
  // the moves as constraints are the ones this solve was run with
  const manual = {
    ...E.createDraft(),
    moves: { 7: [{ out: 344314, in: 71824 }], 8: [{ out: 141469, in: 39308 }] },
    chips: { 8: 'fh' },
  };
  const c = E.constraintsFromDraft(manual, { keep: [315227], avoid: [299254], horizonEnd: 9, fromGw: 6 });
  const argv = FH_FIXTURE.meta.argv;
  assert.ok(argv.includes(`--must-have=${c.must_have}`), c.must_have);
  assert.ok(argv.includes(`--exclude=${c.exclude}`), c.exclude);
});

const realResults = (() => {
  if (!fs.existsSync(RUNS)) return [];
  return fs
    .readdirSync(RUNS)
    .map((d) => path.join(RUNS, d, 'result.json'))
    .filter((f) => fs.existsSync(f))
    .flatMap((f) => {
      try {
        const r = JSON.parse(fs.readFileSync(f, 'utf8'));
        // not a phone's stage 1 (api/mobile.py STAGES: integral at GW A only, its later rounds a rounded LP relaxation that
        // can overspend and, 2026-10-12, buy a 16th man: 33 of 1,108); stage 2 re-solves them exactly with its GW A held
        const relaxed =
          r?.meta?.int_squad_rounds != null && r.meta.window_len != null && r.meta.int_squad_rounds < r.meta.window_len;
        return r?.meta && !r.error && r.committed && r.meta.from != null && r.meta.from === r.meta.to && !relaxed
          ? [{ f, r }]
          : [];
      } catch {
        return [];
      }
    });
})();
const mine = realResults.filter(({ r }) => String(r.meta.entry) === '383130');
if (!mine.length) skip('real runs/*/result.json for 383130', `none in ${RUNS}`);
for (const { f, r } of realResults) {
  test(`real result ${path.basename(path.dirname(f))} (entry ${r.meta.entry ?? 'fresh'}, GW${r.meta.from}, w${r.meta.w}): reproduces the solver`, () => {
    checkSolve(r, path.basename(path.dirname(f)));
  });
}

const LIVE = ['FSS_ENTRY_JSON', 'FSS_PLAYERS_JSON', 'FSS_RESULT_JSON'].map((k) => process.env[k]);
if (LIVE.every(Boolean)) {
  test('live /api/entry + /api/players: a solve evaluates to the solver within xp rounding', () => {
    const [entry, pl, result] = LIVE.map((f) => {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      return j.data ?? j;
    });
    const draft = E.draftFromSolverResult(result, entry);
    const gws = Object.keys(draft.solver.pred).map(Number);
    const r = E.evaluate({ base: entry, players: pl, draft, horizon: gws });
    for (const s of r.gws) {
      const t =
        s.gw === result.meta.from ? result.committed[s.gw].team : Object.values(result.anchors).at(-1).plan[s.gw];
      assert.equal(s.ft, t.ft_avail);
      assert.equal(s.hits, t.hits);
      close(s.bank, t.bank, 0.05);
      // the API rounds xp to 2 dp: 12 terms (XI + captain), or 16 under BB, each within 0.005
      close(s.gross, t.pred, 0.005 * (s.chip === 'bb' ? 16 : 12), `GW${s.gw} pred`);
    }
  });
} else skip('live /api payloads', 'set FSS_ENTRY_JSON, FSS_PLAYERS_JSON and FSS_RESULT_JSON');
