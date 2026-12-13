// Deadline display, FPL lineup differences, and the live-week edit boundary.

import { applyLineup } from '../../plan/engine.js';
import { fplMarks } from '../../plan/pitch.js';
import { toMs } from '../../ui.js';
import { COPY } from '../calls.js';
import { deadlinePassed } from '../memory.js';
import { isFrozen, num, squadBefore, weekOf } from './core.js';
import { squadWeek } from './pieces.js';

/** The deadline's words, per deadline (toLocale*String makes a formatter each call, tens of ms on a phone, and the
 *  countdown asks every second). */
let DL_WORDS = { ms: NaN, hm: '', wd: '', date: '', long: '' };
function deadlineWords(ms) {
  if (DL_WORDS.ms !== ms) {
    const d = new Date(ms);
    const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const wd = d.toLocaleDateString('en-GB', { weekday: 'short' });
    const dm = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    DL_WORDS = { ms, hm, wd, date: `${wd} ${dm} ${hm}`, long: `${wd} ${dm} at ${hm}` };
  }
  return DL_WORDS;
}

/** The deadline as the header shows it: local "Sat 10 Oct 11:00" (long: "Sat 10 Oct at 11:00"), "7d 14h" / "3h 05m" / "42:10" (< 1 h),
 *  tone '' | 'soon' (< 24 h, amber) | 'urgent' (< 2 h, coral); left ≤ 0 once it has passed. */
export function deadlineInfo(epoch) {
  const ms = toMs(epoch);
  if (!Number.isFinite(ms)) return { ms, left: NaN, date: '', long: '', short: '', text: '', said: '', tone: '' };
  const { hm, wd, date, long } = deadlineWords(ms);
  const left = ms - Date.now();
  let sec = Math.max(0, Math.floor(left / 1000));
  const dd = Math.floor(sec / 86400);
  sec -= dd * 86400;
  const hh = Math.floor(sec / 3600);
  sec -= hh * 3600;
  const mm = Math.floor(sec / 60);
  const ss = sec % 60;
  const p2 = (n) => String(n).padStart(2, '0');
  const text =
    left <= 0 ? 'deadline passed' : dd > 0 ? `${dd}d ${hh}h` : hh > 0 ? `${hh}h ${p2(mm)}m` : `${p2(mm)}:${p2(ss)}`;
  // under seven days the weekday is enough; from seven days on the date, else "Sat 13:00" reads as this Saturday
  const said = left <= 0 ? text : COPY.leftSaid(dd, hh, mm, ss);
  return {
    ms,
    left,
    date,
    long,
    short: left >= 7 * 86400e3 ? date : `${wd} ${hm}`,
    text,
    said,
    tone: left <= 0 ? '' : left < 2 * 3600e3 ? 'urgent' : left < 86400e3 ? 'soon' : '',
  };
}

/** GW A's deadline has passed (the bundle keeps GW A as next until FPL publishes this team's GW A picks, then plans
 *  from GW A+1: api/mobile.py live_week). */
export const isLive = (ctx) => deadlinePassed(ctx.bundle?.meta);
/** Your FPL team to set week w of plan view P against (app.js fplTeam: FPL's XI, bench and armbands as of the last
 *  deadline): GW A's alone, a later GW has none (the pitch's marks: pitchProps; the week line's notice: fplSets). */
export const fplOf = (ctx, P, w) => (w?.gw === P.A ? (ctx.data?.fpl ?? null) : null);
/** The GW whose team FPL's last published picks are, the team fplOf sets GW A against (api/entry.py: the solver's
 *  state_round, the last GW before GW A not played as a Free Hit: FPL gives the squad before it back), or null. */
const fplGw = (P) => {
  const fh = new Set((P.b?.entry?.chips_used || []).filter((u) => u.chip === 'fh').map((u) => Number(u.gw)));
  let s = P.A - 1;
  while (s > 0 && fh.has(s)) s--;
  return s > 0 ? s : null;
};
/** The substitutions that make GW A's pitch of your FPL team `fpl` (fplSets' Week-sheet row): FPL's lineup once week
 *  w's transfers are made there, each buy in his sold player's place (engine.applyLineup), set against the pitch's:
 *  each sub the pitch starts (`on`, pitch order) for a starter the pitch benches (`off`), who takes his place on the
 *  bench as FPL swaps them (the keeper for the keeper); `order` the pitch's outfield subs in its order where it still
 *  differs, else null (pitch.subOrder); `buys` the week's. Pure. → {subs: [{on, off}], order, buys: Set} */
export function fplSubs(fpl, w, L) {
  const was = applyLineup(w, fpl, L);
  const gk = (id) => L.pos(id) === 'GK';
  const field = (b) => b.filter((id) => !gk(id));
  const xi = w.xi.map(Number),
    want = field(w.bench.map(Number)),
    bench = field(was.bench);
  const off = was.xi.filter((id) => w.bench.map(Number).includes(id));
  const subs = xi
    .filter((id) => was.bench.includes(id))
    .map((id) => {
      const k = bench.indexOf(id);
      const out = gk(id) ? off.find(gk) : off.includes(want[k]) ? want[k] : off.find((x) => !gk(x));
      if (out != null) off.splice(off.indexOf(out), 1);
      return { on: id, off: out };
    })
    .filter((s) => s.off != null);
  const after = bench.map((id) => subs.find((s) => s.on === id)?.off ?? id);
  return {
    subs,
    order: after.every((id, i) => id === want[i]) ? null : want,
    buys: new Set(w.moves.map((m) => Number(m.in))),
  };
}
/** GW A's lineup as the pitch draws it where it differs from the one set in FPL (owner, 2026-10-21): the players the
 *  cards call "on your FPL bench: the plan starts him" and "starts in your FPL team: the plan benches him" (pitch.js
 *  fplMarks), names in the pitch's order, {start, bench}; null where nothing is left to set in FPL once the week's
 *  transfers are made there (no player changing places, same armbands, same bench order: owner, 2026-10-29), in a later
 *  GW, with no FPL team, or while GW A is under way. Said as a notice of the week line (weekModel), never a mark on the
 *  shirts (owner, 2026-10-09). Its Week-sheet row: the GW that team is for (`gw`: fplGw, FPL's team being the last
 *  deadline's), the substitutions (`subs`: fplSubs; `buy` where one is a buy, said after the transfers), the pitch's
 *  captain and vice where FPL's differ (`captain`, `vice`), the bench order where the subs leave another (`order`) and
 *  the buys by name (`buys`: COPY.setInFplRow). */
export function fplSets(ctx, P, w) {
  if (!w || isLive(ctx)) return null;
  const fpl = fplOf(ctx, P, w);
  const marks = [...fplMarks(fpl, w)];
  const x = fpl && fplSubs(fpl, w, P.L);
  if (!x) return null;
  const nm = P.L.name;
  const of = (move) => marks.filter(([, m]) => m.move === move).map(([id]) => nm(id));
  const arm = (k) => (w[k] != null && num(fpl[k]) !== num(w[k]) ? nm(w[k]) : null);
  const captain = arm('captain'),
    vice = arm('vice');
  if (!x.subs.length && !x.order && !captain && !vice) return null;
  return {
    start: of('start'),
    bench: of('bench'),
    gw: fplGw(P),
    subs: x.subs.map((s) => ({ on: nm(s.on), off: nm(s.off), buy: x.buys.has(s.on) || x.buys.has(s.off) })),
    captain,
    vice,
    order: x.order?.map(nm) ?? null,
    buys: [...x.buys].map(nm),
  };
}
/** No edit reaches GW g: GW A under way (FPL has it: memory.inkClash judges added pins so); a frozen GW too (isFrozen:
 *  none since Freeze went). */
export const inkAt = (ctx, P, g) => isFrozen(P, g) || (Number(g) === P.A && isLive(ctx));
/** The card's Sell · From GW…: the first week from GW g player `id` can be sold in (still yours going into it, and an
 *  edit reaches it: inkAt), never a Free Hit week (FPL makes no lasting transfer there), or null. */
export const sellWeek = (ctx, P, id, g) =>
  P.gws.find(
    (x) => x >= g && squadBefore(P, x).includes(id) && !inkAt(ctx, P, x) && squadWeek(weekOf(P, x)) !== 'fh',
  ) ?? null;
/** The GW taking ask `p` off re-plans from (liftAsk): its own, GW A for one of every week. */
export const liftFrom = (P, p) => Math.max(P.A, num(p.gw) ?? P.A);
/** Taking ask `p` off re-plans GW A under way (liftFrom): FPL has it, so no Remove (Your rules, a rule's sheet, the
 *  status row, the player card's Remove and Off) and liftAsk refuses it (memory.inkClash judges added pins; a drop adds
 *  none). */
export const liftsLive = (ctx, P, p) => isLive(ctx) && liftFrom(P, p) === P.A;
