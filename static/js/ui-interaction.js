// ---------------------------------------------------------------- motion, gestures and focus (Forkcast's shell and screen)

/** System Reduce Motion is on: the one test (sheets, swipes, armband hop). */
export const reduceMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** preventDefault only while the touch is cancelable (sheet drags, pull to refresh, pitch drags, move-row swipes); once
 *  its scroll has begun it only logs Chrome's "Ignored attempt to cancel a touchmove event with cancelable=false". */
export const holdTouch = (e) => {
  if (e.cancelable) e.preventDefault();
};

/** A drag's speed at release: the least-squares slope, px/ms, of the last FLICK_WINDOW_MS of samples (0 with fewer than
 *  two: the finger rested); project(pos) = pos + velocity × FLICK_MS. For sheet drags and swipes. */
const FLICK_WINDOW_MS = 100;
export const FLICK_MS = 150; // ms of its speed a release carries: a first value, phone check open
export function flick() {
  const pts = [];
  const self = {
    /** A sample: pos (px) at t (ms, event timeStamp); samples older than FLICK_WINDOW_MS go. */
    add(pos, t = performance.now()) {
      pts.push({ pos, t });
      while (t - pts[0].t > FLICK_WINDOW_MS) pts.shift();
      return self;
    },
    velocity() {
      if (pts.length < 2) return 0;
      const mt = pts.reduce((s, p) => s + p.t, 0) / pts.length,
        mp = pts.reduce((s, p) => s + p.pos, 0) / pts.length;
      const den = pts.reduce((s, p) => s + (p.t - mt) ** 2, 0);
      return den ? pts.reduce((s, p) => s + (p.t - mt) * (p.pos - mp), 0) / den : 0;
    },
    project: (pos) => pos + self.velocity() * FLICK_MS,
  };
  return self;
}

/** Selector for data-row=`row`, escaped (a plan row's holds a chip as JSON: quotes). */
export const rowKey = (row) =>
  `[data-row="${globalThis.CSS?.escape ? CSS.escape(row) : String(row).replace(/["\\]/g, '\\$&')}"]`;
/** The key a focused element's replacement is found by after a redraw: its row's data-row, else its move's data-gw /
 *  data-out / data-in (a transfer or suggestion row, its + and × too), else its focus home (data-focus-home); null when
 *  none. */
export function focusKey(el) {
  const row = el?.closest?.('[data-row]');
  if (row) return rowKey(row.dataset.row);
  const mv = el?.closest?.('[data-gw][data-out][data-in]');
  if (mv) return `[data-gw="${mv.dataset.gw}"][data-out="${mv.dataset.out}"][data-in="${mv.dataset.in}"]`;
  return el?.closest?.('[data-focus-home]') ? '[data-focus-home]' : null;
}
const FOCUSABLE = 'button:not(:disabled), a[href], input, select, textarea, [tabindex]';
/** Focus what `key` names in root (itself or its first control), else `fallback`, without scrolling; a match with no
 *  box (display none) doesn't count. */
export function refocus(root, key, fallback = null) {
  const at = key ? root?.querySelector(key) : null;
  const t = at && (at.matches(FOCUSABLE) ? at : at.querySelector(FOCUSABLE));
  ((t?.getClientRects().length ? t : null) || fallback)?.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- roving focus

const ROVING = new WeakMap();
/**
 * roving(group, {items, attr, pick}) → group: keyboard pattern of a radio group or tab list: one Tab stop (the checked
 * enabled option, else the first); Arrows/Home/End move focus over the enabled options, wrapping, each picking its
 * target via pick(button), the path a tap takes. items(): options as drawn (radios by default); attr says checked.
 * Call again to repaint.
 */
export function roving(
  group,
  {
    items = () => [...group.querySelectorAll(':scope > [role="radio"]')],
    attr = 'aria-checked',
    pick,
  } = /** @type {{items?: () => HTMLElement[], attr?: string, pick?: (button: HTMLElement) => void}} */ ({}),
) {
  let r = ROVING.get(group);
  if (!r) {
    r = {
      paint() {
        const all = items();
        const on = all.filter((b) => !b.matches(':disabled'));
        const cur = on.find((b) => b.getAttribute(attr) === 'true') ?? on[0];
        for (const b of all) b.tabIndex = b === cur ? 0 : -1;
      },
    };
    group.addEventListener('keydown', (e) => {
      const enabled = items().filter((b) => !b.matches(':disabled'));
      const active = document.activeElement;
      const i = active instanceof HTMLElement ? enabled.indexOf(active) : -1;
      if (i < 0) return;
      const next = {
        ArrowRight: i + 1,
        ArrowDown: i + 1,
        ArrowLeft: i - 1,
        ArrowUp: i - 1,
        Home: 0,
        End: enabled.length - 1,
      }[e.key];
      if (next == null) return;
      e.preventDefault();
      const b = enabled[(next + enabled.length) % enabled.length];
      b.focus();
      pick?.(b);
      if (!b.isConnected) {
        r.paint();
        items()
          .find((x) => x.tabIndex === 0)
          ?.focus({ preventScroll: true });
      }
    });
    ROVING.set(group, r);
  }
  r.paint();
  return group;
}
