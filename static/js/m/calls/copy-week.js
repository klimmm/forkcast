// Wording for the week, ticket, transfer choices, and plan notices.

import { fmt, plural } from '../../ui.js';
import { COPY } from './copy.js';
import { WORDS, andList, pts, rankOrd, rankShort, setsRow, setsSaid, signedMoney, span } from './helpers.js';

export const weekCopy = {
  /** An older plan's frozen week as plan memory still reads one (Freeze is gone: normalizeAccepted thaws them, so it is
   *  never said). */
  frozenEdit: (gw, at = null) => `GW${gw} is frozen${at ? ` (${at})` : ''}.`,
  /** You → Reset plan (ahead.resetPlan): the toast, with Undo. */
  planReset: 'Plan reset: your team as it is, no rules or transfers of yours.',
  /** The pitch's Reset plan pill, as VoiceOver names it: what ahead.resetPlan resets (memory.reset: your document as a
   *  new team's, Settings → Hits with it; this browser's later lineups). */
  resetAll: 'Reset all weeks',
  planResetSaid:
    'Reset all weeks: take off every transfer, chip, rule and lineup of yours, and set Hits back to its default',
  /** The pitch's one Reset where your viewed GW's lineup and your plan both have something to take back (owner,
   *  2026-10-29: top-left corner): its words "Reset ⌄", as VoiceOver names it, and its choice sheet, each row what it
   *  takes back (planResetSaid's words for the plan). */
  resetSaid: (g) => `Reset: your GW${g} lineup or your whole plan`,
  resetTitle: 'Reset',
  resetLineupName: (g) => `Reset GW${g} lineup`,
  resetLineupWhat: (g) => `The plan's best lineup in GW${g} again; your transfers stay`,
  resetPlanWhat: 'Every transfer, chip, rule and lineup of yours off; Hits back to its default',
  /** The suggested plans' label, once (the Week sheet's plans heading and the pitch's hidden choices heading; `lead`
   *  plansHead; uppercase by CSS): rows come best first once none still checks, said by no tag; the weeks its numbers
   *  count (gws: valuedOver), "Suggested plans · GW8–9"; then what they count against, `vsPlan` planVs's words ("· vs
   *  no transfers", "· vs your plan"; true / false say "your plan" / "rolling"). Closed: "Suggested plans" alone
   *  (owner, 2026-10-13). */
  // (`short`: fewer weeks than the plan's window, said so, "GW12–13 only": review 7, 2026-11-02, a GW12 +1.3 next to a
  // GW10 +1.2 counts fewer weeks)
  suggested: (gws = null, vsPlan = null, lead = 'Suggested', short = false) =>
    `${lead}${gws?.length ? ` · ${COPY.valuedOver(gws)}${short ? ' only' : ''}` : ''}${vsPlan === null ? '' : ` · vs ${typeof vsPlan === 'string' ? vsPlan : vsPlan ? 'your plan' : 'rolling'}`}`,
  /** The suggested plans (owner, 2026-10-11): each week's choices (ahead.plansOf) under "Suggested plans", ranked by
   *  their numbers, each against rolling (the Roll row, no number); a row is the week's own moves alone ("GW7 Kayode →
   *  Vuskovic", none: "GW7 roll"; the + takes this week only: planTake) and its number; on the pitch, a place's "⋯ N
   *  more" (placeMore) for the choices it has no room for. A choice whose solve failed keeps its row, no number, with
   *  why (planFailed; a solve that found no plan keeping your rules says so, not "couldn't plan"). */
  plansHead: 'Suggested plans',
  planRoll: (g) => (g == null ? 'Roll' : `GW${g} roll`),
  /** A plan row's + and its Why sheet's button: "Take GW7 Scott → Dewsbury-Hall" (its week alone: ahead.planTake). */
  planTake: (head) => `Take ${head}`,
  /** …its toast's action before Undo (ahead.addPlan, every way a choice is taken; owner, 2026-10-21): the transfer's
   *  Why sheet, as a tap on his IN card opens it. */
  whyAct: 'Why',
  /** In a week with transfers of yours a plan row draws only what it adds, then what its + takes back of yours: "GW7
   *  Scott → Dewsbury-Hall instead of Scott → Xhaka", "GW7 roll instead of Scott → Xhaka"; one that only drops some,
   *  "GW7 without Saka → Palmer". */
  planInsteadOf: (moves) => `instead of ${moves}`,
  planWithout: (moves) => `without ${moves}`,
  /** Why a plan's moves go together, read off its solved road (ahead.openPlanWhy): "Neto's sale makes room: Palmer is
   *  your 3rd CHE player". */
  planRoom: (sold, buy, n, club) => `${sold}'s sale makes room: ${buy} is your ${fmt.ordinal(n)} ${club} player`,
  planFailed: (why) =>
    ({
      offline: "can't plan it offline",
      nofit: 'Forkcast found no plan that keeps your other weeks',
      infeasible: 'no plan keeps your rules with it',
    })[why] ?? "Forkcast couldn't plan it, trying again soon",
  /** A choice whose solve failed, under its card in a player's place (the Week sheet's row says planFailed in full). */
  planFailedShort: (why) =>
    ({ offline: 'offline', nofit: 'no plan fits', infeasible: 'breaks your rules' })[why] ?? "couldn't plan",
  /** The card behind (ahead.renderDecks; owner, 2026-10-20): a pair's second tab, a player's place (its stack's label,
   *  header, notes, bar), the week's Roll locked beside the goal. A choice of several moves lit on several tabs: each
   *  tab its part mark, "1/3" (the main), "2/3", "3/3" (owner, 2026-10-22), read "part 2 of a 3-transfer plan, +5.8
   *  points vs rolling", never as that one player's sale. */
  placeOf: (name) => `Replace ${name}`,
  /** The marks on the pitch (ahead.renderDecks; owner, 2026-10-23; forkcast/research/studies/design_marks/DECISION.md): a take's words,
   *  "Swap", "Swap both", "Swap all 3", spoken by a place's card ("Swap both: …", swapSaid; the pitch's plates take
   *  nothing: owner, 2026-10-25); a move said "Kayode out, Truffert in"; the best plate's label, "Best this week: …"; a
   *  plan's tag in another row, never its number twice; a place's first choice's plate where nothing there beats
   *  rolling, or your plan in a week of yours (placeNoneSaid's `vs`). */
  swapGo: (n) => (n > 2 ? `Swap all ${n}` : n === 2 ? 'Swap both' : 'Swap'),
  /** A plan's plate over its sellers in one row, the buys of its sellers in other rows counted (owner, 2026-10-25):
   *  "Rice & 2 more +5.0 xP Swap all 3"; each of those keeps his ring and his tag. */
  planMore: (n) => `& ${n} more`,
  swapSaid: (pairs, num = null) =>
    `${COPY.swapGo(pairs.length)}: ${pairs.map(([o, i]) => `${o} for ${i}`).join(', ')}${num ? `, ${num}` : ''}`,
  moveSaid: (out, inn) => `${out} out, ${inn} in`,
  // (`move`: the best move beside a chip's token, the week's best: never two "Best this week"; owner, 2026-10-25)
  bestSaid: (moves, num, move = false) =>
    `Best ${move ? 'move ' : ''}this week: ${moves.length > 1 ? `${moves.length} transfers, ${num}: ${moves.join('; ')}` : `${moves[0]}, ${num}`}`,
  partSaid: (mine, others, move = false) =>
    `Part of the best ${move ? 'move ' : ''}this week: ${mine}${others.length ? `, with ${others.join('; ')}` : ''}`,
  placeNoneSaid: (name, n, vs = null) =>
    `${name}: ${plural(n, 'choice')} for his place, none better than ${vs ?? 'rolling'}. Shows ${n === 1 ? 'it' : 'them'}`,
  placeSwap: 'Swap',
  /** A take's one word wherever it is drawn (owner, 2026-10-28): "Swap" ("Swap both", "Swap all 3") for its transfers,
   *  "Roll" for a Roll, "Take" for a chip alone; on the place's header and line, the best move's ink token, the Week
   *  sheet's row and the Why sheet's button. */
  takeWord: (n, chip = false) => (n ? COPY.swapGo(n) : chip ? 'Take' : 'Roll'),
  /** The week's best move as a token beside the goal, first in its stack (ahead.tokensOf; owner, 2026-10-26):
   *  "Evanilson +1.6", said "Best move this week: …, shows his choices". */
  showsChoices: 'shows his choices',
  /** Who a take's re-picked lineup benches (ahead lineupMoved). */
  toBench: (names) => `${names.join(', ')} to bench`,
  /** The header's total's change after an edit, named apart from a week's "vs rolling" (renderTotal). */
  totalChange: 'total',
  /** …a chip's token while the Why sheet is hidden (ahead WHY_SHEET): it opens the Week sheet, its row's + plays it. */
  showsWeek: "shows the week's plans",
  /** The week's runner-up token's name (ahead.js tokensOf; the owner, 2026-10-29), as bestSaid says the best's. */
  nextSaid: (moves, num) =>
    `Next best this week: ${moves.length > 1 ? `${moves.length} transfers, ${num}: ${moves.join('; ')}` : `${moves[0]}, ${num}`}`,
  /** …a multi-move best's plate: it opens that plan's Why sheet, whose one button takes it. */
  showsWhy: 'Shows why',
  /** The best token's spoken name where its tap takes (ahead.tokensOf): its visible verb first. */
  bestSwapSaid: (said) => `Swap. ${said}`,
  /** His card's chip spoken (priceProgress): "Predicted progress +26.4%". */
  progressSaid: (text) => `Predicted progress ${text}`,
  /** The £↓ beside it, where a drop takes your sale down as well, and it spoken, step in tenths: "sale −£0.1m". */
  saleDrops: '£↓',
  saleSaid: (step) => `sale ${signedMoney(step)}`,
  /** A buy of yours's plate (ahead.swapPlate; owner, 2026-10-26): the player you sold, said "Keep Gabriel, not Justin,
   *  +0.8 points vs your plan". */
  keepSoldSaid: (sold, buy) => `Keep ${sold}, not ${buy}`,
  /** The ✕ on the best move's token (ahead.js renderDecks; owner, 2026-11-02): its buy refused in this week alone. */
  notBuySaid: (buy, g) => `Not ${buy} in GW${g}: the next best move`,
  /** A pair card's note, its other moves (ahead.noteOf): "also Semenyo → Palmer, Cunha → Rice". */
  placeAlso: (moves) => `also ${moves.join(', ')}`,
  placeChoices: (n) => `${plural(n, 'choice')} for his place ›`,
  placeInstead: 'What could go there instead', // a row to his place, its › drawn (.m-nav)
  placeSaid: (name, n, best) =>
    `${name}: ${plural(n, 'choice')} for his place${best ? `, best ${best}` : ''}. Shows them`,
  placeNow: 'Now',
  placeYours: 'Yours',
  placeRemove: 'Remove',
  placeKeep: 'Keep',
  /** The veto on the card of a player you don't have (sheets/player.js ruledSeg), "Not", as the rule chip ("Not Groß ·
   *  GW8") and the swipe say it. */
  placeKeepSaid: (name, g) => `Keep ${name} in GW${g}: no transfer sells him`,
  // a card's corner marks (ahead renderDecks: cardMarks): × his place, the lock a GW Keep of him (owner, 2026-11-02)
  cardOutSaid: (name, g) => `Replace ${name} in GW${g}: his choices`,
  cardNoBuy: (name, g) => `No buy fits ${name}'s money in GW${g}`,
  cardLockSaid: (name, g, on) =>
    on ? `${name} kept in GW${g}. Unlock` : `Lock ${name} in GW${g}: no transfer sells him`,
  /** A Keep that leaves your plan as it is (ahead.keep), from his place or his card's Force keep, whichever Keep of his
   *  it remakes: what it changed, the suggestions. */
  keptFromChoices: (name, when) => `${name} kept${when}: suggestions won't sell him`,
  keepIn: (name, g) => `Keep ${name} in GW${g}`,
  placeRemoveSaid: (out, inn) => `Remove ${out} to ${inn} from your plan`,
  placeCantPlan: "can't plan",
  /** A move of a pair the week can't make alone (ahead.plansOf `needs`): the pair's sales that make it fit, "needs
   *  Kayode's sale" (its card's note in his place; its Week sheet row and spoken line after what it lacks alone,
   *  ahead.problemShort's "£1.2m short"). */
  needsSale: (names) => `needs ${andList(names.map((n) => `${n}'s`))} ${names.length > 1 ? 'sales' : 'sale'}`,
  placeNth: (n) =>
    `a ${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 > 3 ? 0 : n % 10]} transfer`,
  placeMore: (n) => `${n} more ›`, // "⋯" is a row's menu (Bring in's, his card); a next page reads as the bar's ›
  /** A place's last slot (ahead.drawPlace; owner, 2026-10-27): Bring in… at his position, for a player its cards don't
   *  offer. */
  placeOther: 'Bring in…',
  placeOtherSaid: (name, gw) => `Other players for ${name}'s place: Bring in… in GW${gw}`,
  placeAll: (n) => `All ${n} choices`,
  placeAt: (i, n) => `${i} of ${n}`,
  /** …its bar's second line: what its numbers are, "Gain vs rolling · GW8–11" (owner, 2026-10-22); while what they
   *  count against is still checked (ahead.plansVs null), its weeks alone. */
  placeNumbers: (vs, gws) => `${vs ? `Gain vs ${vs} · ` : ''}${span(gws)}`,
  /** Your Roll, the week's status beside the goal (ahead.emptyHead, statusTok), alone: no "until you take a move" under
   *  it (owner, 2026-10-26). */
  rollingOn: 'Rolling ✓',
  /** The week's status beside the goal (ahead.statusTok; owner, 2026-10-26): its words, then where its tap goes,
   *  "Rolling; opens GW9 transfers". */
  statusSaid: (said, g) => `${said}; opens ${COPY.weekTitle(g)}`,
  /** The Roll row's Why sheet in a week you roll: nothing to take, so no Take there (owner, 2026-10-22: "+" only where
   *  it would change something). */
  rollAlready: (g) => `Your plan makes no transfer in GW${g} already`,
  /** A roll's Why sheet: the free transfers rolling leads to, "4 FT in GW9" (rollKeeps), at FPL's cap (engine.nextFt
   *  adds none) that it adds none. */
  rollCapped: (ft, gw) => `${ft} FT already, the most: rolling adds none in GW${gw}`,
  /** A move's Why sheet: the next GW's free transfers in the plan you have, then without the move (ahead.whyFacts):
   *  "GW9: 3 FT, not 4". */
  /** …the sub of a move's Why sheet in a week of two or more transfers, which has no number of its own (owner,
   *  2026-10-22: no row numbers). */
  whyOneOf: (gw, n) => `GW${gw} · one of ${n} transfers: the week's number is on its line`,
  ftWithout: (gw, ft, without, n = 1) =>
    `GW${gw}: ${ft} FT (${without} without ${n > 1 ? `these ${n} transfers` : 'this transfer'})`,
  /** …on the pitch the week's status beside the goal (ahead.emptyHead, statusTok), its Week sheet row with no + either. */
  noTransferMade: 'No transfer made',
  /** The strip's answer, in every week you can change (owner, 2026-11-05, design_1105b A, "like save more"): Forkcast's move
   *  under its title, a week it saves, or your moves with nothing to add. */
  answerMove: 'Make this transfer',
  /** The suggestion card's green button, at its right: FPL's word for the act, the one the card, its header and its
   *  take-back say ("Swap" beside "1 transfer made" and "Save your free transfer"; card audit 2026-11-10). */
  swap: 'Transfer',
  showAnother: 'Show another',
  noOtherPurchase: 'No other transfer fits.',
  noTransferSuggested: (n) => (n ? 'Make no more transfers this week' : 'Make no transfers this week'),
  showATransfer: 'Show a transfer',
  /** The card's take-backs, each saying what it takes back (owner, 2026-11-05, "fix undo / reset buttions signs and theier
   *  meaning and wording"): this week's transfers, or the card before your Show another. */
  undoSwaps: (n) => (n === 1 ? 'Undo transfer' : 'Undo last transfer'),
  previous: 'Previous',
  undoLast: 'Undo',
  onToWeek: (g) => `On to GW${g}`,
  showSuggestion: 'Show suggestion',
  /** The card's one number's words, at its left (owner, 2026-11-09, design_1109a slip): the move's points over the weeks
   *  shown against `vs`, what it counts against (card audit 2026-11-10: "vs saving it for later" named no "it", and on a
   *  pay-back saving was no choice): vsSaving where a free transfer is left to save, else planVs's. */
  vsNext: (n, vs) => `${n === 1 ? 'Next week' : `Next ${n} weeks`}, vs ${vs}`,
  vsSaving: 'saving a free transfer',
  /** The week card's Bring in: one of its two buttons, or its links row's door where both are taken (screen-ticket.js). */
  bringInPlayer: 'Bring in a player',
  /** The card while the pitch asks who he replaces (design_1109a slip): "B.Fernandes → ?", the ask under it. */
  bringWho: (name) => `${name} → ?`,
  subWho: (name, benched) => (benched ? `Swap ${name} with ?` : `${name} off for ?`),
  subTap: 'Tap the player he swaps with',
  bringTap: 'Tap the player he replaces',
  bringCancel: 'Cancel',
  /** A place on the pitch the card's swap would change, said. */
  boardSaid: (name, out) => `${name} would come in for ${out}`,
  boardBench: (name) => `${name} would go to the bench`,
  playAChip: 'Play a chip',
  answerSave: (ft) => (ft > 1 ? 'Save your free transfers' : 'Save your free transfer'),
  answerDone: 'Nothing more to do this week',
  /** The band's number's scope and its toss-up (ahead tokensOf; owner, 2026-11-03, design_1103b): "· 4 GW", "Close call". */
  overGws: (n) => `· ${n} GW`,
  closeCall: 'Close call',
  /** A lineup of yours that leaves a suggested buy on your bench (the buy takes the slot of the player he replaces:
   *  ahead.asTaken), said in the lineup edit's toast and in his place's bar: "Palmer would start on your bench". */
  onYourBench: (names) => `${andList(names)} would start on your bench`,
  /** …and a Wildcard or Free Hit it lowers or takes off the pitch (its squad played in your lineup's places). */
  chipLineup: (chip, g) => `${chip} counted with your GW${g} lineup`,
  /** What a plan counts against, said on its heading, row and Why sheet ("· vs no transfers": your team as it is, every
   *  week rolled; "· vs your plan" once your plan has a transfer in any week), and its Why sheet's two sides. */
  planVs: (mine = false) => (mine ? 'your plan' : 'no transfers'),
  /** The ?solves=1 panel's words for your plan's solve with nothing of yours added (memory/live-heal.js runHeal). */
  healNone: 'no transfers added',
  /** Under the hold a plan counts against rolling (ahead.plansOf; owner, 2026-10-19: "Gain over rolling"): its row,
   *  heading and Why sheet say so; the Roll row is what they count against (spoken, no number); a +'s toast says no
   *  number (owner, 2026-10-27), nor a × that rolls the week again; what your total moves by is the header's change,
   *  and the Why sheet says it where that differs (planAdds, totalMoved). */
  planVsRoll: 'rolling',
  planRefSaid: 'what the plans count against',
  planAdds: (delta) => `Your total: ${pts(delta)} when you take it`,
  /** A taken move's Why sheet, under its number vs rolling where your total moved by another amount: what that total
   *  counts it against, in the plans' words (planVs: "no transfers", "your plan"). One line: the take's toast says the
   *  number alone. */
  totalMoved: (delta, mine = false) =>
    `Your total moved ${pts(delta)}: vs ${mine ? 'your plan without it' : COPY.planVs(false)}, not vs rolling`,
  /** A choice's Why sheet, what its number counts after its week (ahead.countedAfter): its head, the roll's plan named,
   *  and a plan's line, "Rolling: GW9 Saka → Palmer · GW11 Rice → Wirtz", one that makes no later move "no transfers". */
  countedAfter: (g) => `Counted after GW${g}`,
  countedRoll: 'Rolling',
  countedLine: (name, weeks) => `${name}: ${weeks.length ? weeks.join(' · ') : 'no transfers'}`,
  /** A Wildcard or Free Hit choice's Why sheet, its changes (ahead.squadChanges): a player a Keep of yours holds in its
   *  squad. */
  keptRule: 'kept: your rule',
  /** A plan row's + in your Wildcard or Free Hit week whose choice plays none: the chip off. */
  chipTakenOff: (chip, gw) => `${chip} in GW${gw} taken off`,
  /** The week line's words (ahead.renderLine; owner, 2026-10-19: one line above the pitch, your transfers on it as IN
   *  cards): how many more notices than the one it shows; GW A under way (the head every live sentence starts with);
   *  your week's transfers, "1 transfer" over "Out: Saka"; its sheet's title, "GW8 transfers". */
  moreNotices: (n) => ` · +${n}`,
  /** GW A's lineup on the pitch where it differs from the one set in FPL (ahead.fplSets): the week line's notice names
   *  whom to start (setsSaid); its Week sheet row says only what is true (FPL's team is the last deadline's): the GW
   *  that team is for, what it did and each change that makes this pitch, a step a line (setsRow): "Your FPL team for
   *  GW7 benched Justin and Barry. To match this pitch in FPL:" over "Start Justin for Gvardiol", "Captain: Saka"; the
   *  week line its one change, else how many ("Set in FPL: 3 changes"). */
  setInFpl: (sets) => {
    const n = setsRow(sets)[1].length;
    return `Set in FPL: ${n > 1 ? COPY.nChanges(n) : setsSaid(sets)}`;
  },
  /** …→ [lead, [step]]: the row's sentence and its steps (ahead.noteRow draws them a line each). */
  setInFplRow: (sets) => {
    const [had, steps] = setsRow(sets);
    return [
      `Your FPL team${sets.gw ? ` for GW${sets.gw}` : ''} ${had ?? 'differs from this pitch'}. To match this pitch in FPL:`,
      steps,
    ];
  },
  /** …its words alone where the bar's line has no room for what to set (whole, never "Set in FPL: 2 ch…"; the Week
   *  sheet's row says what). */
  // (a to-do, never a status: review 7, 2026-11-02)
  setInFplShort: 'To set in FPL',
  liveHead: (gw) => `GW${gw} is live`,
  nTransfers: (n) => plural(n, 'transfer'),
  /** A take's toast where the week keeps transfers of yours beside its own (ahead.addPlan): the week's count its number
   *  belongs to, "3 transfers in GW8". */
  weekTransfers: (n, gw) => `${plural(n, 'transfer')} in GW${gw}`,
  outNames: (names) => `Out: ${names.join(', ')}`,
  // ("plan" named the week, the suggestions, the whole and the horizon)
  weekTitle: (gw) => `GW${gw} transfers`,
  rulesHead: 'Your rules',
  /** A player's name in a Why sheet's comparison, said as what it opens. */
  cardOf: (name) => `${name}'s card`,
  /** Two players side by side (sheets/player.js), said: the first against the second. */
  compareOf: (a, b) => `${a} against ${b}`,
  /** Its name menus' spoken label. */
  comparePick: (name) => `Compare instead of ${name}`,
  /** A row's button in that list. */
  compareGo: 'Compare',
  /** The card's link under its line: its one transfer's two players side by side, else any two (its first list's title). */
  comparePlayers: 'Compare players',
  /** Its second list's title. */
  compareWith: (name) => `Compare with ${name}`,
  /** A suggested plan while it is solved (on its row): no number guessed, only what it waits for: "planning…" its own
   *  solve (also the week line's while its transfers' plans solve), "waiting" the slot (a sheet's solve, a refused
   *  ask), "waiting for your edit's plan". */
  waitShort: 'planning…',
  pairWaiting: 'waiting',
  pairAfterEdit: "waiting for your edit's plan",
  /** A new GW's one notice (memory.carryOver, said once by Ahead): what the last GW's plan handed on (your rules as
   *  their chips); '' with none. */
  carried: (from, what) => (what.length ? `Carried over from GW${from}: ${what.join(', ')}.` : ''),
  /** In a sentence the whole number, to the thousand ("≈" says it is rounded; a rate under 1,000, at the top ranks, as
   *  it is, never "0 places"): "At your rank, 1 pt ≈ 80,000 places (GW5 standings)." */
  exchange: (placesPerPt, source) =>
    `At your rank, 1 pt ≈ ${fmt.int(Math.abs(placesPerPt) >= 1e3 ? Math.round(placesPerPt / 1e3) * 1e3 : placesPerPt)} places (${source}).`,
  /** The line every GW (owner, 2026-10-21): the bundle's rank.cheer (api/cheer.py: {gw, rank, best, at}: last season's
   *  best final rank among the managers ranked at or below yours after the same GW, `at` that manager's rank then),
   *  ranks as the You tile has them: "Last season a manager ranked 1.80M after GW7, below your 1.30M, finished 29th.";
   *  "just below you" where the two read alike. */
  cheerLine: (c) => {
    const at = rankShort(c.at ?? c.rank),
      mine = rankShort(c.rank);
    return `Last season a manager ranked ${at} after GW${c.gw}, ${at === mine ? 'just below you' : `below your ${mine}`}, finished ${rankOrd(c.best)}.`;
  },
  /** While it plans (waitFacts; owner, 2026-10-27): two true lines about you, each [before, its number, after] (the
   *  number bold). Your rank before and after the last GW FPL has checked: "GW8 took you from 1.30M to **670K**
   *  overall."; the line every GW in 11 words: "Last season a manager ranked below you after GW8 finished **29th**."
   *  ("like you" where the two ranks read alike). */
  factMove: (gw, from, to) =>
    rankShort(from) === rankShort(to)
      ? [`GW${gw} kept you at `, rankShort(to), ' overall.']
      : [`GW${gw} took you from ${rankShort(from)} to `, rankShort(to), ' overall.'],
  factRank: (c) => [
    `Last season a manager ranked ${rankShort(c.at ?? c.rank) === rankShort(c.rank) ? 'like' : 'below'} you after GW${c.gw} finished `,
    rankOrd(c.best),
    '.',
  ],
  /** What the points on screen are (the bundle's meta.scale {k, k_h, seasons}: the plan service puts every forecast
   *  number on the real-points scale, by horizon when k_h is there; a hit is FPL's −4 as it is). */
  realScale: (s) => {
    const lo = Math.min(...s.seasons),
      hi = Math.max(...s.seasons);
    const kh = Array.isArray(s.k_h) && s.k_h.length > 1 ? s.k_h.map(Number) : null;
    const x = (k) => `×${k.toFixed(2)}`,
      n = kh ? kh.length - 1 : 0;
    const by = kh
      ? `${x(kh[0])} this week up to ${x(kh[n])} ${WORDS[n] ?? n} week${n === 1 ? '' : 's'} ahead`
      : x(Number(s.k));
    return `Points shown ≈ real points: the forecast ${by} (actual per forecast point, ${lo === hi ? lo : `${lo}–${hi}`}).`;
  },
  forecastEdge: (gw) => `The forecast stops at GW${gw}.`,
  /** The quiet note while the plan on screen is a saved copy (the server away). */
  offline: (time) => `Offline · data from ${time}`,
  updating: 'The forecast is updating. Your plan refreshes in a minute.',
  preseason: 'No deadline coming up. Plans start before GW1.',
  // GW A under way says only what is true: what FPL published against your plan (liveCheck), or the next plan, which
  // starts the moment FPL publishes your GW A team (api/mobile.py live_week: the bundle moves to GW A+1)
  live: (gw) => `${COPY.liveHead(gw)}. Forkcast plans from GW${gw + 1} once FPL publishes your GW${gw} team.`,
  liveMatch: (gw) => `${COPY.liveHead(gw)}. Your FPL team matches your plan.`,
  liveDiff: (gw, fpl, plan) => `${COPY.liveHead(gw)}. FPL has ${andList(fpl)} where your plan had ${andList(plan)}.`,
};
