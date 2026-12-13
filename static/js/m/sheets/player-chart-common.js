import { oppText } from '../../plan/pitch.js';
import { fmt, h } from '../../ui.js';
import * as S from './strip.js';

export const WORD = { GK: 'goalkeepers', DEF: 'defenders', MID: 'midfielders', FWD: 'forwards' };

// ---------------------------------------------------------------- inline SVG

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '–');
/** A chart's text: size and weight are m.css's (.ps .ps-chart svg text: 13 px --t-sub 400, muted; class "v": 600 ink),
 *  never set here. */
export function T(x, y, s, { anchor = 'middle', fill: c = 'var(--muted)', cls = '', mark = false } = {}) {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" fill="${c}"${cls ? ` class="${cls}"` : ''}>${esc(s)}${mark ? ' <tspan class="xp-u">xP</tspan>' : ''}</text>`;
}
/** A forecast value as ui.js xpNum draws it (m.css .xp: blue text, no chip; owner, 2026-10-22), baseline at (x, y). */
export const xpSvg = (x, y, s) => T(x, y, s, { fill: 'var(--xp)', cls: 'v' });
export const L = (x1, y1, x2, y2, stroke = 'var(--hair)', w = 1, extra = '') =>
  `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
export const R = (x, y, w, hh, fillc, extra = '') =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${Math.max(0, hh).toFixed(1)}" fill="${fillc}" ${extra}/>`;
export function svgEl(W, H, body, label, cls) {
  const box = h(`div.${cls}`);
  box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${body}</svg>`;
  return box;
}
export const niceMax = (v, step = 5, floor = 10) => Math.max(floor, Math.ceil(v / step) * step);
/** px a bar's value label needs above it, under the captions (matchStrip) */
export const LABEL_ROOM = 17;
/** An opponent in the chart's titles and spoken words: "MUN A", "COV H" (drawn, the code's case says the venue:
 *  oppText). */
export const fixText = (opp, home) => (opp == null ? '–' : `${String(opp).toUpperCase()} ${home ? 'H' : 'A'}`);
export const sum = (xs) => xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
/** His last matches' points and minutes (card last_matches): the strip's head and the Why table. */
export const pastSums = (past) => ({ pts: sum(past.map((x) => x.points)), mins: sum(past.map((x) => x.minutes)) });

/** A chart text's width at 13 px in the page's own font (a canvas); rough where there is none. */
const WIDTHS = new Map();
let PEN = null;
export function measure(s, wt = 400) {
  const key = `${wt}|${s}`;
  if (WIDTHS.has(key)) return WIDTHS.get(key);
  let px = String(s).length * 8;
  try {
    PEN ??= document.createElement('canvas').getContext('2d');
    const fam =
      getComputedStyle(document.documentElement).getPropertyValue('--f-text').trim() || 'system-ui, sans-serif';
    // chart size: --t-sub of the root text size (13 px default), so a larger size measures as drawn
    PEN.font = `${wt} ${(parseFloat(getComputedStyle(document.documentElement).fontSize) * 13) / 17 || 13}px ${fam}`;
    px = PEN.measureText(String(s)).width;
  } catch {}
  if (WIDTHS.size > 400) WIDTHS.clear();
  WIDTHS.set(key, px);
  return px;
}

/** The strip's geometry (strip.js layout): his EPL and cup matches over the forecast GWs and coming cup ties, two lines
 *  of one column width; no past columns: forecast alone. */
export function geometry(m, W) {
  // (his cup and international matches among them as before v1.3.217; owner, 2026-11-09, "fix bug with missing non
  // epls", "it should look the same as it looked before you removed it")
  const { cols: past, after } = S.pastColumns(
    m.past.map((x) => ({ ...x, opp: x.opp == null ? null : String(x.opp).toUpperCase() })),
    m.cups,
  );
  const fut = S.futureColumns(
    m.fut.map((f) => ({ ...f, value: fmt.pts(f.xp), codes: f.fx.map((o) => o.opp) })),
    m.cupNext,
    after ?? [],
  ).cols;
  return S.layout({ pastCols: past, futCols: fut, W, measure, slots: m.past.length ? 0 : m.slots });
}

/** A section's ⓘ: opens its key (`key`: {open, toggle}) under it; drawn, as a text "ⓘ" falls back to another font. */
export function infoBtn(key, label) {
  const b = h('button.ps-info', {
    type: 'button',
    'aria-expanded': String(key.open),
    'aria-label': label,
    onClick: key.toggle,
  });
  b.innerHTML = INFO;
  return b;
}
const INFO =
  '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="5" r=".95" fill="currentColor"/><rect x="7.3" y="6.9" width="1.4" height="4.6" rx=".7" fill="currentColor"/></svg>';

/** An opponent on FPL's difficulty colour (the pitch's chips) under column c at baseline y, its code's case its venue
 *  ("COV" at home, "cov" away); an end column's chip slides in to stay on a chart W wide. */
export function oppChip(c, opp, home, fdr, y, W) {
  const shown = oppText({ opp, home });
  const chipW = Math.min(c.w - 1, measure(shown, 600) * S.CODE_SCALE + 6);
  const x = S.within(c.cx, chipW, 0, W) - chipW / 2;
  return (
    `<g class="opp" data-club="${esc(opp)}" data-fdr="${fdr ?? ''}"><title>${esc(`${fixText(opp, home)}${fdr ? `, FPL difficulty ${fdr} of 5` : ''}`)}</title>` +
    (fdr
      ? `<rect x="${x.toFixed(1)}" y="${(y - 11).toFixed(1)}" width="${chipW.toFixed(1)}" height="15" rx="3" fill="var(--fdr-${fdr})"/>`
      : '') +
    T(x + chipW / 2, y, shown, { fill: 'var(--ink)', cls: 'v code' }) +
    '</g>'
  );
}

/** The chart width: the sheet body's, else the phone's less its 16 px gutters (320–430 wide). */
export function widthOf(el) {
  const w = el?.clientWidth || Math.min(globalThis.innerWidth || 390, 430) - 32;
  return Math.max(260, Math.round(w));
}
