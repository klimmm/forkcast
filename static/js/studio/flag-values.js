// Studio flag defaults, units, and grouping.

import { fin, fmt, norm, toNum } from '../ui.js';

export const blankish = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
/** A flag value as text: lists joined by `sep`, blank as "not set". */
export const showValue = (v, sep = ',') => (blankish(v) ? 'not set' : Array.isArray(v) ? v.join(sep) : String(v));
/** "2024: 18,23 · 2025: 4,32" for a flag whose default depends on the season, else null. */
export const seasonDefaults = (f, sep) =>
  f.default_by_season
    ? Object.entries(f.default_by_season)
        .map(([s, v]) => `${s}: ${showValue(v, sep)}`)
        .join(' · ')
    : null;
function canon(v) {
  if (blankish(v)) return null;
  if (Array.isArray(v)) return v.map(String).join(',');
  return fin(v) ? String(toNum(v)) : String(v);
}

/** True when `value` means "leave the solver default" for this flag. */
export function isDefaultValue(flag, value) {
  if (value === undefined) return true;
  if (flag.kind === 'bool' || flag.widget === 'toggle') return Boolean(value) === Boolean(flag.default);
  return canon(value) === canon(flag.default);
}

/** snake_case key → "Snake case key". */
export const humanise = (key) => key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
// /api/flags sets every flag's label and widget (api/flags.py _static_catalogue).
export const flagLabel = (f) => f.label;

/** Flags in their catalogue groups ([{...group, fs}]), then an "Other settings" group for leftovers. */
export function groupFlags(flags, groups) {
  const byDest = new Map(flags.map((f) => [f.dest, f]));
  const grouped = new Set();
  const gs = (groups || []).map((g) => {
    const fs = (g.flags || []).map((d) => byDest.get(d)).filter(Boolean);
    fs.forEach((f) => {
      grouped.add(f.dest);
    });
    return { ...g, fs };
  });
  const rest = flags.filter((f) => !grouped.has(f.dest));
  if (rest.length) gs.push({ key: '_other', title: 'Other settings', blurb: '', fs: rest });
  return gs;
}

/** What a settings search matches: label, help, flag, dest, aliases, special-values note. */
export const flagHaystack = (f) =>
  norm([f.label, f.help, f.flag, f.dest, ...(f.aliases || []), f.sentinel_note].filter(Boolean).join(' '));

// Solver units the number boxes show in a friendlier one (api/flags.py DOCS). Only the widget converts: values,
// presets, overrides and argv stay in the solver's unit.
const UNIT_VIEWS = { 'tenths of £m': { unit: '£m', scale: 10, dp: 1, min: 0, text: (m) => fmt.money(m) } }; // money is never negative
/**
 * How flag f's number box shows its value when it differs from the solver's unit: {unit, step, dp, show(solverValue) →
 * box text, text(solverValue) → "£100.0m", solver(boxNumber) → solverValue}; null for other flags.
 */
export function unitView(f) {
  const u = UNIT_VIEWS[f?.unit];
  return u
    ? {
        ...u,
        step: 10 ** -u.dp,
        show: (v) => (toNum(v) / u.scale).toFixed(u.dp),
        text: (v) => u.text(toNum(v) / u.scale),
        solver: (n) => Number((n * u.scale).toFixed(6)), // 0.7 * 10 = 7.000000000000001
      }
    : null;
}
