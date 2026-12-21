// Mobile bundle refresh, snapshot fallback, and separately fetched cards.

import { toast } from '../../ui.js';
import * as api from '../api.js';

const POLL_MS = { updating: 5000, 'offline-data': 60000, ready: 120000 };
/** The next poll by bundle state. */
const pollMs = (b) => POLL_MS[b.state] ?? POLL_MS.ready;
const BACKOFF_MS = [5000, 10000, 20000, 30000];

export function createBundleLoader({ store, weeksOf, dataOf, selectWeek, onReply, onAccepted }) {
  /** GET the bundle. With the same entry's previous bundle: ?have=<its version> (unchanged data version: no players or
   *  seeds; keep the old) and ?hl=<its live block's stamp> (unchanged: null; keep the old). The prices block comes with
   *  every reply; derive lays both over the kept players (calls.shownPlayers). Plans the weeks picked (weeksOf). Cards
   *  come apart (cl=1: askCards) and ride on every bundle as held. */
  async function fetchBundle(entry, { refresh = false, prev = null } = {}) {
    const same = String(prev?.entry?.id) === String(entry);
    // A snapshot saved before Elo was added needs the full players table on its first refresh.
    const have = same && prev?.players?.fields?.includes('elo_fdr') ? (prev.version ?? null) : null;
    const hl = same ? (prev.live_v ?? null) : null;
    // a bundle held from before (snapshot, loader) brings its cards: their stamp is asked again, not the cards
    if (same && prev.cards && String(held.entry) !== String(entry))
      Object.assign(held, {
        entry: String(entry),
        cards: prev.cards,
        v: prev.cards_v ?? null,
        version: prev.version ?? null,
        key: null,
        at: 0,
      });
    const w = weeksOf(entry, null);
    let b = await api.getBundle(entry, { refresh, have, hl, w, cl: true, fa: true });
    // the release this page runs, from the first bundle's reply: no HEAD of the page at boot (owner, 2026-11-12)
    onReply();
    // the players held were joined from other shared rows (`joined`: the stamp they came from, kept with them) under the
    // same data version (a release changed which players the rows hold): the bundle again whole (owner, 2026-11-12, "why
    // owned under 0.3 players missing": a page from before v1.3.225 kept the buyable 311, saved under the new stamp, so the
    // stamp they were joined from, never the one last told)
    const moved = have && b.forecast_all && b.forecast_all !== prev.joined;
    if (moved) b = await api.getBundle(entry, { refresh, hl, w, cl: true, fa: true });
    const kept = !moved && have && b.version === have && b.players == null && b.seeds == null;
    // the buyable players' rows apart (forecast_all; owner, 2026-11-12, "fix bug": ~235 KB per team through the
    // tunnel): from this browser's cache or the Render forwarder, joined with this team's others; a stamp the server no
    // longer holds (404, a restart): the bundle again with them all. No runs with fa (ctx.localRuns)
    if (b.forecast_all && !kept) {
      const all = await api.getAllForecast(b.forecast_all).catch((e) => {
        if (e?.status === 404) return null;
        throw e;
      });
      b = all
        ? { ...b, ...api.joinForecast(all, b), joined: b.forecast_all }
        : await api.getBundle(entry, { refresh, hl, w, cl: true });
    }
    askCards(entry, b, w);
    // only cards asked after a bundle of this data version (else the GW before's cards); none meanwhile, and a card
    // opened asks GET /api/m/player
    const mine = String(held.entry) === String(entry) && held.version === b.version ? held : { cards: null, v: null };
    return {
      ...(kept ? { ...b, players: prev.players, seeds: prev.seeds, joined: prev.joined } : b),
      // (the block held, hl: kept whether or not the rows are, the shared rows carrying none of its fields)
      ...(b.live == null && hl && b.live_v === hl ? { live: prev.live ?? null } : {}),
      // a server that sent cards anyway (pre-cl) is read as before
      ...(b.cards ? {} : { cards: mine.cards, cards_v: mine.v }),
    };
  }

  // ================================================================ the cards (api/card.py), apart from the bundle

  /** The players' cards (sheets/player.js fromBundle), asked right after the bundle (GET /api/m/cards; owner, 2026-10-26:
   *  they slowed a new team's first bundle, and the pitch draws without them): cards, their stamp `v` (?hc=v: same cards
   *  come back as none), `key` the bundle asked after, `at` when. A card opened before they land asks GET /api/m/player. */
  const held = { entry: null, cards: null, v: null, version: null, key: null, at: 0, asking: false };
  /** Asked once the forecast is not updating (firstLoad's wait), again after a bundle whose players may have changed
   *  (data version or state) or CARDS_AGAIN_MS (plan memory's own players), never two at once; `version`: the data
   *  version they were asked after, `w` its weeks. */
  const CARDS_AGAIN_MS = 120000;
  function askCards(entry, b, w) {
    if (!b?.entry || b.state === 'updating' || (held.asking && String(held.entry) === String(entry))) return;
    if (String(held.entry) !== String(entry))
      Object.assign(held, { entry: String(entry), cards: null, v: null, version: null, key: null, at: 0 });
    const key = [b.version, b.state].join('|');
    if (held.key === key && Date.now() - held.at < CARDS_AGAIN_MS) return;
    // every player's cards by their stamp (cards_all; owner, 2026-11-12, "fix bug"): held at it, nothing to ask; else
    // asked from this browser's cache or the Render forwarder, kept a year. A bundle without it (an older server): the
    // team's cards, GET /api/m/cards
    const all = b.cards_all ?? null;
    if (all && held.cards && held.v === all) {
      Object.assign(held, { version: b.version, key, at: Date.now() });
      landCards(entry);
      return;
    }
    const hc = held.cards ? held.v : null;
    held.asking = true;
    (all ? api.getAllCards(all) : api.getCards({ entry, hc, w }))
      .then(
        (c) => {
          if (String(held.entry) !== String(entry)) return;
          const got = c.cards ?? (hc && c.cards_v === hc ? held.cards : null);
          Object.assign(held, { cards: got, v: got ? c.cards_v : null, version: b.version, key, at: Date.now() });
          landCards(entry);
        },
        () => {},
      )
      .finally(() => {
        if (String(held.entry) === String(entry)) held.asking = false;
      }); // failed: asked with the next bundle
  }
  /** Cards landed: into the bundle on screen quietly and in place (no reader draws from them until a card opens; its
   *  identity kept, which ahead.js inputsOf and the plan's memos key on), loader.last, and the offline snapshot. */
  function landCards(entry) {
    const b = store.get('bundle');
    if (
      !b ||
      String(store.get('entry')) !== String(entry) ||
      String(b.entry?.id) !== String(entry) ||
      b.version !== held.version ||
      b.cards === held.cards
    )
      return;
    const was = loader.last === JSON.stringify(b);
    Object.assign(b, { cards: held.cards, cards_v: held.v });
    if (was) loader.last = JSON.stringify(b);
    if (store.get('conn')?.state !== 'offline' && !store.get('conn')?.snapshot) api.saveSnapshot(entry, b);
  }

  const loader = {
    timer: null,
    seq: 0,
    misses: 0,
    last: '',
    plan: { v: undefined, at: NaN },
    ok: false,
    schedule(ms) {
      clearTimeout(this.timer);
      this.timer = ms ? setTimeout(() => this.load().catch(() => {}), ms) : null;
    },
    /** → the bundle for the connected entry (throws when there is nothing to show). */
    async load({ refresh = false, manual = false } = {}) {
      const entry = store.get('entry');
      if (!entry) return null;
      const my = ++this.seq;
      const t0 = Date.now();
      try {
        const b = await fetchBundle(entry, { refresh, prev: store.get('bundle') });
        if (my !== this.seq) return b;
        this.misses = 0;
        this.ok = true;
        accept(entry, b);
        this.schedule(pollMs(b));
        return b;
      } catch (e) {
        if (my !== this.seq) throw e;
        this.ok = false;
        // Server away (no answer, or 503 / 504) = off line: the banner says the data's time, edits wait, You → Connection
        // says so. With a bundle on screen, only once api.offlineNow says so (second miss in a row, or one unanswered
        // after 10 s).
        const had = !!store.get('bundle');
        const offline = api.isDown(e) && (!had || api.offlineNow(this.misses, Date.now() - t0));
        if (!had) {
          const snap = api.loadSnapshot(entry);
          if (snap && offline) accept(entry, snap.bundle, { at: snap.at, offline: true, snapshot: true });
          if (snap && offline && snap.bundle.cards_all) askCards(entry, snap.bundle, weeksOf(entry, snap.bundle));
        }
        if (offline) store.set('conn', { ...store.get('conn'), state: 'offline', error: e });
        else if (manual) toast(api.plain(e, { entry }), 'error');
        this.schedule(BACKOFF_MS[Math.min(this.misses++, BACKOFF_MS.length - 1)]);
        if (!store.get('bundle')) throw e;
        return store.get('bundle');
      }
    },
  };

  /** Take a bundle into the store and offline snapshot; screens hear 'bundle' when it changed. */
  function accept(entry, b, { at = Date.now(), offline = false, snapshot = false } = {}) {
    const sig = JSON.stringify(b);
    const changed = sig !== loader.last;
    loader.last = sig;
    const plan = b.version ?? null;
    if (plan !== loader.plan.v || snapshot) loader.plan = { v: plan, at };
    const conn = {
      state: offline ? 'offline' : b.state === 'ready' || !b.state ? 'ok' : b.state,
      at: loader.plan.at,
      error: null,
      // the saved bundle of a warm start, until a live one lands (ahead.sayCheer)
      snapshot: !!snapshot,
    };
    // (your team with no transfers baked on the server: the solve of it answered from the bundle, api.solve; never a saved
    // bundle's, its data may have moved since: behind a warm start's the solve waits for the server's. Every bundle's, the
    // server's same one behind a warm start's too)
    if (snapshot && !offline) api.waitBare();
    else api.holdBare(offline ? null : b.bare, b.version ?? null);
    if (changed) {
      const data = dataOf(b, at);
      selectWeek(data, b, { snapshot });
      store.set({ bundle: b, data });
      if (!offline && !snapshot) api.saveSnapshot(entry, b);
    }
    store.set('conn', conn);
    onAccepted({ changed, offline });
  }

  function clearCards() {
    Object.assign(held, { entry: null, cards: null, v: null, version: null, key: null, at: 0, asking: false });
  }

  function askSnapshotCards(entry, snap) {
    if (snap?.bundle?.cards_all && !held.cards && !held.asking)
      askCards(entry, snap.bundle, weeksOf(entry, snap.bundle));
  }

  return { accept, askSnapshotCards, clearCards, fetchBundle, loader, pollMs };
}
