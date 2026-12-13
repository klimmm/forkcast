// Render the Ahead rules list and its editing sheet.

import { fill, h, roving } from '../../ui.js';
import { COPY } from '../calls.js';
import { isLive, liftsLive } from './buys.js';
import { num, plan } from './core.js';
import { edit, removeRule, rescope, ruleOf, scopeLabels, vsPrev } from './edits.js';
import { listedRules } from './rule-views.js';

export function ruleControls(V, gwNow) {
  /** "Your rules" (RULES_V2 §4, DESIGN_V2 §3.7), the Week sheet's last part (asksHost): each veto, keep and cash rule
   *  you asked for (listedRules: your transfer in the viewed week is its own row, a GW's chip its options) is a row
   *  until Removed; "Clear all" acts at once (Undo). When no plan can keep them all, the status row says so in every
   *  week (clashRow). Drawn only when there is one. */
  function renderRules(P) {
    const { asksHost, ctx } = V;
    const rules = listedRules(P, gwNow(P));
    if (!rules.length) {
      fill(asksHost);
      return;
    }
    const live = isLive(ctx);
    // a Remove that would re-plan GW A under way is off, its reason once under the list
    const offLive = rules.some((p) => ruleOf(P, p).removable && liftsLive(ctx, P, p)) || (live && rules.length > 1);
    fill(
      asksHost,
      h(
        'section.ah-rules',
        { 'aria-label': COPY.rulesHead },
        h(
          'div.ah-list',
          null,
          h(
            'div.ah-rules-row',
            { role: 'list' },
            rules.map((p) => {
              const r = ruleOf(P, p);
              return h(
                'div.ah-rrow',
                { role: 'listitem' },
                h(
                  'button.ah-rule',
                  {
                    type: 'button',
                    class: { lock: !r.removable },
                    'aria-label': `${r.text}. ${r.desc}`,
                    onClick: () => ruleSheet(p),
                  },
                  r.text,
                ),
                r.removable
                  ? h(
                      'button.m-chipbtn.m-danger.ah-rmv',
                      {
                        type: 'button',
                        disabled: !P.editable || liftsLive(ctx, P, p),
                        'aria-label': `Remove ${r.text}`,
                        dataset: { rule: p.id },
                        onClick: () => removeRule(ctx, p.id),
                      },
                      'Remove',
                    )
                  : null,
              );
            }),
            rules.length > 1
              ? h(
                  'div.ah-rrow.all',
                  { role: 'listitem' },
                  h(
                    'button.m-chipbtn.m-danger.ah-rmv',
                    { type: 'button', disabled: !P.editable || live, onClick: () => clearAll() },
                    'Remove all',
                  ),
                )
              : null,
          ),
          offLive && gwNow(P) !== P.A ? h('p.ah-rules-note.m-foot', null, COPY.live(P.A)) : null,
        ),
      ),
    );
  }

  /** A rule's sheet: what it does; a Keep or veto can change its scope (scopeLabels: "GW6 only" · "GW6–9", "Not in GW6"
   *  · "Never"); [Remove]. No second button ("Keep it" would clash with Keep, a rule's own name): ✕ and a swipe down
   *  close it. */
  function ruleSheet(p) {
    const { ctx } = V;
    const P = plan(ctx);
    const r = ruleOf(P, p);
    ctx.sheets.open({
      title: r.text,
      sub: r.desc,
      detent: 'small',
      build(body, sheet) {
        if (r.scope && !p.via) {
          const g = num(p.gw) ?? P.A;
          const words = scopeLabels(p.kind, g, P.end);
          const opts = [
            ['gw', words.gw],
            ['all', words.all],
          ];
          body.append(
            roving(
              h(
                'div.m-seg.ah-scope',
                { role: 'radiogroup', 'aria-label': 'When', style: { '--n': 2, '--i': r.scope === 'gw' ? 0 : 1 } },
                h('span.m-seg-thumb'),
                opts.map(([k, l]) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      role: 'radio',
                      'aria-checked': String(k === r.scope),
                      disabled: !P.editable,
                      onClick: () => {
                        if (k === r.scope) return;
                        sheet.close();
                        rescope(ctx, p, k);
                      },
                    },
                    l,
                  ),
                ),
              ),
              { pick: (b) => b.click() },
            ),
          );
        }
        const live = liftsLive(ctx, P, p); // re-plans GW A under way
        body.append(
          h(
            'div.ah-btnrow',
            null,
            h(
              'button.m-danger',
              {
                type: 'button',
                disabled: !P.editable || live,
                onClick: () => {
                  sheet.close();
                  removeRule(ctx, p.id);
                },
              },
              'Remove',
            ),
          ),
        );
        if (!P.editable || live) body.append(h('p.ah-why', null, P.editable ? COPY.live(P.A) : P.why));
      },
    });
  }

  /** Clear all: every rule off at once, "Removed 3 rules: … pts over GW6–9" with one Undo (no ask). */
  function clearAll() {
    const { ctx } = V;
    const P = plan(ctx);
    const asks = listedRules(P, gwNow(P));
    const what = COPY.removedRules(asks.length);
    edit(ctx, { drop: asks.map((p) => p.id), from: P.A, what, text: vsPrev(ctx, what) });
  }
  return { renderRules, ruleSheet, clearAll };
}
