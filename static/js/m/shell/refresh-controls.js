// Mobile refresh controls and connection feedback.

import { fill, h, holdTouch } from '../../ui.js';
import * as api from '../api.js';
import * as calls from '../calls.js';
import { $ } from './sheets.js';

const hhmm = (ms) =>
  Number.isFinite(ms) ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';

export function createRefreshControls({ app, screen, store, sheets, gate, load, reloadIfReleased }) {
  const banner = h('div.m-banner', { hidden: true, role: 'status', 'aria-live': 'polite' });

  function status() {
    const s = store.get('conn')?.state;
    if (s === 'offline') return { tone: 'none', text: 'Forkcast server unreachable' };
    if (s === 'ok' || s === 'offline-data') return { tone: 'fresh', text: 'Up to date' };
    return { tone: 'amber', text: s === 'updating' ? 'The forecast is updating' : 'Plan is updating' };
  }

  function renderBanner() {
    const c = store.get('conn') || {};
    const at = hhmm(c.at);
    let kind = null,
      text = '',
      extra = null;
    if (c.state === 'offline') {
      kind = 'offline';
      text = store.get('bundle') ? calls.COPY.offline(at) : api.plain(c.error);
      extra = h('button', { type: 'button', onClick: () => load({ manual: true }).catch(() => {}) }, 'Retry');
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
  function bindStatus(notify) {
    store.on('conn', () => {
      renderBanner();
      notify('conn');
    });
    store.on('finderMessage', renderBanner);
  }

  function bindRefresh() {
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || (await reloadIfReleased())) return;
      if (!store.get('entry') || !gate.hidden) return;
      const at = store.get('conn')?.at;
      if (!Number.isFinite(at) || Date.now() - at > 30000 || store.get('conn')?.state !== 'ok') load().catch(() => {});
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
          holdTouch(e);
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
          await load({ refresh: true, manual: true }).catch(() => {});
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
  }

  return { bindRefresh, bindStatus, placeBanner, renderBanner, status };
}
