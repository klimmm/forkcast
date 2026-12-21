// Player forecast, fixture and availability data shared by pitch cards.

import { fin, fmt, statusInfo } from '../ui.js';

const DASH = fmt.dash;

/** Index of `gw` in a horizon (array of GWs or its first GW); 0 when either is missing. */
export function gwIndex(gw, horizon) {
  const h0 = Array.isArray(horizon) ? horizon[0] : horizon;
  return fin(gw) && fin(h0) ? Number(gw) - Number(h0) : 0;
}

/** A player's xPts for `gw` (null when unknown). */
export function xpAt(p, gw, horizon) {
  const v = p?.xp?.[gwIndex(gw, horizon)];
  return fin(v) ? Number(v) : null;
}

/**
 * One fixture as {opp: 'SUN', home, fdr}: from /api/players or the phone bundle's cased code ("LEE" at home, "sun"
 * away) with its FDR from the row's parallel `fdr` list (1 easy .. 5 hard, null when unknown).
 */
const fixtureOf = (f, fdr, rating = 'fdr') => {
  const d = typeof f === 'string' ? fdr : f?.[rating];
  return {
    ...(typeof f === 'string'
      ? { opp: f.toUpperCase(), home: f === f.toUpperCase() }
      : { opp: String(f?.opp ?? '').toUpperCase(), home: !!f?.home }),
    ...(typeof f?.status === 'string' ? { status: f.status } : {}),
    fdr: fin(d) && d >= 1 && d <= 5 ? Math.round(Number(d)) : null,
  };
};

/** A player's fixtures in `gw` as [{opp, home, fdr}] ([] = blank, two = a double), null when unknown. */
export function fixturesAt(p, gw, horizon, rating = 'fdr') {
  const i = gwIndex(gw, horizon);
  const day = p?.fixtures?.[i];
  return Array.isArray(day) ? day.map((f, j) => fixtureOf(f, p?.[rating]?.[i]?.[j], rating)) : null;
}

/** One opponent, the app's one fixture format: its code in its venue's case, "LEE" at home, "sun" away (owner,
 *  2026-10-16). {opp, home} → text */
export const oppText = (f) => (f.home === false ? String(f.opp).toLowerCase() : String(f.opp).toUpperCase());

/** Opponents: "sun", "LEE", a DGW both ("LEE, sun"), a blank "—"; '' when unknown. */
export function oppLabel(fixtures) {
  if (!Array.isArray(fixtures)) return '';
  if (!fixtures.length) return DASH;
  return fixtures.map((f) => oppText(fixtureOf(f))).join(', ');
}
export const oppSpoken = (fx) =>
  !Array.isArray(fx)
    ? null
    : !fx.length
      ? 'no fixture'
      : `vs ${fx
          .map((f) => fixtureOf(f))
          .map((f) => `${f.opp} (${f.home ? 'home' : 'away'}${f.fdr ? `, difficulty ${f.fdr}` : ''})`)
          .join(' and ')}`;

const PREVIEW_WORD = { O: 'predicted out', D: 'doubtful', DS: 'doubtful', B: 'predicted on the bench' };

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const FIXTURE_DATE = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});
const dateParts = (ms) => FIXTURE_DATE.format(ms).split('/').map(Number);

/** Keep FPL's status unless a dated suspension ends by one of this GW's kickoffs. */
export function availabilityAt(p, gw, horizon) {
  if (statusInfo(p?.status, p?.chance).code !== 's') return p;
  const match = /^Suspended until (\d{1,2}) ([A-Z][a-z]{2})\.?$/.exec(p.news ?? '');
  const added = Date.parse(p.news_added);
  if (!match || !Number.isFinite(added)) return p;
  const [, dayText, monthText] = match;
  const day = Number(dayText);
  const month = MONTHS.indexOf(monthText) + 1;
  if (!month || day < 1) return p;
  const [addedDay, addedMonth, addedYear] = dateParts(added);
  const beforeNews = month * 100 + day < addedMonth * 100 + addedDay;
  const year = addedYear + Number(beforeNews);
  const release = Date.UTC(year, month - 1, day);
  if (new Date(release).getUTCDate() !== day) return p;

  const i = gwIndex(gw, horizon);
  const kickoffs = p.kickoffs?.[i] ?? p.fixtures?.[i]?.map((f) => f?.kickoff);
  const canPlay = kickoffs?.some((kickoff) => {
    if (!Number.isFinite(kickoff) || kickoff <= 0) return false;
    const [d, m, y] = dateParts(kickoff * 1000);
    return Date.UTC(y, m - 1, d) >= release;
  });
  return canPlay ? null : p;
}

/**
 * The flag: FPL's availability only (status and chance, statusInfo): 'red' when out or 25% or less, 'amber' for any
 * other doubt, else null. WhoScored's lineup is never a flag.
 */
export function availabilityTone(p) {
  if (!p) return null;
  const st = statusInfo(p.status, p.chance);
  if (st.tone === 'bad' || (st.chance != null && st.chance <= 25)) return 'red';
  if (st.tone === 'warn') return 'amber';
  return null;
}
/** The flag's words on the card: FPL's chance ("75%"; "0%" for one out with no chance given), '' when unknown. */
export const chanceText = (p) => {
  const st = statusInfo(p?.status, p?.chance);
  const c = st.chance ?? (st.tone === 'bad' ? 0 : null);
  return c == null ? '' : `${c}%`;
};
// WhoScored's preview of the next deadline's GW (ws_preview: O out, D / DS doubtful, B bench) is spoken on the card
// (availabilityWords) and written on the player sheet, with no tag (owner, 2026-10-09).

export function availabilityWords(p, first) {
  const st = statusInfo(p?.status, p?.chance);
  if (st.tone !== 'ok' || st.chance === 0) return p?.news ? `${st.label}: ${p.news}` : st.label;
  return first ? (PREVIEW_WORD[p?.ws_preview] ?? null) : null;
}
