// Week sheet lifecycle, row requests, and scrolling to a selected section.

import { h } from '../../ui.js';
import { COPY } from '../calls.js';
import { weekOf } from './core.js';
import { rowsWanted } from './plans.js';
import { presolveTaps } from './presolve.js';

export function weekSheetPart(V) {
  /**
   * The Week sheet (the week line's tap, a place's "All N" and "⋯ N more" at its plans, openRules, a carried plan's
   * Review: at Your rules): the viewed GW's notices, each with its own control (clashRow: Remove; a new forecast's
   * line), GW A under way its whole sentence, GW A's price watch with Hide (watchView); your transfers, one row each
   * (xferRow), or a Wildcard or Free Hit week's note over its changes (changeRow); every choice (planRow) under what
   * they count against; then Your rules (renderRules). Drawn by render while open (drawWeek), so it follows the plan
   * as it lands. A + taken here closes it: its change lands on the pitch.
   */
  function weekSheet(g, at = null, plan = null) {
    const { S, ctx, drawWeek, uncovered, weekModel } = V;
    const P = S.drawn,
      w = P && weekOf(P, g);
    if (!w) return;
    // (its rows solved while it is open: plans rowsWanted)
    if (S.week && S.week.g !== g) rowsWanted(S.week.g, false);
    rowsWanted(g, true);
    if (!S.week) {
      const title = COPY.weekTitle(g);
      ctx.sheets.open({
        title,
        label: title,
        detent: 'medium',
        cls: 'ah-wsheet',
        build(body, sheet) {
          S.week = {
            sheet,
            g,
            host: h('section.ah-block.ah-wk', { 'aria-label': title }),
            title: body.querySelector('.m-sh h2'),
          };
          body.append(S.week.host);
          uncovered.observe(sheet.el, { attributes: true, attributeFilter: ['inert'] });
        },
        onClose: () => {
          presolveTaps(ctx, null, { owner: S.week?.sheet });
          if (S.week) rowsWanted(S.week.g, false);
          S.week = null;
        },
      });
    }
    drawWeek(P, w, weekModel(P, w));
    // (`plan`: a row's key; a place's "⋯ N more" opens at the first of his choices it had no room for)
    const to =
      (plan && S.week.host.querySelector(`[data-plan="${CSS.escape(plan)}"]`)) ||
      (at && S.week.host.querySelector(`[data-at="${at}"]`));
    if (to) {
      S.week.sheet.setDetent('large');
      to.scrollIntoView({ block: 'start' });
    }
  }
  return { weekSheet };
}
