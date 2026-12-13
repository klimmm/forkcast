// Mobile solve requests, polling, slot ownership, and cached no-transfer roads.

import { enc, sleep } from '../api.js';
import { get, post, request } from './api-transport.js';

export const SOLVE_POLL_MS = 700;
/** …a card's own solve (purpose 'card': what the card on screen waits on, a chain of them, the week's plan, then its
 *  halves) read 4 times a second: at 700 ms each link of the chain lost up to 0.7 s before the next was asked (card-audit
 *  1110 cold check; owner, 2026-11-11, "one wait no more than 5 seconds"). */
export const CARD_POLL_MS = 250;
const FINAL = new Set(['done', 'error', 'cancelled']);
/** The plan service keeps one user and one speculative solve in flight per client and supersedes the older
 *  (api/mobile.py solve_post, PURPOSES), so a solve's default slot is its purpose's class. 'chipprep', 'pair' (the
 *  suggested plans' fork solves: ahead.js forkPump), 'pairnext' (ahead.js prepNext) and 'presolve' (ahead.js presolve)
 *  are speculative; the service never counts them in its hourly quota. 'plan' (memory model: the solver's plan with
 *  none of your rules) has a slot of its own: no other solve of this page supersedes it. */
export const SOLVE_CLASS = {
  heal: 'user',
  chip: 'user',
  cash: 'user',
  wish: 'spec',
  speculative: 'spec',
  chipprep: 'spec',
  pair: 'spec',
  card: 'spec',
  pairnext: 'spec',
  presolve: 'spec',
  plan: 'plan',
};
const inflight = new Map(); // slot → {key, ctrl, superseded, purpose}
/** Whether a solve of this browser's is in flight in `slot` ('user' | 'spec'): background asks wait for a free slot
 *  instead of superseding a Wish solve someone is looking at. */
export const slotBusy = (slot) => inflight.has(slot);
/** The purpose of the solve in flight in `slot`, or null: a suggested plan's fork solve (ahead.js forkPump, PAIR_TAKES)
 *  takes the slot from a chip preparation, never from a Wish solve. */
export const slotHolder = (slot) => inflight.get(slot)?.purpose ?? null;
const freed = new Map(); // slot → [resolve] of whenFree
/** Resolves once no solve of this browser's is in flight in `slot` (at once when none is), so a background ask waiting
 *  for it (forkPump) asks the moment it frees, not on a timer. A solve superseded in the slot hands it to the newer
 *  one: the slot stays busy. */
export function whenFree(slot) {
  if (!inflight.has(slot)) return Promise.resolve();
  return new Promise((res) => {
    if (!freed.has(slot)) freed.set(slot, []);
    freed.get(slot).push(res);
  });
}

/** DELETE /api/m/solve/<key>. */
export const cancelSolve = (key) => request('DELETE', `/api/m/solve/${enc(key)}`);
/** POST /api/m/solve/<key>/urgent: a solve of this browser's in flight raised to the card's priority (presolve.js
 *  urgentRoots: the plan after a tap, asked ahead). */
export const urgentSolve = (key) => request('POST', `/api/m/solve/${enc(key)}/urgent`);

/**
 * solve({entry, purpose, values, lane, said}, {slot, onUpdate, signal}) → Promise<SolveResult> with .cancel().
 * `values` is engine.solveValues() output (the plan service whitelists it). `lane` (a pair ask only,
 * 1..meta.pair_lanes − 1, in a slot of its own): held beside the speculative slot's (api/mobile.py PAIR_LANES). A
 * newer solve in the same slot (default SOLVE_CLASS[purpose]) stops polling this one and sends `supersedes: <its
 * key>`. onUpdate(status) gets {key, state: 'cached'|'queued'|'running'|…, position, road}. Resolves
 *   {key, state: 'done', road, version}        the Road (§7.4) and the data version it was solved on
 *   {key, state: 'error', error: {code, plain}, version} the service's plain-words error (§7.9)
 *   {key, state: 'cancelled'|'superseded'}     cancel(), signal, or a newer solve in the slot
 * and rejects only when the server can't be reached ('unreachable' / 'timeout') or refuses the request.
 */
/** The bundle's road of your team with no transfers over its weeks (api/mobile_bundle.py `bare`: baked for every team,
 *  api/lineups.py), with the bundle's version: a solve of exactly its values is answered from it, no request (owner,
 *  2026-11-11, "why is this request sent to the solver at all and the lineups not loaded"). app.js sets it with each
 *  live bundle; none from a saved one. */
let BARE = null;
// (a saved bundle drawn, the server's yet to land: such a solve waits for it, waitBare; a reload asked it before)
let BARE_WAIT = null;
const settleBare = () => {
  BARE_WAIT?.done();
  BARE_WAIT = null;
};
export const holdBare = (road, version = null) => {
  BARE = road?.weeks?.length && road.values ? { road, version } : null;
  settleBare();
};
export const waitBare = () => {
  BARE = null;
  if (!BARE_WAIT) {
    let done;
    BARE_WAIT = {
      p: new Promise((r) => {
        done = r;
      }),
      done,
    };
  }
};
/** No bundle came after the saved one (the load failed): a waiting solve is asked. */
export const endBareWait = settleBare;
// (what such a solve sends: api/lineups.py _BARE and bare(), every week's buys off; the server adds cap_poll_max_age and no_table)
const BARE_KEYS = new Set(['season', 'entry', 'from_r', 'w', 'no_buys_gw', 'cap_poll_max_age', 'no_table']);
const isBare = (values) =>
  !!values &&
  Object.keys(values).every((k) => BARE_KEYS.has(k)) &&
  String(values.no_buys_gw ?? '') ===
    Array.from({ length: Number(values.w) }, (_, i) => Number(values.from_r) + i).join(',');
const bareFor = (values) => {
  const v = BARE?.road.values;
  if (!v || !isBare(values)) return null;
  return ['season', 'entry', 'from_r', 'w', 'no_buys_gw'].every((k) => String(values[k] ?? '') === String(v[k] ?? ''))
    ? BARE
    : null;
};
const bareDone = (held) => ({
  key: held.road.key ?? null,
  state: 'done',
  road: held.road,
  error: null,
  version: held.version,
});

/** A solve's one gap (the solver's --gap): Settings → Solver gap's later GWs' for a solve of a week after the plan's first
 *  (`to` past from_r), else this GW's; the page's two (memory planValues: gap, later_gap) never sent apart (owner,
 *  2026-11-11, "what is later-gap: remove it, use only gap"). */
export function solveGap(values) {
  if (!values || !('later_gap' in values || 'gap' in values)) return values;
  const { gap, later_gap: later, ...rest } = values;
  const g = values.to != null && Number(values.to) > Number(values.from_r) ? later : gap;
  return g > 0 ? { ...rest, gap: g } : rest;
}

/** A solve refused for a wait this short (seconds) is asked again after it, up to FULL_ASKS times (solve). */
const FULL_WAIT_S = 5,
  FULL_ASKS = 4;
export function solve(
  { entry, purpose, values: asked, lane = 0, said = null, swap = false },
  {
    slot = SOLVE_CLASS[purpose] ?? purpose,
    onUpdate,
    signal,
  } = /** @type {{slot?: string, onUpdate?: (update) => unknown, signal?: AbortSignal}} */ ({}),
) {
  const values = solveGap(asked);
  const held = bareFor(values);
  if (held) {
    const r = bareDone(held);
    onUpdate?.(r);
    return Object.assign(Promise.resolve(r), { cancel: () => {} });
  }
  const prev = inflight.get(slot);
  if (prev) {
    prev.superseded = true;
    prev.ctrl.abort();
  }
  const mine = { key: null, ctrl: new AbortController(), superseded: false, purpose };
  inflight.set(slot, mine);
  if (signal?.aborted) mine.ctrl.abort();
  signal?.addEventListener('abort', () => mine.ctrl.abort(), { once: true });
  const stopped = () => {
    // a superseded job is cancelled by the newer request's `supersedes`; a plain cancel deletes it here
    if (mine.key && !mine.superseded) cancelSolve(mine.key).catch(() => {});
    return { key: mine.key, state: mine.superseded ? 'superseded' : 'cancelled', road: null, error: null };
  };
  const run = async () => {
    const sig = mine.ctrl.signal;
    try {
      if (BARE_WAIT && isBare(values)) {
        await Promise.race([BARE_WAIT.p, new Promise((r) => sig.addEventListener('abort', r, { once: true }))]);
        if (sig.aborted) return stopped();
        const late = bareFor(values);
        if (late) {
          const r = bareDone(late);
          onUpdate?.(r);
          return r;
        }
      }
      const ask = () =>
        post(
          '/api/m/solve',
          {
            entry,
            purpose,
            values,
            supersedes: prev?.key ?? null,
            ...(lane ? { lane } : {}),
            ...(said ? { said } : {}),
            ...(swap ? { swap: true } : {}),
          },
          { signal: sig },
        );
      // the server full for a moment (its 429 told a short wait: mobile_conf.FULL_RETRY_S) asked again then, not a
      // minute on (owner, 2026-11-12, "fix problems": a 100-phone burst refused 10, one Show another 34 s); an
      // hourly quota's wait is long and goes to the caller as before
      let s;
      for (let k = 0; ; k++) {
        try {
          s = await ask();
          break;
        } catch (e) {
          if (sig.aborted || e?.status !== 429 || !(e.retryAfter <= FULL_WAIT_S) || k >= FULL_ASKS) throw e;
          await sleep(e.retryAfter * 1000 * (1 + Math.random() / 2), sig);
          if (sig.aborted) return stopped();
        }
      }
      mine.key = s?.key ?? null;
      onUpdate?.(s);
      let misses = 0;
      while (!s?.road && !FINAL.has(s?.state)) {
        await sleep(purpose === 'card' ? CARD_POLL_MS : SOLVE_POLL_MS, sig);
        if (sig.aborted) return stopped();
        try {
          s = {
            key: mine.key,
            ...(await get(`/api/m/solve/${enc(mine.key)}`, swap ? { swap: 1 } : null, { signal: sig })),
          };
          misses = 0;
          onUpdate?.(s);
        } catch (e) {
          if (sig.aborted) return stopped();
          if (!(e.code === 'unreachable' || e.code === 'timeout') || ++misses >= 5) throw e;
        }
      }
      return {
        key: mine.key,
        state: s.road ? 'done' : s.state,
        road: s.road ?? null,
        error: s.error ?? null,
        version: s.version ?? null,
        swap: s.swap ?? null,
      };
    } catch (e) {
      if (sig.aborted) return stopped();
      throw e;
    } finally {
      if (inflight.get(slot) === mine) {
        inflight.delete(slot);
        const waiting = freed.get(slot);
        freed.delete(slot);
        waiting?.forEach((f) => {
          f();
        });
      }
    }
  };
  return Object.assign(run(), { cancel: () => mine.ctrl.abort() });
}
