// Shared bundle and solver stand-ins for mobile memory tests.

import * as E from '../plan/engine.js';
import * as C from './calls.js';
import * as M from './memory.js';
import { BUNDLE_383130, GROSS } from './fixtures.test.mjs';

export const XHAKA = 89401,
  THIAGO = 443784,
  SZOBOSZLAI = 369875,
  CALVERT = 141469,
  ROGERS2 = 362824,
  SCOTT2 = 410998;
export const A = 6,
  END = 9,
  GWS = [6, 7, 8, 9];
export const clone = (x) => JSON.parse(JSON.stringify(x));

/** ctx.data as app.js derive() builds the parts memory and Ahead read (rows as objects, buyable). */
export function dataOf(b) {
  const c = C.planInputs(b);
  const f = b.players.fields;
  const rows = b.players.rows.map((r) => ({ ...Object.fromEntries(f.map((k, i) => [k, r[i]])), buyable: true }));
  return { base: c.base, players: c.players, seeds: b.seeds, noise: c.noise, horizon: c.gws, gw: c.A, rows };
}

/** The fixture with the solve values on its roads, as the page asks them (memory.planValues): `roads` is the test
 *  solver's own (the page reads none of a bundle): its base the model's plan (memory model), the others what the
 *  solver answers the asks they keep (holdSolve, refusalSolve). */
export function bundle() {
  const b = clone(BUNDLE_383130);
  const cctx = C.planInputs(b, dataOf(b));
  const R = b.roads;
  const put = (r, key, pins) => Object.assign(r, { key, item: key, values: M.planValues(cctx, pins) });
  put(R.base, 'base', []);
  put(R.roll, 'roll', [M.pinRoll(A)]); // the bake's roll road: no transfer in GW A (values.no_buys_gw)
  delete R.hit; // F17: no −4 road (the base takes the solver's default hits)
  put(R.veto[GROSS], `veto:${GROSS}`, [M.pinVeto(GROSS, A, END)]);
  b.version = b.meta.roads_version = 'v1';
  // F17: the solver's own hit rule, as its roads carry it (calls.hitCap reads the model's)
  for (const r of [R.base, R.roll, R.veto[GROSS]]) r.hit_rule = { cap: 2, cost: 4 };
  b.state = 'ready';
  return b;
}

/**
 * The solver as these tests stand it in for a plan the hold determines (every week rolled, or held at the 15 your exact
 * moves make: values.no_buys_gw and that week's 15 must-haves; with `chips`, a Wildcard or Free Hit week the squad it
 * had, after the test's own answer): those squads, the bank and free
 * transfers FPL counts them with, each week's lineup a bundle road's where one holds that squad (memory.solvedLineup),
 * else the best XI. What the phone drew itself until the owner, 2026-10-26 (memory.holdRoad: "fix so every squad is
 * solver squad, no hardcoded logic whatsoever"), now the plan service's stand-in, and like the solver it finds no plan
 * over budget or over a club's three: {error} (infeasible, the week). → Road | {error} | null (a week the planner picks:
 * the test's own answer)
 */
/** A solve's values as main.py reads them: each --for-gw transfer (values.for_gw "GW:out:in") its sale an exclusion and its
 *  buy a must-have of that GW (main.py, 2026-11-09), so the stand-in solvers below read what the solver does. */
export function asSolver(values) {
  const made = String(values?.for_gw ?? '')
    .split(',')
    .filter(Boolean)
    .map((t) => t.split(':').map(Number));
  if (!made.length) return values;
  const join = (a, xs) => [a, ...xs].filter(Boolean).join(',');
  const { for_gw: _f, ...rest } = values;
  return {
    ...rest,
    exclude: join(
      values.exclude,
      made.map(([g, o]) => `${o}@${g}-${g}`),
    ),
    must_have: join(
      values.must_have,
      made.map(([g, , i]) => `${i}@${g}-${g}`),
    ),
  };
}
export function holdSolve(b, sent, { chips = false } = {}) {
  const values = asSolver(sent); // (as main.py reads them: --for-gw's sale and buy)
  const cctx = C.planInputs(b, dataOf(b));
  const gws = cctx.gws,
    owned = cctx.base.squad.map((s) => s.id);
  const L2 = E.playerLookup({ base: cctx.base, players: cctx.players });
  const must = M.parseSpans(values.must_have || ''),
    rolls = String(values.no_buys_gw || '')
      .split(',')
      .filter(Boolean)
      .map(Number);
  const chipAt = (g) =>
    E.CHIPS.find((c) =>
      []
        .concat(values[c] ?? [])
        .map(Number)
        .includes(g),
    ) ?? null;
  const excl = M.parseSpans(values.exclude || '');
  const caps = Object.fromEntries(
    String(values.max_buys_gw || '')
      .split(',')
      .filter(Boolean)
      .map((t) => t.split(':').map(Number)),
  );
  const squads = {};
  let prev = owned;
  for (const g of gws) {
    let held = [...new Set(must.filter(([, a, z]) => a <= g && g <= z).map(([id]) => id))];
    // a week capped at your exact moves, only their buys sent (composePins sent_must, 2026-11-09): the squad before it but
    // for them, as the solver keeps it
    const outs = prev.filter((x) => excl.some(([id, a, z]) => id === x && a <= g && g <= z)),
      ins = held.filter((x) => !prev.includes(x));
    if (caps[g] != null && held.length < 15 && ins.length && outs.length === ins.length && ins.length === caps[g])
      held = [...prev.filter((x) => !outs.includes(x)), ...ins];
    // a Wildcard or Free Hit week: the squad it had, the chip played (the stand-in's pick, a legal one), where it holds
    // every player your rules hold that week
    if (['wc', 'fh'].includes(chipAt(g))) {
      if (!chips) return null;
      // the squad it had with each player your rules hold that week in for one of his position they don't
      let sq = [...prev];
      for (const id of held.filter((x) => !sq.includes(x))) {
        const out = sq.find((x) => !held.includes(x) && L2.pos(x) === L2.pos(id));
        if (out == null) return null;
        sq = sq.map((x) => (x === out ? id : x));
      }
      squads[g] = sq;
    } else if (rolls.includes(g)) squads[g] = prev;
    else if (held.length === 15) squads[g] = held;
    else if (held.length === 14 && caps[g] === 1) {
      // a sale whose buy the solver picks (sellAny's rule, holdOf's capped week): the stand-in's pick, the best of his
      // position by xP that week your rules don't keep out and the money pays for
      const out = prev.find((x) => !held.includes(x));
      const no = new Set(excl.filter(([, a, z]) => a <= g && g <= z).map(([id]) => id));
      const bank = (cctx.base.bank ?? 0) + (L2.sellT(out) ?? L2.priceT(out) ?? 0) / 10;
      const inn = dataOf(b)
        .rows.map((r) => Number(r.id))
        .filter(
          (x) =>
            L2.pos(x) === L2.pos(out) &&
            !held.includes(x) &&
            x !== out &&
            !no.has(x) &&
            (L2.price(x) ?? Infinity) <= bank + 1e-9,
        )
        .sort((x, y) => (L2.xp(y, g) ?? 0) - (L2.xp(x, g) ?? 0))[0];
      if (inn == null) return null;
      squads[g] = [...held, inn];
    } else return null;
    if (chipAt(g) !== 'fh') prev = squads[g];
  }
  let draft = E.createDraft({ name: 'test solver' });
  prev = owned;
  for (const g of gws) {
    const cur = squads[g];
    for (const m of E.pairMoves(
      prev.filter((x) => !cur.includes(x)),
      cur.filter((x) => !prev.includes(x)),
      cctx.players,
    ))
      if (m.out != null && m.in != null) draft = E.applyMove(draft, g, m.out, m.in);
    if (chipAt(g)) draft = E.setChip(draft, g, chipAt(g));
    const lu = M.solvedLineup(
      [b.roads?.base, b.roads?.roll, ...Object.values(b.roads?.chip ?? {})],
      g,
      cur,
      draft.chips?.[g] ?? null,
    );
    if (lu) draft = E.setLineup(draft, g, lu);
    prev = cur;
  }
  const ev = E.evaluate({ base: cctx.base, players: cctx.players, draft, horizon: gws });
  const bad = ev.gws.find(
    (x) =>
      x.bank < -1e-9 ||
      [...new Set(x.squad.map((id) => L2.club(id)))].some(
        (c) => x.squad.filter((id) => L2.club(id) === c).length > E.MAX_PER_CLUB,
      ),
  );
  if (bad) return { error: { code: 'infeasible', plain: C.COPY.infeasible(bad.gw), gw: bad.gw } };
  return {
    key: `solved:${JSON.stringify(values)}`,
    item: null,
    values,
    objective: null,
    weeks: ev.gws.map((x) => ({
      gw: x.gw,
      in: x.bought,
      out: x.sold,
      xi: x.xi,
      bench: x.bench,
      captain: x.captain,
      vice: x.vice,
      chip: x.chip ?? null,
      bank: x.bank,
      ft_avail: x.ft,
      ft_used: x.used,
      hits: x.hits,
      pred: x.gross,
    })),
  };
}
/** The test solver's answer to a solve of one chip in one GW (a chip preparation, chipPreps, or its tap): the fixture's
 *  road of that chip there (roads.chip["fh@6"], what the plan service's pre-solve was), where it has one. */
export function chipSolve(b, values) {
  const at = E.CHIPS.flatMap((c) =>
    []
      .concat(values?.[c] ?? [])
      .map(String)
      .filter((g) => g !== '0')
      .map((g) => `${c}@${g}`),
  );
  const r = at.length === 1 ? b?.roads?.chip?.[at[0]] : null;
  return r ? { ...clone(r), values: clone(values) } : null;
}
/** The test solver's answer to refusalRoads' solves of a team with no rule of yours (owner, 2026-11-02: the week's
 *  choices are the solver's alone): the root, no rule, the planner's own best (the bundle's base road); a buy kept out
 *  of one week, the bake's veto road of that player where it has one; a sale kept, the roll's; a plan with rules of
 *  yours, your squad with them, no move added; else none (never answers). */
/** A solve to GW `to` (values.to), which plans no week after it, as the test solver's hold answers it: those weeks read
 *  rolled (holdSolve), its road said with the values asked; null where it has no `to` or the hold doesn't determine it. */
export function cutSolve(b, values) {
  if (values?.to == null) return null;
  const later = (b?.roads?.base?.weeks ?? []).map((w) => Number(w.gw)).filter((g) => g > Number(values.to));
  const rolls = [
    ...new Set([
      ...String(values.no_buys_gw || '')
        .split(',')
        .filter(Boolean)
        .map(Number),
      ...later,
    ]),
  ].sort((x, y) => x - y);
  const r = holdSolve(b, { ...values, no_buys_gw: rolls.join(',') });
  return r && !r.error ? { ...r, values: clone(values) } : null;
}
/** A solve's purpose as the stand-ins read it: the card's own ('card') a pair-lane solve, 'pair'. */
export const laned = (purpose) => (purpose === 'card' ? 'pair' : purpose);

/** A pending solve that a test can answer or observe being cancelled. */
export function controlledRoad(road, cancel) {
  let answer;
  const promise = new Promise((resolve) => {
    answer = () => resolve({ key: 'k', state: 'done', road: clone(road()), error: null });
  });
  return { answer, promise: Object.assign(promise, { cancel }) };
}

export function refusalSolve(b, values, purpose) {
  // (a transfer refused, not_for "g:out:in": this solver has no pairs, so its buy kept out that week)
  const refused = String(values?.not_for || '')
    .split(',')
    .filter(Boolean)
    .map((t) => {
      const [g, , id] = t.split(':');
      return `${id}@${g}`;
    });
  const ex = [
      ...String(values?.exclude || '')
        .split(',')
        .filter(Boolean),
      ...refused,
    ],
    must = String(values?.must_have || '')
      .split(',')
      .filter(Boolean);
  if (purpose === 'heal') return null;
  // (a later week's best, your plan holding the weeks before it: the test solver makes no move from it either)
  if (values?.no_buys_gw) {
    if (ex.length || must.length) return null;
    const all = (b.roads?.base?.weeks ?? []).map((x) => x.gw).join(',');
    const r = holdSolve(b, { ...values, no_buys_gw: all });
    return r && !r.error ? { ...r, values } : null;
  }
  // (the week refused: a solve to its own week names it, values.to (since 2026-11-03 every refusal's), else from_r)
  const g = Number(values?.to ?? values?.from_r),
    at = (t) => {
      const [id, span] = t.split('@'),
        [a, z] = (span ?? '').split('-').map(Number);
      return !span || (a <= g && g <= (z || a)) ? Number(id) : null;
    };
  // (one refusal of a team with no rule: the sale kept, a lock's Keep, the roll's road; a buy kept out, its veto road;
  // none, the base road; else your squad with your rules' GW g in it, the solver adding no move)
  const road =
    ex.length + must.length > 1
      ? null
      : must.length
        ? b?.roads?.roll
        : !ex.length
          ? b?.roads?.base
          : b?.roads?.veto?.[ex[0].split('@')[0]];
  const w = road?.weeks?.find((x) => Number(x.gw) === g);
  const out = new Set(ex.map(at).filter((x) => x != null)),
    inn = must.map(at).filter((x) => x != null);
  const sq = w
    ? [...w.xi, ...w.bench]
    : [...new Set([...b.entry.squad.map((x) => Number(x.id)).filter((id) => !out.has(id)), ...inn])];
  if (sq.length !== 15) return null;
  // (Forkcast's later moves after it, as the planner plans them: the bake's road with that GW g squad where one has
  // it; a refusal's, that squad with your later weeks held)
  const key = (ids) =>
    [...ids]
      .map(Number)
      .sort((x, y) => x - y)
      .join(',');
  const same =
    road && w
      ? ex.length + must.length
        ? null
        : road
      : [b?.roads?.base, b?.roads?.roll, ...Object.values(b?.roads?.veto || {})].find((r) => {
          const x = r?.weeks?.find((y) => Number(y.gw) === g);
          return x && key([...x.xi, ...x.bench]) === key(sq);
        });
  if (same) return { ...clone(same), values };
  const later = (b.roads?.base?.weeks ?? []).map((x) => Number(x.gw)).filter((x) => x > g);
  const solved = holdSolve(b, {
    ...values,
    must_have: sq.map((id) => `${id}@${g}-${g}`).join(','),
    exclude: '',
    no_buys_gw: later.join(','),
  });
  return solved && !solved.error ? { ...solved, values } : null;
}
