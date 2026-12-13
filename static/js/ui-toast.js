import { fill, h, icon } from './ui-elements.js';

// ---------------------------------------------------------------- toast

/** Toasts' live region (#toasts, aria-live polite), made once at shell start (Forkcast's boot) so the first toast is
 *  announced. */
/** An edit's toast said to VoiceOver alone (toast opts.quiet): the week card is up and says it, and no sheet covers it;
 *  a warning is always shown (owner, 2026-11-05, "remove the black undo tab from top"; 2026-11-10, "find all other
 *  toasts which appear and fix them"). */
export const cardSaysIt = (kind = 'info') => {
  const doc = globalThis.document;
  return kind !== 'warn' && !!doc?.querySelector('.ah-ticket') && !doc.querySelector('.m-sheet');
};
export function toastRegion() {
  let r = document.getElementById('toasts');
  if (!r) {
    r = h('div#toasts', { 'aria-live': 'polite', 'aria-atomic': 'false' });
    document.body.append(r);
  }
  return r;
}

/** setToastsOff(): no toast is shown from then on, each call's dismiss a no-op (the phone: owner, 2026-11-12, "remove
 *  all pop up plates from above"). */
let toastsOff = false;
export const setToastsOff = () => {
  toastsOff = true;
};

/** Where rect r overlaps rect o grown by pad: that rect, or null. */
export function overlapOf(r, o, pad = 0) {
  const left = Math.max(r.left, o.left - pad),
    right = Math.min(r.right, o.right + pad);
  const top = Math.max(r.top, o.top - pad),
    bottom = Math.min(r.bottom, o.bottom + pad);
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

/** A toast with an action (Undo) never leaves by itself: once its time is up (from 'toast-armed', when the action first
 *  takes a tap) it goes on your next touch elsewhere; a newer toast with an action replaces it. Without an action it
 *  times out. One tagged 'pending' stays until what follows replaces it in place. */
const STAYING = new Set();
const END_MS = 400;
if (typeof addEventListener === 'function') {
  // a touch elsewhere after its time marks it; it goes END_MS after the finger lifts (click landed)
  addEventListener(
    'pointerdown',
    (e) => {
      const now = performance.now();
      for (const s of STAYING)
        if (s.until < now && !s.el.contains(e.target) && s.el.dataset.tag !== 'pending') s.ending = true;
    },
    { capture: true },
  );
  for (const k of ['pointerup', 'pointercancel']) {
    addEventListener(
      k,
      () => {
        const go = [...STAYING].filter((s) => s.ending);
        if (go.length)
          setTimeout(() => {
            for (const s of go) s.dismiss();
          }, END_MS);
      },
      { capture: true },
    );
  }
}

/** toast(msg, kind: 'ok'|'info'|'warn'|'error', opts) → dismiss(), whose .update(msg) changes the words alone. opts:
 *  {timeout, action:{label, onClick, keep}, actions:[…], tag, replaces, onDismiss, take}.
 *  keep: stay up after that action; an onClick returning a promise (a sheet it opened) holds the toast until it
 *  settles.
 *  tag: data-tag (Forkcast: 'pending' while the full plan checks an edit).
 *  replaces: a tag; a toast up with it becomes this one in place (place and armed Undo kept), its dismiss returned;
 *  none up, a new toast.
 *  onDismiss: called once when it leaves any way but its own buttons. take: a take's receipt (addPlan), the clauses
 *  that may clip ([] none). */
/** A toast's words → [head, num, rest]. num: the last " · +4.7 pts" with its weak word (" (narrow)"), kept whole; head:
 *  the words before it, which may clip (m.css: three lines at most); rest: the words after it. A choice's " · +2.6 vs
 *  rolling" (COPY.planGain; owner, 2026-10-26: no "· total" beside it) and a "· total +4.0" after it count as one, so
 *  neither clips. No number: [m, '', '']. */
export const toastParts = (m) => {
  const cut = [
    ...m.matchAll(
      / · (?:[+−-]?\d[\d.,]* pts\b(?: \([a-z ]+\))?|[+−-]?\d[\d,]*(?:\.\d+)? vs (?:rolling|your plan)(?: · total [+−-]?\d[\d,]*(?:\.\d+)?)?|total [+−-]?\d[\d,]*(?:\.\d+)?)/g,
    ),
  ].at(-1);
  return cut ? [m.slice(0, cut.index), cut[0], m.slice(cut.index + cut[0].length)] : [m, '', ''];
};
/** A toast's head → [lead, also]: the lead runs to its first " · " (a take's moves: what clips); also is the rest ("·
 *  Free Hit in GW8 taken off"), kept whole. None: ''. */
export const toastLead = (head) => {
  const i = head.indexOf(' · ');
  return i < 0 ? [head, ''] : [head.slice(0, i), head.slice(i)];
};
/** …as drawn: the number opens the tail, the rest after it in the same span (one clip keeps the number); two numbers
 *  stay whole, a line break only between them (m.css); the tail on its own line, flush with the line above (--toast-sp
 *  keeps its " · " space); the lead (.toast-lead) clips before .toast-also. */
const toastWords = (m, clips = null) => {
  if (typeof m !== 'string') return m;
  const [head, num, rest] = toastParts(m);
  const [lead, also] = toastLead(head);
  // the lead's last buy apart from what precedes it (a take's "GW9 Calvert-Lewin" | " → Evanilson"): on a take's
  // one-line head (.split) the sale clips before the buy (m.css), so the incoming player stays named; clauses after the
  // lead are spans, those of `clips` (ahead.addPlan) clipping next, the rest whole (a clipped "removed" flips the
  // meaning)
  const to = lead.lastIndexOf(' → ');
  const words = h(
    'span.toast-head',
    null,
    h(
      'span.toast-lead',
      { class: { moves: to > 0 } },
      to > 0 ? [h('span.toast-from', null, lead.slice(0, to)), h('span.toast-to', null, lead.slice(to))] : lead,
    ),
    also
      ? h(
          'span.toast-also',
          null,
          also.split(/(?= · )/).map((c) => h('span', { class: { 'toast-may': !!clips?.includes(c.slice(3)) } }, c)),
        )
      : null,
  );
  if (!num) return words;
  // its " · " a span of its own (.toast-sep), not drawn where the number opens a row of its own (.split; owner,
  // 2026-10-26)
  const nums = num
    .split(/(?= · total )/)
    .flatMap((x, j) =>
      j ? [' ', h('span', null, x.slice(1))] : [h('span', null, h('span.toast-sep', null, x.slice(0, 3)), x.slice(3))],
    );
  return [words, h('span.toast-tail', null, h('span.toast-num', null, nums), rest)];
};
/** Whether this browser can lay a take's toast out in two rows (m.css .toast.split: subgrid, iOS 16+); without it the
 *  toast wraps as usual. */
const SPLITS = !!globalThis.CSS?.supports?.('grid-template-columns', 'subgrid');

/** @typedef {{label: string, onClick?: () => unknown, keep?: boolean}} ToastAction */
/** @typedef {{
 *   action?: ToastAction, actions?: ToastAction[], timeout?: number, tag?: string,
 *   replaces?: string, quiet?: boolean, onDismiss?: () => void, take?: string[]
 * }} ToastOptions */
/** @type {WeakMap<HTMLElement, (msg: string | Node, kind: string, opts: ToastOptions) => (() => void)>} */
const toastUpdates = new WeakMap();

/** @param {string | Node} msg @param {string} [kind] @param {ToastOptions} [opts] */
export function toast(msg, kind = 'info', opts = {}) {
  if (toastsOff) return () => {};
  const region = toastRegion();
  const up = opts.replaces
    ? [...region.children].find(
        /** @returns {t is HTMLElement} */ (t) =>
          t instanceof HTMLElement && t.dataset.tag === opts.replaces && !t.classList.contains('leaving'),
      )
    : null;
  const update = up && toastUpdates.get(up);
  if (update) return update(msg, kind, opts);
  let ic = null,
    kd = null,
    btns = [],
    ms = 0,
    timer = 0,
    ondis = null,
    take = null;
  const dismiss = () => {
    if (!el.isConnected || el.classList.contains('leaving')) return;
    STAYING.delete(stay);
    el.classList.add('leaving');
    ro?.disconnect();
    setTimeout(() => el.remove(), 160);
    const f = ondis;
    ondis = null;
    f?.();
  };
  const text = h('span.toast-msg');
  const x = h(
    'button.icon-btn',
    { type: 'button', 'aria-label': 'Dismiss', onClick: () => dismiss() },
    icon('close', { size: 14 }),
  );
  // (opts.quiet: said to VoiceOver alone, m.css)
  const el = h('div.toast', { class: { quiet: !!opts.quiet } }, text, x);
  // held: `keep` actions whose sheet is still up; its time runs once none is
  const stay = { el, until: 0, dismiss, held: 0 };
  const restart = () => {
    stay.until = stay.held ? Infinity : performance.now() + ms;
  };
  const hold = (r) => {
    if (typeof r?.then !== 'function') return;
    stay.held++;
    restart();
    const back = () => {
      stay.held--;
      restart();
    };
    r.then(back, back);
  };
  el.addEventListener('toast-armed', restart, { once: true });
  // buttons on a line under the words (m.css .toast.under) when one can't sit beside the widest number; past three
  // lines the head clips (.toast-msg.long), never the number; the lead clips before .toast-also
  // A take's toast (opts.take) past one line with buttons beside it is two rows (m.css .toast.split): the head on one
  // line (sales clip first with "…", then `take`'s clauses go, the last first, the buy last), the number beside the buttons on the
  // second, its " · " not drawn (owner, 2026-10-26); no number: buttons alone. If head or number can't fit: the
  // every-toast way, below
  const fit = () =>
    globalThis.requestAnimationFrame?.(() => {
      if (!text.isConnected) return;
      text.classList.remove('long', 'tailrow');
      el.classList.remove('under', 'split');
      for (const c of text.querySelectorAll('.toast-may.off')) c.classList.remove('off');
      const lh = parseFloat(getComputedStyle(text).lineHeight) || 17;
      const lines = (e) => (e ? Math.round(e.getBoundingClientRect().height / lh) : 0);
      const tail = text.querySelector('.toast-tail');
      if (take && SPLITS && btns.length && text.getBoundingClientRect().height > lh + 1) {
        el.classList.add('split');
        const whole = (e) => !e || e.scrollWidth <= e.clientWidth + 1;
        const head = text.querySelector('.toast-head');
        // (a clause that may clip goes whole, the last first, while one is cut or the buy is: "GW10 Ajayi → Mykolenko (−4) ·
        // locked", never "GW1… → Mykolenko (−… … · 2 tr… · Vu…"; its words stay in the toast, read out; QA manyft, 2026-11-04)
        const may = [...text.querySelectorAll('.toast-may')],
          buy = text.querySelector('.toast-to');
        while (may.length && (!whole(buy) || may.some((c) => !whole(c)))) may.pop().classList.add('off');
        if (
          whole(tail) &&
          lines(tail) <= 1 &&
          whole(head) &&
          whole(text.querySelector('.toast-to')) &&
          [...text.querySelectorAll('.toast-also > span:not(.toast-may)')].every(whole)
        )
          return;
        el.classList.remove('split');
      }
      const under = btns.some((b) => {
        const r = b.el.getBoundingClientRect();
        return r.height && r.top + r.height / 2 > text.getBoundingClientRect().bottom;
      });
      el.classList.toggle('under', under);
      const box = text.getBoundingClientRect();
      const most = under ? 2 : 3;
      const long = box.height > most * lh + 1;
      if (long) {
        const t = lines(text.querySelector('.toast-head'))
          ? Math.min(lines(text.querySelector('.toast-tail')), 2)
          : most;
        text.style.setProperty('--tail-lines', t);
        text.classList.add('long');
        text.style.setProperty('--lead-lines', Math.max(1, most - t - lines(text.querySelector('.toast-also'))));
      }
      text.classList.toggle('long', long);
      // its number on a line of its own, its " · " not drawn (m.css .tailrow; owner, 2026-10-26)
      const tl = text.querySelector('.toast-tail'),
        hd = text.querySelector('.toast-head');
      text.classList.toggle(
        'tailrow',
        !!tl && !!hd && tl.getBoundingClientRect().top >= hd.getBoundingClientRect().bottom - 0.5,
      );
    });
  // …and laid out again when its width changes (the region is wider docked under a sheet). fit never moves a toast: it
  // is its region's width whatever its classes
  let fitW = 0;
  const ro = globalThis.ResizeObserver
    ? new ResizeObserver(([e]) => {
        const w = e.contentRect.width;
        if (Math.abs(w - fitW) > 0.5) {
          fitW = w;
          fit();
        }
      })
    : null;
  ro?.observe(el);
  dismiss.update = (m) => {
    if (el.isConnected && !el.classList.contains('leaving')) {
      fill(text, toastWords(m, take));
      fit();
    }
  };
  /** @param {string | Node} m @param {string} k @param {ToastOptions} [options] */
  const retoast = (m, k, { timeout = 4500, action, actions, tag = null, onDismiss = null, take: tk = null } = {}) => {
    take = tk;
    const left = ondis; // the toast it replaces has left
    ondis = null;
    left?.();
    if (kd !== k) {
      if (kd) el.classList.remove(kd);
      kd = k;
      el.classList.add(kd);
      el.setAttribute('role', k === 'error' ? 'alert' : 'status');
      const i = icon(k === 'ok' ? 'check' : k === 'error' || k === 'warn' ? 'warn' : 'info');
      if (ic) ic.replaceWith(i);
      else el.prepend(i);
      ic = i;
    }
    fill(text, toastWords(m, take));
    fit();
    const list = actions ?? (action ? [action] : []);
    const had = new Map(btns.map((b) => [b.label, b]));
    btns = list.map((a) => {
      const b = had.get(a.label) ?? { label: a.label };
      had.delete(a.label);
      b.act = a;
      // `keep`: stays up after it, held while what it opened is up (a take's Why)
      b.el ??= h(
        'button.btn.sm.ghost',
        {
          type: 'button',
          onClick: () => {
            if (b.act.keep) {
              hold(b.act.onClick?.());
              return;
            }
            ondis = null;
            b.act.onClick?.();
            dismiss();
          },
        },
        a.label,
      );
      return b;
    });
    for (const b of had.values()) b.el.remove();
    // in order before ×; a kept one moves only if out of place (a finger may be on it)
    let next = x;
    for (const b of [...btns].reverse()) {
      if (b.el.nextSibling !== next) next.before(b.el);
      next = b.el;
    }
    if (tag) el.dataset.tag = tag;
    else delete el.dataset.tag;
    ondis = onDismiss;
    ms = k === 'error' ? Math.max(timeout, 8000) : timeout;
    clearTimeout(timer);
    if (list.length) {
      for (const s of [...STAYING]) if (s !== stay && s.el.dataset.tag !== 'pending') s.dismiss();
      STAYING.add(stay);
      restart(); // from now if already up ('toast-armed' restarts it for a new one); none while held
    } else {
      STAYING.delete(stay);
      if (timeout) timer = window.setTimeout(dismiss, ms);
    }
    return dismiss;
  };
  toastUpdates.set(el, retoast);
  retoast(msg, kind, opts);
  region.append(el);
  return dismiss;
}
