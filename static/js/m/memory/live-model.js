// live.js createMemory: the solver's plan with none of your rules, asked like every other solve

import { planInputs } from '../calls.js';
import { madeOn, solvedKey } from './drift.js';
import { firstPlanValues, solveKept } from './values.js';
import { ARCHIVE_VERSIONS, ROADS } from './live.js';

const AGAIN_MS = 5000;

export function modelPart(V) {
  /** The values and key (solvedKey) of the model's plan for the bundle on screen: planValues of no pin, on the entry's
   *  own data (its bank is no value of a solve) → {key, values} | null (no bundle with an entry). */
  let asked = { b: null, d: null, ask: null }; // modelAsk's, per bundle and derived data
  const modelAsk = () => {
    const { ctx } = V;
    const b = ctx.bundle,
      d = ctx.data;
    if (!b?.entry || !d) return null;
    if (asked.b !== b || asked.d !== d) {
      let ask = null;
      try {
        const values = firstPlanValues(planInputs(b, d), ctx.planDefault);
        ask = { key: solvedKey(b.version ?? null, values), values };
      } catch {
        /* no plan inputs yet */
      }
      asked = { b, d, ask };
    }
    return asked.ask;
  };
  /** The model's plan as this device keeps it (ROADS: the newest ARCHIVE_VERSIONS data versions, one road each), for
   *  `key` → Road | null: a warm start or a page off line draws it at once. */
  const keptModel = (key) => {
    const { S, local } = V;
    const a = S.entry ? local.json(ROADS(S.entry)) : null;
    return a?.versions?.find((x) => x.key === key)?.road ?? null;
  };
  const keepModel = (key, road) => {
    const { S, ctx, local } = V;
    const v = ctx.bundle?.version ?? null;
    const a = local.json(ROADS(S.entry)) || { versions: [] };
    local.set(
      ROADS(S.entry),
      JSON.stringify({
        versions: [{ v, key, road }, ...(a.versions || []).filter((x) => x.v !== v && x.road)].slice(
          0,
          ARCHIVE_VERSIONS,
        ),
      }),
    );
  };
  /** The model's road for data version `version` as this device kept it (rejudge's `before`: the best your plan was
   *  made against), else null. */
  const modelOn = (version) => {
    const { S, local } = V;
    const a = S.entry ? local.json(ROADS(S.entry)) : null;
    return a?.versions?.find((x) => x.v === version)?.road ?? null;
  };

  /**
   * The solver's plan with none of your rules (owner, 2026-11-03: "the first plan" asked by the page as every other
   * solve, never apart): what your rules' cost, the drift and the choices are measured against, where the noise and the
   * hit cap are read (calls.planInputs), the plan drawn while you have no rule and the plan does not hold. Asked once
   * per data version (solveKept, purpose 'plan': its own slot, so no other solve of this page supersedes it); landed:
   * kept on this device (keepModel), the memory's view re-made (onData's drift and sync). → {key, road, error, since
   * (ms: asked, while it solves), values} for the bundle on screen
   */
  function model({ retry = false } = {}) {
    const { S, ctx } = V;
    const ask = modelAsk();
    if (!ask) return { key: null, road: null, error: null, since: null, values: null };
    if (S.model?.key !== ask.key)
      S.model = { key: ask.key, road: keptModel(ask.key), error: null, since: null, p: null };
    const m = S.model;
    if (retry) {
      m.want = true;
      m.error = null;
    }
    // (a request that never reached the plan service, the page off line or the service restarting: asked again on a
    // read AGAIN_MS later)
    if (m.error?.code === 'unreachable' && Date.now() - m.error.at > AGAIN_MS) m.error = null;
    const conn = ctx.store.get('conn');
    // (Settings → Solve ahead Off: asked on a tap alone, wantModel; Ahead draws your team meanwhile; owner, 2026-11-11,
    // "fix the bug so the plan is only on request")
    const accepted = S.doc?.accepted;
    const viewed = Number(ctx.store.get('gw') ?? S.A);
    const chip = accepted?.plan?.weeks?.find((week) => Number(week.gw) === viewed)?.chip;
    const viewingSavedChip =
      V.holdNow() && madeOn(accepted) === ctx.bundle?.version && (chip === 'fh' || chip === 'wc');
    const want = m.want || (ctx.presolveOn?.() !== false && !viewingSavedChip);
    const canAsk = retry || (conn?.state !== 'offline' && !conn?.snapshot);
    if (want && canAsk && !m.road && !m.p && !m.error && ctx.api?.solve) {
      m.since = Date.now();
      // (`swap`: what Transfer on the card it suggests makes, brought back with this solve (memory/values.js SWAPS); owner,
      // 2026-11-12, "fix so lineups are provided by solve suggested this transfer")
      m.p = solveKept(ctx.api, { entry: Number(S.entry), purpose: 'plan', values: ask.values, swap: true }, undefined, {
        what: "the solver's best · none of your rules",
      });
      m.p.then(
        (r) => {
          if (S.model !== m) return;
          m.p = null;
          if (r.road) {
            m.road = r.road;
            keepModel(m.key, r.road);
          } else if (r.state === 'error') m.error = r.error ?? { code: 'solver' };
          else return; // cancelled (sign-out, a new team): asked again by the next read
          V.landed();
        },
        (e) => {
          if (S.model === m) {
            m.p = null;
            m.error = {
              code: e?.code ?? 'unreachable',
              at: Date.now(),
              status: e?.status,
              message: e?.message,
              detail: e?.detail,
            };
            V.landed();
          }
        },
      );
    }
    return { key: m.key, road: m.road, error: m.error, since: m.road ? null : m.since, values: ask.values };
  }
  /** Ask the model's plan now (Show suggestion's tap: with Solve ahead Off nothing else asks it). */
  function wantModel() {
    const { S } = V;
    model();
    if (S.model) S.model.want = true;
    return model();
  }
  /** Ask the model's plan again after it failed (renderBaking's Try again). */
  function retryModel() {
    return model({ retry: true });
  }

  return { model, wantModel, retryModel, modelOn };
}
