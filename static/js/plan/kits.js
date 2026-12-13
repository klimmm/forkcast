// Club kits: a flat inline-SVG shirt per club, or (opt-in) FPL's official image.
//   shirt({club, gk, size, title, turf, tall}) → <svg> | <img>      clubColor(club) → '#rrggbb' for small accents
//   FPL_FRAME: the official image's frame (220 × 290) and its shirt's bounds
//   setKitSource(s) 'drawn' | 'official'      kitSourceRow() → the "Shirts: Drawn | Official" control
// Keyed by /api/players `teams` short codes; unknown → grey. Official images load from FPL in the viewer's browser only
// while chosen, never copied or stored (Premier League terms: private use only).

import { h, svg, uid, roving, settingLabel } from '../ui.js';
import { NEUTRAL, clubKey, kitOf } from './kit-catalog.js';

export { KITS } from './kit-catalog.js';

/** Grey for a green-family goalkeeper shirt on the turf (shirt({turf})). */
const TURF_GK = '#d4d9de';

// ---------------------------------------------------------------- colour helpers

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** Mix toward black (amt < 0) or white (> 0); amt in -1..1. */
const shade = (h, amt) => hex(rgb(h).map((v) => (amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
const luma = (h) => {
  const [r, g, b] = rgb(h);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};
/** Saturated hue 60–190°: vanishes on a green pitch. */
function greenish(h) {
  const [r, g, b] = rgb(h).map((v) => v / 255);
  const mx = Math.max(r, g, b),
    d = mx - Math.min(r, g, b);
  if (d < 0.25) return false;
  const hue = mx === g ? 60 * ((b - r) / d + 2) : mx === r ? 60 * (((g - b) / d) % 6) : 60 * ((r - g) / d + 4);
  return hue >= 60 && hue <= 190;
}

/** Accent colour: x, else (white kit) its first band or collar colour. */
export function clubColor(club) {
  const k = kitOf(club);
  if (!k) return NEUTRAL.b;
  return k.x || (luma(k.b) > 0.85 ? k.v?.[0]?.[0] || k.c : k.b);
}

// ---------------------------------------------------------------- geometry (viewBox 0 0 64 64)

const TORSO = 'M23 6.5 13.5 10 17 24 17.5 57Q32 59.6 46.5 57L47 24 50.5 10 41 6.5C38 12 26 12 23 6.5Z';
const SLEEVE = 'M13.5 10C9.5 12 6.2 16 3.5 21.5L11.2 28.6 17 24Z';
const NECK_BACK = 'M23 6.5Q32 4.6 41 6.5C38 12 26 12 23 6.5Z';
const CUFF = 'M3.5 21.5 11.2 28.6';
/** Left-side geometry (mirrored on the right): the sleeve's middle and length angle. */
const SLEEVE_AXIS = [11.3, 21, 44.5];
/** Shoulder seam, neck to the cuff's top; shoulder stripes run along it. */
const SEAM = 'M23.5 6.9 13.8 10.5C9.9 12.5 6.6 16.3 4 21.6';
const SEAM_IN = [0.5, 0.86];
/** Raglan panel on the torso: the left shoulder, neck to armpit. */
const RAGLAN = 'M23 6.5 13.5 10 17 24C18.6 17.5 21.8 12.6 26.4 10.4Z';
/** `ar` piping: just inside the torso outline, shoulder edge toward armpit. */
const ARMHOLE = 'M14.4 9.66C15.5 14 16.5 18.5 17.9 24';
/** `sl`: from under the arm, bowing in, out to the torso's edge. */
const SIDE_LINE = 'M17.1 28.5C19.7 36 19.9 47.5 17.9 58';
/** Cuff trim's distance up the sleeve from the cuff's edge. */
const CUFF_TRIM = [1.9, -1.9];
/**
 * Short or long (`ls`) sleeves. A long arm hangs from the shoulder to a cuff at the hips, slanted out, within the
 * short sleeve's extent (x ≥ 3.5).
 */
const ARMS = {
  short: { sleeve: SLEEVE, cuff: CUFF, axis: SLEEVE_AXIS, seam: SEAM, trim: CUFF_TRIM },
  long: {
    sleeve: 'M13.5 10C9.6 11.8 7.2 15.5 6.2 21L4 49.2 11.2 50.6 12.9 35C13.6 30 15 26.5 17 24Z',
    cuff: 'M4 49.2 11.2 50.6',
    axis: [8.6, 33, 6],
    seam: 'M23.5 6.9 13.8 10.5C10.1 12.2 7.8 15.4 6.7 20.2',
    trim: [0.5, -2.65],
  },
};
/**
 * Polo collar, left half (mirrored): the wing folds from the back of the neck to beside the placket; `edge` its outer
 * edge.
 */
const POLO = {
  wing: 'M22.4 6C22.9 9.9 25.6 13.6 29.9 15.9L31.9 11.7C28.2 11.2 25.5 9.5 24 6.7Z',
  edge: 'M22.4 6C22.9 9.9 25.6 13.6 29.9 15.9',
  stand: 'M23.2 6.3Q32 4.2 40.8 6.3',
  placket: 'M30.4 10.8H33.6V20.6H30.4Z',
  buttons: [
    [32, 17.1],
    [32, 19.4],
  ],
};
/** Collar band line and, for a V, the notch showing the back of the neck. */
const COLLARS = {
  crew: { d: 'M23 6.5C26 12 38 12 41 6.5' },
  v: { d: 'M23 6.5 32 15.2 41 6.5', notch: true },
  polo: { d: 'M23 6.5C26 12 38 12 41 6.5', polo: true },
  wrap: { d: 'M23 6.5C25 11 29.5 13.6 35 14.6M41 6.5C39 11 34.5 13.6 29 14.6' },
};
const MIRROR = 'matrix(-1 0 0 1 64 0)';
/** Left side's elements plus their mirror on the right. */
const sides = (make) => [svg('g', null, make()), svg('g', { transform: MIRROR }, make())];
/** A left path plus its mirror. */
const pair = (d, attrs) => sides(() => svg('path', { d, ...attrs }));
/** Left path + mirror as bare paths: a <clipPath> ignores <g> children. */
const clipPair = (d) => [svg('path', { d }), svg('path', { d, transform: MIRROR })];
const at = (dx, dy) => `translate(${dx} ${dy})`;

/** Bands (see v) about (cx, cy), covering the 64-unit box at any angle. */
function bands(list = [], cx = 32, cy = 32, turn = 0) {
  return list.map(([fill, period, w, off = 0, angle = 0]) => {
    const xs = [];
    if (period) for (let x = off - Math.ceil((64 + off) / period) * period; x <= 64; x += period) xs.push(x);
    else xs.push(off);
    return svg(
      'g',
      { transform: `rotate(${angle + turn} ${cx} ${cy})` },
      xs.map((x) => svg('rect', { fill, x: cx + x - w / 2, y: cy - 64, width: w, height: 128 })),
    );
  });
}

/**
 * FPL's shirt image 220 × 290; its shirt's bounds (`out`; `gk`: long sleeves).
 */
export const FPL_FRAME = { w: 220, h: 290, out: { l: 15, t: 4, r: 208, b: 288 }, gk: { l: 7, t: 3, r: 214, b: 286 } };
/** Drawn shirt's extent: cuffs x 3.5–60.5, neck-back top y 5.55. */
const DRAWN = { l: 3.5, r: 60.5, t: 5.55 };
/** shirt({tall}): the drawn shirt placed as FPL's image places an outfield shirt. */
const TALL_VIEWBOX = (() => {
  const { w, h, out } = FPL_FRAME;
  const u = (DRAWN.r - DRAWN.l) / (out.r - out.l); // shirt units per image pixel
  return [DRAWN.l - out.l * u, DRAWN.t - out.t * u, w * u, h * u].map((x) => Math.round(x * 100) / 100).join(' ');
})();
/** A shirt box `size` wide: square, or tall (FPL's frame). */
const boxHeight = (size, tall) => (tall ? Math.round((size * FPL_FRAME.h) / FPL_FRAME.w) : size);

/**
 * shirt(opts as drawnShirt): officialShirt for a club with a team code whose image hasn't failed this session, else
 * the drawn one; both carry data-kit for the re-draw. tall: `size` wide in FPL_FRAME.
 */
export function shirt(opts = {}) {
  const el = source === 'official' && officialCode(opts.club) != null ? officialShirt(opts) : drawnShirt(opts);
  el.setAttribute('data-kit', JSON.stringify(opts));
  return el;
}

/** Spec drawn: outfield kit, or goalkeeper's (a bare colour is its body), greyed on the turf. */
function specOf(club, gk, turf) {
  const k = kitOf(club) || NEUTRAL;
  if (!gk) return k;
  const g = typeof k.g === 'object' ? k.g : { b: k.g || '#f5d327' };
  return turf && greenish(g.b) ? { ...g, b: TURF_GK, gr: null } : g;
}

/**
 * <svg class="kit-shirt"> from KITS (grey for an unknown club); aria-hidden unless `title`; turf (green pitch): a
 * green-family goalkeeper colour becomes grey.
 */
function drawnShirt(
  {
    club,
    gk = false,
    size = 56,
    title,
    turf = false,
    tall = false,
  } = /** @type {{club?: string, gk?: boolean, size?: number, title?: string, turf?: boolean, tall?: boolean}} */ ({}),
) {
  const k = specOf(club, gk, turf);
  const body = k.b;
  const sleeves = k.s || body;
  const collar = k.c || shade(body, gk ? -0.38 : -0.3);
  const cuffs = k.k || collar;
  const light = luma(body) > 0.85;
  const neck = k.cs === 'v' && k.vd ? { ...COLLARS.v, d: `M23 6.5 32 ${k.vd} 41 6.5` } : COLLARS[k.cs] || COLLARS.crew;
  const id = uid('kit');
  const clip = (s, ...kids) => svg('g', { 'clip-path': `url(#${id}-${s})` }, ...kids);
  const ring = (stroke, width, dy = 0) =>
    svg('path', {
      d: neck.d,
      stroke,
      'stroke-width': width,
      fill: 'none',
      'stroke-linecap': 'round',
      transform: at(0, dy),
    });
  const arm = ARMS[(k.ls ?? gk) ? 'long' : 'short'];
  const [sx, sy, sa] = arm.axis;
  return svg(
    'svg',
    {
      class: gk ? 'kit-shirt gk' : 'kit-shirt',
      viewBox: tall ? TALL_VIEWBOX : '0 0 64 64',
      width: size,
      height: boxHeight(size, tall),
      'aria-hidden': title ? null : 'true',
      role: title ? 'img' : null,
      'aria-label': title || null,
    },
    svg(
      'defs',
      null,
      svg('clipPath', { id: `${id}-t` }, svg('path', { d: TORSO })),
      k.ci && svg('clipPath', { id: `${id}-n` }, svg('path', { d: NECK_BACK })),
      svg('clipPath', { id: `${id}-s` }, clipPair(arm.sleeve)),
      svg('clipPath', { id: `${id}-l` }, svg('path', { d: arm.sleeve })),
      svg('clipPath', { id: `${id}-a` }, svg('path', { d: TORSO }), clipPair(arm.sleeve)),
      k.gr &&
        svg(
          'linearGradient',
          { id: `${id}-b`, x1: 0, x2: 0, y1: 0, y2: 1 },
          svg('stop', { offset: 0.42, 'stop-color': body }),
          svg('stop', { offset: 0.9, 'stop-color': k.gr }),
        ),
      svg(
        'linearGradient',
        { id: `${id}-g`, x1: 0, x2: 1, y1: 0, y2: 0.25 },
        svg('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.16 }),
        svg('stop', { offset: 0.4, 'stop-color': '#fff', 'stop-opacity': 0 }),
        svg('stop', { offset: 0.62, 'stop-color': '#000', 'stop-opacity': 0 }),
        svg('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': light ? 0.12 : 0.22 }),
      ),
    ),
    svg('path', { d: NECK_BACK, fill: k.n || shade(body, light ? -0.22 : -0.42) }),
    pair(arm.sleeve, { fill: sleeves }),
    // bands clipped to their own sleeve (-l, mirrored): they span the box
    clip(
      's',
      sides(() => clip('l', bands(k.sv, sx, sy, sa))),
      cuffBands(cuffs, k.kw).map(([c, w]) => pair(arm.cuff, { stroke: c, 'stroke-width': 2 * w, fill: 'none' })),
      k.kt && pair(arm.cuff, { stroke: k.kt, 'stroke-width': 0.8, fill: 'none', transform: at(...arm.trim) }),
    ),
    svg('path', { d: TORSO, fill: k.gr ? `url(#${id}-b)` : body }),
    clip(
      't',
      bands(k.v),
      k.sp && sides(() => svg('rect', { fill: k.sp[0], x: 10, y: 20, width: 7 + k.sp[1], height: 44 })),
      k.rg && pair(RAGLAN, { fill: k.rg }),
    ),
    k.sh &&
      clip(
        'a',
        (() => {
          const [c, n, w, gap = w, from = 0.25, len] = k.sh;
          const part = len ? { pathLength: 1, 'stroke-dasharray': `${len} 2` } : {};
          const each = (v, i) => (Array.isArray(v) ? v[i] : v);
          let edge = from; // the next stripe's seam-side edge
          return Array.from({ length: n }, (_, i) => {
            const wi = each(w, i),
              d = edge + wi / 2;
            edge += wi + gap;
            return pair(arm.seam, {
              stroke: each(c, i),
              'stroke-width': wi,
              fill: 'none',
              ...part,
              transform: at(SEAM_IN[0] * d, SEAM_IN[1] * d),
            });
          });
        })(),
      ),
    k.ch &&
      clip(
        'a',
        (() => {
          const [c, n = 3, w = 1.2, d = 1.4, start = 0.06, dash = 0.05, gap = 0.035] = k.ch;
          const dashes = [0, start, ...Array.from({ length: n - 1 }, () => [dash, gap]).flat(), dash, 2].join(' ');
          return pair(arm.seam, {
            stroke: c,
            'stroke-width': w,
            fill: 'none',
            pathLength: 1,
            'stroke-dasharray': dashes,
            transform: at(SEAM_IN[0] * d, SEAM_IN[1] * d),
          });
        })(),
      ),
    k.ar &&
      clip(
        'a',
        pair(ARMHOLE, {
          stroke: k.ar[0],
          'stroke-width': k.ar[1],
          fill: 'none',
          pathLength: 1,
          'stroke-dasharray': `${k.ar[2] ?? 1} 2`,
        }),
      ),
    k.sc && clip('t', pair(`${SIDE_LINE}L10 58 10 28.5Z`, { fill: k.sc })),
    k.sl && clip('t', pair(SIDE_LINE, { stroke: k.sl[0], 'stroke-width': k.sl[1], fill: 'none' })),
    svg('g', { fill: `url(#${id}-g)` }, svg('path', { d: TORSO }), pair(arm.sleeve, {})),
    neck.notch && svg('path', { d: `${neck.d}Z`, fill: k.n || shade(body, light ? -0.22 : -0.42) }),
    ...(neck.polo
      ? polo(k, body, collar)
      : [
          clip(
            't',
            (k.ct || []).map((c, i) => ring(c, 0.9, (k.cw ?? 2.6) / 2 + 0.45 + i)),
          ),
          k.ci && clip('n', ring(k.ci, 1.6, -1.5)),
          ring(collar, k.cw ?? 2.6),
        ]),
    // edge: plan-pitch.css strokes it in the text colour (or --kit-edge)
    svg(
      'g',
      {
        class: 'kit-edge',
        fill: 'none',
        stroke: '#000',
        'stroke-opacity': 0.3,
        'stroke-width': 1.1,
        'stroke-linejoin': 'round',
      },
      svg('path', { d: TORSO }),
      pair(arm.sleeve, {}),
    ),
  );
}

/**
 * Cuff bands outermost first, [colour, reach up the sleeve]: `k` a colour or a list from the edge up (kw its width/s).
 */
function cuffBands(k, kw = 2.3) {
  const cs = [k].flat(),
    ws = [kw].flat();
  let up = 0;
  return cs
    .map((c, i) => {
      up += ws[i] ?? ws[0];
      return [c, up];
    })
    .reverse();
}

/** Polo parts in draw order: back stand, placket and buttons, wings and trims. */
function polo(k, body, collar) {
  const line = { stroke: '#000', 'stroke-opacity': 0.28, 'stroke-width': 0.45, 'stroke-linejoin': 'round' };
  const id = uid('polo');
  // trims run just inside the wing's edge (0.95 further each)
  const trims = () =>
    (k.ct || []).map((c, i) =>
      svg('path', {
        d: POLO.edge,
        stroke: c,
        'stroke-width': 0.8,
        fill: 'none',
        transform: at(0.75 + 0.8 * i, -0.6 - 0.6 * i),
      }),
    );
  return [
    svg('path', { d: POLO.stand, stroke: collar, 'stroke-width': 1.3, fill: 'none' }),
    k.pk !== false &&
      svg('path', {
        d: POLO.placket,
        fill: k.pk || body,
        ...line,
        ...(k.pe && { stroke: k.pe, 'stroke-opacity': 1, 'stroke-width': 0.6 }),
      }),
    k.pk !== false &&
      k.bt !== false &&
      POLO.buttons.map(([cx, cy]) => svg('circle', { cx, cy, r: 0.6, fill: k.bt || collar, ...line })),
    svg('defs', null, svg('clipPath', { id }, svg('path', { d: POLO.wing }))),
    sides(() => [
      svg('path', { d: POLO.wing, fill: collar }),
      k.ct && svg('g', { 'clip-path': `url(#${id})` }, trims()),
      svg('path', { d: POLO.wing, fill: 'none', ...line }),
    ]),
  ];
}

// ---------------------------------------------------------------- official shirts (opt-in, this browser's)

const SOURCE_KEY = 'fc:kits';
const SOURCES = [
  ['drawn', 'Drawn'],
  ['official', 'Official'],
];
/** FPL's shirt images: shirt_<code>[_1 for a goalkeeper]-<w>.webp. */
const FPL_SHIRTS = 'https://fantasy.premierleague.com/dist/img/shirts/standard/';
const WIDTHS = [66, 110, 220];
/** Clubs whose official image failed: drawn from then on, no retry. */
const failed = new Set();

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};
let source = (() => {
  try {
    return storage()?.getItem(SOURCE_KEY) === 'official' ? 'official' : 'drawn';
  } catch {
    return 'drawn';
  }
})();

/** Team code while the club's official image is usable, else null. */
const officialCode = (club) => (failed.has(clubKey(club)) ? null : (kitOf(club)?.code ?? null));

/**
 * <img class="kit-shirt official"> of the club's FPL shirt (gk: goalkeeper's); srcset picks 66 / 110 / 220 by density.
 * Lazy, no referrer, alt '' unless `title`. On failure it and every later shirt of that club are drawn.
 */
function officialShirt(opts) {
  const { club, gk = false, size = 56, title, tall = false } = opts;
  const url = (w) => `${FPL_SHIRTS}shirt_${kitOf(club).code}${gk ? '_1' : ''}-${w}.webp`;
  // loading and referrerpolicy before src: the request uses them
  const img = h('img', {
    class: gk ? 'kit-shirt official gk' : 'kit-shirt official',
    alt: title ?? '',
    width: size,
    height: boxHeight(size, tall),
    loading: 'lazy',
    decoding: 'async',
    referrerpolicy: 'no-referrer',
    draggable: 'false',
    sizes: `${size}px`,
    srcset: WIDTHS.map((w) => `${url(w)} ${w}w`).join(', '),
    src: url(110),
  });
  img.addEventListener(
    'error',
    () => {
      failed.add(clubKey(club));
      img.replaceWith(shirt(opts)); // drawn now: the club has failed
    },
    { once: true },
  );
  return img;
}

/** Re-draws shirts under `root` from their data-kit. */
function redrawShirts(root = globalThis.document) {
  for (const el of root?.querySelectorAll?.('[data-kit]') ?? []) {
    let opts;
    try {
      opts = JSON.parse(el.getAttribute('data-kit'));
    } catch {
      continue;
    }
    el.replaceWith(shirt(opts));
  }
}

/** Show 'drawn' or 'official' shirts (kept in localStorage); re-draws every shirt now. */
export function setKitSource(s) {
  source = s === 'official' ? 'official' : 'drawn';
  try {
    storage()?.setItem(SOURCE_KEY, source);
  } catch {
    /* private mode: this page only */
  }
  redrawShirts();
}

/**
 * The "Shirts: Drawn | Official" row (Player data's sheet): segmented radios (ui.roving), applied at once
 * (setKitSource); its note says where official shirts come from.
 */
export function kitSourceRow({ grouped = false } = {}) {
  const id = uid('kitsrc');
  const at = () => SOURCES.findIndex(([k]) => k === source);
  const seg = h(
    grouped ? 'div.m-seg.kit-src-seg' : 'div.m-seg.small.kit-src-seg',
    { role: 'radiogroup', 'aria-labelledby': id, style: { '--n': SOURCES.length, '--i': at() } },
    h('span.m-seg-thumb'),
    SOURCES.map(([k, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(k === source),
          dataset: { kits: k },
          onClick: () => {
            setKitSource(k);
            seg.style.setProperty('--i', at());
            for (const b of seg.querySelectorAll('button'))
              b.setAttribute('aria-checked', String(b.dataset.kits === source));
            roving(seg);
          },
        },
        label,
      ),
    ),
  );
  roving(seg, { pick: (b) => b.click() });
  const note = "Official shirts are loaded by your browser from FPL's site.";
  if (grouped) return settingLabel('span.ah-optl', id, 'Shirts', note, seg);
  return h('div.kit-src', null, h('div.kit-src-row', null, settingLabel('span.kit-src-l', id, 'Shirts', note), seg));
}
