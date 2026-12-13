// Render the first-plan waiting and retry states.

import { fill, h, icon } from '../../ui.js';
import { COPY } from '../calls.js';
import { rowName } from './buys.js';
import { editable, info, memOf, memPlan, span } from './core.js';
import { showPlanningDiagnostics } from './diagnostics.js';
import { aboutRules, clashParts, toastOf } from './edits.js';

const COPY_FPL_TEAM = 'Your team as set in FPL';

export function firstPlanScreen(V, { setGw, renderGwLine, planWait, paintWait, fitPitch }) {
  function pendingRail(selected) {
    const { ctx, rail, edgeTicks, tabAt, ticks } = V;
    const d = ctx.data;
    const past = edgeTicks({ reach: d.reach ?? d.horizon, gws: d.horizon }, d.gw);
    rail.style.setProperty('--n', d.horizon.length + past.length);
    fill(
      ticks,
      d.horizon.map((x) => {
        const { style, ...at } = tabAt(x, selected);
        return h(
          'button.ah-tick',
          { type: 'button', onClick: () => setGw(x), dataset: { gw: x }, style, class: { ...at, pencil: x > d.gw } },
          h('span.g', null, `GW${x}`),
          h('span.a'),
          h('span.b'),
          h('span.p', null, h('span.m-skel')),
        );
      }),
      past,
    );
    V.revealWeek(selected);
  }

  function renderBaking() {
    const {
      S,
      asksHost,
      ctx,
      decks,
      firstCard,
      mountHere,
      plateOf,
      renderPdBtn,
      rsBtn,
      sizeTitle,
      strip,
      totLine,
      totalEl,
    } = V;
    const d = ctx.data;
    renderGwLine(d.gw, d.gw);
    // the first week while planned: its card says what it waits for (firstCard), the pitch shows your squad as is with no
    // choice (it keeps its size when the plan lands)
    S.week?.sheet.close();
    // your team's first plan under the hold is the solver's (memory.keepBase), as the model's plan is (memory model):
    // one it couldn't finish says so, a tap asks again, never a phone-made plan (owner, 2026-10-26)
    const gp = memPlan(ctx),
      m = planWait(),
      held = !!gp?.hold && !!gp.error && !gp.pending,
      failed = held || !!m?.error;
    showPlanningDiagnostics(ctx, d.gw, held ? gp.error : m?.error);
    // …where your rules are what no plan keeps (an older app's phone-made plan dropped on load): the clash row with a
    // Remove on each rule it names, each said with its Undo, never silently
    const FV = held
      ? { ...info(ctx), mem: gp, pins: gp.pins, weeks: [], healing: false, editable: editable(ctx) }
      : null;
    const c = FV && aboutRules(gp.error) ? clashParts(FV, null) : null;
    const why = (held ? gp.error.plain : null) || COPY.unfinished;
    const again = () => {
      if (held) return memOf(ctx).heal({ now: true });
      memOf(ctx).retryModel();
      renderBaking();
    };
    const off = (p) => {
      const said = COPY.removed(rowName(FV, p)),
        r = memOf(ctx).removePin(p.id);
      toastOf(ctx)(said, 'info', { action: { label: 'Undo', onClick: () => r.undo() } });
    };
    // (while the plan solves the squad drawn is named: FPL's lineup until the plan's comes; how far, the wait line)
    fill(
      strip,
      firstCard(
        d.gw,
        failed ? why : COPY_FPL_TEAM,
        failed ? h('button.ah-go', { type: 'button', onClick: again }, 'Try again') : null,
        c?.pins.length
          ? h(
              'div.ah-brow.ah-ask.ah-clash',
              { role: 'status' },
              icon('warn', { size: 16 }),
              h('p.ah-askt', null, COPY.rulesStuck(c.what, null, COPY.clashWhy(gp.error.why, gp.error.gw))),
              h(
                'div.ah-askb',
                null,
                c.pins.map((p) =>
                  h(
                    'button.ah-askno',
                    { type: 'button', disabled: !FV.editable, onClick: () => off(p) },
                    `Remove ${rowName(FV, p)}`,
                  ),
                ),
              ),
            )
          : null,
      ),
    );
    sizeTitle(strip);
    fill(decks);
    S.M = null;
    S.wl = null;
    S.lineKeep = false;
    paintWait();
    S.pitch = null;
    S.reset = null;
    rsBtn.hidden = true;
    mountHere({
      ...d.lineup,
      players: d.byId,
      gw: d.gw,
      horizon: d.xpGws,
      first: true,
      benchRow: true,
      gapRows: true,
      second: plateOf().second,
      onPlayer: (id) => ctx.openSheet('player', id, { gw: d.gw }),
    });
    fill(asksHost);
    pendingRail(d.gw);
    strip.style.order = -d.gw;
    fill(totLine, h('span.k', null, `${span(d.horizon)} `), h('span.m-skel'));
    fill(totalEl, span(d.horizon), ' ', h('span.m-skel'));
    renderPdBtn();
    if (!V.fitKey || !V.fitDrawn) fitPitch();
  }

  return { pendingRail, renderBaking };
}
