// Shared test shell, solver timing and plan-memory transport.

import assert from 'node:assert/strict';
import * as C from './calls.js';
import * as M from './memory.js';
import * as AH from './ahead.js';
import * as E from '../plan/engine.js';
import { GROSS, suite } from './fixtures.test.mjs';
import {
  A,
  asSolver,
  bundle,
  chipSolve,
  clone,
  cutSolve,
  dataOf,
  holdSolve,
  laned,
  refusalSolve,
} from './memory-solver-fixtures.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the heal debounce and flush delay, shortened for the suite (memory.js TIMING; the app keeps 600 / 250 ms): a wait
// for a debounced heal is the debounce plus a margin, not a fixed 700 ms
M.TIMING.heal = 50;
M.TIMING.flush = 25;
// …and the chip preparations' retry (ahead PREP_TIMING; the app keeps 1500 ms)
AH.PREP_TIMING.again = 60;
export const settle = () => sleep(M.TIMING.heal + 20);
export const { test: run, close, done, skip } = suite({ before: () => AH.resetForks(), stackLines: 5 });
/** Every toast any shell's recorder took (B108: each within a toast's length, the last test). */
export const SAID = [];

/** Until the edit's solve has answered (memory's pending gone) and its landing spoken: what a test waits for after
 *  an edit, as the phone now does (the plan drawn the solver's; the owner, 2026-10-26). */
export const landed = async () => {
  for (let i = 0; i < 200 && M.attach()?.getPlan().pending; i++) await sleep(5);
  await sleep(0);
};

/** The app shell memory.js attaches to: store, api (localStorage, PUT memory, solve), ui.toast (recorded). solve
 *  answers with holdSolve's road for a plan the hold determines, else `answer(values)` (a Road, or {error}: the solve's
 *  error), or stays pending (no answer, or `hold()` true). ls: another shell's localStorage (the same browser at a
 *  later GW A). */
// every GW of the season: a shell's chips asked in every week, as before Chips… gated them (the owner, 2026-10-28)
const ALL_GWS = Array.from({ length: 38 }, (_, i) => i + 1);
// (answerFirst: `answer` before the test solver's hold, holdSolve, for a test whose roads carry what the hold's don't,
// windows: chipLands)
export function shell(
  b = bundle(),
  { answer = null, answerFirst = false, hold = null, planDefault = 'model', ls = new Map(), chipsAt = ALL_GWS } = {},
) {
  // the model's plan (memory model) as this device kept it: in at once, as on a warm start; a bundle of another version
  // asks it (solve 'plan' below)
  if (b?.roads?.base && b.entry) keepModel(ls, b, b.roads.base, b.version ?? null, planDefault);
  // chipsAt: the GWs Chips… was opened on (app.js askChips; ahead.chipsAsked), every GW unless a test says
  const state = {
    bundle: b,
    data: dataOf(b),
    conn: { state: 'ok' },
    chipsAt: { entry: String(b?.entry?.id), gws: chipsAt },
  };
  const subs = new Map();
  const store = {
    get: (k) => state[k],
    set(k, v) {
      if (Object.is(state[k], v)) return;
      state[k] = v;
      for (const fn of [...(subs.get(k) || [])]) fn(v);
    },
    on(k, fn) {
      if (!subs.has(k)) subs.set(k, new Set());
      subs.get(k).add(fn);
      return () => subs.get(k).delete(fn);
    },
  };
  const calls = { put: [], solve: [] };
  const api = {
    local: {
      get: (k) => ls.get(k) ?? null,
      set: (k, v) => {
        if (v == null) ls.delete(k);
        else ls.set(k, v);
        return true;
      },
      json: (k) => {
        try {
          return JSON.parse(ls.get(k));
        } catch {
          return null;
        }
      },
    },
    async putMemory(doc) {
      calls.put.push(clone(doc));
      return { ...clone(doc), updated_epoch: Date.now() / 1000 };
    },
    async request() {
      return { docs: {} };
    },
    SOLVE_CLASS: { heal: 'user' },
    solve({ entry, purpose: sentAs, values: sent, lane: _lane = 0, said: _said = null }, _options = undefined) {
      // (the card's own solves, 'card' (forks.js forkPump), are pair-lane solves at USER priority: the stand-ins answer
      // and count them as the 'pair' they were till the card audit, 2026-11-10)
      const purpose = laned(sentAs);
      calls.solve.push({ entry, purpose, values: clone(sent) });
      // (the stand-ins read the values as main.py does, asSolver; the road keeps the values sent)
      const values = asSolver(sent);
      // the test solver's road where the hold determines the plan (holdSolve), else `answer(values, purpose)`: a road,
      // {error}, or none (that solve never answers)
      const road =
        purpose === 'plan'
          ? state.bundle?.roads?.base
            ? { ...clone(state.bundle.roads.base), values: clone(values) }
            : null
          : hold?.()
            ? null
            : ((answerFirst ? answer?.(values, purpose) : null) ??
              holdSolve(state.bundle, values) ??
              answer?.(values, purpose) ??
              chipSolve(state.bundle, values) ??
              holdSolve(state.bundle, values, { chips: true }) ??
              cutSolve(state.bundle, values) ??
              refusalSolve(state.bundle, values, purpose));
      // (a solve to GW `to` (values.to) has no week after it, as main.py's --to)
      if (road?.weeks && values?.to != null) road.weeks = road.weeks.filter((w) => Number(w.gw) <= Number(values.to));
      // (`version`: the data version it is solved on, api/mobile.py _solve_view: the bundle's)
      const version = state.bundle?.version ?? null;
      const p = road?.error
        ? Promise.resolve({ key: 'k', state: 'error', road: null, error: road.error, version })
        : road
          ? Promise.resolve({ key: 'k', state: 'done', road, error: null, version })
          : new Promise(() => {});
      return Object.assign(p, { cancel: () => {} });
    },
  };
  const toasts = [];
  // acts: every action in order (B89: "Try again" beside Undo, "Unfreeze GW8"); onDismiss: what its leaving does (B22)
  const ui = {
    toast: (text, kind, o) => {
      toasts.push({
        text,
        kind,
        undo: o?.action?.onClick,
        acts: o?.actions ?? (o?.action ? [o.action] : []),
        onDismiss: o?.onDismiss ?? null,
        tag: o?.tag ?? null,
        replaces: o?.replaces ?? null,
        take: o?.take ?? null,
      });
      SAID.push(text);
      return () => {};
    },
  };
  // planDefault: an untouched plan's default (memory.holdOf: 'hold', the app's; these tests mostly pin the model's)
  // (Settings → Solve ahead on: the suites' plans as they were drawn before the switch; off: memory-hold-weeks' "Solve ahead off")
  const ctx = {
    get bundle() {
      return state.bundle;
    },
    get data() {
      return state.data;
    },
    store,
    api,
    ui,
    planDefault,
    presolveOn: () => true,
  };
  return { ctx, calls, ls, toasts };
}
export const cctxOf = (b) => C.planInputs(b, dataOf(b), b.roads?.base ?? null);
/** Bundle b's model plan (`road`, its roads.base) on data version `v` (b's) kept in localStorage `ls` as memory model
 *  keeps a landed one: an older version's, the best a plan was made against (rejudge's `before`). */
export function keepModel(ls, b, road = b.roads.base, v = b.version ?? null, planDefault = 'model') {
  const key = M.solvedKey(v, M.firstPlanValues(C.planInputs(b, dataOf(b)), planDefault));
  const a = (() => {
    try {
      return JSON.parse(ls.get(M.ROADS(String(b.entry.id))));
    } catch {
      return null;
    }
  })() ?? { versions: [] };
  ls.set(
    M.ROADS(String(b.entry.id)),
    JSON.stringify({
      versions: [{ v, key, road }, ...(a.versions || []).filter((x) => x.v !== v && x.road)].slice(0, 3),
    }),
  );
}
export const squadAt = (road, g) => {
  const w = road.weeks.find((x) => x.gw === g);
  return [...w.xi, ...w.bench].sort((a, b) => a - b);
};
/** A server's plan memory for the shells below: GET /api/m/memory?gw=all and PUT, per GW, stamped as memory_put stamps. */
export function server(shellOut, docs = {}) {
  const { ctx, calls } = shellOut;
  ctx.api.request = async (
    method,
    path,
    { query } = /** @type {{query?: {entry?: string|number, gw?: string|number}}} */ ({}),
  ) => {
    assert.equal([method, path, query?.gw].join(' '), 'GET /api/m/memory all');
    return { entry: Number(query.entry), docs: clone(docs) };
  };
  ctx.api.putMemory = async (d) => {
    calls.put.push(clone(d));
    docs[String(d.gw)] = {
      entry: d.entry,
      gw: d.gw,
      accepted: d.accepted ?? null,
      ticket: d.ticket ?? null,
      updated_epoch: Date.now() / 1000,
    };
    return clone(docs[String(d.gw)]);
  };
  return docs;
}
/**
 * presolve (the owner, 2026-10-26: "fix speed so all pre solved and done without no cost"; a pre-solved plan the very
 * solve the tap would ask): tap `kind` made on two pages of the same team and plan (`setup`: the edits before it), one
 * where its solve was asked ahead (AH.presolveTaps: the very edit function made dry) and answered, one where it wasn't.
 * `view`: the week the page shows (its choices' forks hold the lanes until they land).
 * → {ahead, onTap}: each {asked (the 'presolve' request's values), heal (the heals' values the tap asked), atOnce (landed in
 * its own tap), weeks (the plan landed), error, toast (its verdict)}
 */
export async function twoTaps({ kind, tap, setup = null, b = () => bundle(), answer = null, ls = null, view = null }) {
  const page = async (ahead) => {
    AH.resetForks();
    const bb = b();
    bb.meta.pair_lanes = 3;
    const sh = shell(bb, { planDefault: 'hold', answer, ls: ls ? ls() : new Map() });
    // on tap alone: no solve asked ahead ever answers (the week's own taps ask theirs once its choices settle)
    const solve0 = sh.ctx.api.solve;
    if (!ahead)
      sh.ctx.api.solve = (args, o) => {
        if (args.purpose !== 'presolve') return solve0(args, o);
        const p = new Promise(() => {});
        return Object.assign(p, { cancel: () => {} });
      };
    const mem = M.attach(sh.ctx);
    await landed();
    try {
      await setup?.(sh.ctx);
      await landed();
      await sleep(5);
      let asked = null;
      if (ahead) {
        // (the week's own tap may have asked it already: presolveSwap)
        const [ask] = AH.presolveTaps(sh.ctx, [{ kind, gw: A, run: () => tap(sh.ctx, AH.plan(sh.ctx)) }]);
        const same = (c) => c.purpose === 'presolve' && JSON.stringify(c.values) === JSON.stringify(ask?.values);
        // (asked once a lane is free: the view's own checks first; `view`: the week drawn again as each lands, as the
        // page re-draws on aheadPair)
        for (let i = 0; i < 300 && !asked; i++) {
          await sleep(5);
          if (view != null) AH.plansOf(sh.ctx, AH.plan(sh.ctx), view);
          asked = sh.calls.solve.find(same) ?? null;
        }
        await sleep(5);
      }
      const n = sh.calls.solve.length;
      assert.ok(tap(sh.ctx, AH.plan(sh.ctx)), `${kind}: made (${ahead ? 'solved ahead' : 'on tap'})`);
      const atOnce = !mem.getPlan().pending;
      await landed();
      await sleep(5);
      const heal = sh.calls.solve
        .slice(n)
        .filter((c) => c.purpose === 'heal')
        .map((c) => c.values);
      const gp = mem.getPlan();
      return {
        asked: asked?.values ?? null,
        heal,
        atOnce,
        weeks: clone(gp.road?.weeks ?? null),
        error: gp.error ? { code: gp.error.code, gw: gp.error.gw ?? null } : null,
        toast: sh.toasts.at(-1)?.text ?? null,
      };
    } finally {
      AH.presolveTaps(sh.ctx, null);
      M.release();
    }
  };
  return { ahead: await page(true), onTap: await page(false) };
}
/** Wait until ok() (or `ms` pass): background preparations land a task or more apart, so a fixed sleep is a race. */
export const until = async (ok, ms = 3000) => {
  const t0 = Date.now();
  while (!ok() && Date.now() - t0 < ms) await sleep(5);
};
/** shell() whose solves wait to be answered (a solve's network race made explicit): pending[i].answer(road) lands solve
 *  i, pending[i].cancelled says the page cancelled it. */
export function deferredShell(b = bundle()) {
  const sh = shell(b);
  const pending = [];
  sh.ctx.api.solve = ({ entry, purpose: sentAs, values }) => {
    const purpose = laned(sentAs);
    sh.calls.solve.push({ entry, purpose, values: clone(values) });
    let resolve;
    const p = new Promise((r) => {
      resolve = r;
    });
    const d = {
      values: clone(values),
      purpose,
      cancelled: false,
      answer: (road) => resolve({ key: 'k', state: 'done', road, error: null }),
    };
    pending.push(d);
    return Object.assign(p, {
      cancel: () => {
        d.cancelled = true;
      },
    });
  };
  return { ...sh, pending };
}

/** A shell (on its own roads version, so the preparations of one test are never another's) whose plan service answers
 *  each solve at once with a road for its values: the veto road with the chips the values plan. hold: the chip
 *  preparations wait instead (`held`: their resolvers, oldest first) until the test lets them go. */
export function prepShell(
  version,
  { hold = false, chipsAt } = /** @type {{hold?: boolean, chipsAt?: number[]}} */ ({}),
) {
  const b = bundle();
  b.version = b.meta.roads_version = version;
  const s = shell(b, chipsAt ? { chipsAt } : {});
  const held = [];
  const road = (values) => ({
    ...clone(b.roads.veto[GROSS]),
    key: `k:${JSON.stringify(values)}`,
    item: null,
    values: clone(values),
    weeks: b.roads.veto[GROSS].weeks.map((w) => ({
      ...clone(w),
      chip:
        E.CHIPS.find((c) =>
          []
            .concat(values[c] ?? [])
            .map(String)
            .includes(String(w.gw)),
        ) ?? null,
    })),
  });
  s.ctx.api.solve = ({ entry, purpose: sentAs, values }) => {
    const purpose = laned(sentAs);
    s.calls.solve.push({ entry, purpose, values: clone(values) });
    const p =
      hold && purpose === 'chipprep'
        ? new Promise((res) => held.push(res))
        : Promise.resolve({ key: 'k', state: 'done', road: road(values), error: null });
    return Object.assign(p, { cancel: () => {} });
  };
  return { ...s, b, held, road };
}
export const ofPurpose = (calls, purpose) => calls.solve.filter((x) => x.purpose === purpose);
