// Forkcast · Player sheet (IPHONE_DESIGN §5.6), full screen. Top to bottom: kit, name, "ARS · MID · £9.6m · 38.2%
// owned"; his controls (owner, 2026-10-13/14: armband, subs and chips only on the pitch and in Chips…; sale and veto in
// one Force out control); his status; LAST 6 · NEXT 5 (sheets/strip.js; no past matches: NEXT 5 alone, "Past matches
// unavailable"); STATS (api/stats_pick.json; api/card.py _kinds, _rows). Nothing else (owner, 2026-10-13). open(ctx,
// id, {gw}); the route #/player/<id> opens it too.
// Past matches, averages, stats and cups come from GET /api/m/player (api/card.py); forecast, plan and prices from the
// bundle (api/scale.py). A number the files lack draws as "–". A player the plan sells in the shown GW still counts as
// yours there (UX-3).
// His rules show and come off here (RULES_V2 §3). Owned: Keep · Off / GW8 / GW8–9 and Force out · Off / GW8 only / From
// GW9… (in a Wildcard or Free Hit week only GW8's options show); not owned: Not him · Off / GW8 only / GW6–9. A sale
// the Sell row doesn't show, a wish, or a Keep or veto of another GW shows with its way back (UX-6). An edit that
// undoes an older rule acts at once, its verdict naming that rule, with Undo.

import { h, fmt, fill, icon } from '../../ui.js';
import { COPY } from '../calls.js';
import * as AH from '../ahead.js';
import { plan, weekOf, squadBefore, shirtOf, pinOf, pinsOf, removeRule, ruleOf } from '../ahead.js';
import { cardOf } from './player-card.js';
import { geometry, widthOf } from './player-chart-common.js';
import { model } from './player-chart-model.js';
import { headerSub, statusLines } from './player-header.js';
import { stripSection } from './player-match-chart.js';
import {
  keepStatsAmong,
  keepStatsPeriod,
  keepStatsView,
  statsAmong,
  statsPeriod,
  statsSection,
  statsView,
} from './player-stats.js';

export { cardOf } from './player-card.js';
export { WORD, pastSums } from './player-chart-common.js';
export { NEXT_N } from './player-chart-model.js';
export { statusLines, statusOf } from './player-header.js';
export { stripKey } from './player-match-chart.js';
export { BALL, STAT, STAT_HELP, ballAt, keepStatsView, segControl, statsView } from './player-stats.js';

export function open(
  ctx,
  rawId,
  {
    gw,
    place = null,
    vs = null,
  } = /** @type {{gw?: number, place?: {open: () => void, n: number}, vs?: number}} */ ({}),
) {
  const id = Number(rawId);
  // A comparison needs two different players. Normalise stale/direct requests as well as excluding the first player
  // from the picker, so no entry path can render a player against himself.
  vs = vs == null || Number(vs) === id ? null : Number(vs);
  const d = ctx.data;
  const row = d?.byId.get(id);
  const P0 = plan(ctx);
  if (!row || !P0) {
    return ctx.sheets.open({
      title: row?.name ?? `Player ${id}`,
      detent: 'small',
      build(body) {
        body.append(
          h('p.m-para', null, row ? 'Your plan is still being found. Try again in a moment.' : 'Not in this forecast.'),
        );
      },
    });
  }
  const shownGw = Number(ctx.store.get('gw'));
  const g = P0.gws.includes(Number(gw)) ? Number(gw) : P0.gws.includes(shownGw) ? shownGw : P0.A;
  // local: a local page's runs (ctx.localRuns), which forecast columns carry as ticks; null elsewhere
  let off = null,
    card,
    cardState = 'loading',
    local = null,
    closed = false;
  // header facts: redrawn when the card lands (the API's card gives ownership now; the bundle's carries none, so its
  // row's stands)
  const entry = d.base?.squad?.find((r) => Number(r.id) === id);
  const subEl = h('small.ps-sub', null, headerSub(row, P0.L.pos(id), null, entry));
  // (`vs` given: the two compared, the card title's →, yours first; owner, 2026-11-09, "comparison of two players")
  const orow = vs == null ? null : (d.byId.get(Number(vs)) ?? null),
    two = !!orow;
  let self = null,
    vsCard = null;
  // a compared player's name: a door to his position's players in Bring in a player's own list (wish.js `compare`),
  // each row's button Compare (`to`: the new pair [first, second]); a pick opens the pair's comparison, a close without
  // one this one again (owner, 2026-11-09, "how do i type in the player", "same view as in bring player")
  const pick = (pid, to) =>
    h(
      'button.ps-pick',
      {
        type: 'button',
        'aria-haspopup': 'dialog',
        'aria-label': COPY.comparePick(P0.L.name(pid)),
        onClick: () => {
          ctx.openSheet('wish', null, {
            gw: g,
            pos: P0.L.pos(pid),
            compare: {
              title: COPY.comparePick(P0.L.name(pid)),
              exclude: Number(pid === id ? vs : id),
              pick: (x) => {
                const [a, b] = to(Number(x));
                ctx.openSheet('player', a, { gw: g, vs: b });
              },
              back: () => ctx.openSheet('player', id, { gw: g, vs }),
            },
          });
        },
      },
      h('span.ps-pick-name', { title: P0.L.name(pid) }, P0.L.name(pid)),
      h('i.ps-chev', { 'aria-hidden': 'true' }),
    );
  const side = (pid, r, sub, me) =>
    h(
      `span.ps-side${me ? '' : '.vs'}`,
      null,
      h('span.ps-kit', { 'aria-hidden': 'true' }, shirtOf(P0.L, pid, 40)),
      h(
        'span',
        null,
        h(
          'span.ps-nm',
          null,
          h(`span.${me ? 'ps-memark' : 'ps-vsmark'}`, { 'aria-hidden': 'true' }),
          pick(pid, (x) => (me ? [x, vs] : [id, x])),
        ),
        sub,
        statusLines(r, P0, { available: false, lineup: false }),
      ),
    );
  self = ctx.sheets.open({
    title: two
      ? h(
          'span.ps-title.ps-two',
          null,
          side(id, row, subEl, true),
          side(Number(vs), orow, h('small.ps-sub', null, headerSub(orow, P0.L.pos(vs), null, null)), false),
        )
      : h(
          'span.ps-title',
          null,
          h('span.ps-kit', { 'aria-hidden': 'true' }, shirtOf(P0.L, id, 56)),
          // full name (owner, 2026-10-16), FPL's short one in older data
          h('span', null, row.full_name || row.name, subEl),
        ),
    label: two
      ? COPY.compareOf(P0.L.name(id), P0.L.name(vs))
      : `${row.full_name || row.name}, ${row.club}, ${fmt.money(row.price)}`,
    // full screen (owner, 2026-10-15)
    detent: 'large',
    cls: 'ps',
    onClose: () => {
      closed = true;
      off?.();
      AH.presolveTaps(ctx, null, { owner: row });
    },
    build(body, sheet) {
      const dismiss = two ? null : body.querySelector('.m-sh > .m-xbtn');
      const keepButton = dismiss
        ? h(
            'button.m-rule-icon.ps-keep-action',
            {
              type: 'button',
              hidden: true,
              title: `Keep in GW${g}`,
              'aria-label': COPY.keepIn(P0.L.name(id), g),
              onClick: () => {
                if (AH.keep(ctx, id, { gw: g, scope: 'gw' })) sheet.close();
              },
            },
            icon('lock', { size: 12 }),
          )
        : null;
      if (dismiss && keepButton) {
        const buttons = h('div.ps-head-actions', null, keepButton);
        dismiss.before(buttons);
        buttons.append(dismiss);
      }
      // stats view (Per match | Per 90): this viewer's last pick
      let view = statsView(ctx);
      const setView = (v) => {
        view = v;
        keepStatsView(ctx, v);
        draw();
      };
      let among = statsAmong(ctx);
      const setAmong = (v) => {
        among = v;
        keepStatsAmong(ctx, v);
        draw();
      };
      let period = statsPeriod(ctx);
      const setPeriod = (v) => {
        period = v;
        keepStatsPeriod(ctx, v);
        draw();
      };
      // rule controls follow your rules as edits land (and Undo)
      off = ctx.store.on('memory', () => queueMicrotask(draw));
      const draw = () => {
        const P = plan(ctx);
        const main = body.querySelector('.ps-main') || body.appendChild(h('div.ps-main'));
        main.dataset.card = cardState;
        const W = widthOf(main);
        const m = model(ctx, P, row, id, card, cardState, local, vs, vsCard);
        const G = geometry(m, W);
        fill(subEl, headerSub(row, P.L.pos(id), card, entry));
        if (keepButton) {
          keepButton.hidden = !owns(P) || !!pinOf(P, 'keep', id, g);
          keepButton.disabled = !P.editable || AH.inkAt(ctx, P, g);
        }
        // focus survives a redraw: a segmented option (ui.roving) in its group, found by name; an ⓘ by its label
        const grp = document.activeElement?.closest?.('.ps-main [role="radio"]')?.closest('[role="radiogroup"]');
        const info = document.activeElement?.closest?.('.ps-main .ps-info')?.getAttribute('aria-label');
        const kept = grp
          ? `${grp.getAttribute('aria-labelledby') ? `[aria-labelledby="${grp.getAttribute('aria-labelledby')}"]` : `[aria-label="${grp.getAttribute('aria-label')}"]`} [aria-checked="true"]`
          : info
            ? `.ps-info[aria-label="${info}"]`
            : null;
        // order: actions (under the header), status, chart, numbers
        // (two compared: no actions, the GWs as a table, the stats both; his own card as it was)
        fill(
          main,
          two ? null : actions(P),
          two ? null : askLine(P),
          two ? null : statusLines(row, P, { available: false, lineup: false }),
          // (two compared: one strip, the two in every GW column, league games only)
          stripSection(two ? { ...m, two: true, rows: [row, orow], nameA: P.L.name(id), from: g } : m, G, chartKey),
          statsSection(
            card,
            W,
            { view, setView, among, setAmong, period, setPeriod, names: [P.L.name(id), two ? P.L.name(vs) : null] },
            two,
          ),
        );
        if (kept) main.querySelector(kept)?.focus({ preventScroll: true });
        // his controls' taps solved ahead while the sheet is open (AH.presolveTaps; owner, 2026-10-26): each option not
        // in force
        if (P.editable) AH.presolveTaps(ctx, aheadTaps(P), { gw: g, owner: row });
      };
      /** His controls' edits as taps (AH.presolveTaps): Keep (this GW, through the end), Not him (this GW; a buy of him
       *  there: its veto), Never, Off for a rule of his (removeRule). */
      /** His card's taps solved ahead (AH.presolveTaps): the Remove of a rule of his, his only edit left on it. */
      const aheadTaps = (P) =>
        [pinOf(P, 'keep', id, g), pinOf(P, ['sell', 'veto', 'never'], id, g)]
          .filter(Boolean)
          .map((q) => ({ kind: 'rule', gw: g, run: () => removeRule(ctx, q.id) }));
      // chart key (ⓘ): shut until asked, kept open across redraws
      const keyOf = () => {
        const k = {
          open: false,
          toggle: () => {
            k.open = !k.open;
            draw();
          },
        };
        return k;
      };
      const chartKey = keyOf();
      const close = () => sheet.close();
      /** Why his Remove or Off is off: taking rule `q` off would re-plan GW A under way (AH.liftsLive); a quiet line |
       *  null. */
      const liveWhy = (P, q) => (AH.liftsLive(ctx, P, q) ? h('p.ps-off.m-foot', null, COPY.live(P.A)) : null);
      /** His card's GW has him in your squad, or the plan sells him in it (UX-3): Force keep and Force out are his
       *  controls, not Bring him in… */
      const owns = (P) => weekOf(P, g).squad.includes(id) || squadBefore(P, g).includes(id);
      /** Your sale of him where the Sell row isn't drawn (a GW after it), else your wish, else a Keep or veto the week
       *  controls below don't show (another GW's, or beside the Sell row's sale), with the button that takes it off:
       *  removeRule (a sale's or Wish's move as its row's ×, else liftAsk). */
      function askLine(P) {
        const pin =
          pinOf(P, 'keep', id, g) ??
          pinOf(P, 'sell', id) ??
          pinOf(P, 'wish', id) ??
          pinsOf(P, ['keep', 'veto', 'never'], id)[0] ??
          null;
        if (!pin) return null;
        const word =
          pin.kind === 'sell'
            ? pin.label || 'Sold by your pick'
            : pin.kind === 'wish'
              ? pin.label || 'Added by you'
              : ruleOf(P, pin).text;
        const undo = 'Remove';
        return h(
          'div.ps-ask',
          null,
          h('span', null, word),
          h(
            'button.m-chipbtn.m-danger',
            {
              type: 'button',
              disabled: !P.editable || AH.liftsLive(ctx, P, pin),
              onClick: () => removeRule(ctx, pin.id),
            },
            undo,
          ),
          P.editable ? liveWhy(P, pin) : h('p.ps-off.m-foot', null, P.why),
        );
      }
      /** Owned players can be replaced, subbed, or kept in the viewed gameweek. */
      function actions(P) {
        const b = (label, onClick, cls = '', off = false) =>
          h('button', { type: 'button', class: cls, disabled: !P.editable || off, onClick }, label);
        let grid;
        if (owns(P)) {
          const week = weekOf(P, g);
          const freeHitPlayer = AH.squadWeek(week) === 'fh' && week.squad.includes(id);
          const from = pinOf(P, 'sell', id) ? null : AH.sellWeek(ctx, P, id, g);
          grid = [
            b(
              freeHitPlayer ? 'Replace' : COPY.replaceGo,
              () => {
                if (freeHitPlayer) {
                  if (AH.veto(ctx, { gw: g, out: null, in: id })) close();
                  return;
                }
                close();
                ctx.openSheet('replace', id, from);
              },
              '',
              freeHitPlayer ? AH.inkAt(ctx, P, g) : from == null,
            ),
            b(
              COPY.subGo,
              () => {
                close();
                AH.chooseSub(ctx, id, g);
              },
              '',
              !AH.canChooseSub(ctx, P, id, g),
            ),
          ];
        } else {
          grid = [
            // no ask; a Never of him goes when a week is picked, and the verdict names it (Undo restores it)
            // the week you chose him in is preselected (owner, 2026-10-09); every sheet closes first
            // a secondary button; no Not him (owner, 2026-11-09, "hide 'not him'")
            b('Bring him in…', () => {
              ctx.sheets.closeAll();
              ctx.openSheet('wish', id, { gw: g });
            }),
            // Compare: his position's players in Bring in a player's own list, a pick the two side by side, a close without
            // one his card again (the compared name's door, `pick` above); never off, it changes nothing (owner,
            // 2026-11-09, "add compare button")
            h(
              'button',
              {
                type: 'button',
                'aria-haspopup': 'dialog',
                onClick: () =>
                  ctx.openSheet('wish', null, {
                    gw: g,
                    pos: P0.L.pos(id),
                    compare: {
                      title: COPY.comparePick(P0.L.name(id)),
                      pick: (x) => ctx.openSheet('player', id, { gw: g, vs: Number(x) }),
                      back: () => ctx.openSheet('player', id, { gw: g }),
                    },
                  }),
              },
              COPY.compareGo,
            ),
          ];
        }
        // a plan you can't edit: every button off, its reason (P.why) once. `place` (Ahead's pitch, the card behind):
        // the choices for his place, dealt out there once the sheet closes
        return h(
          'div.ps-acts',
          null,
          h('div.ps-grid', null, grid),
          P.editable ? null : h('p.ps-off', null, P.why),
          place
            ? h(
                'button.ah-lnk.ps-place',
                {
                  type: 'button',
                  onClick: () => {
                    close();
                    place.open();
                  },
                },
                COPY.placeChoices(place.n),
              )
            : null,
        );
      }
      draw();
      // the on-disk half: drawn when it lands (at the mounted sheet's width); a failure keeps the forecast
      // (two compared: his stats on the same rows, stats.vs; and his own card for his matches)
      if (two)
        cardOf(ctx, vs, null, () => !closed).then(
          (c) => {
            vsCard = c;
            draw();
          },
          () => {},
        );
      cardOf(ctx, id, two ? vs : null, () => !closed)
        .then(
          (c) => {
            card = c;
            cardState = 'ready';
          },
          () => {
            cardState = 'none';
          },
        )
        .then(draw);
      // runs as ticks are model internals (as the Why sheet's run strip): shown once a local page's verdict lands
      Promise.resolve(ctx.localRuns?.())
        .then((s) => {
          if (s) {
            local = s;
            draw();
          }
        })
        .catch(() => {});
    },
  });
  return self;
}
