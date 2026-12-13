// calls.js: COPY: every word the phone shows

import * as E from '../../plan/engine.js';
import { fmt, chipName, plural } from '../../ui.js';
import { MINUS, ORD, WORDS, andList, gwList, gwsWords, hitsWords, ids, num, pts, range, span } from './helpers.js';
import { priceMorningCopy, priceWatchCopy } from './prices.js';
import { helpCopy } from './copy-help.js';
import { weekCopy } from './copy-week.js';

// ---------------------------------------------------------------- copy (IPHONE_DESIGN §9, §7.9, §5)

/** A sentence that ends in a name ends once: "Not Bruno G." never reads "Bruno G..". */
export const sentence = (text) => (/[.!?…]$/.test(String(text)) ? String(text) : `${text}.`);

/** A Wildcard or Free Hit week in words: what the chip makes of it and (Free Hit) the free transfers kept for the week
 *  after (ftNext). */
const chipWeekWhat = (chip, gw, ftNext = null) =>
  chip === 'fh'
    ? `one-week squad, back to your team in GW${gw + 1}${ftNext == null ? '' : ` · ${ftNext} FT kept for GW${gw + 1}`}`
    : 'unlimited transfers this week';
export const COPY = Object.freeze({
  span,
  range,
  /** C-badge drag tip: the armband on him against the captain now, in the one measure; no weak-call mark (owner,
   *  2026-10-18). */
  capGap: (delta, vsName) => `${pts(delta)} pts vs ${vsName} (C)`,
  capNow: 'Captain now',
  /** The V's drag (ahead.js dragBadge; owner, 2026-10-13): words beside the finger, no number (the vice scores only if
   *  the captain misses): over a starter, the vice, the captain (the armbands swap), or no starter. */
  viceTo: (name) => `${name} · vice`,
  viceStays: 'Vice now',
  viceSwap: (name) => `${name} · the armbands swap`,
  viceDrop: 'Drop the vice armband on a starter',
  /** ahead.armbandSheet's title. */
  armIn: (arm, gw) => `${arm === 'v' ? 'Vice-captain' : 'Captain'} · GW${gw}`,
  /** A player-you-have's card buttons: sell him and choose who comes in; swap him with a sub. */
  replaceGo: 'Replace…',
  subGo: 'Sub…',
  /** Replace's "Let Forkcast choose" (owner, 2026-10-13): the sale alone yours, the buy the full plan's
   *  (ahead.sellAny). */
  autoBuy: 'See who the full plan suggests before adding the transfer',
  /** A lifted shirt's line under the switcher (ahead.js liftShirt): the players he can swap with outlined on the pitch
   *  (engine.swapCandidates), the weeks he can be sold from glowing. `out`: the Wildcard or Free Hit week that brought
   *  him in, where a drop rules him out of its squad. */
  liftShirt: (name, swap, sell, out = null) =>
    out != null
      ? `Drop ${name} ${[swap ? 'on a player to swap them' : null, `on GW${out} to rule him out`, sell ? 'on a later week to sell him' : null].filter(Boolean).join(', or ')}`
      : swap && sell
        ? `Drop ${name} on a player to swap them, or on a week to sell him`
        : swap
          ? `Drop ${name} on a player to swap them`
          : sell
            ? `Drop ${name} on a week to sell him from then`
            : `No swap or week works for ${name}`,
  /** How many forecast runs back the pooled call: for the Why sheet, never a verdict. */
  agreement: (lead, runs) => `${lead} of ${runs} forecast runs`,
  /** An edit's verdict against the plan before it (changeText): forecast points minus hits, the direction in words, not
   *  only colour. `total`: take and remove toasts name what your total moves by (changeNum; owner, 2026-10-21). */
  change: (what, delta, _label, _gws, total = false) => `${what} · ${COPY.changeNum(delta, total)}`,
  changeNum: (delta, total = false) => (total ? `total ${pts(delta)}` : `${pts(delta)} pts`),
  /** An edit's subject in plain words, one form for every way in: "Bassey in your plan" (GW A: the move is the plan's
   *  until you make it in FPL), "Bassey in GW7"; with the player he replaces, "Bassey in for Chilwell in your plan". */
  cameIn: (names, gw = null) => `${andList(names)} in ${gw != null ? `GW${gw}` : 'your plan'}`,
  cameInFor: (name, outName, gw = null) => `${name} in for ${outName}${gw != null ? ` · GW${gw}` : ' in your plan'}`,
  /** What an edit takes off: one thing, or a list said once ("Groß → Dewsbury-Hall and Calvert-Lewin → Mateta
   *  removed"). */
  removed: (what) => `${Array.isArray(what) ? andList(what) : what} removed`,
  /** A choice making a move you removed this session (ahead.plansOf `removed`: after the others, never lit): its Week
   *  sheet row, spoken line and card note (owner, 2026-10-21). */
  removedByYou: 'removed by you',
  /** …with your later sale of the player it bought, which has no one to sell then (ahead.removeMove). */
  /** Your transfer made in another GW, its toast's subject ("Chilwell → Bassey moved to GW7"). */
  movedTo: (move, gw) => `${move} moved to GW${gw}`,
  /** The Why sheet's When line ("why this week and not next"), labelled "If made in" ("When … each week" read as a
   *  per-week split): each week read out as one you can move your transfer to, the move's own week, or "—" where it
   *  can't be made. A tap chooses a week; the button under the line carries the verb ("Move it to GW7", whenVerb; read
   *  out whenMove). */
  whenHead: 'If made in',
  /** …what its numbers count against, under it and in its label (owner, 2026-10-22: one baseline per sheet): `vs` the
   *  header's ("vs rolling"), else keeping the player it sells (vsKeeping); Chips… says each row's own: chipNoChip. */
  whenVs: (vs, gws) => `Points over ${span(gws)} ${vs}`,
  whenVerb: 'Move it to',
  whenMove: (gw, delta) => (delta == null ? `${COPY.whenVerb} GW${gw}` : `${COPY.whenVerb} GW${gw}: ${pts(delta)} pts`),
  whenHere: (gw, delta) => (delta == null ? `GW${gw}, its week` : `GW${gw}, its week: ${pts(delta)} pts`),
  whenNone: (gw) => `GW${gw}: can't be made`,
  /** A week you can choose (a tap selects it; whenMove moves it there). */
  whenWeek: (gw, delta) => (delta == null ? `GW${gw}` : `GW${gw}: ${pts(delta)} pts`),
  /** The Why table's forecast group (sheets/why.js pairTable). */
  gridUnit: 'Forecast xP', // a forecast's unit is "xP" everywhere
  /** The stats' head, the Why table's and the player card's: their rounds, and in the Why table whom its ranks are
   *  among: "Stats · GW1–7 · ranks among 84 midfielders", `n` his position's ranked players (api/card.py _strip),
   *  `word` its plural (sheets/player.js WORD); rounds alone without them. */
  statsHead: (g0, g1, n = 0, word = null) =>
    `Stats · ${range(g0, g1)}${n > 0 && word ? ` · ranks among ${n} ${word}` : ''}`,
  /** …and under the Why table, once, the stats set apart from the forecast, so the last matches' points above aren't
   *  taken for the forecast. */
  statsPast: (gws) => `Stats are past matches; the ${span(gws)} points above are the forecast.`,
  captainNow: (name) => `${name} captain`,
  viceNow: (name) => `${name} vice`,
  /** A funding sale's row and Why: what it frees, and what it scores alone. */
  funds: (money, name) => `Frees ${money} so ${name} fits`,
  /** The tie's other end, on the buy's row: the sales that fund it ("with Haaland → Thiago"); on a sale whose money a
   *  later week's buy needs ("Pays for B.Fernandes in GW8 and Palmer in GW9"). */
  fundedBy: (moves) => `with ${andList(moves)}`,
  /** A transfer's money on its Why line ('→' is a transfer's alone): what its sale frees beyond its buy, or what the
   *  buy takes from the bank, with the bank it takes it from where known (`bank`); null when equal. */
  frees: (x, bank = null) =>
    Math.abs(x) < 0.05
      ? null
      : x > 0
        ? `frees ${fmt.money(x)}`
        : `${fmt.money(-x)} from the bank${bank ? ` (${bank})` : ''}`,
  /** A week with no transfer, its verdict by who left it empty (ahead.emptyHead): under the hold the Roll's own
   *  "No transfer made" (COPY.noTransferMade; owner, 2026-11-05: one name, whether or not there is a move); no edit reaches it (GW A under way) "No transfers"; off the hold,
   *  a week Forkcast's plan leaves empty "Forkcast rolls GW8" ("No transfers" while an edit's check may still re-plan
   *  it, or where a Roll rule holds: rollRule). */
  noTransfers: 'No transfers',
  forkcastRolls: (gw) => `Forkcast rolls GW${gw}`,
  rollKeeps: (ft, gw) => `${ft} FT in GW${gw}`,
  /** …on the card, spelled out (books review 2026-11-08: "2 FT" never spelled out under a title that spells it). */
  rollKeepsCard: (ft, gw) => `${plural(ft, 'free transfer')} in GW${gw}`,
  /** …read out in full (aria-label): "2 free transfers in gameweek 7". */
  rollKeepsSaid: (ft, gw) => `${plural(ft, 'free transfer')} in gameweek ${gw}`,
  /** The week's free transfers, said first on a week with none of yours: "1 FT". */
  ftNow: (ft) => `${ft} FT`,
  ftNowSaid: (ft) => plural(ft, 'free transfer'),
  /** The week's bank after its moves (fmt.money's words), said after its free transfers (ahead.factsWords; owner,
   *  2026-10-21), in FPL's word, never shortened: "£0.8m ITB"; read out "£0.8 million in the bank". */
  itb: (money) => `${money} ITB`,
  itbSaid: (money) => `${money.replace(/m$/, ' million')} in the bank`,
  inTeam: (name) => `${name} is in your team already.`,
  /** A buy whose every sale of his position is a player your Keeps hold, by the first GW a Keep holds them. */
  keptIn: (names, gw) => `${andList(names)} ${names.length > 1 ? 'are' : 'is'} kept in GW${gw}.`,
  /** A buy no single extra sale pays for: what it needs, and another week only when that week fits him. Any edit short
   *  of money says it, the buy named where known (null: "Needs £1.2m more in GW6."). */
  noFit: (name, short, gw, tryGw = null) =>
    `${name ? `${name} ${COPY.moneyNeeds(short)}` : COPY.moneyNeeds(short).replace(/^n/, 'N')} in GW${gw}.${tryGw ? ` He fits in GW${tryGw}.` : ''}`,
  /** The weeks a later week's numbers count, its GW to the window's end ("GW8–9"); the suggested plans' label names
   *  them (COPY.suggested). */
  valuedOver: (gws) => span(gws),
  /** The move if its buy misses its GW (scored 0 there: ahead.ifMisses), and what it makes when he plays (`base`, where
   *  the two differ as shown). */
  ifMisses: (name, gw, delta, base = null, vs = null) =>
    `if ${name} misses GW${gw}: ${pts(delta)}${base != null && pts(base) !== pts(delta) ? `, not ${pts(base)}${vs ? ` ${vs}` : ''}` : ''}`,
  /** The week's better use of the free transfer your transfer takes (ahead.otherUseOf), a move now in its place, never
   *  a fallback, and what your transfer makes with it (`mine`): "Better use of this free transfer: Scott → Groß +7.5,
   *  not +2.3". */
  instead: (move, delta, mine = null, vs = null) =>
    `Better use of this free transfer: ${move} ${pts(delta)}${mine != null ? `, not ${pts(mine)}${vs ? ` ${vs}` : ''}` : ''}`,
  /** The baseline a Why fact's ", not X" names when the sheet's header counts against rolling ("+0.4 vs rolling" over
   *  "…, not +2.8" read as two numbers for one move). */
  vsKeeping: (name) => `vs keeping ${name}`,
  /** A buy the money can't pay, shown and said alike (Add a player's Sells chip, Replace's row): "£5.0m short". */
  moneyShort: (x) => `${fmt.money(x)} short`,
  /** …the same fact after the sale or buy it is about, in noFit's words: "Groß · needs £5.2m more". */
  moneyNeeds: (x) => `needs ${fmt.money(x)} more`,
  /** An edit's toast at once, with its Undo, while the full plan solves (its verdict replaces it in place); from 5 s
   *  its age after the ellipsis ("Planning Groß in your plan… 0:12"), and while the server is away the wait it is in. */
  // (every solve's wait has one word, an edit's, a week's checks, a chip's, a bring-in's and the plan's alike: owner,
  // 2026-11-03, "not split Planning and Planning solves and not treat them differently")
  waitWord: 'Planning',
  pendingEdit: (what, so = null) => `${COPY.waitWord} ${what}…${so ? ` ${so}` : ''}`,
  pendingOffline: (what) => `${what} · waiting for the connection`,
  /** An Undo said once, with no button, in the edit's own words ("Undone: Groß in your plan", ahead.undoOf); `gw`: the
   *  week after them unless they name it already. The state it leaves, never a double reversal (owner, 2026-10-22): a
   *  clause the edit said "… removed" or "… taken off" now reads "… back", one it said "… back" now "… removed";
   *  "Undone: " only before a first clause that stays as said ("Undone: GW8 Saka → Palmer · GW8 frozen"), else none
   *  ("Saka → Palmer back · GW8 frozen back"). A removal takes its own rules alone (owner, 2026-10-26): no clause to
   *  turn. */
  undone: (what, gw = null) => {
    const turn = (c) =>
      c
        .replace(/ (removed|taken off)$/, '\u0000')
        .replace(/ back$/, ' removed')
        .replaceAll('\u0000', ' back');
    const parts = what.split(' · '),
      said = parts.map(turn).join(' · ');
    return `${turn(parts[0]) === parts[0] ? 'Undone: ' : ''}${said}${gw != null && !new RegExp(`\\bGW${gw}(?!\\d)`).test(what) ? ` · GW${gw}` : ''}`;
  },
  /** The forecast noise (meta.noise, its GW): the You sheet's Status row and the Player data sheet's note. */
  noiseValue: (noise, gw) => `${fmt.num(noise, 2)} pts (GW${gw})`,
  ...helpCopy,
  /** The noise's one name on screen (the solver's per-transfer charge at the anchor; `noise` stays the code's name),
   *  never "margin of error": the You sheet's Dev row, the Why sheet's sentences and run strip. */
  /** The Player sheet's stats key, first (api/stats_pick.json, tools/stats_pick.py; chosen by data, owner, 2026-10-14):
   *  `word` his position's plural ("midfielders"), `kinds` the kinds of points his rows foretell in his order
   *  (api/card.py _kinds, _rows), `his` false when he has too few minutes to be ranked (the position's order then). */
  chargeName: "Forkcast's charge for a transfer",
  charge: (noise) => `${COPY.chargeName} (${fmt.num(noise, 2)} pts)`,
  /** The player sheet's match-strip legend: the run ticks are the model runs' agreement, not the points he may score;
   *  `ticks` false (off a local page none are drawn) drops their clause. */
  barWidth: 'Bar width = minutes.',
  runSpread: (ticks = true) =>
    `${COPY.barWidth} Forecast = a typical week, not a ceiling${ticks ? '; its ticks show how far the forecasts agree' : ''}.`,
  /** An opponent's venue as every screen writes it (pitch.oppText): the player sheet's chart key and Player data's. */
  // in words too: a screen reader says "EVE" and "eve" alike
  oppCase: 'capitals at home (EVE), lower case away (eve)',
  /** An own pick's side effects in its GW (ahead.sideEffects) and the hit it may take (the Replace rows). */
  replaces: (moves) => `replaces ${moves}`,
  adds: (moves) => `adds ${moves}`,
  hitsIn: (n) => (n ? `${MINUS}${E.HIT_COST * n}` : 'no hit'),
  afterHit: (n) => `after ${n > 1 ? `${WORDS[n] ?? n} hits (${MINUS}${E.HIT_COST * n})` : `a ${MINUS}${E.HIT_COST}`}`,
  /** A8: Replace's hit, said once over its list: the rows' numbers count it. */
  replaceHit: (gw, others = null) =>
    `A buy here is an extra transfer in GW${gw}: its ${MINUS}${E.HIT_COST} is counted in each number${others ? `, or Forkcast drops ${others} instead` : ''}.`,
  /** Replace's and Add a player's search that finds no one, the typed text quoted, and the way out (FPL's names are
   *  mostly surnames): "No midfielder called “Emile”. …". */
  noneCalled: (who, q) => `No ${who} called “${q}”. Try his surname as FPL writes it.`,
  /** The bank a Replace row spends from: GW A's is the bank now, a later GW's the one after the week before; with other
   *  transfers that week (`others`) the one after them. */
  bankNow: (money, gw, A, others = false) =>
    others
      ? `${money} in the bank after GW${gw}'s other transfers`
      : gw === A
        ? `${money} in the bank now`
        : `${money} in the bank after GW${gw - 1}`,
  chipLess: (x, gw) => `${fmt.num(Math.max(0, x))} less than in GW${gw}`,
  /** A chip planned (its verdict toast, ahead.chipPlan): what was played, then what the week gives up against the
   *  chip's honest best (`less`, chipLess: "3.0 less than in GW8"), left out where unknown; no number "vs …" (owner,
   *  2026-10-27). */
  chipToast: (what, less = null) => [what, less].filter(Boolean).join(' · '),
  /** …when the planner's own count parts from the points (a rule is never called better by a count the planner
   *  disagrees with): the points, then why. way: 'better' | 'worse' by its count, 'no better' | 'no worse' with none
   *  (an estimate claims no count; a count inside the noise is changeLevel's). */
  changeAgainst: (what, delta, _gws, reason, way, total = false) =>
    `${what} · ${COPY.changeNum(delta, total)} · Forkcast rates it ${way}: ${reason}`,
  changeLevel: (what, delta, _gws, reason, total = false) =>
    `${what} · ${COPY.changeNum(delta, total)} · Forkcast rates them level: ${reason}`,
  /** A lineup change (a sub, the armband, a reset): its GWs' points (gw: one GW or a list), as a gain or a loss. */
  lineup: (what, gw, delta, _label) =>
    `${what}${[].concat(gw).length > 1 ? ` (${gwList([].concat(gw))})` : ''} · ${pts(delta)} pts`,
  /** …of one GW after GW A: the GW said with it ("Saka captain in GW8"). */
  inGw: (what, gw) => `${what} in GW${gw}`,
  /** Two subs swapped (ahead.sub): the bench order they make, [[name, n]] ("Bench order: Walle Egeli 1st, Murillo 3rd";
   *  n counts subs after the keeper). */
  benchOrder: (subs) => `Bench order: ${subs.map(([name, n]) => `${name} ${ORD(n)}`).join(', ')}`,
  /** A week's Roll rule (memory.pinRoll; owner, 2026-10-13: a suggested plan's + keeps that week exactly its choice):
   *  "GW8 roll", the Roll row's and plan row's words (planRoll), or with k moves of yours kept there "GW8 frozen"
   *  (owner, 2026-10-22: not "lock", the plan length's padlock and FPL's price lock). A noun, as named in a toast too
   *  ("Vuskovic in your plan · GW8 roll removed"). */
  // ("locked", the GW tile's lock: review 7, 2026-11-02, "frozen" read as jargon)
  rollRule: (gw, k = 0) => (k ? `GW${gw} locked` : COPY.planRoll(gw)),
  /** A Roll + in a week with nothing to take back (ahead.addPlan): the rule it made and what it does. */
  rollMade: (gw) => `${COPY.rollRule(gw)} in Your rules: no transfer in GW${gw} until you take one`,
  /** The retired Auto-plan segments (ahead.gwModes): "Off", "FT only", "Up to −4", "Up to −8" (the solver's own cap);
   *  one line each (owner, 2026-10-08). "FT only" still names a hits rule of 0 (freeOnly, gwNote, memory.ruleText). */
  segFreeOnly: 'FT only',
  /** Settings → Hits (owner, 2026-10-12; ahead.hitsChoices): the hits Forkcast may take a week, every week, one
   *  setting: its heading, its segments ("None", "−4", "−8"), the line under it, its toast's subject and the rule it is
   *  (memory's derived 'hits' pin). */
  // ("a week" read as a duration, "Its … take no more" pointed two phrases back)
  hitsHead: 'Most hits per GW',
  hitsSeg: (n) => (n === 0 ? 'None' : `${MINUS}${E.HIT_COST * n}`),
  hitsNote: "Forkcast's suggestions and the transfers it adds stay within this.",
  hitsMax: (n) => (n === 0 ? 'Hits: none in any week' : `Hits: up to ${MINUS}${E.HIT_COST * n} a week`),
  /** Settings → Plan ahead (owner, 2026-10-14): how many GWs Forkcast plans from the next deadline (planWeeks): its
   *  heading, segments, the line under it, and the one line why the locked options can't be picked (meta.locked). */
  aheadHead: 'Plan ahead',
  aheadSeg: (n) => (n === 1 ? '1 week' : `${n} weeks`),
  aheadNote: 'The GWs after your plan show a lock at the top.',
  // Settings → Solver gap (owner, 2026-11-03): how close to the best the solver must prove its plan, this GW and later
  gapHead: (later) => (later ? 'Solver gap · later GWs' : 'Solver gap · this GW'),
  gapSeg: (g) => (g > 0 ? `${+(g * 100).toFixed(2)}%` : 'Exact'),
  gapNote: 'A looser gap plans faster; the plan may then be that much short of the best.',
  // Settings → Solve ahead (sheets/you.js aheadCtl)
  presolveHead: 'Solve ahead',
  presolveSeg: (on) => (on ? 'On' : 'Off'),
  presolveNote:
    'On: what you are likely to tap next, and the next week, is planned before you tap, so it shows at once. Off: Forkcast plans only what you ask for.',
  aheadLocked: "Options with a lock aren't available on this Forkcast.",
  /** A GW past your plan, tapped on the GW switcher (ahead.js edgeTicks): how to plan it, or that its length is locked. */
  weekOff: (gw, n) =>
    `Your plan covers ${COPY.aheadSeg(n)}. To plan GW${gw}, ${COPY.settingsDoor}, then ${COPY.aheadHead}.`,
  weekLocked: (gw) => `GW${gw} is past your plan, and longer plans aren't available on this Forkcast.`,
  hitsUpTo: (n, gw) => `Up to ${MINUS}${E.HIT_COST * n} in GW${gw}`,
  defaultHits: (n, gw) =>
    num(n) === null ? `When hits pay in GW${gw}` : `Up to ${MINUS}${E.HIT_COST * n} in GW${gw} (default)`,
  /** One name for a hits rule of 0, the retired Auto-plan segment's ("FT only"), on the chip toasts that take it off or
   *  bring it back (ahead.autoRuleName) and its rule chip and note (memory.ruleText). */
  freeOnly: (gw) => `${COPY.segFreeOnly} in GW${gw}`,
  /** A Wildcard or Free Hit week, said over its changes in the Week sheet (ahead.drawWeek; every transfer is free
   *  there). */
  chipWeek: (chip, gw, ftNext = null) => `${chipName(chip)} GW${gw}: ${chipWeekWhat(chip, gw, ftNext)}.`,
  /** A Free Hit or Wildcard week's moves as the squad they make, the week line's second line ("Wildcard +14.7" over "8
   *  changes"). */
  nChanges: (n) => plural(n, 'change'),
  /** A GW tile's struck points, your team's as it is, without your transfers (owner, 2026-10-26): "~~60.0~~ 61.8 xP", a
   *  shop's was-price (ahead.renderRail, tickWas), spoken "60.0 points without your transfers". */
  tileWas: (pts) => `${pts} points without your transfers`,
  /** A bring-in's changes to a Wildcard or Free Hit week's squad, ending its moves line (ahead.inWords): "1 change to
   *  your Free Hit" (not the chip's own "12 transfers, no hit" count). */
  chipChanges: (chip, n) => `${plural(n, 'change')} to your ${chipName(chip)}`,
  /** …and the rule a chip planned there takes off with it (its verdict toast): "Up to −4 in GW6 removed"; the chip
   *  taken off brings it back (ahead.chipOff): "Up to −4 in GW6 back". */
  chipRemoves: (rule) => `${rule} removed`,
  /** A chip planned in a week that played another, as a taken plan's toast names it (ahead.chipWords). */
  inPlaceOf: (what, chip) => `${what} in place of ${chip}`,
  chipBack: (rule) => `${rule} back`,
  /** A week's "FT only" rule described (memory.ruleOf, an older plan's per-week rule read back). */
  gwNote: { free: (gw) => `${COPY.segFreeOnly} in GW${gw}.` },
  /** …the same in a verdict (the edit's toast, a chip's line). */
  hitForbiddenShort: (f) =>
    `the plan takes ${hitsWords(f.hits)} in GW${f.gw} ${f.allowed ? "Forkcast didn't plan for" : "your rules don't allow"}${
      f.cause === 'relief'
        ? ' (no plan without it)'
        : f.cause === 'moved'
          ? ` (planned in ${gwsWords(f.from)}; FPL uses free transfers first)`
          : ''
    }`,
  /** The one button that brings him in, under the line naming its moves: Add a player's week; no name on the money
   *  toast's action, which names him already. */
  bringIn: (name, gw) => `Bring in ${name ? `${name} ` : ''}from GW${gw}`,
  /** A Wildcard or Free Hit week's bring-in (ahead.wishPin): him in that week's chip squad, the rest the solver's. */
  bringInChip: (name, gw, chip) => `Bring ${name} into your GW${gw} ${chipName(chip)}`,
  /** Add a player's title, and its footer link with "…". */
  bringInSheet: 'Bring in a player',
  /** Its door at the week line's right end (ahead.js bringDoor). */
  bringInShort: 'Bring in' /* its "…" a "›" (m-ahead.css .ah-door::after; "…" only a cut word) */,
  /** The week line's Chips… door and sheet (ahead.chipsDoor, sheets/chips.js): title, spoken label, the line under the
   *  title (the shared no-chip baseline and each number's span), and each row's name and one fact
   *  (chipStates). */
  chipsDoor: 'Chips' /* as Bring in's: "›" drawn, FPL's own word */,
  chipsIn: (gw) => `Chips in GW${gw}`,
  chipsSaid: (gw, chip = null) => (chip ? `Chips in GW${gw}, ${chipName(chip)} planned` : `Chips in GW${gw}`),
  chipsSub: (gws) => `Points over ${span(gws)}`,
  /** All chip comparisons share the no-chip plan for the selected week. */
  chipNoChip: 'no chip',
  chipOn: (c) => `${chipName(c)} ✓`,
  chipByForkcast: 'By Forkcast · Take it off',
  chipMoveHere: (gw) => `In GW${gw} · Move it here`,
  chipInstead: (c) => `Instead of ${chipName(c)}`,
  chipVsIt: 'it',
  chipBestHere: 'Its best week',
  /** Another week's gain uses the same no-chip baseline as this week's. */
  chipBestAt: (gw, delta = null) => `Best week: GW${gw}${delta != null ? `\u00a0${fmt.signed(delta)}` : ''}`,
  chipVs: (vs) => `vs ${vs}`,
  /** The weeks of its half after the plan's last, never looked at, said with a clear best week too (owner, 2026-10-22). */
  chipAfter: (after) => `weeks after GW${after} aren't planned`,
  /** A row's fact and what follows it, joined once (sheets/chips.js factOf). */
  chipFact: (...parts) => parts.filter(Boolean).join(' \u00b7 '),
  /** A Wildcard or Free Hit choice's Why sheet: the chip it spends and when the next one comes (the second half's first
   *  GW: ahead.halfEnd); "Uses your last Free Hit" in the second half. */
  chipUses: (chip, next = null) => (next != null ? `Uses your ${chip}; next one GW${next}` : `Uses your last ${chip}`),
  /** Name the gameweek being checked, without an ambiguous '3 of 3 weeks' counter. */
  chipBestPlanning: (gw) => `Checking GW${gw}…`,
  /** …when the best week doesn't beat the runner-up (`next`, its gain `runner`; none in: not playing it) by more than a
   *  toss-up (engine.verdictLabel's 'coin'), and the weeks of its half after the plan's last (`after`) never looked at.
   *  The noise itself is Dev mode's: the words say the toss-up, never its points. */
  chipNoBestName: 'No clear best week',
  /* `bare`: the weeks without their gains (a Wildcard's or Free Hit's row, whose number is vs rolling: those gains are
   *  the pre-solves' against not playing it, which pick its best week). */
  chipNoBest: ({ gw, delta, next, runner }, after = null, bare = false) =>
    `${COPY.chipNoBestName}: GW${gw}${bare ? '' : ` ${fmt.signed(delta)}`} ${
      next == null
        ? 'is too close to not playing it'
        : `and GW${next}${bare ? '' : ` ${fmt.signed(runner)}`} are too close to call`
    }${after != null ? `. ${COPY.chipAfter(after).replace(/^w/, 'W')}` : ''}`,
  chipNoGain: 'No week gains',
  chipPlayed: (gw, back = null) => `Played${gw != null ? ` GW${gw}` : ''}${back != null ? ` · back GW${back}` : ''}`,
  /** Chips…'s row of a chip you played in that week. */
  chipTakeOff: 'Take it off',
  /** …and its wait, verb first (COPY.waitWord, every solve's): Add a
   *  player's "Planning GW7 · 2 of 4 weeks" (week in flight, its place among the weeks needing a solve), clock after it
   *  (ahead.clockText); the Week sheet's suggested plans, "Planning GW8 · 3 of 9 plans" (`of` 'plan'); the week line's
   *  second line the same, "Planning GW8 · 3 of 9" where it doesn't fit (`of` null), "Planning · 3 of 9" where that
   *  doesn't either (`gw` null). */
  planningWeek: (gw, i, n, of = 'week') =>
    `${COPY.waitWord}${gw != null ? ` GW${gw}` : ''} · ${i} of ${of ? plural(n, of) : n}`,
  /** Add a player's line when no week works, as its pills say: every check failed (each "offline": no connection),
   *  every week not possible, else each pill's own reason. */
  weeksUnplanned: (offline) => `Couldn't plan the weeks${offline ? ': no connection' : ''}. Try again in a minute.`,
  noWeekPossible: (gws) => `No plan brings him in during ${span(gws)}.`,
  noWeekWorks: 'No week works: each week above says why.',
  /** FPL's club limit by its own number (engine.MAX_PER_CLUB) and the way out. */
  club: (count, club, gw) =>
    `GW${gw} would have ${count} ${club} players; FPL allows ${E.MAX_PER_CLUB}. Sell one of them first.`,
  /** …as a list row or week pill says it: "3 from ARS". */
  clubFull: (club) => `${E.MAX_PER_CLUB} from ${club}`,
  /** No plan has it, with "Your plan is unchanged." after it. */
  noPlan: (gw) => `No plan fits that from GW${gw}.`,
  unchanged: 'Your plan is unchanged.',
  infeasible: (gw) => `${COPY.noPlan(gw)} ${COPY.unchanged}`,
  /** A heal that can't keep every rule: the rules stay, the plan is the last one that worked. The choice named as its
   *  row says it (ahead.rowName: "Scott → Groß · GW6"); "rule" only for what Your rules lists. */
  rulesClash: (stuck, what, why = null) =>
    `No plan keeps ${stuck ?? 'all your choices'}${what ? ` with “${what}”` : ''}${why ? `: ${why}` : ''}. Your plan is unchanged. Remove one, or Undo.`,
  /** …for an edit that adds no rule (a removal, Reset plan, "Without …"): its own words, then what the rules left can't
   *  keep, as the solver said it (ahead.clashParts): "Calafiori → Hill removed: no plan keeps your GW9 choices (Leno →
   *  Raya and João Pedro → Evanilson). Your plan is unchanged. Remove one, or Undo." */
  dropClash: (said, stuck, why = null) =>
    `${said ? `${said}: no` : 'No'} plan keeps ${stuck ?? 'your other choices'}${why ? `; ${why}` : ''}. Your plan is unchanged. Remove one, or Undo.`,
  /** The week the solver found no plan for and your choices there: "your GW9 choices (Leno → Raya and João Pedro →
   *  Evanilson)". */
  choicesAt: (gw, names) => `your GW${gw} choices (${andList(names)})`,
  /** The Week sheet's status row (its first words the week line's second line) while that failure stands
   *  (ahead.clashLine): what the solve couldn't keep ("Groß in GW6", else all of these) with the choice that broke it
   *  ("Keep Scott · GW6"). Its Removes are on the row; the toast's Undo is gone by then, so the row never offers it. */
  rulesStuck: (what, by, why = null) =>
    `No plan keeps ${what ?? 'all of these'}${by ? ` with ${by}` : ''}${why ? `: ${why}` : ''}. Remove one.`,
  /** Why the week the solver found no plan for has none (api/mobile.py _road_error's `why`: rolling._why_unsolvable,
   *  `short` in £0.1m): "they need 4 transfers in GW9, where 3 are allowed", "they need £0.4m more than you have", or
   *  both; null when nothing lifts it. */
  clashWhy: (why, gw) => {
    const xf =
      why?.transfers != null ? `${why.transfers} transfers in GW${gw}, where ${why.allowed} are allowed` : null;
    const money = why?.short ? `${fmt.money(why.short / 10)} more than you have` : null;
    return xf || money ? `they need ${xf && money ? `${xf}, and ${money}` : xf || money}` : null;
  },
  unfinished: "Forkcast couldn't finish planning that. Your plan is unchanged.",
  pinClash: (name, keepTo, sellGw) =>
    `Keeping ${name} through GW${keepTo} clashes with selling him in GW${sellGw}. Which one?`,
  /** The journal's notes of a forecast update you kept your plan over (memory writes them). */
  kept: 'New forecast: no change worth making',
  keptLocked: (gw) => `The new forecast changes GW${gw}, which is locked in. Your plan stays`,
  keptOver: 'Kept your plan after a forecast update',
  /** What a new forecast changed in the suggested plan (memory.forecastChange), the week line's second line and a Week
   *  sheet row: GW A's moves in words, then the later weeks' count ("New forecast: GW6 Scott → Le Fée (was Groß) · 2
   *  changes in GW7–9"). */
  newForecast: (A, gwA, later, held = false) =>
    `New forecast${held ? ', best plan' : ''}: ${[gwA ? `GW${A} ${gwA}` : null, later].filter(Boolean).join(' · ')}`,
  /** What a choice takes back of your rules (ahead.takenBack: an alternative, Roll), named as their chips say them
   *  (ruleOf), on the line and in the sheet that asks first alike; taken back = the plan no longer keeps them. */
  altClash: (words) => `${words.join(', ')} removed`,
  removedRules: (n) => `Removed ${n} rule${n === 1 ? '' : 's'}`,
  ...priceWatchCopy,
  /** Add a player's row for one of week g's squad (sheets/wish.js): "In your team" when he is in your FPL team now,
   *  else only the plan buys him by then. */
  inYours: (inTeam, gw) => (inTeam ? 'In your team' : `In your GW${gw} plan`),
  /** GW A's countdown as VoiceOver says it (ahead.deadlineInfo's `said`): its two largest parts in words, the visible
   *  text unchanged. */
  leftSaid: (d, hr, m, s) =>
    `${d ? `${plural(d, 'day')} ${plural(hr, 'hour')}` : hr ? `${plural(hr, 'hour')} ${plural(m, 'minute')}` : `${plural(m, 'minute')} ${plural(s, 'second')}`} left`,
  ...priceMorningCopy,
  ...weekCopy,
});

/** GW A under way, the 15 FPL published for it (the bundle's entry.published, never the entry's own picks) against GW
 *  A's week as the plan has it (a ViewWeek), squad only (start / bench and the armband are spoken only): the same 15,
 *  FPL's players the plan hasn't paired by position with the plan's (engine.pairMoves), or COPY.live while FPL has
 *  published none (once it does, the bundle plans from the GW after). */
export function liveCheck(published, week, L) {
  const fpl = published?.gw === week.gw ? ids([...(published.xi || []), ...(published.bench || [])]) : [];
  if (!fpl.length) return COPY.live(week.gw);
  const pairs = E.pairMoves(
    week.squad.filter((p) => !fpl.includes(p)),
    fpl.filter((p) => !week.squad.includes(p)),
    L,
  );
  if (!pairs.length) return COPY.liveMatch(week.gw);
  const names = (k) =>
    pairs
      .map((m) => m[k])
      .filter((p) => p != null)
      .map((p) => L.name(p));
  return COPY.liveDiff(week.gw, names('in'), names('out'));
}
