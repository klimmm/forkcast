// Capture pending memory edits and report their settled plan or provide Undo.

import { cardSaysIt } from '../../ui.js';
import { COPY, planFromRoad, compare as compareIn, changeText, transfersOf, withForced } from '../calls.js';
import { EDIT } from './pins.js';
import { forcedHits, sigOf } from './road-fit.js';

export function editReceipts(V) {
  /** GW A's lineup and the plan as engine evaluations (calls.planFromRoad): what a receipt compares. */
  const evalOf = (road) => {
    const { accNow, cctxNow } = V;
    const cctx = cctxNow();
    return cctx && road?.weeks?.length ? planFromRoad(cctx, road, accNow()?.lineup || {}).evaluation : null;
  };
  const lite = (ev) =>
    ev.gws.map((w) => ({
      gw: w.gw,
      xi: w.xi,
      bench: w.bench,
      captain: w.captain,
      chip: w.chip,
      hits: w.hits,
      ft: w.ft,
      used: w.used,
      points: w.points,
      moves: w.moves.filter((m) => m.ok).map((m) => ({ out: m.out, in: m.in })),
    }));
  /** Ahead's edit, healing: what it was, the plan before it and your pins before it; `edit`, the GW it changes first
   *  (the week a reload marks ≈ while its check runs; gw stays GW A). */
  function noteEdit(
    {
      what,
      dir = null,
      pins = null,
      edit = null,
    } = /** @type {{what?: string, dir?: string, pins?: object[], edit?: object}} */ ({}),
  ) {
    const { S, composeNow, getPlan, local } = V;
    if (!S.entry) return;
    const before = evalOf(getPlan().road);
    local.set(
      EDIT(S.entry),
      JSON.stringify({
        gw: S.A,
        edit,
        what,
        dir,
        pins,
        sig: sigOf(composeNow()),
        before: before ? lite(before) : null,
        at: Date.now(),
      }),
    );
  }
  /** Ahead speaks for its own edit (its toast): the receipt is taken, so nothing speaks twice. */
  function claimEdit() {
    const { S, local } = V;
    const r = S.entry ? local.json(EDIT(S.entry)) : null;
    if (S.entry) local.set(EDIT(S.entry), null);
    S.reopened = null;
    return r;
  }
  /** A heal for the pins of a receipt nobody took landed (`error`: failed): say what the edit did, with Undo, in place
   *  of its pending toast (Ahead raises it again after a reload: Plan.pending.edit). */
  function receipt(sig, error = null) {
    const { S, cctxNow, ctx, getPlan, gwsNow, local } = V;
    const r = S.entry ? local.json(EDIT(S.entry)) : null;
    if (!r || Number(r.gw) !== S.A || r.sig !== sig) return;
    local.set(EDIT(S.entry), null);
    S.reopened = null;
    const toast = ctx.ui?.toast;
    if (!toast) return;
    const undo = Array.isArray(r.pins) ? { label: 'Undo', onClick: () => restorePins(r.pins) } : undefined;
    // (a failure about your rules said as one; the solver's own, the connection's, in their own words)
    const rules = !error?.code || error.code === 'infeasible' || error.code === 'pins';
    if (error) {
      toast(rules ? COPY.rulesClash(null, r.what) : error.plain || COPY.unfinished, 'warn', {
        timeout: 9000,
        action: undo,
        replaces: 'pending',
      });
      return;
    }
    const now = evalOf(getPlan().road);
    if (!now || !r.before) return;
    const cmp = compareIn(cctxNow(), now, { gws: r.before });
    // a hit the plan takes that its rules don't allow is said with it: every such week of the plan now is named (the
    // plan before is a phone evaluation)
    toast(
      withForced(
        changeText(r.what, cmp, { dir: r.dir, transfers: [transfersOf({ gws: r.before }), transfersOf(now)] }),
        forcedHits(getPlan().road, gwsNow()),
      ),
      'info',
      { timeout: 6500, action: undo, replaces: 'pending', quiet: cardSaysIt() },
    );
  }
  /** Your pins back as they were before an edit (a receipt's Undo); the plan re-plans for them. */
  function restorePins(pins) {
    const { ensure, mutate, op, replan, setPins } = V;
    return op(() => {
      mutate((doc) => {
        setPins(ensure(doc), pins);
      }, 'undo');
      replan('pins');
    });
  }

  return { evalOf, lite, noteEdit, claimEdit, receipt, restorePins };
}
