import { getPlayer } from '../api.js';

export const RECENT = 4,
  RECENT_SUFFIX = `_l${RECENT}`;

// one fetch per (data version, player, compared player): the card's files change only with the version
const CARDS = new Map();
/** His card's on-disk half, as GET /api/m/player shapes it (api/card.py card): the bundle's where it carries him (no
 *  request when a card opens; owner, 2026-10-14), else asked for, and again while `alive()` after any failure but 404
 *  "no such player". */
export function cardOf(ctx, id, vs = null, alive = () => true) {
  const own = fromBundle(ctx.bundle?.cards, Number(id), vs == null ? null : Number(vs));
  if (own) return Promise.resolve(own);
  const key = `${ctx.bundle?.version ?? ''}:${id}:${vs ?? ''}`;
  if (!CARDS.has(key)) {
    if (CARDS.size > 40) CARDS.delete(CARDS.keys().next().value);
    // asked again while any card waiting on it is open, not the first's alone
    const it = { alive: [] };
    const ask = (k) =>
      getPlayer({ id, entry: ctx.bundle?.entry?.id, vs }).catch((e) => {
        if (e?.status === 404 || !it.alive.some((f) => f())) throw e;
        return new Promise((ok) => setTimeout(ok, RETRY_MS[Math.min(k, RETRY_MS.length - 1)])).then(() => ask(k + 1));
      });
    it.p = ask(0).catch((e) => {
      CARDS.delete(key);
      throw e;
    });
    CARDS.set(key, it);
  }
  const it = CARDS.get(key);
  it.alive.push(alive);
  return it.p;
}
/** Retry waits after a failure; the last repeats until it answers or the card goes. */
const RETRY_MS = [2000, 4000, 8000, 15000];
/** Bundle card of `id` (api/card.py cards) shaped as GET /api/m/player: his stats over his rows, peers from his
 *  position's `dist`, his club's coming ties; `vs`: another player's figures (stats.vs). Null if the bundle lacks
 *  either. */
function fromBundle(cards, id, vs) {
  const me = cards?.players?.[id],
    other = vs == null ? null : cards?.players?.[vs];
  if (!me || (vs != null && !other)) return null;
  const p0 = (k) => !!me.stats?.[k];
  // `all`: among every position (api/card.py ALL: rank third per row, peers' values under ALL)
  const strip = (p, view, all = false) => {
    const st = p.stats?.[view];
    return st
      ? {
          pos: p.pos,
          n: all ? st.n_all : st.n,
          min: st.min,
          peer_min: st.peer_min,
          matches: st.matches,
          rows: Object.fromEntries(
            me.rows.map((k) => [k, { value: st.rows[k]?.[0] ?? null, rank: st.rows[k]?.[all ? 2 : 1] ?? null }]),
          ),
          dist: Object.fromEntries(me.rows.map((k) => [k, cards.dist?.[view]?.[all ? 'ALL' : p.pos]?.[k] ?? []])),
        }
      : null;
  };
  // (the season's views and his last 4 rounds' (api/card_conf.py RECENT: "match_l4", "p90_l4"), where the bundle has them)
  const KEYS = ['match', 'p90', ...['match', 'p90'].map((v) => `${v}${RECENT_SUFFIX}`).filter((k) => p0(k))];
  const views = (p) => ({
    ...Object.fromEntries(KEYS.map((k) => [k, strip(p, k)])),
    all: Object.fromEntries(KEYS.map((k) => [k, strip(p, k, true)])),
  });
  const stats = me.rows
    ? {
        ...views(me),
        kinds: me.kinds,
        ...(other?.stats && other.pos === me.pos ? { vs: views(other) } : {}),
      }
    : null;
  return {
    peers: cards.peers,
    season: cards.season,
    season_rounds: cards.season_rounds,
    pos: me.pos,
    pos_avg: me.pos_avg,
    last_matches: me.last_matches,
    cups: me.cups,
    cup_next: cards.cup_next?.[me.club] ?? [],
    stats,
  };
}
