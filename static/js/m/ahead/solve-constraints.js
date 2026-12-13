import { solveGap } from '../api.js';
import { refusedRoad } from '../memory/pins.js';
import { ids } from './core.js';

const toks = (v) =>
  new Set(
    String(v ?? '')
      .split(',')
      .filter(Boolean),
  );

/** The rules a road solved under fewer of may keep already (rootStill; forks.js modelMayAnswer): every other value the
 *  same. */
export const ROOT_NARROW = new Set(['must_have', 'exclude', 'not_for', 'no_buys_gw', 'max_buys_gw', 'to']);
/** The keys of `was` and `now` (solve values, as sent: api.solveGap) that must be the same for a road of `was` to answer
 *  `now`: every one but ROOT_NARROW's, and but the hit caps where `now` buys no one in any week it commits (no hit is
 *  possible there: rootValues sends none then; owner, 2026-11-11, GW12's No transfer solved beside the week's plan
 *  that made no GW12 transfer, its --max-hits=0 the one difference). */
const sameRest = (was, now) => {
  const last = now.to != null ? Number(now.to) : Number(now.from_r) + Number(now.w) - 1;
  const rolled = new Set(
    String(now.no_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map(Number),
  );
  const noHits =
    Number.isFinite(last) &&
    last >= Number(now.from_r) &&
    Array.from({ length: last - Number(now.from_r) + 1 }, (_, i) => Number(now.from_r) + i).every((g) => rolled.has(g));
  return [...new Set([...Object.keys(was), ...Object.keys(now)])].every(
    (k) =>
      ROOT_NARROW.has(k) ||
      (noHits && (k === 'max_hits' || k === 'max_hits_gw')) ||
      JSON.stringify(was[k] ?? null) === JSON.stringify(now[k] ?? null),
  );
};
/** Whether a road of `was`, once solved, may answer an ask of `now` (rootStill then decides on its road): every rule of
 *  `was` in `now` too, the rest the same, its last week no earlier. Pure. */
/** A keep's or bar's spans ("id@a-b,…") → its weeks, one "id@g" each: rules compared week by week, the same weeks
 *  however their spans split ("Murillo@11-12" and "Murillo@12-12" share GW12). */
const spanWeeks = (v) =>
  new Set(
    String(v ?? '')
      .split(',')
      .filter(Boolean)
      .flatMap((t) => {
        const [id, span] = t.split('@'),
          [a, b] = (span ?? '').split('-').map(Number);
        return Array.from({ length: Math.max(0, (b || a) - a + 1) }, (_, i) => `${id}@${a + i}`);
      }),
  );
/** Whether a solve of `v` buys no one in any week from its first to g (values.no_buys_gw). */
const buysNoneTo = (v, g) => {
  const nn = new Set(
    String(v.no_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map(Number),
  );
  for (let x = Number(v.from_r); x <= g; x++) if (!nn.has(x)) return false;
  return true;
};
export function mayAnswer(was0, now0) {
  const was = solveGap(was0),
    now = solveGap(now0);
  if (!sameRest(was, now)) return false;
  if (now.to == null ? was.to != null : was.to != null && Number(was.to) < Number(now.to)) return false;
  // (a keep's or bar's week the ask lacks where it buys no one up to it: may be its own already, rootStill says once
  // in; owner, 2026-11-11, GW11's No transfer solved beside the week's plan for "Murillo@11-12" against "@12-12")
  const weekly = ['must_have', 'exclude'].every((k) => {
    const cur = spanWeeks(now[k]);
    return [...spanWeeks(was[k])].every((t) => cur.has(t) || buysNoneTo(now, Number(t.split('@')[1])));
  });
  return (
    weekly && ['not_for', 'no_buys_gw', 'max_buys_gw'].every((k) => [...toks(was[k])].every((t) => toks(now[k]).has(t)))
  );
}
/** Whether `road`, the solver's best under `was` (solve values), is still its best under `now`: the same data and the
 *  same values but for must-haves and exclusions added, every one of which the road already keeps (a lock of a player
 *  it keeps, a take of its own move: the best of a narrower choice is the same plan). Pure. */
export function rootStill(was0, now0, road) {
  // (each as sent: its one gap, api.solveGap)
  const was = solveGap(was0),
    now = solveGap(now0);
  // (the plan service's own test, api/mobile_roads.road_answers, the same rules: owner, 2026-11-03, "find what else
  // solves do the repeated job between them ... fix all such cases". Under the solver's plan each week commits from its own
  // window, which reaches the weeks after it: a narrower rule on the first week, or the road's stop (`to`) earlier,
  // leaves every window as solved; one on a later week can change an earlier window's plan though the road keeps it
  // (2 of 3 such pairs solved another plan), unless no transfer is possible up to that week, no buys from the first)
  if (road?.anchor != null) return false;
  if (!sameRest(was, now)) return false;
  const first = Number(now.from_r);
  if ((now.to == null && was.to != null) || (now.to != null && was.to != null && Number(was.to) < Number(now.to)))
    return false;
  const weeks = new Map((road.weeks || []).map((w) => [Number(w.gw), w]));
  if (!weeks.has(first)) return false;
  const squad = (g) => {
    const w = weeks.get(g) ?? weeks.get(first);
    return new Set([...ids(w.xi), ...ids(w.bench)]);
  };
  const held = new Set([...toks(was.no_buys_gw)].map(Number));
  // (a solve to week `to` counts that week over its whole window; a road solved with no `to` committed each week it rolls
  // from there to its last from that round alone (rolling.round_window, the solver's plan's own): the plan service's road_answers
  // alike; GW14 read +149.6 against such a cut, journeys 2026-11-08)
  if (
    now.to != null &&
    was.to == null &&
    [...weeks.keys()].filter((g) => g >= Number(now.to)).every((g) => held.has(g))
  )
    return false;
  // (a week whose squad is the first week's in every window: no buys in any week from the first to it)
  const fixed = (g) =>
    g === first || Array.from({ length: g - first + 1 }, (_, i) => first + i).every((x) => held.has(x));
  // (the squad the road starts from: its first week's, where it buys no one there)
  const start = (weeks.get(first).in || []).length ? null : squad(first);
  for (const k of ['must_have', 'exclude']) {
    const want = k === 'must_have';
    const old = spanWeeks(was[k]),
      cur = spanWeeks(now[k]);
    // (week by week; one of the road's rules the ask lacks is the ask's own where it buys no one up to that week and
    // the squad it starts from has (a keep) or lacks (a bar) him: GW11's "Murillo@11-12" under No transfer's
    // --no-buys-gw=11, Murillo bought in GW13; owner, 2026-11-11)
    if (
      [...old].some((t) => {
        const [id, g] = t.split('@');
        return !cur.has(t) && !(start && buysNoneTo(now, Number(g)) && start.has(Number(id)) === want);
      })
    )
      return false;
    for (const t of [...cur].filter((x) => !old.has(x))) {
      const [id, g] = t.split('@');
      if (!fixed(Number(g)) || squad(Number(g)).has(Number(id)) !== want) return false;
    }
  }
  // (a refusal added, "GW:out:in": the solver's add_not_for forbids buying `in` while selling `out` that week; a road
  // that doesn't make that pair there keeps its answer; Show another's next root was solved again after each refusal,
  // 1.5 s before its card could draw: journeys, 2026-11-08)
  const fw = toks(was.not_for),
    fn = toks(now.not_for);
  if ([...fw].some((t) => !fn.has(t))) return false;
  for (const t of [...fn].filter((x) => !fw.has(x))) {
    const i = t.indexOf(':'),
      g = Number(t.slice(0, i)),
      w = weeks.get(g);
    const blocked = refusedRoad(t, w);
    if (!fixed(g) || blocked) return false;
  }
  const nn = new Set([...toks(now.no_buys_gw)].map(Number));
  if ([...held].some((g) => !nn.has(g))) return false;
  const caps = (v) =>
    new Map(
      [...toks(v)].map((t) => {
        const [gw, cap] = t.split(':').map(Number);
        return [gw, cap];
      }),
    );
  const capn = caps(now.max_buys_gw),
    capw = caps(was.max_buys_gw);
  if ([...capw].some(([g, n]) => !capn.has(g) || capn.get(g) > n)) return false;
  const narrower = [
    ...[...nn].filter((g) => !held.has(g)).map((g) => [g, 0]),
    ...[...capn].filter(([g, n]) => (capw.get(g) ?? 99) > n),
  ];
  return narrower.every(([g, n]) => g === first && (weeks.get(first).in || []).length <= n);
}
