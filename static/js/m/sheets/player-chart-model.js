import { posName } from '../../ui.js';
import { weekOf } from '../ahead/core.js';

export const LAST_N = 6; // api/card_conf.py LAST_N: past columns held open while loading
// the forecast's weeks the strip draws: the first six (owner, 2026-11-09, "show last 6 and next 6"); the comparison
// reads them all (pairView: the next four from the week it was opened from)
export const NEXT_N = 6;

// ---------------------------------------------------------------- the data the charts draw

/** His forecast's rank among his position's in GW g (bundle rows, shown scale): ties share the better rank. */
function xpRank(ctx, pos, xp, g) {
  if (!Number.isFinite(xp)) return null;
  const d = ctx.data;
  const vs = d.rows
    .filter((r) => posName(r.pos) === pos)
    .map((r) => ctx.pitch.xpAt(r, g, d.xpGws))
    .filter(Number.isFinite);
  return { rank: 1 + vs.filter((v) => v > xp).length, n: vs.length };
}

/** Past matches (the card), the five forecasts (bundle row and runs), the replaced player of a buy, opponents (bundle
 *  fixtures + FPL difficulty), his cups and coming ties (card cups, cup_next). Past columns are held open while the
 *  card loads; a card with none draws the forecast across the width. Runs: a local page only (`local`, its runs). */
export function model(ctx, P, row, id, card, state, local = null, vs = null, vsCard = null) {
  const d = ctx.data;
  const pos = P.L.pos(id) ?? posName(row.pos);
  const runsOf = (pid, g) => {
    const s = local;
    if (!s?.has?.(pid)) return [];
    return Array.from({ length: s.runs }, (_, r) => s.at(pid, g, r)).filter(Number.isFinite);
  };
  const w = P.weeks.find((x) => x.in.includes(id) && !P.owned.includes(id));
  // (`vs`: the player he'd replace in a transfer the card offers, not yet in the plan)
  const out = vs ?? w?.moves.find((m) => m.in === id)?.out;
  const orow = out != null ? d.byId.get(Number(out)) : null;
  const futAll = d.xpGws.map((g) => ({
    gw: g,
    xp: ctx.pitch.xpAt(row, g, d.xpGws),
    rank: xpRank(ctx, pos, ctx.pitch.xpAt(row, g, d.xpGws), g),
    runs: local ? runsOf(id, g) : [],
    fx: ctx.pitch.fixturesAt(row, g, d.xpGws) ?? [],
    inPlan: !!weekOf(P, g),
  }));
  const past = card?.last_matches ?? [];
  return {
    pos,
    season: card?.season ?? null,
    avg: card?.pos_avg ?? null,
    past,
    slots: state === 'loading' ? LAST_N : past.length,
    unavailable: state !== 'loading' && !past.length,
    cups: card?.cups ?? [],
    cupNext: card?.cup_next ?? [],
    fut: futAll.slice(0, NEXT_N),
    futAll,
    comp:
      out == null
        ? null
        : {
            name: P.L.name(out),
            chance: orow?.chance ?? null,
            xp: d.xpGws.map((g) => ctx.pitch.xpAt(orow, g, d.xpGws)),
            // (his own matches by GW, his card's, and his coming opponents: the comparison's table)
            past: new Map((vsCard?.last_matches ?? []).filter((x) => x.gw != null).map((x) => [Number(x.gw), x])),
            fx: d.xpGws.map((g) => ctx.pitch.fixturesAt(orow, g, d.xpGws) ?? []),
          },
  };
}
