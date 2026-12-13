// Solver fixtures for chip choices and their adoption.

import assert from 'node:assert/strict';
import * as E from '../plan/engine.js';
import * as M from './memory.js';
import * as AH from './ahead.js';
import { fmt } from '../ui.js';
import { GROSS, LE_FEE, SAKA, TAVERNIER } from './fixtures.test.mjs';
import { A, GWS, bundle, clone } from './memory-solver-fixtures.mjs';
import { cctxOf, close, landed, settle, shell, squadAt, until } from './memory-test-shell.mjs';

/** The review of the first-use proposals' fixture (#7): a chip pre-solve in GW A (`chip`), the model's plan with that
 *  chip there and its XI player `out` (yours, kept by the model's plan) swapped for `inn` (made worth about +8 there:
 *  fhBundle's way), in every later week too for a Wildcard; `out2`: another XI player of his position yours, the swap
 *  of his for `inn` that fits as well. → {b, out, inn, out2, road} */
export async function chipKeepBundle(chip) {
  const BOOST = 8;
  const b = bundle();
  if (chip === 'wc') {
    b.entry.chips_used = [];
    b.entry.chips_available = ['bb', 'fh', 'tc', 'wc'];
  }
  const owned = b.entry.squad.map((s) => s.id);
  let out, inn, out2;
  {
    const probe = shell(clone(b), { planDefault: 'hold' });
    M.attach(probe.ctx);
    await landed();
    try {
      const L = AH.plan(probe.ctx).L;
      const w = b.roads.base.weeks.find((x) => Number(x.gw) === A);
      const sq = [...w.xi, ...w.bench];
      const sold = b.roads.base.weeks.flatMap((x) => x.out.map(Number));
      const d = E.setChip(AH.draftOf(probe.ctx), A, chip);
      const fits = (o, i) => !AH.addMove(probe.ctx, d, A, o, i).problem;
      const mine = w.xi.filter((o) => owned.includes(o) && !sold.includes(o));
      [, out, inn] = mine
        .flatMap((o) =>
          probe.ctx.data.rows
            .map((r) => Number(r.id))
            .filter(
              (i) =>
                !sq.includes(i) &&
                L.pos(i) === L.pos(o) &&
                !b.roads.base.weeks.some((x) => x.in.includes(i)) &&
                fits(o, i),
            )
            .map((i) => [L.xp(i, A) - L.xp(o, A), o, i]),
        )
        .sort((x, y) => y[0] - x[0])[0];
      out2 = mine.find((o) => o !== out && L.pos(o) === L.pos(out) && fits(o, inn));
    } finally {
      M.release();
    }
  }
  boostAt(b, inn, A, BOOST);
  // the chip's plan with `o` swapped for `inn` (a Wildcard's from GW A on: its squad lasts)
  const road = (o, key) => {
    const r = clone(b.roads.base);
    for (const w of r.weeks.filter((x) => Number(x.gw) === A || (chip === 'wc' && Number(x.gw) > A))) {
      const sw = (xs) => xs.map((x) => (x === o ? inn : x));
      w.xi = sw(w.xi);
      w.bench = sw(w.bench);
      if (Number(w.gw) === A) {
        w.chip = chip;
        w.in = [...w.in, inn];
        w.out = [...w.out, o];
      }
    }
    return Object.assign(r, { key, item: key });
  };
  const pre = road(out, `${chip}@${A}`);
  b.roads.chip = { [`${chip}@${A}`]: pre };
  b.version = b.meta.roads_version = `v1-keep-${chip}`; // (its preparations its own: PREPS)
  b.meta.pair_lanes = 4; // the rows' solves side by side (a move buying `inn` gains as much, and may be asked first)
  return { b, out, inn, out2, pre, road };
}
export const squadIn = (ev, g) => ev?.gws.find((s) => s.gw === g)?.squad ?? [];

/** Player `id` made worth `by` more in GW g, in the pooled forecast and every run (fhBundle's way). */
function boostAt(b, id, g, by) {
  const f = b.players.fields;
  const row = b.players.rows.find((r) => Number(r[0]) === id);
  row[f.indexOf('xp')] = row[f.indexOf('xp')].map((v, h) => (GWS[h] === g ? v + by : v));
  const S = E.decodeSeeds(b.seeds);
  const data = Array.from(S.data);
  const i = S.ids.indexOf(id);
  for (let r = 0; r < S.runs; r++) data[(i * S.gws.length + S.gws.indexOf(g)) * S.runs + r] += by;
  b.seeds = { ids: S.ids, gws: S.gws, runs: S.runs, data };
}
/** The phone's Free Hit (r1-raketa, 2026-10-21: its Why sheet "Tavernier → Stach, Groß → Xhaka", the Week sheet once
 *  taken "Groß → Stach, Tavernier → Xhaka", Groß and Tavernier both £6.2m): a `chip` pre-solve in GW A whose changes
 *  sell Tavernier (the model's sale there) and Saka (priced as Tavernier, £6.1m: two midfielders of one price, Saka
 *  before Tavernier in your squad, after him by id) for Groß and E.Le Fée (worth +8 there); the week's `out` and `in`
 *  by id, as the solver writes them (solve_tap.py), a Wildcard's Saka → E.Le Fée in every later week too. → {b, pre} */
export function chipTieBundle(chip) {
  const b = bundle();
  if (chip === 'wc') {
    b.entry.chips_used = [];
    b.entry.chips_available = ['bb', 'fh', 'tc', 'wc'];
  }
  const f = b.players.fields,
    price = f.indexOf('price');
  const row = (id) => b.players.rows.find((r) => Number(r[0]) === id);
  row(SAKA)[price] = row(TAVERNIER)[price];
  boostAt(b, LE_FEE, A, 8);
  const pre = clone(b.roads.base);
  for (const w of pre.weeks.filter((x) => x.gw === A || (chip === 'wc' && x.gw > A))) {
    const sw = (xs) => xs.map((x) => (x === SAKA ? LE_FEE : x));
    w.xi = sw(w.xi);
    w.bench = sw(w.bench);
    if (w.gw === A)
      Object.assign(w, {
        chip,
        out: [...w.out, SAKA].sort((x, y) => x - y),
        in: [...w.in, LE_FEE].sort((x, y) => x - y),
      });
  }
  // solved with the chip, as the bake's pre-solve is (so it is never the plan of a rule that asks none)
  Object.assign(pre, {
    key: `${chip}@${A}`,
    item: `${chip}@${A}`,
    values: M.planValues(cctxOf(b), [M.pinChip(A, chip)]),
  });
  b.roads.chip = { [`${chip}@${A}`]: pre };
  b.meta.pair_lanes = 4;
  return { b, pre };
}

/** chipTieBundle's `chip` row taken in GW A (`mine`: after your sale Tavernier → E.Le Fée there, the model's buy for him
 *  Groß, under a bank rule of yours so that no bake road is your plan: each step solved, its take checked): its changes
 *  as its Why sheet lists them (squadChanges with takenKeep, as openPlanWhy), as the Week sheet's rows read them while
 *  the take is checked (the edit's estimate; null: it landed at once, the pre-solve your plan) and once it lands (its
 *  solve: your plan with the chip's GW A, a Wildcard's later weeks too). → {why, checking, landed}: ["out>in"] */
export async function chipTake(chip, planDefault, mine = false) {
  const { b, pre } = chipTieBundle(chip);
  b.version = b.meta.roads_version = `v1-take-${chip}-${planDefault}-${mine}`; // (its preparations its own: PREPS)
  let next = null,
    prep = null;
  // (under the hold the row is your rules' preparation of the chip, the plan Chips…'s tap lands: fhland, the owner
  // 2026-10-26; solved as your plan with the pre-solve's GW A)
  const answer = (values, purpose) =>
    purpose === 'heal' && next
      ? { ...clone(next), values }
      : purpose === 'pair' &&
          prep &&
          []
            .concat(values[chip] ?? [])
            .map(String)
            .includes(String(A))
        ? { ...clone(prep), values }
        : null;
  const { ctx } = shell(b, { planDefault, answer });
  const pairs = (w) => w.moves.map((m) => `${m.out}>${m.in}`);
  const landed = async () => {
    for (let i = 0; i < 20 && AH.plan(ctx).healing; i++) await settle();
    assert.equal(AH.plan(ctx).healing, false, 'the fixture: its solve landed');
  };
  const mem = M.attach(ctx);
  for (let i = 0; i < 40 && !AH.plan(ctx); i++) await settle(); // (under the hold: your team, the solver's)
  try {
    const was = AH.plan(ctx).road;
    const swapped = (key, at, by) => ({
      ...clone(was),
      key,
      weeks: was.weeks.map((w) => (at(w.gw) ? by(clone(w)) : clone(w))),
    });
    if (mine) {
      next = swapped('bank', () => false);
      mem.addPin(M.pinCash(Math.round(b.entry.bank * 10), { label: 'Bank as FPL shows' }));
      await landed();
      next = swapped(
        'sale',
        (g) => g >= A,
        (w) => {
          const sw = (xs) => xs.map((x) => (x === GROSS ? LE_FEE : x));
          return Object.assign(w, { xi: sw(w.xi), bench: sw(w.bench), in: w.gw === A ? sw(w.in) : w.in });
        },
      );
      assert.equal(AH.sellFrom(ctx, A, TAVERNIER, LE_FEE), true);
      await landed();
      assert.deepEqual(pairs(AH.weekOf(AH.plan(ctx), A)), [`${TAVERNIER}>${LE_FEE}`], 'the fixture: your sale');
    }
    const land = planDefault === 'hold';
    if (land)
      prep = swapped(
        'prep',
        (g) => g === A || (chip === 'wc' && g > A),
        (w) => clone(pre.weeks.find((x) => x.gw === w.gw)),
      );
    const rowOf = () => AH.plansOf(ctx, AH.plan(ctx), A).find((x) => x.choice.chips?.[A] === chip);
    for (let i = 0; i < 40 && land && rowOf()?.state !== 'ready'; i++) await settle();
    const row = rowOf();
    assert.ok(
      row?.state === 'ready' && row.road.key === (land ? 'prep' : pre.key),
      `the fixture: the ${chip} row is ${land ? 'its preparation' : "GW A's pre-solve"}`,
    );
    const P = AH.plan(ctx);
    const why = AH.squadChanges(P, A, row.ev, AH.takenKeep(P, A, row))
      .filter((m) => !m.kept)
      .map((m) => `${m.out}>${m.in}`);
    next = swapped(
      'took',
      (g) => g === A || (chip === 'wc' && g > A),
      (w) => clone(pre.weeks.find((x) => x.gw === w.gw)),
    );
    const before = pairs(AH.weekOf(AH.plan(ctx), A));
    assert.equal(AH.addPlan(ctx, A, row), true);
    const Q = AH.plan(ctx);
    // while it is checked: the plan before it (the owner, 2026-10-26: never the take's ≈), else its own at once
    assert.equal(AH.weekOf(Q, A).chip, Q.healing ? null : chip);
    const checking = Q.healing ? pairs(AH.weekOf(Q, A)) : null;
    if (checking) assert.deepEqual(checking, before, 'while it is checked: the plan before it');
    await landed();
    assert.equal(AH.weekOf(AH.plan(ctx), A).chip, chip);
    return { why, checking, landed: pairs(AH.weekOf(AH.plan(ctx), A)) };
  } finally {
    M.release();
  }
}

/** fhland's case for `chip` ('fh' | 'wc') in GW g, its best week (its pre-solve the bake's only one): played from Chips…
 *  and from its row's take (addPlan: its token's Why sheet's Take it, its Week sheet row's +), each from a fresh page. */
export async function chipLands(chip, g) {
  const { b: b0, out, inn, out2, road } = await chipKeepBundle(chip);
  const name = chip === 'fh' ? 'Free Hit' : 'Wildcard';
  assert.ok(out && inn && out2, `the fixture: a ${name} swap, and another of the same buy`);
  const keyOf = (v) =>
    JSON.stringify(
      Object.keys(v)
        .sort()
        .map((k) => [k, v[k]]),
    );
  // one path from a fresh page: `tap` plays the Free Hit in GW A from Chips… (useChip) or from its token (addPlan: its Why
  // sheet's Take it, no take on a token since v1.3.86)
  const run = async (version, tap) => {
    const b = clone(b0);
    b.version = b.meta.roads_version = version;
    // (your plan as it is: what rolling, your later weeks kept, solves to; a Wildcard's held roll)
    let hold;
    {
      const pr = shell(clone(b), { planDefault: 'hold' });
      M.attach(pr.ctx);
      await landed();
      try {
        hold = clone(AH.plan(pr.ctx).road);
      } finally {
        M.release();
      }
    }
    // (each road with the window GW g was committed from and an objective, as every solved road carries them: a number
    // is the solver's count there, GW g's alone, before and after the tap; owner, 2026-11-03, "fix bugs in fh / wc so
    // they not use other weeks")
    const win = (xi) => ({ [g]: { xi: { [g]: xi }, cap: { [g]: 10 }, bench: { [g]: 1 } } });
    // the chip's plan in GW g with `o` swapped for `inn` (a Wildcard's from GW g on), your weeks before it yours
    const at = (o, key) => {
      if (g === A) return { ...road(o, key), windows: win(60) };
      const r = clone(hold);
      for (const w of r.weeks.filter((x) => Number(x.gw) === g || (chip === 'wc' && Number(x.gw) > g))) {
        const sw = (xs) => xs.map((x) => (Number(x) === o ? inn : x));
        w.xi = sw(w.xi);
        w.bench = sw(w.bench);
        if (w.captain === o) w.captain = inn;
        if (w.vice === o) w.vice = inn;
        if (Number(w.gw) === g) Object.assign(w, { chip, out: [...w.out, o], in: [...w.in, inn] });
      }
      return Object.assign(r, { key, item: key, windows: win(60) });
    };
    if (g !== A) {
      // (its gain in GW g: `inn` boosted there as chipKeepBundle boosts him in GW A)
      boostAt(b, inn, g, 8);
      b.roads.chip = { [`${chip}@${g}`]: at(out, `${chip}@${g}`) };
    }
    // the plan service: your rules' preparation of the chip in GW A (the values Chips…'s tap lands) sells `out2`; any
    // other solve of it (the chip's own fork, GW A's exact pre-solve) `out`: two squads within the solver's gap
    let prepKey = null;
    const chipIn = (values) => E.CHIPS.flatMap((c) => [].concat(values[c] ?? []).map((x) => [c, Number(x)]))[0] ?? null;
    const answer = (values, purpose) => {
      const ch = chipIn(values);
      const key = `k:${purpose}:${keyOf(values)}`;
      if (ch?.[0] === chip && ch[1] === g) {
        const r = at(purpose === 'chipprep' || keyOf(values) === prepKey ? out2 : out, key);
        return { ...r, objective: r.objective ?? {}, values };
      }
      if (ch) {
        const r = clone(hold);
        r.weeks.find((w) => Number(w.gw) === ch[1]).chip = ch[0];
        return { ...r, key, values };
      }
      // (your plan as it is, the heal's, and every roll: the held squad, its window too)
      return purpose === 'pair' || purpose === 'heal'
        ? { ...clone(hold), windows: win(44), objective: hold.objective ?? {}, key, values }
        : null;
    };
    const { ctx, toasts } = shell(b, { planDefault: 'hold', answer, answerFirst: true });
    M.attach(ctx);
    await landed();
    try {
      prepKey = keyOf(AH.chipPreps(ctx).items.find((x) => x.chip === chip && x.gw === g).values);
      await until(() => AH.chipPreps(ctx, AH.plan(ctx)).at(chip, g).state === 'ready');
      let P = AH.plan(ctx);
      const prep = AH.chipPreps(ctx, P).at(chip, g).road;
      assert.ok(
        squadAt(prep, g).includes(out) && !squadAt(prep, g).includes(out2),
        'the fixture: the preparation sells `out2`',
      );
      assert.ok(
        !squadAt(b.roads.chip[`${chip}@${g}`], g).includes(out),
        `the fixture: GW${g}'s pre-solve sells \`out\``,
      );
      const rowOf = () => AH.plansOf(ctx, AH.plan(ctx), g).find((x) => x.choice.chips?.[g] === chip);
      for (let i = 0; i < 40 && rowOf()?.state !== 'ready'; i++) await settle();
      const row = rowOf();
      assert.ok(
        row?.state === 'ready' && row.vsRoll,
        `the fixture: the pitch shows a ${name} in GW${g}, against rolling`,
      );
      // the token: the preparation's squad, the one Chips…'s tap lands
      assert.deepEqual(
        squadIn(row.ev, g)
          .map(Number)
          .sort((x, y) => x - y),
        squadAt(prep, g),
        "the token's squad is the preparation's (the squad Chips… lands)",
      );
      P = AH.plan(ctx);
      const chips = AH.chipStates(ctx, P, g, AH.chipPreps(ctx, P)).find((r) => r.chip === chip);
      close(
        chips.cmp.delta,
        AH.chipPreps(ctx, P).at(chip, g).cmp.delta,
        1e-9,
        'Chips uses the prepared squad against its no-chip reference',
      );
      const n = fmt.signed(row.cmp.delta);
      assert.equal(tap(ctx, row), true);
      await settle();
      const said = toasts.at(-1).text;
      // (its row's number and what it counts against: review 7, 2026-11-02)
      assert.ok(
        !/ vs /.test(said) || /[+−-]\d+\.\d vs /.test(said),
        `the toast: its number, where one, with what it counts against (${said})`,
      );
      for (let i = 0; i < 20 && !AH.chipWeekGain(ctx, AH.plan(ctx), g).cmp; i++) {
        AH.plansOf(ctx, AH.plan(ctx), g);
        await settle();
      }
      P = AH.plan(ctx);
      assert.equal(AH.weekOf(P, g).chip, chip, `your ${name} in GW${g}`);
      assert.deepEqual(
        [...AH.weekOf(P, g).squad].map(Number).sort((x, y) => x - y),
        squadAt(prep, g),
        "the squad landed: the preparation's",
      );
      const line = AH.chipWeekGain(ctx, P, g);
      assert.ok(line.cmp && !line.wait, "the week line's number is in");
      assert.equal(fmt.signed(line.cmp.delta), n, "the week line: the token's number");
      return squadAt({ weeks: [{ gw: g, xi: AH.weekOf(P, g).squad, bench: [] }] }, g);
    } finally {
      M.release();
      AH.resetForks();
    }
  };
  try {
    const fromChips = await run(`v1-fhland-${chip}${g}-chips`, (ctx) => AH.useChip(ctx, chip, g));
    const fromToken = await run(`v1-fhland-${chip}${g}-token`, (ctx, row) => AH.addPlan(ctx, g, row));
    assert.deepEqual(fromToken, fromChips, `${name} in GW${g}: one squad either way`);
  } catch (e) {
    e.message = `${name} in GW${g}: ${e.message}`;
    throw e;
  }
}
