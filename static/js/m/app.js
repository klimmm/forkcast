// Forkcast shell (static/m/index.html): hash router, shared store, sheet manager, Connect screen, bundle loader with
// its state banner, first load's progress line (IPHONE_DESIGN, DESIGN_V2 §3; ACCESS_V2: no pairing, a typed Team ID is
// the whole onboarding). Ahead is the one screen (#/ahead?gw=8 canonical; #/week or a bare #/ land there); screen and
// sheets are separate modules that plug in as below.
//
// ================================================================ SCREEN MODULE CONTRACT
// static/js/m/ahead.js (Ahead):
//   export function mount(el, ctx) → handle | void
//   export const css = '/css/…'                optional; linked once, before the first mount
// el      the screen's empty <section class="m-screen">; it owns its children and scrolls. Put <div
// data-banner-slot></div> under the header for the state banner (else it goes first in el).
// handle  {update?(why), show?(), hide?(), unmount?()}: update gets why = 'bundle' (a new bundle), 'chips' or
// 'conn'; show once laid out; unmount before the shell drops the screen (team switch, re-mount: without update the
// shell re-mounts on 'bundle').
// mount runs once a bundle exists (any state: the screen draws its own planning/skeleton state while the plan memory
// asks its plan). Shared state (selected GW…) goes through ctx.store.
//
// SHEET MODULES static/js/m/sheets/<name>.js (you, why, player, replace, wish, chips, about, sub; each in MODULES):
// export function open(ctx, ...args) → sheet      via ctx.openSheet(name, ...args); built with ctx.sheets.open();
// #/player/<id> calls openSheet('player', id).
//
// ctx (one live object; getters return current values)
// bundle     GET /api/m/bundle data (§7.4 shape) or null: the team, players and forecast; no plan (the page asks its
// own: memory model)
// data       derived from bundle in derive() (null with it): {rows, byId: Map(id → row), players (/api/players-shaped:
// {horizon: xpGws, players: rows}), base (engine `base`: season, entry_id, gw, squad [row + sell_price,
// purchase_price], bank, ft, chips_available, chips_used, horizon), lineup ({xi, bench, captain, vice}: the entry's FPL
// picks when the bundle has them, else engine.bestXI), gw (next deadline GW), horizon ([gw…], the plan's weeks), reach
// ([gw…gw+3], the longest plan's), xpGws ([gw…forecast_edge]), noise, seeds (or null), receivedAt (ms)}
// store      get(key), set(key, value) | set({k: v}), on(key, fn(value, prev)) → off, persist(key, fallback)
// (localStorage fc:s:<key>). Shell keys: entry (connected team ID, string); gw (selected GW: #/ahead?gw=; none = GW A,
// the next deadline); conn {state: 'ok'|'updating'|'offline-data'|'offline', at (ms this phone first got the data it
// shows), error | null}. bundle.state 'offline-data' = no next GW (pre-season / season over): no entry or players; the
// screen says "No deadline coming up".
//   api        static/js/m/api.js (request, getBundle, solve with 700 ms polling, putMemory, plain …)
// sheets     open({title, sub, detent: 'small'|'medium'|'large', detents, build(body, sheet), onClose, label, cls,
// close: true, fit: false}) → sheet {el, body, detent, setDetent(d), close()}; closeAll(), depth(), top(),
// afterPop(fn). At most 2 deep: a third replaces the top. Each is a history entry (Back closes it). None is aria-modal:
// while one is up the page and sheets under it are inert. fit: medium detent no taller than the content.
// navigate(name, params, {replace, top})   'ahead' ({gw}) | 'player' ({id}); top: Ahead at its top (default: !replace)
//   openSheet(name, ...args)            load sheets/<name>.js once (MODULES), call its open(ctx, ...args)
//   engine     static/js/plan/engine.js      calls   static/js/m/calls.js
//   kits       static/js/plan/kits.js        pitch   static/js/plan/pitch.js (mountPitch for phones)
//   ui         static/js/ui.js (h, svg, fmt, toast …; m.css restyles toasts for the phone)
//   status()   {tone: 'fresh'|'amber'|'none', text}: the avatar dot
// refresh({hard}) → Promise<bundle|null>   re-fetch (hard = ?refresh=1: refetch the entry); failures show
// as banner or toast, never reject
//   connect(entry)                      switch team: first load for that ID
// signOut() → {name} | null           this device forgets the team (entry, local mirror; server plan memory stays,
// recent chips keep it), shows Connect
// teamPicker(opts)                    ./picker.js teamPicker(ctx, opts): the team picker Connect and Switch team share
// weeks() → n | null · setWeeks(n)    Settings → Plan ahead: the weeks asked for this team (weeksOf); a new pick is
// kept per team in this browser and the bundle asked at once
// gap() → {now, later} · setGap(g)   Settings → Solver gap: GW A's relative MIP gap and every later round's (gapOf),
// kept in this browser, ridden on every solve through data.gap (memory.planValues)
// presolveOn() → bool · setPresolve(on)   Settings → Solve ahead: solves asked before a tap (ahead/presolve.js, choices
// prepNext), kept in this browser; off by default
//   reveal     true during the first mount after Connect's first load
//   (local vs remote, for dev-only entries: api.access())

import { qs } from '../api.js';
import * as engine from '../plan/engine.js';
import * as kits from '../plan/kits.js';
import * as pitch from '../plan/pitch.js';
import * as ui from '../ui.js';
import { fill, fmt, h } from '../ui.js';
import { buildFreshSquad, freshSquad } from './fresh-squad.js';
import * as api from './api.js';
import * as calls from './calls.js';
import { attach, release as releaseMemory } from './memory.js';
import { COPY as PICK, readId, teamPicker } from './picker.js';
import { $, createSheets } from './shell/sheets.js';
import { createStore, derive, horizonOf, reachOf } from './shell/store.js';
import { mountTeamFinder, takeFinderTransfer } from './team-finder.js';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
/** @typedef {{gw: number, source: number[], target: number[]}} FinderTransfer */
const hhmm = (ms) =>
  Number.isFinite(ms) ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';
const SCREEN = 'ahead';

// ================================================================ store

const store = createStore({ bundle: null, data: null, gw: null, conn: { state: 'ok', at: NaN, error: null } });
store.persist('entry', null);

/** Settings → Plan ahead (owner, 2026-10-14): the weeks picked for team `entry`, in localStorage (the bundle request
 *  needs it before plan memory is known). */
const HORIZON_KEY = (entry) => `fc:horizon:${entry}`;
/** The weeks to ask `entry`'s bundle for: the pick within b's locks and reach (calls.planWeeks; the server falls back
 *  alike); null without a pick and a bundle. */
/** Settings → Solver gap (owner, 2026-11-03, "add solver gap to settings, also relax solver gap for future rounds"):
 *  every round exact by default, no --gap or --later-gap passed (owner, 2026-11-09, "what the fuck is
 *  '--later-gap=0.001' - remove it": TORPEDO's GW11-14 plan 1.00 → 0.68 s exact, every week's transfers the same; its
 *  GW12 card solve 1.64 s both ways; was 0.1% for the later rounds since 11-03), in localStorage for every team. */
// (a new key, owner 2026-11-06: one browser's stored 1% against the default's 0.1% was two ways of solving one team)
const HIT_COST_KEY = 'fc:hit-cost';
const LOOKAHEAD_KEY = 'fc:lookahead';
const numericOverride = (key) => {
  const saved = api.local.get(key);
  return saved == null ? null : Number(saved);
};
const readLookahead = (standard) => {
  const saved = numericOverride(LOOKAHEAD_KEY);
  return saved === standard ? null : saved;
};
let guestBuildController = null;
async function rebuildGuest(lookahead) {
  if (guestBuildController) return;
  const controller = new AbortController();
  guestBuildController = controller;
  const { signal } = controller;
  store.set('guestBuild', { pending: true });
  try {
    const built = await buildFreshSquad(lookahead, signal);
    if (!built || signal.aborted || store.get('entry') !== api.GUEST_ENTRY) return;
    api.local.set(LOOKAHEAD_KEY, lookahead == null ? null : String(lookahead));
    await loader.load({ manual: true });
    store.set('guestBuild', null);
  } catch (error) {
    if (!signal.aborted) {
      store.set('guestBuild', { error: error instanceof Error ? error.message : api.plain(error) });
    }
  } finally {
    if (guestBuildController === controller) guestBuildController = null;
  }
}
const GAP_KEY = 'fc:gap2';
// Settings → Solve ahead (owner, 2026-11-11: "a switch so it makes no pre-solve and every solve is on request - by default
// without pre-solve"): '1' on, else off
const PRESOLVE_KEY = 'fc:presolve';
// (later GWs measured 2026-11-11, 8 teams × GW11→12/13/14 against exact: 0.1% 1.18x, 0.2% 1.31x, 0.5% 1.17x the total,
// but GW11's own transfers changed in 6/24 at 0.1% and 0.2%, 9/24 at 0.5%: one --gap relaxes the whole MIP, GW A
// included (main.py gapRel), and a speed-up never changes this week's buys; so exact)
const GAP_DEFAULT = Object.freeze({ now: 0, later: 0 });
const gapOf = () => {
  try {
    return { ...GAP_DEFAULT, ...JSON.parse(api.local.get(GAP_KEY) || '{}') };
  } catch {
    return { ...GAP_DEFAULT };
  }
};
const weeksOf = (entry, b = store.get('bundle')) =>
  calls.planWeeks(api.local.get(HORIZON_KEY(entry)), b?.meta?.locked, b?.meta ? reachOf(b.meta).length : null);

/** Plan progress in one line: "Planning GW6–9", "Planning…" before the GWs are known. */
const planning = (gws) => (gws?.length ? `${calls.COPY.waitWord} ${calls.COPY.span(gws)}` : `${calls.COPY.waitWord}…`);

// ================================================================ small shared pieces

/** The screen and each sheet by the name they're loaded by, each a literal import: a release bundles them all into
 *  app.js (tools/bundle/bundle.mjs), so a page open asks no file for them and no HEAD before each (owner, 2026-11-12,
 *  "find why 43 requests instead of 1": 18 of a first open's 43 were sheets nobody had opened). */
const MODULES = {
  [`./${SCREEN}.js`]: () => import('./ahead.js'),
  './sheets/about.js': () => import('./sheets/about.js'),
  './sheets/chips.js': () => import('./sheets/chips.js'),
  './sheets/player.js': () => import('./sheets/player.js'),
  './sheets/replace.js': () => import('./sheets/replace.js'),
  './sheets/why.js': () => import('./sheets/why.js'),
  './sheets/wish.js': () => import('./sheets/wish.js'),
  './sheets/you.js': () => import('./sheets/you.js'),
};

/** Load a screen or sheet module once (null if there's none by that name, or it can't load). A failed load isn't
 *  remembered: the next call retries. */
const modules = new Map();
function optionalModule(rel) {
  if (!MODULES[rel]) return Promise.resolve(null);
  if (!modules.has(rel)) {
    modules.set(
      rel,
      MODULES[rel]().catch((e) => {
        // (a fetch that failed, the server gone, says nothing: it's asked again; anything else is a bug in the module)
        if (!(e instanceof TypeError)) console.error(`Forkcast: ${rel} failed to load`, e);
        modules.delete(rel);
        return null;
      }),
    );
  }
  return modules.get(rel);
}

/** Prefetch the screen and sheet modules, so an app that loses the server still shows Ahead and Why from its snapshot
 *  (no service worker over plain HTTP; a release's are in app.js already). */
const LAZY = Object.keys(MODULES);
let preloaded = false;
function preloadModules() {
  if (preloaded) return;
  preloaded = true;
  setTimeout(
    () =>
      LAZY.forEach((rel) => {
        optionalModule(rel);
      }),
    400,
  );
}

function linkCss(href) {
  // (a stamped page has it at its own URL, ?v=: tools/stamp_static.py)
  if (!href || $(`link[data-m-css="${href}"], link[href^="${href}"]`)) return Promise.resolve();
  return new Promise((res) => {
    const l = h('link', { rel: 'stylesheet', href, dataset: { mCss: href } });
    l.onload = l.onerror = () => res();
    document.head.append(l);
  });
}

// ================================================================ app state

const app = $('#app');
const sheets = createSheets(app, { landed: carry });
const screen = { el: $(`#m-${SCREEN}`), mod: null, handle: null, mounting: null, fresh: false };
const banner = h('div.m-banner', { hidden: true, role: 'status', 'aria-live': 'polite' });
const gate = $('#m-gate');
let revealOnce = false;

const ctx = {
  get bundle() {
    return store.get('bundle');
  },
  get data() {
    return store.get('data');
  },
  get reveal() {
    return revealOnce;
  },
  store,
  api,
  sheets,
  engine,
  calls,
  kits,
  pitch,
  ui,
  navigate,
  openSheet: (name, ...args) => openSheet(name, ...args),
  // the bundle only when the refresh worked, else null (a toast or the off-line banner says why)
  refresh: (o) =>
    loader
      .load({ refresh: !!o?.hard, manual: true })
      .then((b) => (loader.ok ? b : null))
      .catch(() => null),
  connect: (entry) => firstLoad(String(entry)),
  factPanel,
  signOut: () => signOut(),
  teamPicker: (opts) => teamPicker(ctx, opts),
  status,
  // the release the server served as this page booted, at its first answer (the first bundle's reply, or a shown-again
  // HEAD: no GET /api/meta, no HEAD at boot; owner, 2026-11-12, "merge", "why these needed separate requests"): null
  // the tree's own
  servedRelease: () => served,
  // the runs (the per-run forecast, decoded) on a local page alone, where the Why sheet's run strip and the Player
  // sheet's ticks draw them; null elsewhere (no bundle sends them with fa: owner, 2026-11-12, "why app needs all 24
  // values if solver uses pooled")
  localRuns: () => localRuns(),
  weeks: () => weeksOf(store.get('entry')),
  // the weeks picked: kept, and the bundle asked for that plan now
  setWeeks: (n) => {
    api.local.set(HORIZON_KEY(store.get('entry')), String(n));
    return ctx.refresh();
  },
  resetSettings: () => {
    ctx.setPresolve(false);
    const mem = attach(ctx);
    if (mem.getPlan()?.hitsMax != null) mem.setHitsMax(null);
    const horizonKey = HORIZON_KEY(store.get('entry'));
    const hadHorizon = api.local.get(horizonKey) != null;
    api.local.set(horizonKey, null);
    ctx.setSolverOption('hitCost', null);
    ctx.setSolverOption('lookahead', null);
    ctx.setGap(GAP_DEFAULT);
    store.set('darkMode', null);
    kits.setKitSource('drawn');
    if (api.scalingOn() && api.setScaling(false)) location.reload();
    else if (hadHorizon) void ctx.refresh();
  },
  setSolverOption: (option, value) => {
    if (option === 'lookahead' && ctx.bundle?.guest) {
      if ((ctx.data?.lookahead ?? null) !== value) void rebuildGuest(value);
      return;
    }
    const key = { hitCost: HIT_COST_KEY, lookahead: LOOKAHEAD_KEY }[option];
    api.local.set(key, value == null ? null : String(value));
    const data = store.get('data');
    if (data && (data[option] ?? null) !== value) store.set('data', { ...data, [option]: value });
  },
  gap: () => gapOf(),
  // (the plan's data anew with it: every solve's values from it, so each is asked again under the new gap)
  setGap: (g) => {
    api.local.set(GAP_KEY, JSON.stringify({ ...gapOf(), ...g }));
    const d = store.get('data');
    if (d) store.set('data', { ...d, gap: gapOf() });
  },
  presolveOn: () => api.local.get(PRESOLVE_KEY) === '1',
  setPresolve: (on) => {
    api.local.set(PRESOLVE_KEY, on ? '1' : null);
  },
  // Chips… opened on GW g: its chips are solved now (ahead.chipPreps); none before, none of a GW never opened (owner,
  // 2026-10-28); kept for the team until sign-out
  askChips: (g) => {
    const entry = String(store.get('entry')),
      was = store.get('chipsAt');
    const gws = String(was?.entry) === entry ? was.gws : [];
    if (gws.includes(Number(g))) return;
    store.set('chipsAt', { entry, gws: [...gws, Number(g)] });
    notify('chips');
  },
};

function status() {
  const s = store.get('conn')?.state;
  if (s === 'offline') return { tone: 'none', text: 'Forkcast server unreachable' };
  if (s === 'ok' || s === 'offline-data') return { tone: 'fresh', text: 'Up to date' };
  return { tone: 'amber', text: s === 'updating' ? 'The forecast is updating' : 'Plan is updating' };
}

// ================================================================ theme

const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = store.get('darkMode') ?? systemDark.matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    .setAttribute('content', getComputedStyle(document.body).backgroundColor);
}

// ================================================================ router (#/ahead?gw=8, #/player/<id>; #/week, #/ and #/ahead → #/ahead?gw=A)

/** @returns {{name: string, params: Record<string, string | number>}} */
function parseHash(hash = location.hash) {
  const [path, q = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name, id] = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(q));
  if (name === 'player' && /^\d+$/.test(id || '')) return { name, params: { ...params, id: Number(id) } };
  // #/week and a bare #/ are Ahead (old links keep working); without a GW, GW A
  return { name: SCREEN, params: name === SCREEN ? params : {} };
}

/** An address without a GW (#/week, bare #/, home-screen #/ahead) opens GW A, the next deadline: now with a bundle,
 *  else once it comes (accept). */
let wantA = false;
const gwA = () => store.get('data')?.gw ?? null;

const hashOf = (name, params = {}) => {
  if (name === 'player') {
    const { id, ...rest } = params;
    return `#/player/${id}${qs(rest)}`;
  }
  return `#/${name}${qs(params)}`;
};

/** top: the screen goes to its top (default unless replace). Runs after the closed sheets' history pops
 *  (sheets.afterPop), else the pop would take it back. */
function navigate(name, params = {}, { replace = false, top = !replace } = {}) {
  sheets.afterPop(() => {
    const hash = hashOf(name, params);
    // a sheet's edit (Add a player, Sell from…) lands at the screen's top with the GW it made on the switcher, not
    // where a low tap had scrolled it (replaces the address)
    if (name === SCREEN && top) screen.el?.scrollTo({ top: 0 });
    if (hash === location.hash) return route();
    if (replace) {
      history.replaceState(history.state, '', hash);
      route();
    } else location.hash = hash;
  });
}

let routeSheet = null;
function route() {
  const r = parseHash();
  if (r.name === 'player') {
    sheets.routed();
    openSheet('player', r.params.id)
      .finally(() => sheets.routed(false))
      .then((sh) => {
        routeSheet = sh || null;
        if (sh) {
          const prev = sh.onClose;
          sh.onClose = () => {
            prev?.();
            if (routeSheet === sh) {
              routeSheet = null;
              if (parseHash().name === 'player') navigate(SCREEN, screenParams(), { replace: true });
            }
          };
        }
      });
    return;
  }
  if (routeSheet) {
    const sh = routeSheet;
    routeSheet = null;
    sh.close();
  }
  if (/^\d+$/.test(String(r.params.gw || ''))) {
    wantA = false;
    store.set('gw', Number(r.params.gw));
  } else if (Number.isFinite(gwA())) {
    wantA = false;
    store.set('gw', gwA());
  } else wantA = true;
  // the canonical address (an old #/week is rewritten in place; a sheet's entry keeps its marker)
  const canon = canonical();
  if (location.hash !== canon) history.replaceState(history.state, '', canon);
  showScreen();
}
const screenParams = () => (Number.isFinite(store.get('gw')) ? { gw: store.get('gw') } : {});
/** The screen's canonical address (#/ahead?gw=8), or null on another route (#/player/<id>). */
function canonical() {
  return parseHash().name === SCREEN ? hashOf(SCREEN, screenParams()) : null;
}
store.on('gw', () => {
  const canon = canonical();
  if (canon && location.hash !== canon) history.replaceState(history.state, '', canon);
});
/** A pop of the sheets' entries landed (createSheets). The entry landed on may hold an older address (a GW picked under
 *  a sheet rewrote only the sheet's), so it takes `to` (the sheets' address, else the screen's canonical one); its
 *  hashchange is not a route (it would switch the week back). */
let skipHash = null;
function carry(to) {
  to ??= canonical();
  if (!to || location.hash === to) return;
  skipHash = location.href;
  history.replaceState(history.state, '', to);
}
addEventListener('hashchange', (e) => {
  const skip = e.newURL === skipHash;
  skipHash = null;
  if (!skip) route();
});

// ================================================================ the screen

function showScreen() {
  if (store.get('bundle')) ensureMounted().then(() => shown());
  placeBanner();
}

/** Tell the screen it is on show, once per mount (after mount if the bundle came later). */
function shown() {
  screen.fresh = false;
  screen.handle?.show?.();
}

async function ensureMounted() {
  const s = screen;
  if (s.handle || !store.get('bundle')) return;
  if (!s.mounting) {
    s.mounting = (async () => {
      s.mod = s.mod || (await optionalModule(`./${SCREEN}.js`));
      if (!s.mod?.mount) return;
      await linkCss(s.mod.css);
      s.el.replaceChildren();
      revealOnce = pendingReveal;
      try {
        s.handle = s.mod.mount(s.el, ctx) || {};
        s.fresh = true; // mounted: show() once laid out (showScreen, or accept for a cold start)
      } catch (e) {
        console.error(`Forkcast: ${SCREEN}.js mount failed`, e);
        s.handle = {};
        fill(
          s.el,
          h(
            'div.m-card',
            { style: { marginTop: '24px' } },
            h(
              'p.m-para',
              null,
              'Something went wrong showing this screen. Your plan is unchanged. Reload the page to try again.',
            ),
          ),
        );
      } finally {
        pendingReveal = false;
        revealOnce = false;
      }
      placeBanner();
    })().finally(() => {
      s.mounting = null;
    });
  }
  return s.mounting;
}

function drop() {
  const s = screen;
  try {
    s.handle?.unmount?.();
  } catch (e) {
    console.error(`Forkcast: ${SCREEN}.js unmount failed`, e);
  }
  s.handle = null;
  s.el.replaceChildren();
}

/** Tell the screen something changed; a screen without update() is re-mounted on a new bundle. */
function notify(why) {
  const s = screen;
  if (s.handle?.update) {
    try {
      s.handle.update(why);
    } catch (e) {
      console.error(`Forkcast: ${SCREEN}.js update failed`, e);
    }
  } else if (s.handle && why === 'bundle') {
    drop();
    ensureMounted();
  }
  placeBanner();
}

// ================================================================ state banner (§5.2 states, §7.9)

function renderBanner() {
  const c = store.get('conn') || {};
  const at = hhmm(c.at);
  let kind = null,
    text = '',
    extra = null;
  if (c.state === 'offline') {
    kind = 'offline';
    text = store.get('bundle') ? calls.COPY.offline(at) : api.plain(c.error);
    extra = h('button', { type: 'button', onClick: () => loader.load({ manual: true }).catch(() => {}) }, 'Retry');
  } else if (c.state === 'updating') {
    kind = 'updating';
    text = calls.COPY.updating;
  } else if (store.get('finderMessage')) {
    kind = 'updating';
    text = store.get('finderMessage');
  }
  banner.className = `m-banner ${kind || ''}`;
  banner.hidden = !kind;
  fill(banner, h('span.m-banner-ic', { 'aria-hidden': 'true' }), h('span.m-banner-t', null, text), extra);
}

function placeBanner() {
  const el = screen.el;
  if (!el) return;
  const slot = $('[data-banner-slot]', el);
  if (slot) {
    if (banner.parentNode !== slot) slot.append(banner);
  } else if (banner.parentNode !== el || el.firstChild !== banner) el.prepend(banner);
}
store.on('conn', () => {
  renderBanner();
  notify('conn');
});
store.on('finderMessage', renderBanner);

// ================================================================ bundle loader

const POLL_MS = { updating: 5000, 'offline-data': 60000, ready: 120000 };
/** The next poll by bundle state. */
const pollMs = (b) => POLL_MS[b.state] ?? POLL_MS.ready;
const BACKOFF_MS = [5000, 10000, 20000, 30000];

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
  if (!heard) reloadIfReleased(Promise.resolve(api.heardRelease()));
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
      else if (manual) ui.toast(api.plain(e, { entry }), 'error');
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
    const data = {
      ...derive(b, at),
      gap: gapOf(),
      hitCost: numericOverride(HIT_COST_KEY),
      lookahead: readLookahead(b.meta?.lookahead),
    };
    const gw = store.get('gw');
    if (
      wantA ||
      !Number.isFinite(gw) ||
      (!data.horizon.includes(gw) && !b.entry?.history?.some((week) => week.gw === gw && gw < data.gw))
    )
      store.set('gw', data.gw);
    wantA = false;
    store.set({ bundle: b, data });
    if (!offline && !snapshot) api.saveSnapshot(entry, b);
  }
  store.set('conn', conn);
  if (changed) notify('bundle');
  if (store.get('bundle')) {
    // a cold start mounts the screen here (showScreen ran without a bundle): show it too
    ensureMounted().then(() => {
      if (screen.fresh) shown();
    });
    if (!offline) preloadModules();
  }
}

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || (await reloadIfReleased())) return;
  if (!store.get('entry') || !gate.hidden) return;
  const at = store.get('conn')?.at;
  if (!Number.isFinite(at) || Date.now() - at > 30000 || store.get('conn')?.state !== 'ok')
    loader.load().catch(() => {});
});

// ================================================================ pull to refresh (§6)

const ptr = h('div.m-ptr', { 'aria-hidden': 'true' }, h('i'));
app.append(ptr);
{
  const el = screen.el;
  let y0 = null,
    x0 = 0,
    dy = 0,
    pulling = false;
  const paint = () => {
    const d = Math.min(dy * 0.5, 80);
    ptr.style.opacity = String(Math.min(1, d / 50));
    ptr.style.transform = `translateY(${d - 40}px) rotate(${d * 4}deg)`;
    ptr.classList.toggle('ready', d >= 60);
  };
  el.addEventListener(
    'touchstart',
    (e) => {
      y0 =
        el.scrollTop <= 0 && e.touches.length === 1 && !e.target.closest('[data-nopull]') && !sheets.depth()
          ? e.touches[0].clientY
          : null;
      x0 = e.touches[0].clientX;
      dy = 0;
      pulling = false;
    },
    { passive: true },
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      if (y0 == null || e.defaultPrevented) return;
      dy = e.touches[0].clientY - y0;
      // engage only on a clear downward pull from the top (not a sideways drag or a gesture below)
      if (!pulling && (dy < 10 || Math.abs(e.touches[0].clientX - x0) > dy || el.scrollTop > 0)) {
        if (dy < 0 || Math.abs(e.touches[0].clientX - x0) > 10) y0 = null;
        dy = 0;
        return;
      }
      pulling = true;
      ui.holdTouch(e);
      paint();
    },
    { passive: false },
  );
  const end = async () => {
    if (y0 == null || !pulling) {
      y0 = null;
      return;
    }
    y0 = null;
    pulling = false;
    if (Math.min(dy * 0.5, 80) >= 60) {
      ptr.classList.add('busy');
      ptr.style.transform = 'translateY(20px)';
      await loader.load({ refresh: true, manual: true }).catch(() => {});
      ptr.classList.remove('busy');
    }
    dy = 0;
    ptr.style.transition = 'opacity .3s, transform .3s';
    paint();
    setTimeout(() => {
      ptr.style.transition = '';
    }, 320);
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

// ================================================================ sheets by name

async function openSheet(name, ...args) {
  const mod = await optionalModule(`./sheets/${name}.js`);
  if (mod?.open) return mod.open(ctx, ...args);
  if (name === 'player') return playerFallback(args[0]);
  ui.toast('That part of Forkcast is still being built.', 'info');
  return null;
}

/** Until sheets/player.js lands: who he is and his next five xP (#/player/<id> works). */
function playerFallback(id) {
  const d = store.get('data');
  const p = d?.byId.get(Number(id));
  return sheets.open({
    title: p?.name ?? `Player ${id}`,
    sub: p ? `${p.club} · ${ui.posCode(p.pos)} · ${fmt.money(p.price)}` : '',
    detent: 'medium',
    build(body) {
      if (!p) {
        body.append(h('p.m-para', null, 'Not in this forecast.'));
        return;
      }
      body.append(
        h(
          'div.m-well',
          null,
          d.xpGws.map((g, i) =>
            h(
              'div.m-kv',
              null,
              h('span', null, `GW${g}${g > d.horizon[d.horizon.length - 1] ? ' · forecast only' : ''}`),
              h('span.m-num', null, ui.xpNum(fmt.pts(p.xp?.[i]))),
            ),
          ),
        ),
      );
    },
  });
}

// ================================================================ gate: Connect, first load

function showGate(...kids) {
  sheets.closeAll();
  gate.hidden = false;
  gate.className = 'm-gate';
  document.documentElement.classList.add('m-gated');
  // the plan behind Connect takes no tap, focus or reading (VoiceOver reached its rows under a class-only gate)
  screen.el.inert = true;
  fill(gate, ...kids);
}
function hideGate() {
  // a straight swap to the plan, no cross-fade of the landing
  document.documentElement.classList.remove('m-gated');
  screen.el.inert = false;
  gate.hidden = true;
  gate.className = 'm-gate';
  gate.replaceChildren();
}

/** Keep the page scrollable above the iOS keyboard (visualViewport shrinks: m.css pads by --kb). */
const vv = globalThis.visualViewport;
const kbSync = () => gate.style.setProperty('--kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
vv?.addEventListener('resize', kbSync);
vv?.addEventListener('scroll', kbSync);

/** "Where do I find my ID?": the FPL address with the ID marked. */
function whereSheet(example) {
  sheets.open({
    title: PICK.where,
    detent: 'small',
    build(body) {
      body.append(
        h('p.m-para', null, 'On the FPL site open ', h('b', null, 'Points'), ' and look at the address:'),
        h('p.m-idurl.m-num', null, 'fantasy.premierleague.com/entry/', h('b', null, example || '1234567'), '/event/…'),
        h('p.m-foot.m-idnote', null, 'You can paste the whole address into the field.'),
      );
    },
  });
}

/** Connect (DESIGN_V2 §3): the promise, the team picker (team name with live search, or Team ID; a pasted entry URL is
 *  read), Find my team under it ("Finding…" while it looks), Where do I find my ID?, what it costs, the Recent list,
 *  About Forkcast, the not-affiliated line. The first load keeps the form (dimmed) with one progress line (.m-prog). */
function showConnect({ error = '', tone = '', retry = null, value = '' } = {}) {
  clearTimeout(loader.timer);
  const err = h(
    'div.m-err',
    { class: tone, role: 'alert' },
    error,
    retry ? h('button', { type: 'button', onClick: retry }, 'Retry') : null,
  );
  const picker = teamPicker(ctx, { value, onPick: (id) => firstLoad(id), onWhere: (id) => whereSheet(id), recent: 3 });
  // an error about what was typed clears as you type again
  picker.field.addEventListener('input', () => err.replaceChildren(), { once: true });
  const go = h('button.m-primary.lg', { type: 'button', onClick: () => picker.submit() }, 'Find my team');
  const where = h(
    'button.m-where',
    { type: 'button', onClick: () => whereSheet(readId(picker.field.value)) },
    PICK.where,
  );
  // About Forkcast under it all (sheets/about.js landing; owner, 2026-10-14); its own Find my team at its foot brings
  // you back to the field
  const land = calls.HELP_OFF ? null : h('div.m-land');
  const start = () => {
    gate.scrollTo({ top: 0 });
    if (picker.field.value.trim()) picker.submit();
    else picker.focus();
  };
  if (land)
    import('./sheets/about.js').then((m) => land.replaceWith(m.landing(ctx, { start }))).catch(() => land.remove());
  const finder = api.LOOPBACK.has(location.hostname) ? h('section.m-inline-finder') : null;
  if (finder) mountTeamFinder(finder, firstLoad);
  showGate(
    h('div.m-wordmark', null, h('h1', null, 'Forkcast')),
    // an error sits right under its field
    h(
      'div.m-form',
      null,
      picker.el,
      err,
      h('div.m-go', null, go),
      where,
      h(
        'button.m-secondary',
        { type: 'button', onClick: () => showGate(freshSquad(showConnect, firstLoad, readLookahead(null))) },
        'Build a fresh squad',
      ),
    ),
    finder,
    h('div.m-prog', { 'aria-live': 'polite' }),
    picker.recent,
    ...(land ? [land] : []),
    h('p.m-legal', null, calls.COPY.whyLegal),
  );
  setTimeout(() => {
    if (!gate.classList.contains('loading')) picker.focus();
  }, 350);
}

/**
 * Sign out of <team>: this device forgets the team (store entry, offline snapshot, its fc:mem / fc:ahead keys, Plan
 * ahead length) and so does the server: its plan memory of every GW goes as Reset plan leaves it (memory release → forget).
 */
function signOut() {
  const entry = store.get('entry');
  if (!entry) return null;
  guestBuildController?.abort();
  guestBuildController = null;
  store.set('guestBuild', null);
  const name =
    store.get('bundle')?.entry?.team_name ||
    api.recent.list().find((r) => String(r.entry_id) === String(entry))?.team_name ||
    `Team ${entry}`;
  releaseMemory(api, entry); // started before leaving the team: a sign-in before it lands still starts fresh
  const keys = [
    ...new Set([
      ...(String(api.local.json('fc:snapshot')?.entry) === String(entry) ? ['fc:snapshot'] : []),
      ...[`fc:ahead:sugg:${entry}`, HORIZON_KEY(entry)], // its fc:mem mirror: memory forget's
      ...api.local.keys(`fc:ahead:lu:${entry}:`),
    ]),
  ];
  keys.forEach((k) => {
    api.local.set(k, null);
  });
  clearTimeout(loader.timer);
  loader.seq++; // a load in flight lands nowhere
  loading++;
  drop();
  store.set({ entry: null, bundle: null, data: null, memory: null });
  Object.assign(held, { entry: null, cards: null, v: null, version: null, key: null, at: 0, asking: false });
  loader.last = '';
  history.replaceState(history.state, '', `#/${SCREEN}`); // a sheet's entry keeps its marker
  showConnect();
  return { name };
}

/** The release this page runs: the server's as it booted (`ask`: the first bundle's reply, api.heardRelease, else
 *  api.servedRelease; null: the tree's own; undefined, no answer: the next answer's, which `served` waits for). Shown again after the server moved to another, the page reloads into it (owner, 2026-10-14). →
 *  whether it reloads */
/** The runs of the bundle shown, on a local page alone (ctx.localRuns): the bundle's own when it has them (one asked
 *  without fa), else a bundle without fa asked for them, once a data version → decoded seeds | null. */
let runsHeld = null;
function localRuns() {
  const b = ctx.bundle;
  if (!b?.entry || !api.LOOPBACK.has(globalThis.location?.hostname ?? '')) return Promise.resolve(null);
  if (ctx.data?.seeds) return Promise.resolve(ctx.data.seeds);
  if (runsHeld?.version !== b.version) {
    const entry = String(b.entry.id);
    const p = api
      .access()
      .then((a) => (a.local ? api.getBundle(entry, { cl: true, w: weeksOf(entry) }) : null))
      .then((x) => engine.decodeSeeds(x?.seeds ?? null))
      .catch(() => {
        if (runsHeld?.p === p) runsHeld = null;
        return null;
      });
    runsHeld = { version: b.version, p };
  }
  return runsHeld.p;
}

let ownRelease = null,
  heard = false,
  hear;
const served = new Promise((ok) => {
  hear = ok;
});
async function reloadIfReleased(ask = api.servedRelease()) {
  const now = await ask;
  if (now !== undefined && !heard) {
    heard = true;
    hear(now);
  }
  // (a stamped page names its own: an old page from any cache is seen at its first look; tools/stamp_static.py)
  ownRelease ??= $('meta[name="forkcast-release"]')?.content ?? now;
  if (!now || now === ownRelease) return false;
  // (once per release: a page still old after it stays up rather than reloads for ever)
  const key = 'fc:reloaded',
    tried = (() => {
      try {
        return sessionStorage.getItem(key);
      } catch {
        return null;
      }
    })();
  if (tried === now) return false;
  try {
    sessionStorage.setItem(key, now);
  } catch {}
  location.reload();
  return true;
}

let pendingReveal = false;
let loading = 0;
const SLOW_MS = 12000;
const FIRST_RETRY_MS = 3000; // a first load's server error is asked again once after this (fetchFirst)
const SLOW_COPY = 'Still loading: a slow connection can take a minute or two.';

/** A wait's lines (calls.waitFacts) in `el` (.m-facts: Connect's under its bar, Ahead's cheer slot for the whole wait),
 *  in the page's paper and ink, not a toast's: all in one paragraph where they fit the panel's two lines (owner,
 *  2026-10-29), else `one` alone (calls.waitFact), faded in as it changes. → whether a line shows */
function factPanel(el, lines, one = lines?.at(-1)) {
  el.hidden = !lines?.length;
  if (!lines?.length) return false;
  const para = (ls) =>
    h(
      'p',
      null,
      ls.flatMap(([pre, num, post], i) => [i ? ' ' : '', pre, h('b', null, num), post]),
    );
  const was = el.textContent,
    key = `${lines.map((l) => l.join('')).join(' ')}|${one?.join('')}|${el.clientWidth}`;
  if (el._facts !== key) {
    el._facts = key;
    fill(el, para(lines));
    if (lines.length > 1 && one && el.firstChild.getBoundingClientRect().height > el.clientHeight + 0.5)
      fill(el, para([one]));
    if (el.textContent !== was && !ui.reduceMotion())
      el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }
  return true;
}

/** First load of a team (Connect, Switch team, a recent row): the form stays dimmed with "Finding team 3604308…" until
 *  found; then Ahead, its squad on the pitch while the plan solves (ahead.js tellStory; owner, 2026-10-27). Only a
 *  forecast still updating keeps the form, with "Planning GW6–9" and a sweeping bar. */
/** @param {string | number} entryId @param {FinderTransfer} [transfer] */
async function firstLoad(entryId, transfer) {
  const entry = String(entryId);
  const guest = entry === api.GUEST_ENTRY;
  const my = ++loading;
  store.set('finderMessage', null);
  clearTimeout(loader.timer);
  // Change team from a team on screen: a failed lookup goes back to that team, its reason in a toast (Retry where it
  // may work next time)
  const was = gate.hidden && store.get('bundle') ? store.get('entry') : null;
  if (gate.hidden) showConnect({ value: guest ? '' : entry });
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  gate.classList.add('loading');
  const go = $('.m-go .m-primary', gate);
  if (go) {
    go.disabled = true;
    go.textContent = 'Finding…';
  }
  const prog = $('.m-prog', gate);
  // the wait's line under the bar (factPanel), its room kept from the tap on (m.css): nothing under moves
  const facts = h('div.m-facts');
  /** Line and bar for bundle b (none yet: "Finding team 3604308…"; then "Planning GW6–9"), then b's wait line. */
  const show = (b) => {
    fill(
      prog,
      h(
        'p.m-prog-t.m-num',
        null,
        b ? planning(b?.meta ? horizonOf(b.meta) : null) : guest ? 'Opening Plan Ahead…' : `Finding team ${entry}…`,
      ),
      h('div.m-bar', { 'aria-hidden': 'true' }, h('i.m-eta.sweep')),
      b?.state === 'updating' ? h('p.m-prog-t.warn', null, calls.COPY.updating) : null,
      facts,
    );
    factPanel(facts, calls.waitFacts(b), calls.waitFact(b));
  };
  const back = (e) => {
    if (my !== loading) return;
    const retry = api.isDown(e) || e.status >= 500 ? () => firstLoad(entry, transfer) : null;
    if (was != null && String(was) !== String(entry) && store.get('entry') === was) {
      hideGate();
      loader.schedule(pollMs(store.get('bundle')));
      ui.toast(api.plain(e, { entry }), 'warn', retry ? { action: { label: 'Retry', onClick: retry } } : {});
      return;
    }
    showConnect({ error: api.plain(e, { entry }), retry, value: guest ? '' : entry });
  };
  show(null);
  // a slow tunnel's first bundle (api.FIRST_BUNDLE_TIMEOUT_MS) is on its way: said under the line after SLOW_MS
  const slow = setTimeout(() => {
    if (my === loading && $('.m-prog-t', prog)) prog.append(h('p.m-prog-t.m-prog-slow', null, SLOW_COPY));
  }, SLOW_MS);
  // a server error or the service away is asked once more, FIRST_RETRY_MS on, before Connect says so with its Retry
  // (owner, 2026-10-28: "Retry first load once"); null where another load took over
  const fetchFirst = async (opts) => {
    try {
      return await fetchBundle(entry, opts);
    } catch (e) {
      if (!(api.isDown(e) || e.status >= 500)) throw e;
      await wait(FIRST_RETRY_MS);
      return my === loading ? fetchBundle(entry, opts) : null;
    }
  };
  let b;
  try {
    b = await fetchFirst();
  } catch (e) {
    return back(e);
  } finally {
    clearTimeout(slow);
  }
  if (my !== loading) return;
  if (b.state === 'offline-data' || !b.entry) return enter(entry, b); // no next GW: nothing to plan
  // in at once (Ahead asks the plan and says how far); with the forecast still updating, wait for it
  while (b.state === 'updating') {
    show(b);
    await wait(POLL_MS.updating);
    if (my !== loading) return;
    try {
      b = await fetchFirst({ prev: b });
    } catch (err) {
      return back(err);
    }
    if (my !== loading) return;
  }
  return enter(entry, b, {
    reveal: true,
    beforeReveal: transfer ? () => applyFinderTransfers(transfer, () => my === loading) : null,
  });
}

/** @param {FinderTransfer} transfer @param {() => boolean} current */
async function applyFinderTransfers({ gw, source, target }, current) {
  const data = ctx.data;
  const before = new Set(data.base.squad.map((p) => p.id));
  const wanted = new Set(target);
  const fail = (message) => store.set('finderMessage', message);
  if (data.gw !== gw || source.length !== before.size || !source.every((id) => before.has(id))) {
    return fail(
      `The published team no longer matches the GW${gw} search result. Search again to check the latest squad.`,
    );
  }
  const moves = engine.pairMoves(
    [...before].filter((id) => !wanted.has(id)),
    target.filter((id) => !before.has(id)),
    engine.playerLookup({ base: data.base, players: data.players }),
  );
  if (moves.some((move) => move.out == null || move.in == null) || moves.length > data.base.ft) {
    return fail('The squad or free transfers have changed. Search again before applying the moves.');
  }
  const draft = moves.reduce((d, m) => engine.applyMove(d, gw, m.out, m.in), engine.createDraft());
  const check = engine.evaluate({ base: data.base, players: data.players, draft, horizon: [gw] });
  if (!check.ok) return fail('These transfers no longer fit the current squad and prices.');
  const [ahead, { snapshot, restore }] = await Promise.all([import('./ahead.js'), import('./ahead/edits/say.js')]);
  if (!current()) return;
  store.set('finderMessage', `Opening GW${gw} with transfers…`);
  const progress = $('.m-prog-t', gate);
  if (progress) progress.textContent = `Applying GW${gw} transfers…`;
  const deadline = Date.now() + 30000;
  const settledPlan = async () => {
    while (current() && Date.now() < deadline) {
      const plan = ahead.plan(ctx);
      if (plan && !plan.healing) return plan;
      await wait(150);
    }
    return null;
  };
  let plan = await settledPlan();
  if (!current()) return;
  if (!plan) return fail('Forkcast is still loading this plan. Try opening the transfer result again.');
  const original = snapshot(ctx);
  const expected = check.gws[0];
  const confirmed = (week) =>
    week?.squad.length === wanted.size &&
    week.squad.every((id) => wanted.has(id)) &&
    week.ft === expected.ft &&
    week.used === expected.used &&
    week.hits === expected.hits &&
    week.bank === expected.bank;
  let changed = false;
  while (current() && plan) {
    const week = ahead.weekOf(plan, gw);
    if (confirmed(week)) return store.set('finderMessage', null);
    const next = moves.find(
      (m) =>
        !week?.moves.some(({ out, in: inn }) => out === m.out && inn === m.in) &&
        !ahead.addYours(ctx, plan, gw, m.out, m.in).problem,
    );
    if (!next || !ahead.sellFrom(ctx, gw, next.out, next.in, { week: true })) break;
    changed = true;
    plan = await settledPlan();
    if (!ahead.weekOf(plan, gw)?.moves.some(({ out, in: inn }) => out === next.out && inn === next.in)) break;
  }
  if (!current()) return;
  if (changed) restore(ctx, original);
  fail('Forkcast could not apply all the transfers with the expected bank and free transfers.');
}

/** Into Ahead at GW A (the next deadline): mount behind the gate, then cross-fade (reveal: after Connect's first load,
 *  ctx.reveal). */
async function enter(entry, b, { reveal = false, beforeReveal = null } = {}) {
  store.set('entry', entry);
  if (!b.guest) api.recent.add(entry, { ...b.entry, total: b.rank?.total ?? b.entry?.total });
  drop();
  loader.last = '';
  loader.plan = { v: undefined, at: NaN };
  pendingReveal = reveal;
  const A = Number(b.meta?.gw);
  if (Number.isFinite(A)) store.set('gw', A);
  history.replaceState(null, '', hashOf(SCREEN, screenParams()));
  accept(entry, b);
  loader.schedule(pollMs(b));
  showScreen();
  await ensureMounted();
  await beforeReveal?.();
  hideGate();
}

// ================================================================ boot

/** Old Studio links (#/lab, #/runs?job=…, #/docs?flag=…) land here: on this computer they go on to /studio/ (elsewhere
 *  the Studio isn't served, so they stay Forkcast's). */
const STUDIO_ROUTES =
  /^#\/(lab|planner|plan|dashboard|players|compare|fixtures|runs|backtests|preview|data|docs)(?:[/?]|$)/;
function studioLink() {
  if (!STUDIO_ROUTES.test(location.hash) || !api.LOOPBACK.has(location.hostname)) return false;
  location.replace(`/studio/${location.hash}`);
  return true;
}

async function boot() {
  if (studioLink()) return;
  ui.setToastsOff(); // no toasts on the phone (owner, 2026-11-12, "remove all pop up plates from above")
  store.persist('darkMode', null);
  applyTheme();
  systemDark.addEventListener('change', applyTheme);
  store.on('darkMode', applyTheme);
  const finder = takeFinderTransfer();
  if (finder) {
    showConnect({ value: String(finder.entry) });
    return firstLoad(finder.entry, finder.transfer);
  }
  // iOS Safari shows :active only under a touchstart listener: the toasts hang off <body>, outside the screen's own
  document.addEventListener('touchstart', () => {}, { passive: true });
  renderBanner();
  // a history load (Back/Forward past the bfcache) takes the page from cache without asking, so this code may be older
  // than the served release, and reloadIfReleased would take the served one as its own: a reload asks again by ETag
  // (304 where unchanged). Never twice: after it the navigation is a reload. Any other load asked the server for the
  // page (no-cache), so it is the served release: the first bundle's reply names it (fetchBundle), no HEAD here
  if (
    globalThis.performance
      ?.getEntriesByType?.('navigation')
      .some((entry) => entry instanceof PerformanceNavigationTiming && entry.type === 'back_forward')
  ) {
    location.reload();
    return;
  }
  const entry = store.get('entry');
  if (!entry) return showConnect();
  // warm start: the last snapshot draws at once, the server refreshes it behind (no GW in the address: GW A)
  if (!location.hash || location.hash === '#' || location.hash === '#/') history.replaceState(null, '', `#/${SCREEN}`);
  gate.hidden = true;
  route();
  const snap = api.loadSnapshot(entry);
  if (snap) accept(entry, snap.bundle, { at: snap.at, snapshot: true });
  try {
    await loader.load();
  } catch (e) {
    if (!store.get('bundle')) showConnect({ error: api.plain(e, { entry }), retry: () => boot(), value: entry });
  } finally {
    api.endBareWait();
  }
  // (a snapshot keeps every player's cards by their stamp alone: with no bundle in, off line, read from this browser's
  // cache; never before the first bundle, which asks them itself: owner, 2026-10-26, the cards after it)
  if (snap?.bundle?.cards_all && !held.cards && !held.asking) askCards(entry, snap.bundle, weeksOf(entry, snap.bundle));
}

boot();
