// Help, first-use guidance, and About Forkcast wording.

import { fmt } from '../../ui.js';
import { COPY } from './copy.js';

export const helpCopy = {
  /** Help (the header's "Help", You → Help): a three-sentence lead, then one section per task, each a short list of
   *  actions in the app's own control names, each folding on its own (helpSheet: its head a button, the first open).
   *  Covers: a plan's + freezes its week (a Roll in Your rules), the card's Keep / Force out, the pitch's drags and
   *  holds, Chips… and Bring in… on the week line. */
  helpShort: 'Help',
  /** Settings (Ahead's header gear, in Help's old place; owner, 2026-10-29): its sheet's title and the gear's name. */
  settingsTitle: 'Settings',
  /** …and the way to it, in Help's lines and a locked week's toast. */
  settingsDoor: 'tap the settings icon at the top left',
  /** The first-use hints, each one line until its action is done once (ahead LEARN_KEY), in Help's words: the Week
   *  sheet's first transfer row's (its swipe; the veto's own words, "Not Groß"), the pitch's two lines (a shirt's hold:
   *  a sub or a sale; the C's or the V's drag) and, in the same corner once those are learnt, the chips' two (the GW
   *  tiles' codes: the corner is too narrow for names at 375 px). Help brings them back (tipsAgain). */
  // the veto's one word, as its Why button and rule chip say it (owner, 2026-10-22)
  hintRow: (name) => `Swipe left: Not ${name}`,
  // the chips' names whole (review 7 B18: no codes in a hint); each line whole or the hint gives way (placeHint)
  hintChips: ['Hold C: Triple Captain', 'Hold bench: Bench Boost'],
  tipsAgain: 'Show tips on the screen again',
  helpLead:
    "Forkcast plans your FPL team up to four gameweeks (GWs) ahead. It can't change your FPL team: make your transfers in the FPL app before the deadline. Each change shows a message with Undo.",
  /** → [[head, [bullet], clip?]], in the order a first visit needs them; `clip`: the section's recording on the real
   *  app (static/m/clips, sheets/about.js clip); `noise` and `gw` (ahead.inputsOf) are read by no line now. Bullets say
   *  what each number counts against (the total: your plan; a choice: rolling; a Sell list's ≈: keeping him), a chip's
   *  best week (chipBests, honestBest), how long checks take (minutes for the Chips sheet's), a take's message with its
   *  two numbers and Why, and the week line's facts in a GW with no transfers (ahead.factsWords); never the noise's
   *  points (Dev mode's: you.js paintDev). */
  /** @returns {[heading: string, items: string[], clip?: string][]} */
  help: (_noise = null, _gw = null) => [
    [
      'Plan your transfers',
      [
        'Pick a GW at the top, or swipe the pitch.',
        // (the band, its marks and his place: owner, 2026-11-03, design_1103b "Place header + Help text")
        "Forkcast's best move for a GW is the dark strip above the pitch; the player it sells is framed on the pitch.",
        'Swap takes it. ✕ by the player coming in: not him this GW, and the next best shows.',
        'The lock by the player going out: keep him this GW.',
        // (a card's ×, not ⇄: FPL's substitution sign; owner, 2026-11-03, "Back to ×")
        "Tap × on a player's card for his place: the choices for his spot, each with its number and Swap.",
        "In a player's place, Keep over his own card keeps him that GW: nothing sells him.",
        'Rolling is making no transfer: your free transfer carries over to the next GW.',
        // the rule a take adds, by its own word (rollRule; owner, 2026-10-22: never "lock", the plan length's padlock): a
        // transfer's "GW8 frozen", the Roll's "GW8 roll", a Wildcard's or Free Hit's its chip
        'Taken transfers lock their GW (Your rules: locked): Forkcast changes nothing there. Roll adds a roll rule; Wildcard or Free Hit, the chip.',
        `Tap the line above the pitch for that GW's transfers, ${COPY.plansHead} and your rules.`,
        // its free transfers in every week, before its transfers (renderLine's weekLead)
        "The line above the pitch shows each GW's free transfers (FT) and money in the bank (ITB); with no transfers, the next GW's FT too.",
      ],
      'plans',
    ],
    [
      'Bring in a player',
      [
        `Tap ${COPY.bringInShort} (above the pitch, beside ${COPY.chipsDoor}), then + beside a player.`,
        'Pick a GW, then under Sells tap who goes out, even short of money.',
      ],
      'bringin',
    ],
    [
      'Your players',
      [
        'Tap a shirt for his card: Keep, or Force out (one week, or sold from a week on).',
        // the venue's case in words (review 7 B17: never case alone)
        `Opponents under the shirts: ${COPY.oppCase}.`,
        'Under Force out, From GW… lets you choose who comes in or tap Show suggestion.',
        'Hold a shirt, then drop it on an outlined player to swap them, or on a GW to sell him from then.',
        'Tap the C or the V to pick who wears it from a list.',
        "Tap a sub's order on the bench (1st, 2nd or 3rd) to pick who he replaces from a list.",
        'Hold the C or the V, then drop it on a starter. The V on the C swaps them.',
      ],
      'replace',
    ],
    [
      'Change a transfer',
      [
        'Tap the line above the pitch, then × on your transfer to remove it.',
        `Tap the player tagged IN, then a GW under “${COPY.whenHead}”, then ${COPY.whenVerb} that GW.`,
      ],
      'xfer',
    ],
    [
      'Keep a player, or say Not to one',
      [
        'Tap the line above the pitch. Swipe a transfer left: Not the player it buys, in that GW.',
        "A Wildcard or Free Hit week's changes work the same.",
        'Your rules, at the end of that list, shows what you set. Tap one, then Remove.',
      ],
      'rules',
    ],
    [
      'Settings',
      [
        `Hits: ${COPY.settingsDoor}, then ${COPY.hitsHead}.`,
        `How many GWs it plans: ${COPY.settingsDoor}, then ${COPY.aheadHead}.`,
      ],
    ],
    [
      'Play a chip',
      [
        `Tap ${COPY.chipsDoor} (above the pitch, beside ${COPY.bringInShort}), then a chip. Each shows its best week.`,
        'Triple Captain: hold the C still.',
        'Bench Boost: hold the bench where no shirt is.',
        `The same hold again, or ${COPY.chipTakeOff} in ${COPY.chipsDoor}, takes it off.`,
        'Best week: of the GWs your plan covers in its half of the season, where it gains most against not playing it.',
        'Each chip is compared with the same plan without it, starting in the chip week. Beyond the planned weeks, both squads make no further transfers.',
        'These numbers do not compare using a chip now with saving it for a later week.',
        `${COPY.chipNoBestName}: no GW beats the next best by enough to act on. GWs past your plan aren't planned.`,
        `A chip's numbers can take minutes; its row says ${COPY.waitShort} until then.`,
      ],
      'chips',
    ],
    [
      'What the numbers mean',
      [
        'Points are forecast FPL points for a typical week, not a promise, minus 4 for each hit.',
        "The total at the top: your plan's points, no transfers unless you add them.",
        // one phrase for the baseline, "vs rolling" (owner, 2026-10-22: no "beats rolling", "against rolling")
        "A transfer's number: what it adds to your weeks' xP, the change you then see on the tabs.",
        "A plan's number: the same, all its transfers together. Roll has no number: it keeps your team as it is.",
        // compared to the transfer made, not rolling (owner, 2026-10-25)
        'In a GW with a transfer, Wildcard or Free Hit of yours, every choice, Roll too, is vs your plan: worse than yours is negative.',
        "Vs rolling, both sides get Forkcast's best later moves (none after a Wildcard), so the free transfer rolling saves can be used.",
        "Taking a choice adds its GW's moves alone, not the later ones its number counts, so the total can move by another amount.",
        // (owner, 2026-10-26: "what means +1.6 vs rolling but total +5.1"; the message carries no number since
        // 2026-10-27)
        'The total at the top shows its own change once the message goes.',
        'Green: it beats the alternative by enough to act on.',
        "Grey: not worth acting on: a plan or chip that doesn't beat what it counts against by enough, or a gap too small to matter.",
        // (owner, 2026-10-21: worse ones are listed too, grey; the moves the bars keep from being the week's suggestion:
        // ahead.plPays `early`)
        'Grey too: a move that adds next to nothing or loses when taken, or is as good a GW later.',
        'A transfer, Wildcard or Free Hit in your plan: amber when its gain is small, red when it loses by enough to matter.',
        // (owner, 2026-10-26: the plan is never drawn from an estimate; every squad is the solver's)
        'While a change is planned, the plan before it shimmers until the new one is in. Planning can take from seconds to several minutes.',
        "≈ before a number in a list: Forkcast's quick estimate. Every squad and number of your plan is its solver's.",
        "≈ in a Sell list is vs keeping him. Once made, the transfer's number is vs rolling instead, so it can differ.",
      ],
    ],
    [
      'What the marks mean',
      [
        // (owner, 2026-10-26: the black plate the transfer week's, a black ring after it)
        'Black name plate: bought this GW; tap him for who he replaces and why.',
        'Black ring round a name: bought in an earlier GW of your plan, not in your FPL team yet.',
        // (owner, 2026-10-26: struck old points)
        'Struck number on a GW: its points with no transfers of yours, beside its points with them.',
        "Dot in a GW's corner: your own lineup there. Reset (pitch, top left) brings the best one back.",
        `Lock on a GW: past your plan (${COPY.aheadHead}). Tap it to see how to plan it.`,
      ],
    ],
    [
      'Prices and news',
      [
        'Before a price change, the line above the pitch says whether to make your transfer tonight. Hide, in its list, puts it away.',
        'Player data (pitch, top right): choose what shows under each shirt.',
        "On a player's card, tap ⓘ to read what a chart shows.",
      ],
    ],
    [
      'Start over',
      [
        'Tap your initials, then Reset all weeks.',
        // (the pitch's pill, owner, 2026-10-21; ahead.planHasYours, resetFits)
        "Reset all weeks is on the week's card too while your plan has a transfer, chip or rule of yours.",
      ],
    ],
  ],
  /** About Forkcast (sheets/about.js): under Connect's form for whoever reads on, and from Help and the You sheet
   *  (owner, 2026-10-14). Its questions are those r/FantasyPL's Rate My Team threads ask most, in managers' words, most
   *  asked first, each answered by a recording of the screen (whyApp: static/m/clips,
   *  tools/qa/scenarios/about-clips.mjs); no Reddit figure on the page. Results are finishing ranks inside a season,
   *  never points across seasons; nothing says when to play a chip. Never "beats", "proven" or "guaranteed". */
  whyTitle: 'About Forkcast',
  whySub:
    'Roll or transfer, A or B, who to bench, whether the −4 pays: Forkcast works it out for your squad, your bank and your free transfers, in points over the next four gameweeks.',
  whyStart: 'Find my team',
  /** One a question (`clip`: static/m/clips/<clip>.webp, recorded on the real app), the most asked first. */
  whyApp: [
    {
      clip: 'plans',
      ask: 'Roll or make a transfer?',
      text: "Forkcast's best buy waits behind the player he would replace, scored vs rolling the transfer: the points it adds over the next four gameweeks. One tap takes the transfer, and the player you sold waits behind him to take back.",
    },
    {
      clip: 'replace',
      ask: 'A or B? Who replaces him?',
      text: 'Drag a player onto a gameweek and everyone who could come in for him is ranked, with the money your bank allows.',
    },
    {
      clip: 'rules',
      ask: 'Keep your player, or rule one out?',
      text: 'Tap the line above the pitch, then swipe a transfer left: Not the player it buys. It holds for that gameweek, goes into Your rules, and the plan is made again around it.',
    },
    {
      clip: 'bench',
      ask: "Who starts? Who's on the bench?",
      text: "Forkcast picks your XI, captain and bench order for every gameweek, the bench in the order FPL's auto-subs use.",
    },
    {
      clip: 'bringin',
      ask: 'Take a −4 now, or wait a week?',
      text: 'Name any player: see what bringing him in gains in each of the next four gameweeks, a −4 taken off in a week that costs one, and who Forkcast would sell to pay for him. Take the best week in one tap.',
    },
    {
      clip: 'player',
      ask: 'Will he start? Is he worth it?',
      text: 'Tap a player for his card: his team news, his last six matches with the cup and international games between them, his next seven forecasts, and the stats that best foretell his points, ranked against his position.',
    },
  ],
  /** The seasons replayed (why.json records: the rank after each GW, on the solver's own tables). */
  /** How it works' folded row over the seasons replayed and the scouts' tables (sheets/about.js `proof`). */
  // (the scouts' tables open on this season's live one: owner, 2026-10-14)
  whyProof: 'How it did: past seasons replayed, and this season against the scouts',
  whyRecordHead: 'Replayed over whole seasons',
  whyRecordLead:
    'The planner run through a past season one deadline at a time, knowing only what was known then: every transfer, captain and bench its own. Its chips were played in weeks set beforehand.',
  whyPlace: (r) => `${fmt.ordinal(r.ranks.at(-1))} overall`,
  whyPlaceOf: (r) => `in ${COPY.seasonOf(r.season)}, replayed`,
  whyRankAxis: 'Overall rank after each gameweek',
  whyRecordNote: (r) =>
    `A replay, not a real entry: nobody played this team.${r.estimated ? " Its weekly ranks are estimated; the final one is from FPL's final table." : ''}${r.am ? ` It can't play the Assistant Manager chip, so +${r.am} is credited for it.` : ''} Forkcast's settings were tuned on these seasons, so they flatter it, and one season is partly luck.`,
  /** The same replays at 1-4 GWs (why.json horizons: each one's final rank). */
  whyHorizon:
    "The same replays planning one to four gameweeks at a time. Across both seasons four came out best, so Forkcast plans four; each season's best is in bold.",
  whyHorizonCols: ['Plans ahead', 'Final rank'],
  whyHorizonRow: (w) => (w === 1 ? '1 gameweek' : `${w} gameweeks`),
  /** The fresh-team benchmark (GET /api/m/scouts this season, why.json scouts the seasons replayed): every team's XI
   *  after FPL's auto-subs, net of its captain, the scouts named; no count of weeks won (owner, 2026-10-14). */
  whyScoutsHead: 'Against the scouts',
  whyScoutsLead:
    'Every week Forkcast also picks a fresh fifteen, as the scouts do. Compare each XI after FPL’s auto-subs, with or without the captain’s extra points.',
  whyScoutsLive: (s) =>
    `${COPY.seasonOf(s.season)} so far, live: a real FPL team (ID ${s.entry}) built from Forkcast's fifteen before every deadline.${s.provisional_gw == null ? '' : ` GW${s.provisional_gw} is live. Points are provisional and update with the daily refresh.`}`,
  whyScoutsReplay: (s) =>
    `${COPY.seasonOf(s.season)}, replayed: Forkcast's fifteen each gameweek against every squad a scout posted.`,
  whyScoutsCols: ['', 'GWs', 'Forkcast', 'Scout'],
  // the tuning caveat once, in the replays' note above it (owner, 2026-10-14)
  whyScoutsNote: 'Scored on the gameweeks each scout posted a squad.',
  seasonOf: (s) => `${s}/${String(s + 1).slice(2)}`,
  whyHowHead: 'How it works',
  /** [lead, rest]: only what holds through a retrain (owner, 2026-10-14); it learned from other competitions too
   *  (modules/leagues.py BUILD_LEAGUES: the club cups and Europe; national-team games are fetched but read by no model
   *  input); the pool (ml/configs/utils/paths.py PROD_PRED_DIRS) is checkpoint sets of different structure, a dozen or
   *  more seeds each, averaged. Nothing says Forkcast is free. */
  whyHow: [
    // (no model talk: owner, 2026-11-03, design_1103b "Place header + Help text": Podmajersky, Johnson)
    [
      'It forecasts every player.',
      "Each player's points for his next seven fixtures, learned from every Premier League season since 2009/10 and his cup and European matches, from match data, team news and prices, never ownership.",
    ],
    [
      'It plans four gameweeks at once.',
      "Transfers, XI, captain and bench are solved together within FPL's rules (your players' selling prices and your bank, three per club, free transfers banked, −4 hits), around any chip you play.",
    ],
    [
      "It's fresh before every deadline.",
      'The data is fetched and the forecast re-run every night and again before each deadline, ready 75 minutes before it for the late team news.',
    ],
  ],
  whyFacts: [
    ['No login.', "Type your team's name or ID: no account, no password."],
    ['It never touches your FPL team.', 'You make the moves in the FPL app.'],
    [
      'A forecast is a typical week, not a promise.',
      'A good plan still loses some weeks: judge it over a run of them.',
    ],
  ],
  whyLegal: 'Not affiliated with the Premier League or FPL.',
};
