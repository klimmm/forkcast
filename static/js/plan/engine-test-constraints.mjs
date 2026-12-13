import assert from 'node:assert/strict';
import * as E from './engine.js';
import { test, close, base, players, draft0 } from './engine-test-kit.mjs';

const TOKEN = /^\d+@\d+-\d+$/; // player_data.py:951-967 _parse_windowed, always scoped a-b
function checkGrammar({ must_have, exclude }) {
  const spans = (s) =>
    (s ? s.split(',') : []).map((t) => {
      assert.match(t, TOKEN);
      const [id, w] = t.split('@');
      const [a, b] = w.split('-').map(Number);
      assert.ok(a <= b);
      return { id, a, b };
    });
  const m = spans(must_have),
    x = spans(exclude);
  for (const p of m) for (const q of x) if (p.id === q.id) assert.ok(p.b < q.a || q.b < p.a, `overlap ${p.id}`); // player_data.py:772-781
}

test('constraintsFromDraft: moves, free hit, keep and avoid in the solver grammar', () => {
  let d = E.applyMove(draft0(), 11, 11, 26);
  d = E.setChip(d, 12, 'fh');
  d = E.applyMove(d, 12, 14, 22);
  d = E.applyMove(d, 13, 26, 20);
  const c = E.constraintsFromDraft(d, { keep: [13], avoid: [24], horizonEnd: 14, fromGw: 10 });
  assert.equal(c.must_have, '13@10-14,20@13-14,22@12-12,26@11-12');
  assert.equal(c.exclude, '11@11-14,14@12-12,24@10-14,26@13-14');
  assert.deepEqual(c.warnings, []);
  checkGrammar(c);
  const off = E.constraintsFromDraft(d, { keep: [13], avoid: [24], horizonEnd: 14, fromGw: 10, keepMoves: false });
  assert.deepEqual([off.must_have, off.exclude], ['13@10-14', '24@10-14']);
  const clash = E.constraintsFromDraft(d, { keep: [11], horizonEnd: 14, fromGw: 10, players }); // keep a player the plan sells
  assert.ok(clash.must_have.startsWith('11@10-10,'));
  assert.ok(clash.exclude.startsWith('11@11-14,'));
  assert.deepEqual(clash.warnings, ['Keep P11 dropped for GW11-14: your GW11 move says otherwise']);
  checkGrammar(clash);
  const both = E.constraintsFromDraft(draft0(), { keep: [13], avoid: [13], horizonEnd: 11, fromGw: 10 });
  assert.deepEqual(
    [both.must_have, both.exclude, both.warnings],
    ['', '13@10-11', ['Keep #13 dropped for GW10-11: Avoid says otherwise']],
  );
});

test('solveValues: POST /api/jobs values', () => {
  let d = E.applyMove(draft0(), 11, 11, 26);
  d = E.setChip(E.setChip(d, 12, 'fh'), 30, 'bb'); // GW30 is outside the window: not sent
  // F17: no rule, no hit values: the solver's own default cap at its own price (never --hit-cost, never HIT_COST)
  const CAP = 3; // the solver's default cap as the plan service reads it back (meta.hit_cap): any number here
  const { values } = E.solveValues({
    base: base(),
    draft: d,
    horizon: 3,
    hitCap: CAP,
    keepMoves: true,
    keep: [13],
    avoid: [],
    pool: 'prod',
  });
  assert.deepEqual(values, {
    season: 2026,
    from_r: 10,
    w: 3,
    entry: '1',
    must_have: '13@10-12,26@11-12',
    exclude: '11@11-12',
    fh: ['12'],
    dir: 'prod',
  });
  assert.equal(E.HIT_COST, 4, "FPL's real −4, what scoring charges");
  const v25 = E.solveValues({
    base: base({ season: 2025 }),
    draft: E.setChip(draft0(), 10, 'wc'),
    horizon: 2,
    chipDefaults: { 2025: { wc: ['4'], fh: ['18'], bb: ['5'], tc: ['16'] } },
  }).values;
  assert.deepEqual(
    [v25.wc, v25.fh, v25.bb, v25.tc, v25.hit_cost, v25.max_hits],
    [['10'], ['0'], ['0'], ['0'], undefined, undefined],
  );
  // per-round caps (--max-hits-gw, F13): restrictions, the window's rounds by round, the ones at the default left out
  const caps = (maxHitsGw, o = {}) =>
    E.solveValues({ base: base(), draft: draft0(), horizon: 3, maxHitsGw, hitCap: CAP, ...o }).values;
  assert.deepEqual(
    [caps({ 12: CAP, 11: 1, 10: 0, 15: 1 }).max_hits_gw, caps({ 12: CAP, 11: 1 }).hit_cost],
    ['10:0,11:1', undefined],
  );
  assert.equal(caps({ 10: CAP, 11: CAP }).max_hits_gw, undefined, 'the default cap is no rule');
  assert.equal(caps({ 10: CAP }, { hitCap: null }).max_hits_gw, `10:${CAP}`, 'the default unknown: sent as it is');
  // a window-wide --max-hits only when it restricts; the per-round caps then read against it
  assert.deepEqual(
    [caps({ 11: 0 }, { maxHits: 1 }).max_hits, caps({ 11: 0 }, { maxHits: 1 }).max_hits_gw],
    [1, '11:0'],
  );
  assert.deepEqual(
    [caps({ 11: 0 }, { maxHits: CAP }).max_hits, caps({ 11: 1 }, { maxHits: 1 }).max_hits_gw],
    [undefined, undefined],
  );
});

test("objectiveOf: a solved road's own count, by term over its rounds, and the total (null without one)", () => {
  const road = {
    objective: { xi: { 6: 40, 7: 41 }, cap: { 6: 4.5 }, ft_cost: { 6: -0.35, 7: -0.35 }, ft_value: { 9: 0.53 } },
  };
  const o = E.objectiveOf(road);
  assert.deepEqual(Object.keys(o.terms), ['xi', 'cap', 'ft_cost', 'ft_value']);
  close(o.terms.xi, 81, 1e-12);
  close(o.terms.ft_cost, -0.7, 1e-12);
  close(o.total, 81 + 4.5 - 0.7 + 0.53, 1e-12);
  assert.equal(E.objectiveOf({ weeks: [] }), null);
  assert.equal(E.objectiveOf({ objective: {} }), null);
});
