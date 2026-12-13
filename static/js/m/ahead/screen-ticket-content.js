// Shared content and player controls for the Ahead ticket’s states.

import { fmt, h, icon, xpGain } from '../../ui.js';
import { COPY } from '../calls.js';
import { choosing, stopChoosing } from './buys.js';
import { MINUS } from './core.js';
import { keep, veto } from './edits.js';
import { showSuggestion } from './presolve.js';

/** The card's line: words at its left, `right` at its right edge (design_1109a slip). */
export const lineRow = (words, right = null, data = null) =>
  h(
    'p.ah-tkline',
    { dataset: data },
    h('span.ah-tkl', null, words),
    right ? [' ', h('span.ah-tkr.m-num', null, right)] : null,
  );
export const cardGainNumber = (points, tag = 'span') => xpGain(points, tag, null, true, '', 1);
export const objectiveScore = (cmp) =>
  cmp?.count ? { delta: cmp.delta, preference: cmp.bookingPreference ?? 0 } : null;
const scoreTotal = ({ delta, preference }) => delta + preference;
/** The combined comparison line's explanation, kept in a sheet so the ticket itself remains one line. */
function comparisonInfo(ctx, rounds, vs, points, alternatives, { explanation, objective }) {
  const period = rounds === 1 ? 'next week' : `next ${rounds} weeks`;
  const signed = fmt.signed(points);
  const baseline =
    vs === 'your plan'
      ? 'keeping your selected transfers'
      : vs === 'no transfers'
        ? 'making no transfers'
        : vs === 'rolling'
          ? 'making no more transfers'
          : vs;
  ctx.sheets.open({
    title: `${signed} projected points`,
    detent: 'medium',
    build: (body) =>
      body.append(
        h(
          'div.ah-scorehelp',
          null,
          h(
            'p',
            null,
            explanation ??
              `This is the difference over the ${period} between making this transfer and ${baseline}. Transfer costs are included.`,
          ),
          objective == null
            ? null
            : h(
                'p',
                null,
                h('strong.ah-tkobjective', null, `${fmt.signed(scoreTotal(objective))} solver score`),
                objective.preference
                  ? ` combines ${fmt.signed(objective.delta)} on the risk-adjusted objective with ${fmt.signed(objective.preference)} from the yellow-card rule. The rule gives the suspension-neutral pick the tolerance as a display credit when it keeps that pick over a slightly higher-scoring option.`
                  : ' is the change in the solver’s objective over the same weeks. It includes the cost of spending transfers and the value of banking them.',
              ),
          ...(alternatives?.() ?? []),
        ),
      ),
  });
}

/** Forecast change over the stated weeks, with its comparison plan named beside it. */
export function moveLine(
  ctx,
  gain,
  forced,
  rounds,
  vs,
  decision = false,
  points = null,
  alternatives = null,
  { explanation = null, objective = null, besideTransfer = false } = {},
) {
  // (a loss in the muted ink, never the gain's blue: books review 2026-11-08; "−0.0" and "0.0" are no loss)
  const signed = fmt.signed(gain),
    cls = `span.ah-tkcount${signed.startsWith(MINUS) ? '.neg' : ''}`;
  if (decision || besideTransfer)
    return h(
      besideTransfer ? 'span.ah-tkline.ah-offergain' : 'p.ah-tkline.ah-tkone',
      { dataset: { ...(forced ? { forced: '' } : {}), score: gain } },
      [
        besideTransfer
          ? null
          : h('span.ah-tkcompare', null, `${rounds === 1 ? 'Next week' : `Next ${rounds} weeks`} vs ${vs}`),
        points == null
          ? null
          : h(
              'span.ah-tkpoints',
              null,
              besideTransfer ? null : ' · ',
              besideTransfer || objective == null
                ? null
                : [h('span.ah-tkobjective', null, fmt.signed(scoreTotal(objective))), ' · '],
              cardGainNumber(points),
            ),
        points == null
          ? null
          : h(
              'button.ah-scoreinfo',
              {
                type: 'button',
                'aria-label': 'Explain xP',
                'aria-haspopup': 'dialog',
                onClick: () => comparisonInfo(ctx, rounds, vs, points, alternatives, { explanation, objective }),
              },
              'i',
            ),
      ],
    );
  return lineRow(COPY.vsNext(rounds, vs), cardGainNumber(gain, cls), forced ? { forced: '' } : null);
}

/** The card's body under its title: its line row and its link row (the opening card's Show suggestion, a transfer's
 *  Compare players), each kept as an empty row where this state has none, so every state of the card is one height:
 *  the opening card grew 10 px into the transfer's and the page under it moved (owner, 2026-11-09, "why card size
 *  changing"). `node` the state's own (a .ah-tkline, a .ah-tksug, or a div of both) | null. */
export function cardRows(node) {
  const box = node && !node.matches('.ah-tkline, .ah-tksug') ? node : h('div', null, node);
  if (!box.querySelector('.ah-tkline')) box.prepend(h('p.ah-tkpad.l', { 'aria-hidden': 'true' }, '\u00a0'));
  if (!box.querySelector('.ah-tksug'))
    box.append(h('div.ah-tkpad.s', { 'aria-hidden': 'true' }, h('span.ah-rsbtn', null, '\u00a0')));
  return box;
}
/** "Murillo → Hill"; several, the sellers then the buys. */
export const movesWords = (P, ms) =>
  `${ms.map((m) => P.L.name(m.out)).join(', ')} → ${ms.map((m) => P.L.name(m.in)).join(', ')}`;
/** …as the card's title: each name a door to his own card, no other player on it (owner, 2026-11-04: "make players
 *  clickable in tickets so they can be opened"; 2026-11-09: "remove konsa from vuskovic card"). The → is text: the two
 *  side by side are the Compare players link under the line, one control for one thing (card audit 2026-11-10). */
export const movesTitle = (ctx, P, g, ms, editable, gain = null) => {
  const door = (id) =>
    h(
      'button.ah-tkname',
      {
        type: 'button',
        'aria-haspopup': 'dialog',
        'aria-label': COPY.cardOf(P.L.name(id)),
        dataset: { row: `tk:card:${g}:${id}` },
        onClick: () => ctx.openSheet('player', Number(id), { gw: g }),
      },
      P.L.name(id),
    );
  const list = (xs) => xs.flatMap((x, i) => (i ? [', ', x] : [x]));
  const player = (id, action, glyph, label, applyRule) => {
    if (!editable) return door(id);
    return h(
      'span.ah-tkplayer',
      null,
      door(id),
      h(
        'button.m-rule-icon.ah-tkrule',
        {
          type: 'button',
          title: label,
          'aria-label': label,
          dataset: { row: `tk:${action}:${g}:${id}` },
          onClick: () => {
            if (!applyRule({ gw: g, scope: 'gw', fromSuggestion: true })) return;
            showSuggestion(P, g);
            if (choosing(ctx, P, g)) stopChoosing(ctx);
          },
        },
        icon(glyph, { size: 12 }),
      ),
    );
  };
  const seller = ({ out }) =>
    player(out, 'keep', 'lock', COPY.keepIn(P.L.name(out), g), (options) => keep(ctx, Number(out), options));
  const buyer = (m) =>
    player(m.in, 'veto', 'ban', COPY.notBuySaid(P.L.name(m.in), g), (options) => veto(ctx, { ...m, gw: g }, options));
  return [
    ...list(ms.map(seller)),
    gain ? '\u2009→\u2009' : ' → ',
    ...list(
      ms.map((move, i) => {
        const name = buyer(move);
        return gain && i === ms.length - 1 ? h('span.ah-tkarrival', null, name, gain) : name;
      }),
    ),
  ];
};
/** Compare players: the first from Bring in a player's list (wish.js `compare`, every position), then the second of
 *  his position, then the two side by side (sheets/player.js, `vs`). */
export const comparePick = (ctx, P, g) =>
  ctx.openSheet('wish', null, {
    gw: g,
    compare: {
      title: COPY.comparePlayers,
      back: () => {},
      pick: (a) =>
        ctx.openSheet('wish', null, {
          gw: g,
          pos: P.L.pos(a),
          compare: {
            title: COPY.compareWith(P.L.name(a)),
            back: () => {},
            exclude: Number(a),
            pick: (b) => ctx.openSheet('player', Number(a), { gw: g, vs: b }),
          },
        }),
    },
  });
