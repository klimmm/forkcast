// Mobile screen lifecycle and lazy loading for screens and sheets.

import * as ui from '../../ui.js';
import { fill, fmt, h } from '../../ui.js';
import { $ } from './sheets.js';

export function createScreenHost({ screenName: SCREEN, screen, store, sheets, getContext, placeBanner }) {
  let revealOnce = false;
  let pendingReveal = false;

  /** The screen and each sheet by the name they're loaded by, each a literal import: a release bundles them all into
   *  app.js (tools/bundle/bundle.mjs), so a page open asks no file for them and no HEAD before each (owner, 2026-11-12,
   *  "find why 43 requests instead of 1": 18 of a first open's 43 were sheets nobody had opened). */
  const MODULES = {
    [`./${SCREEN}.js`]: () => import('../ahead.js'),
    './sheets/about.js': () => import('../sheets/about.js'),
    './sheets/chips.js': () => import('../sheets/chips.js'),
    './sheets/player.js': () => import('../sheets/player.js'),
    './sheets/replace.js': () => import('../sheets/replace.js'),
    './sheets/why.js': () => import('../sheets/why.js'),
    './sheets/wish.js': () => import('../sheets/wish.js'),
    './sheets/you.js': () => import('../sheets/you.js'),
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
          s.handle = s.mod.mount(s.el, getContext()) || {};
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

  async function openSheet(name, ...args) {
    const mod = await optionalModule(`./sheets/${name}.js`);
    if (mod?.open) return mod.open(getContext(), ...args);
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

  const getReveal = () => revealOnce;
  const setReveal = (reveal) => {
    pendingReveal = reveal;
  };

  return { drop, ensureMounted, getReveal, notify, openSheet, preloadModules, setReveal, showScreen, shown };
}
