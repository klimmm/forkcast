// Merge pending solves into a single wait display and clock.

import { h, reduceMotion } from '../../ui.js';
import { COPY, clockText, stepShare } from '../calls.js';
import { memOf, paintWaitView, span } from './core.js';

/**
 * The pitch dimmed while the wait line shows (owner, 2026-10-28): the same state as the line (waitNow). A dim, never
 * a blur; only the turf and chalk (m-ahead.css .ah-pitch.ah-wait), everything else and every tap as ever. Shown once
 * a wait has run WAIT_DIM_MS without a break, so a quick take never flashes it: the start is kept across the line's
 * kinds (a bake, its checks, the week's).
 */
const WAIT_DIM_MS = 1000;

/** The viewed week's checks' time so far (S.wait: weekModel), on the bake's and Add a player's clock (clockText), no
 *  estimate: in "planning…"'s place (the week line, a transfer row: numOf), after the count of the week's plans (the
 *  Week sheet: drawWeek; the week line's second line until they are lit: renderLine); never in a number's slot of a
 *  choice (token, place header: "Roll 0:00" read as the Roll's value; owner, 2026-10-22). On the week line (`late`)
 *  only once the checks have taken LATE_S, `pre` until then, `sep` before it. Put in place each second (tick:
 *  clockShown), never a whole draw; never read out. null while nothing waits. */
const LATE_S = 10;

export function screenWait(V) {
  /** A re-plan under way: the forecast updating, or the model's plan (memory model) asked and not in yet. The state
   *  banner then speaks to assistive tech alone, the total shimmers (totalNum), the strip's wait line says how far
   *  (paintWait). */
  const planWait = () => {
    const { ctx } = V;
    return ctx.bundle?.entry ? (memOf(ctx)?.model() ?? null) : null;
  };
  const replanning = () => {
    const { ctx } = V;
    const m = planWait();
    return ctx.store.get('conn')?.state === 'updating' || (!!m && !m.road && !m.error && m.since != null);
  };
  /**
   * The wait now, as the strip's wait line says it (owner, 2026-10-28): the forecast updating (no measure: a few
   * sweeps); else the solves under way, the plan's (memory model) and the viewed week's checks (S.wl: renderLine; a
   * take's, an Undo's, a later week's after a change, on waitClock's S.wait) counted as one: n solves, the plan's one of
   * them, share by the count with the step under way creeping on (calls.stepShare). null while nothing waits.
   */
  function waitNow({ skipWeek = false } = {}) {
    const { S, ctl, ctx } = V;
    if (ctl.hidden) return null;
    const conn = ctx.store.get('conn')?.state,
      now = Date.now();
    if (conn === 'updating') {
      S.waitAll = null;
      return { key: 'updating', word: 'Updating', scope: 'the forecast', p: null };
    }
    // the plan's solve and the viewed week's checks are one wait, its solves counted alike (owner, 2026-11-03: "not
    // split Planning and Planning solves"): one word, one clock from the first solve, one count, one bar never back
    // (…and the card's own "planning…", an ask or a bring-in whose answer isn't in where the week's checks are done:
    // the pitch greyed with it, never green beside it; owner, 2026-11-12, "why pitch not always grey when it planning")
    const plan = replanning(),
      w = !skipWeek && S.wait ? S.wl : null,
      c = w ? null : (S.cardWait ?? null);
    if (!plan && !w && c == null) {
      S.waitAll = null;
      return null;
    }
    S.waitAll ??= { t0: (plan ? planWait()?.since : null) ?? S.wait?.t0 ?? now, plan: false, max: 0 };
    const A = S.waitAll;
    A.plan ||= plan;
    const n = (A.plan ? 1 : 0) + (w?.n ?? (c != null ? 1 : 0)),
      done = (A.plan && !plan ? 1 : 0) + (w?.done ?? 0);
    const at = w && !plan ? w.at : A.t0,
      tau = w?.tau ?? 4000;
    const p = Math.max(A.max, stepShare(done, n, reduceMotion() ? 0 : now - at, tau));
    A.max = p;
    const g = w?.g ?? c,
      gws = ctx.data?.horizon,
      scope = g != null ? `GW${g}` : gws?.length ? span(gws) : null;
    return {
      key: 'wait',
      word: COPY.waitWord,
      scope,
      long: g != null ? `GW${g}'s moves` : null,
      prog: n > 1 ? `${Math.min(done + 1, n)} of ${n}` : null,
      so: (now - A.t0) / 1000,
      p,
      plan: A.plan,
      done,
      card: c != null && !!S.cardAsk,
    };
  }
  /** The strip's wait line (waitView) while anything waits (waitNow), replacing the line's words; doors kept, its bar
   *  on the strip's lower edge; the words return as they fit (fitFacts) when it ends, which is said (waitSaid). Each
   *  draw and each second (tick, via paintStoryBar). */
  function paintWait() {
    const { S, fitFacts, strip, waitSaid, waitV } = V;
    const block = strip.querySelector(':scope > .ah-block:not(.ah-fitprobe)'),
      W = block?.classList.contains('ah-chip-ready')
        ? null
        : waitNow({ skipWeek: block?.classList.contains('ah-suggestion-failed') }),
      pbt = block?.querySelector('.ah-pbt');
    const on = !!W && !!pbt,
      was = !!block?.classList.contains('ah-waiting');
    block?.classList.toggle('ah-waiting', on);
    // (a short bank or an amber notice keeps the line's words; the wait keeps its bar, the dim and the plates'
    // "planning…": a problem is never hidden behind a wait)
    block?.classList.toggle('ah-wkeep', on && !!S.lineKeep);
    paintDim(W);
    if (on) {
      if (waitV.t.parentNode !== pbt) pbt.append(waitV.t);
      // Only a pending suggestion owns the ticket body’s wait line. A background solve has its own status row.
      const host = block.matches('.ah-awaiting-suggestion')
        ? (block.querySelector(':scope > .ah-tkbody .ah-tkline') ?? block)
        : block.matches('.ah-ticket')
          ? (pbt.closest('.ah-pbar') ?? block)
          : block;
      if (waitV.bar.parentNode !== host) host.append(waitV.bar);
      paintWaitView(waitV, W);
    } else {
      // (the next wait's bar from empty: kept, its width glided back from the last wait's to the new one's; owner,
      // 2026-11-12, "why in many cases it moves … even backwards")
      waitV.t.remove();
      waitV.bar.remove();
      waitV.bar.firstChild.style.width = '';
      waitV.key = null;
    }
    if (was && !on) fitFacts();
    const said = W ? `${W.word} ${W.long ?? W.scope ?? ''}`.trim() : S.waitWas ? 'Plan ready' : '';
    if (W || S.waitWas) {
      if (waitSaid.textContent !== said) waitSaid.textContent = said;
      S.waitWas = W?.word ?? null;
    }
  }
  function paintDim(W) {
    const { S, el, pitchHost } = V;
    const now = Date.now(),
      dim = (on) => {
        for (const x of [el, pitchHost]) x.classList.toggle('ah-wait', on);
      };
    if (!W) {
      S.dimT0 = null;
      clearTimeout(S.dimTimer);
      S.dimTimer = null;
      dim(false);
      return;
    }
    S.dimT0 ??= now;
    // (the card's "planning…" on your ask greys it at once: green beside the card's words for the first second read as
    // not planning; owner, 2026-11-12, "why not grey")
    const left = W.card ? 0 : S.dimT0 + WAIT_DIM_MS - now;
    dim(left <= 0);
    if (left > 0 && !S.dimTimer)
      S.dimTimer = setTimeout(() => {
        S.dimTimer = null;
        paintWait();
      }, left + 5);
  }

  const waited = () => {
    const { S } = V;
    return clockText((Date.now() - S.wait.t0) / 1000);
  };
  const clockShown = (n) => {
    const { S } = V;
    return (Date.now() - S.wait.t0) / 1000 < LATE_S && n.dataset.late != null
      ? (n.dataset.pre ?? '')
      : `${n.dataset.sep ?? ''}${waited()}`;
  };
  const waitClock = (cls = '', { late = false, pre = '', sep = '' } = {}) => {
    const { S } = V;
    if (!S.wait) return null;
    const n = h(`span.ah-wclock.m-num${cls}`, {
      'aria-hidden': 'true',
      dataset: { ...(late ? { late: '' } : {}), pre, sep },
    });
    n.textContent = clockShown(n);
    return n;
  };
  return { planWait, replanning, waitNow, paintWait, paintDim, waited, clockShown, waitClock };
}
