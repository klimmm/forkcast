// Shared DOM builders, icons, and display formatting. Untrusted text goes in as text nodes: only h()'s
// `html` attr writes markup.

const SVG_NS = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'selected', 'indeterminate', 'muted']);
let uidSeq = 0;
export const uid = (prefix = 'u') => `${prefix}-${++uidSeq}`;

// ---------------------------------------------------------------- element builders

function setClass(el, v) {
  if (!v) return;
  const names = Array.isArray(v)
    ? v.flat(Infinity)
    : typeof v === 'object'
      ? Object.keys(v).filter((k) => v[k])
      : String(v).split(/\s+/);
  for (const n of names) if (n) el.classList.add(n);
}

function applyAttrs(el, attrs) {
  if (!attrs) return;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class' || k === 'className') setClass(el, v);
    else if (k === 'style') {
      if (v == null) continue;
      if (typeof v === 'string') el.style.cssText += `;${v}`;
      else
        for (const [p, val] of Object.entries(v)) {
          if (val == null || val === false) continue;
          if (p.startsWith('--') || p.includes('-')) el.style.setProperty(p, String(val));
          else el.style[p] = val;
        }
    } else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v ?? '';
    else if (k === 'ref') v?.(el);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPS.has(k)) el[k] = v;
    else if (v === true) el.setAttribute(k === 'htmlFor' ? 'for' : k, '');
    else if (v !== false && v != null) el.setAttribute(k === 'htmlFor' ? 'for' : k, String(v));
  }
}

/** Strings/numbers → text, arrays flatten, null/false/true skipped. */
export function append(el, ...children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Like append() but replaces children (native replaceChildren prints "null", won't flatten). */
export const fill = (el, ...kids) => {
  el.replaceChildren();
  return append(el, kids);
};

function parseTag(tag) {
  const [name, ...rest] = tag.split(/(?=[.#])/);
  const cls = [];
  let id = null;
  for (const r of rest) {
    if (r[0] === '.') cls.push(r.slice(1));
    else id = r.slice(1);
  }
  return { name: name || 'div', cls, id };
}

/** h('button.btn.primary#go', {onClick, type:'button'}, 'Solve') */
export function h(tag, attrs, ...children) {
  const { name, cls, id } = parseTag(tag);
  const el = document.createElement(name);
  if (cls.length) el.classList.add(...cls);
  if (id) el.id = id;
  applyAttrs(el, attrs);
  return append(el, children);
}

/** A setting label with a keyboard-accessible disclosure for its explanation. */
export function settingLabel(tag, id, title, note, control = null) {
  const noteId = uid('setting-note');
  const description = h('p.setting-note', { id: noteId, popover: 'auto' }, note);
  const button = h(
    'button.setting-info',
    {
      type: 'button',
      'aria-label': `About ${title}`,
      popovertarget: noteId,
    },
    icon('info'),
  );
  return h(
    'div.setting-label',
    null,
    h('div.setting-title', null, h(tag, { id }, title), button, control),
    description,
  );
}

/** SVG element; attributes are always set as attributes. */
export function svg(tag, attrs, ...children) {
  const { name, cls, id } = parseTag(tag);
  const el = document.createElementNS(SVG_NS, name);
  if (cls.length) el.setAttribute('class', cls.join(' '));
  if (id) el.id = id;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class')
      el.setAttribute(
        'class',
        [el.getAttribute('class'), Array.isArray(v) ? v.join(' ') : v].filter(Boolean).join(' '),
      );
    else if (k === 'style' && typeof v === 'object')
      for (const [p, val] of Object.entries(v)) el.style.setProperty(p, String(val));
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** A forecast number as every screen draws it (owner, 2026-10-22): the forecast's blue plus a text-only "xP" marker
 *  (.xp-u, never spoken; `mark` false where a heading carries it). `text` goes alone in an element `tag` (m.css .xp). →
 *  [number, marker] */
export const xpNum = (text, tag = 'span', attrs = null, mark = true) => [
  h(`${tag}.xp`, attrs, text),
  mark ? xpMark() : null,
];
/** Signed forecast difference as xpNum draws it, "+2.3 xP": blue, never green or red (owner, 2026-10-22); `pre`
 *  precedes the sign ("≈" while it checks). One class everywhere, .xp-g (owner, 2026-10-28). */
export const xpGain = (d, tag = 'span', attrs = null, mark = true, pre = '', digits = 2) =>
  xpNum(`${pre}${fmt.signed(d, digits)}`, `${tag}.xp-g`, attrs, mark);
/** Whether `d` reads as a gain as shown: "+0.1" (a 0.05) does, "0.0" and "−0.1" don't (ahead.js swapPlate .loss; owner,
 *  2026-10-26). */
export const shownGain = (d) => fmt.signed(d).startsWith('+');
/** Text-only "xP" marker (m.css .xp-u): a span, never a <small> (a row's unit: m-ahead.css .ah-lrow .rt small, .ah-bg
 *  small). */
export const xpMark = () => h('span.xp-u', { 'aria-hidden': 'true' }, 'xP');

/**
 * Run fn every `ms` while `el` is in the document; stops (calling onEnd) once it's removed or unattached for ~10s.
 * stop() skips onEnd.
 */
export function whileConnected(el, fn, ms = 1000, onEnd) {
  let seen = false;
  let idle = 0;
  const t = setInterval(() => {
    if (el.isConnected) {
      seen = true;
      fn();
      return;
    }
    if (seen || ++idle * ms > 10000) {
      clearInterval(t);
      onEnd?.();
    }
  }, ms);
  return () => clearInterval(t);
}

// ---------------------------------------------------------------- icons

export const ICONS = {
  dashboard: 'M4 4h7v7H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 13h7v7H4z',
  planner: 'M7 4 3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8',
  players: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c.5-3.6 3.8-5.6 8-5.6s7.5 2 8 5.6',
  compare: 'M5 20V11M10 20V5M15 20v-6M20 20V9',
  fixtures: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2',
  runs: 'M4 5h16v14H4zM8 10l3 2-3 2M13 15h3',
  backtests: 'M3 12a9 9 0 1 0 2.6-6.4M3 4v5h5M12 8v4l3 2',
  preview: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  data: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  docs: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  close: 'M6 6l12 12M18 6 6 18',
  reset: 'M4 4v6h6M5.1 15a8 8 0 1 0 1.8-8.4L4 10',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7',
  chevron: 'M9 6l6 6-6 6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  settings:
    'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5',
  warn: 'M12 3.5 2.5 20h19zM12 10v4.5M12 17v.5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  stop: 'M7 7h10v10H7z',
  play: 'M7 5l12 7-12 7z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  swap: 'M7 4 3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8',
};

/** icon('lock') or icon('M4 4h16…') → decorative inline SVG; emoji/text → <span>. */
export function icon(name, { size = 18, label } = /** @type {{size?: number, label?: string}} */ ({})) {
  if (!name) return null;
  const d = ICONS[name] || (/^[Mm][\d\s.,-]/.test(name) ? name : null);
  if (!d) return h('span.icon-txt', { 'aria-hidden': label ? null : 'true' }, name);
  const el = svg(
    'svg',
    {
      class: 'icon',
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.8,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': label ? null : 'true',
      role: label ? 'img' : null,
      'aria-label': label || null,
    },
    svg('path', { d }),
  );
  return el;
}

// ---------------------------------------------------------------- formatting

export const DASH = '—';
const MINUS = '−';
export const toNum = (v) => (v == null || v === '' || typeof v === 'boolean' ? NaN : Number(v));
/** Finite number or numeric string (not null, '', booleans, NaN). */
export const fin = (v) => Number.isFinite(toNum(v));
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Epoch s, epoch ms, ISO string or Date → ms (NaN when unknown). */
export function toMs(t) {
  if (t == null || t === '') return NaN;
  if (t instanceof Date) return t.getTime();
  if (typeof t === 'number') return t > 1e12 ? t : t * 1000;
  const n = Number(t);
  return Number.isFinite(n) ? toMs(n) : Date.parse(t);
}

const dateFmt = () =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export const fmt = {
  dash: DASH,
  num(x, d = 1) {
    return fin(x) ? toNum(x).toFixed(d).replace('-', MINUS) : DASH;
  },
  /** £m float → "£9.5m" */
  money(m, d = 1) {
    if (!fin(m)) return DASH;
    const v = toNum(m);
    return `${v < 0 ? MINUS : ''}£${Math.abs(v).toFixed(d)}m`;
  },
  pts(x, d = 2) {
    return fmt.num(x, d);
  },
  /** percent units in (13.7 → "13.7%") */
  pct(x, d = 1) {
    return fin(x) ? `${fmt.num(x, d)}%` : DASH;
  },
  gw(n) {
    return n == null || n === '' ? DASH : `GW${n}`;
  },
  signed(x, d = 1) {
    if (!fin(x)) return DASH;
    const v = toNum(x);
    // a tie goes away from zero despite float noise: 1.5499…9 and 1.5500…04, one change summed two ways, both read
    // "+1.6"
    const s = (Math.round(Math.abs(v) * 10 ** d + 1e-6) / 10 ** d).toFixed(d);
    return Number(s) === 0 ? s : `${v > 0 ? '+' : MINUS}${s}`;
  },
  int(n) {
    return fin(n) ? Math.round(toNum(n)).toLocaleString('en-GB').replace('-', MINUS) : DASH;
  },
  /** 1 → "1st", 12 → "12th", 23 → "23rd" (player card ranks) */
  ordinal(r) {
    return `${r}${r % 100 >= 11 && r % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[r % 10] ?? 'th')}`;
  },
  /** 795123 → "795K", 8200 → "8K", 1234567 → "1.2M"; d: the M's decimals if given (rank "2.18M" at 2), else one below
   *  10M, none above. One whole capital K, never "8.2k". */
  compact(n, d = null) {
    if (!fin(n)) return DASH;
    const v = toNum(n),
      a = Math.abs(v),
      sign = v < 0 ? MINUS : '';
    if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(d ?? (a >= 1e7 ? 0 : 1))}M`;
    if (a >= 1e3) return `${sign}${Math.round(a / 1e3)}K`;
    return `${sign}${Math.round(a)}`;
  },
  /** seconds → "45s", "3m 05s", "1h 02m" */
  dur(sec) {
    if (!fin(sec)) return DASH;
    const s = Math.max(0, Math.round(toNum(sec)));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
    return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
  },
  /** any time → "Sat 10 Oct, 13:00" in the viewer's timezone */
  date(t) {
    const ms = toMs(t);
    return Number.isFinite(ms) ? dateFmt().format(ms) : DASH;
  },
  ago(t) {
    const ms = toMs(t);
    if (!Number.isFinite(ms)) return DASH;
    const s = (Date.now() - ms) / 1000;
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400 * 2) return `${Math.round(s / 3600)}h ago`;
    return `${Math.round(s / 86400)}d ago`;
  },
  pos(p) {
    return posName(p) || DASH;
  },
};

export const POS = ['GK', 'DEF', 'MID', 'FWD'];
/** 1-4 or 'GK'/'GKP'/'DEF'/'MID'/'FWD' → 'GK'|'DEF'|'MID'|'FWD' (null if unknown). */
export function posName(p) {
  if (p == null) return null;
  if (fin(p)) return POS[toNum(p) - 1] || null;
  const s = String(p).toUpperCase();
  return s === 'GKP' ? 'GK' : POS.includes(s) ? s : null;
}
/** A position's code on screen, FPL's: GKP, DEF, MID, FWD; posName stays the internal key. null when unknown. */
export const posCode = (p) => {
  const k = posName(p);
  return k === 'GK' ? 'GKP' : k;
};

/** A player's xP for display: `xp_value`, else numeric `pred`, else xp[i] / xp. */
export function xpOf(p, i = 0) {
  if (!p) return null;
  if (fin(p.xp_value)) return toNum(p.xp_value);
  if (fin(p.pred)) return toNum(p.pred);
  if (Array.isArray(p.xp)) return fin(p.xp[i]) ? toNum(p.xp[i]) : null;
  return fin(p.xp) ? toNum(p.xp) : null;
}

// FPL status: letters from /api/players, solver ints (player_data.py STATUS_SHORT), labels like "d75".
const STATUS_INT = { 1: 'a', 2: 'd', 3: 'i', 4: 'n', 5: 's', 0: 'u' };
const STATUS_LABEL = {
  a: 'Available',
  d: 'Doubtful',
  i: 'Injured',
  s: 'Suspended',
  u: 'Unavailable',
  n: 'Not available',
};
/** → {code, label, tone: 'ok'|'warn'|'bad', chance} */
export function statusInfo(status, chance) {
  let code = 'a';
  let pct = fin(chance) ? toNum(chance) : null;
  if (fin(status)) code = STATUS_INT[Math.trunc(toNum(status))] || 'a';
  else if (typeof status === 'string' && status) {
    code = status[0].toLowerCase();
    const n = parseInt(status.slice(1), 10);
    if (Number.isFinite(n)) pct = n;
  }
  const partial = pct != null && pct > 0 && pct < 100;
  const tone = code === 'a' ? (partial ? 'warn' : 'ok') : code === 'd' ? 'warn' : 'bad';
  const label = (STATUS_LABEL[code] || 'Unknown') + (partial ? ` · ${pct}%` : '');
  return { code, label, tone, chance: pct };
}

/** Availability dot; none for fit players unless `always`. */
export function statusDot(
  status,
  { chance, news, always = false } = /** @type {{chance?: number, news?: string, always?: boolean}} */ ({}),
) {
  const s = statusInfo(status, chance);
  if (s.tone === 'ok' && !always) return null;
  const title = news ? `${s.label}: ${news}` : s.label;
  return h('span.sdot', { class: s.tone, title, role: 'img', 'aria-label': title });
}

// ---------------------------------------------------------------- chips

const CHIPS = {
  wc: 'Wildcard',
  wildcard: 'Wildcard',
  fh: 'Free Hit',
  freehit: 'Free Hit',
  bb: 'Bench Boost',
  bboost: 'Bench Boost',
  tc: 'Triple Captain',
  '3xc': 'Triple Captain',
};
export const chipName = (c) => (c ? CHIPS[String(c).toLowerCase()] || String(c).toUpperCase() : null);

// ---------------------------------------------------------------- search text

// NFD strips combining marks; FOLD covers letters NFD keeps whole (ø, ß, ł…).
const FOLD = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
export const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[øæœßłđðþı]/g, (c) => FOLD[c]);
