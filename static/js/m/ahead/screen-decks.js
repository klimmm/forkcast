// screen.js mount: the plates, the corner tokens and a take's landing

import { weekOf } from './core.js';
import { h, fill, append, reduceMotion } from '../../ui.js';
import { lineMoves, multiMove, placeFirst, takesBack } from './plans.js';
import { cardMarkControls } from './screen-card-marks.js';
import { deckPlates } from './screen-deck-plates.js';
import { layoutDeckTokens } from './screen-deck-tokens.js';
import { landingPart } from './screen-landing.js';
import { placeControls } from './screen-place-controls.js';
import { EDGE_MIN, NAME_LEAST, PLATE_MIN, PLATE_TRIMS, cssPx, fitNum, oneLook, reachOf } from './pitch-layout.js';

export function decksPart(V) {
  const { openPlace, placeKey, closePlace } = placeControls(V);
  const { takeFrom, landMotion, land } = landingPart(V, closePlace);
  const { sheetFollows, spanOf, swapPlate, placeLabel, statusLine, tokensOf, numParts } = deckPlates(V, {
    openPlace,
    takeFrom,
  });
  const { lockTap, cardMarks, followRequestedPlace } = cardMarkControls(V, { openPlace, renderDecks });
  function renderDecks() {
    const {
      S,
      boxOf,
      cardBoxes,
      decks,
      fitPitch,
      frozenAt,
      gwNow,
      labelWalls,
      pitchHost,
      plansHeading,
      plansListed,
      reachLabels,
      sideRoom,
      topRow,
    } = V;
    const root = pitchHost.querySelector(':scope > .pm');
    const P = S.drawn,
      w = P && weekOf(P, gwNow(P)),
      M = S.M;
    // the band over the pitch for the week's best (inBand) while its week can change: the pitch fitted under it
    const band = !!root && !!w && !!M && !frozenAt(P, w.gw) && decks.isConnected;
    if (pitchHost.classList.contains('band') !== band) {
      pitchHost.classList.toggle('band', band);
      fitPitch();
    }
    if (!band) {
      // (a plan you can't change: its status is on the bar, statusLine)
      decks.removeAttribute('aria-label');
      fill(decks);
      S.decks = [];
      closePlace(false);
      if (root) reachLabels(root);
      if (P && w) V.paintTicket(P, w, M);
      return;
    }
    const g = w.gw;
    const { decks: D, toks, lit } = M;
    S.decks = Object.assign(D, { gw: g }); // the week they are drawn for (deckOf)
    // the draw that names the week's choices (none named on the draw before, its checks just in: litOf), also when its
    // checks were asked again, or a re-flow (addOnce): shown with a landing's fade. The same checks drawn on a plan
    // view made anew are the same week (weekKey)
    const n = lit.size + (lit.chip ? 1 : 0);
    const was = S.litAt?.key === M.key ? S.litAt : null;
    S.litAt = { key: M.key, lit: n };
    const lights = n > 0 && !!was && !was.lit;
    if (lights) S.addAt = S.flowAt = Date.now();
    // a hidden heading names it for VoiceOver, only while it holds a choice
    const b = root.getBoundingClientRect(),
      W = root.clientWidth;
    const boxes = cardBoxes(root);
    // (the best move's place its plan names first, for its token: tokensOf; never by where a player stands, which differed
    // between two draws of one week and swapped the card's move; owner, 2026-11-05: "why it first shoed cunha palmer then
    // gvardiol hill")
    const inPlan = (x) => {
      const i = lit.move?.choice.moves.filter((m) => m.gw === g).findIndex((m) => Number(m.out) === x.d.a) ?? -1;
      return i < 0 ? Infinity : i;
    };
    const lead = D.filter((d) => lit.get(d.a)?.best)
      .map((d) => ({ d, c: boxes.find((x) => x.id === d.a), L: lit.get(d.a) }))
      .filter((x) => x.c)
      .sort((p, q) => inPlan(p) - inPlan(q))
      .slice(0, 1);
    // (named only where the Week sheet lists them under the same heading, plansListed: GW12's Roll token alone named
    // "Suggested plans" over a sheet that listed none; qa-tk127 review-block)
    const name = plansHeading(P, g),
      tk = tokensOf(P, w, toks, lit, lead, M),
      any = (D.length || tk.length) && plansListed(M);
    V.paintTicket(P, w, M, tk);
    if (any) decks.setAttribute('aria-label', name);
    else decks.removeAttribute('aria-label');
    fill(decks, any ? h('h3.sr-only', null, name) : null, tk);
    if (!layoutDeckTokens(V, { P, g, root, b, boxes, tk, lockTap })) return renderDecks();
    const walls = [
      ...boxes,
      ...labelWalls(root, b),
      ...[...root.querySelectorAll(':scope > .ah-pp:not([hidden]), .ah-tok')].map((x) => boxOf(x, b)),
    ];
    // a plate's height (m-ahead.css --pm-tab: the text size's), in whole px
    const tabH = Math.round(cssPx(decks, 'var(--pm-tab)')[0]);
    // each place's plate: the best's (`best`) or a quiet one (`alt`: litOf's, else his place's first choice,
    // placeFirst), by the free turf over him (`up`: reachOf; a sub's from his own card, under his label: labelWalls);
    // its number alone where the turf holds less than a plate at its least (PLATE_MIN: `only`), none under EDGE_MIN
    const marks = [];
    // a multi-move best is ONE mark, its sentence (a chess engine's best line): one ink plate as wide as its words,
    // centred over its top-most sellers' row, "Cunha → Palmer, Neto → Tavernier +3.8"; its other sellers' places each
    // have a plate of their own single moves; never a tag, ring or "& 1 more" (in his own buy's place, a choice in
    // place of that buy is a single: "Evanilson +0.8" on Thiago; owner, 2026-10-27)
    const lineBest = !!lead?.length && multiMove(lead[0].L.e, lead[0].d.a);
    const litAt = (a) => (lineBest && lit.get(a)?.best && !lead.some((x) => x.d.a === a) ? null : lit.get(a));
    // (a buy the sentence names is no other plate's: one name, one number)
    const lineBuys = new Set(lineBest ? lead[0].L.e.adds.map((m) => Number(m.in)) : []);
    const firstOf = (d) =>
      placeFirst(lineBuys.size ? { ...d, entries: d.entries.filter((e) => !lineBuys.has(e.inId) || takesBack(e)) } : d);
    for (const d of D) {
      const c = boxes.find((x) => x.id === d.a),
        first = litAt(d.a) ? null : firstOf(d),
        L = litAt(d.a) ?? (first && { e: first, best: false, first: true });
      if (!c || !L) continue;
      const up = c.y - reachOf(c, walls);
      if (up < EDGE_MIN) continue;
      // (a Remove of yours: its name alone, never its number alone; renderDecks' steps leave it named: .bare)
      marks.push({ d, c, L, up, kind: L.best ? 'best' : 'alt', best: !!L.best, only: up < PLATE_MIN && !!L.e.pl });
    }
    // (no ring: the ink plate says it is the best)
    // a plan's plate over its sellers in the top-most of their rows (one there: over him; more: spanning them, its
    // middle over the span), its other sellers each a tag of his buy (DECISION.md), no line to the plate (owner,
    // 2026-10-25); its buys in their sellers' order
    // (no choice's plate on the pitch: the band holds the week's suggestion, a card's × his place's choices, the Week
    // sheet every row; owner, 2026-11-02, "stop dublicating black and other pills on pich", "why it still shows
    // evanilson +0.6")
    marks.length = 0;
    const [row0, bests] = topRow(marks.filter((x) => x.kind === 'best')),
      tags = bests.filter((x) => !row0.includes(x));
    const span = !row0.length
      ? null
      : lineBest
        ? { x: 3, y: row0[0].c.y, w: W - 6, h: row0[0].c.h, bench: row0[0].c.bench }
        : (() => {
            const l = row0[0].c,
              r = row0.at(-1).c;
            return { x: l.x, y: l.y, w: r.x + r.w - l.x, h: l.h, bench: l.bench };
          })();
    // (a row-mate under the span keeps no mark: his place is his card's, the Week sheet's and ‹ ›'s)
    // (a sentence's plate takes only the turf its words need; a row-mate's plate goes only where they meet, below)
    const under = (x) =>
      !lineBest &&
      span &&
      !x.best &&
      Math.abs(x.c.y - span.y) < 2 &&
      x.c.x >= span.x &&
      x.c.x + x.c.w <= span.x + span.w;
    // (one buy, one plate: of two places offering the same buy, "Truffert +1.3" and "Truffert +1.0", the better keeps
    // it, the other's is in his place)
    const plateGain = (x) => (x.L.e.pl?.state === 'ready' ? x.L.e.pl.cmp.delta : -Infinity);
    const byBuy = new Map();
    for (const x of marks)
      if (
        !x.best &&
        x.L.e.pl &&
        !takesBack(x.L.e) &&
        (!byBuy.has(x.L.e.inId) || plateGain(x) > plateGain(byBuy.get(x.L.e.inId)))
      )
        byBuy.set(x.L.e.inId, x);
    const bestIns = new Set(marks.filter((x) => x.best).map((x) => x.L.e.inId));
    const twice = (x) =>
      !x.best &&
      !!x.L.e.pl &&
      !takesBack(x.L.e) &&
      (bestIns.has(x.L.e.inId) || lineBuys.has(x.L.e.inId) || byBuy.get(x.L.e.inId) !== x);
    marks.splice(0, marks.length, ...marks.filter((x) => !under(x) && !twice(x)));
    // (the places drawn, for sheetFollows)
    D.drawn = new Set(marks.map((x) => x.d.a));
    const plates = marks.filter((x) => x.kind === 'alt' || (x.kind === 'best' && tags.includes(x)));
    // its neighbours' room by whether each holds a plate (sideRoom)
    const held = new Set(marks.map((x) => x.c));
    /** @type {{el: HTMLElement, c: (typeof plates)[number]["c"], m: (typeof plates)[number],
     * free?: boolean, room?: [number, number], was?: Map<object, number>}[]} */
    const drawn = [];
    // (its row's buys named, the others "& 2 more": owner, 2026-10-25)
    // (every move of the plan counted, a seller drawn as no plate too: one with no room is still one of its moves)
    const rest = span ? row0[0].L.e.adds.filter((m) => !row0.some((x) => x.L.e.inId === Number(m.in))) : [];
    // (a sentence's plate, `line`, is no part of the fit steps: its words are never shortened or dropped; it is sized
    // after them, below)
    let spEl = null;
    if (span) {
      const plate = {
        el: swapPlate(P, g, row0[0].d, row0[0].L, span, Math.min(...row0.map((x) => x.up)), tabH, {
          buys: [...row0.map((x) => x.L.e.inId), ...rest.map((m) => Number(m.in))],
          shown: row0.map((x) => x.L.e.inId),
          sellers: [...row0.map((x) => x.d.a), ...rest.map((m) => Number(m.out))],
          only: row0.some((x) => x.only),
          ...(lineBest ? { line: lineMoves(P, row0[0].L.e) } : {}),
        }),
        c: span,
        m: row0[0],
      };
      if (lineBest) {
        spEl = plate.el;
        append(decks, plate.el);
      } else drawn.push(plate);
    }
    for (const m of plates)
      drawn.push({
        el: swapPlate(P, g, m.d, m.L, m.c, m.up, tabH, {
          ...(m.best ? { tag: bests.find((x) => !tags.includes(x)).d.a } : {}),
          only: m.only,
        }),
        c: m.c,
        m,
      });
    for (const p of drawn) append(decks, p.el);
    // each card's plate (a plan's span: every seller's), and how far a plate takes the gap past its card, centred (as
    // wide as its words at the step tried)
    const plateOf = new Map(drawn.flatMap((p) => (p.c === span ? row0.map((x) => [x.c, p]) : [[p.c, p]])));
    const over = (p) => (p ? Math.max(0, (p.el.getBoundingClientRect().width - p.c.w) / 2) : 0);
    // (a freed plate's mate with a plate: as far as that plate may reach toward it, its room that side, never only its
    // centred half)
    const reach = (q, p) => {
      const x = plateOf.get(q);
      return Math.max(over(x), x?.room ? x.room[x.c.x < p.c.x ? 1 : 0] : 0);
    };
    const roomOf = (p) =>
      sideRoom(
        p.c,
        boxes,
        held,
        W,
        walls,
        parseFloat(p.el.style.height),
        (q) => (p.free ? reach(q, p) : over(plateOf.get(q))),
        over(p),
        p.free,
      );
    // each plate fitted on its own, never the whole pitch at once (owner, 2026-10-25): cramped quiet plates yield
    // first, so the black best always shows its full name, a name still too long is shortened like the cards', its
    // number alone in the handle's place; never a cut number (its middle over his card's middle third, so it reads as
    // his; the best's past its room the free turf's whole: `free`)
    const most = (p) => {
      p.room = roomOf(p);
      const [l, r] = p.room,
        s = p.free ? Infinity : p.c.w / 3;
      return p.c.w + Math.min(l, r + s) + Math.min(r, l + s);
    };
    const wider = (p) => p.el.getBoundingClientRect().width > most(p) + 0.5;
    const excess = (q) => q.el.getBoundingClientRect().width - most(q);
    const quiet = (p) => p.el.matches('.alt');
    // (a Remove of yours, its name and no number, is never a number alone: .bare; it yields as a quiet plate does, by
    // its name shortened to the plates' least instead: .cut, m-ahead.css)
    const named = (p) => !p.el.matches('.only, .bare.cut');
    // (one named again past (2); `was` is the excess of every plate as it was named: over too while it crowds one past
    // that, its own trims giving that room back)
    const cramped = (p) =>
      wider(p) || (!!p.was && drawn.some((q) => q !== p && Math.max(0, excess(q)) > p.was.get(q) + 0.5));
    // "xP" one look per pitch (owner, 2026-10-26): where any plate or token beside the goal drops its "xP", every one
    // drops it, as a place's dealt headers do; from then a plate's own trims are its smaller type alone, its size its
    // own
    let steps = PLATE_TRIMS;
    const oneXp = () => {
      if (!steps.includes('noxp') || !oneLook([...decks.querySelectorAll('.ah-sp, .ah-tok')], ['noxp']).length)
        return false;
      steps = PLATE_TRIMS.filter((k) => k !== 'noxp');
      return true;
    };
    // (1) own trims that never hide who (PLATE_TRIMS: fitNum), repeated while one's gave a neighbour room; its "xP" the
    // pitch's (oneXp), before any name is shortened or gone
    const trim = () => {
      for (let i = 0; i < 4; i++) {
        let moved = false;
        for (const p of drawn.filter((x) => !x.el.matches('.cut'))) {
          const was = p.el.className;
          fitNum(p.el, () => cramped(p), steps);
          moved ||= was !== p.el.className;
        }
        if (!oneXp() && !moved) break;
      }
    };
    // a plate's number alone, names gone (m-ahead.css .ah-sp.only; a plan's "& 2 more" too; a tag shows his plan's
    // number)
    const toOnly = (p) => {
      if (p.el.matches('.bare')) {
        p.el.classList.add('cut');
        return;
      }
      p.el.classList.remove('cut');
      p.el.style.removeProperty('width');
      p.el.classList.add('only');
    };
    const yielded = (p) => (p.el.matches('.bare') ? 'cut' : 'only');
    const gain = (p) => (p.m.L.e.pl?.state === 'ready' ? p.m.L.e.pl.cmp.delta : -Infinity);
    // the nearest cards beside a plate (its span) in his row, each side, whose quiet plate is still named
    const beside = (p) =>
      [
        boxes.filter((q) => Math.abs(q.y - p.c.y) < 2 && q.x + q.w <= p.c.x + 0.5).sort((a, b) => b.x - a.x)[0],
        boxes.filter((q) => Math.abs(q.y - p.c.y) < 2 && q.x >= p.c.x + p.c.w - 0.5).sort((a, b) => a.x - b.x)[0],
      ]
        .map((q) => q && plateOf.get(q))
        .filter((q) => q && quiet(q) && named(q));
    trim();
    // (2) still over its room: quiet plates show their number alone ("+0.7"; a loss's or 0.0 does from the start,
    // swapPlate .loss, so only a gain's name yields here), those beside an ink plate over its room first, then the
    // lowest gain (a tie: the right-hand one), each time refitting them all
    for (;;) {
      const long = drawn.filter(wider);
      const ink = long.filter((p) => !quiet(p)).flatMap(beside);
      const cands = ink.length ? ink : [...long.filter((p) => quiet(p) && named(p)), ...long.flatMap(beside)];
      if (!cands.length) break;
      toOnly(cands.sort((a, b) => gain(a) - gain(b) || b.c.x - a.c.x)[0]);
      trim();
    }
    // (2b) an ink plate (the best's: a single, a plan, a tag) still over: it reaches over the free turf past his card's
    // middle third, as far as its band is clear (no plate, card or label hanging into it; a touchline: sideRoom
    // `free`); quiet plates keep the middle third
    for (const p of drawn.filter((x) => !quiet(x) && named(x) && wider(x))) p.free = true;
    trim();
    // (3) an ink plate still over (no quiet plate beside it left named, no free turf enough): its names shortened as
    // the cards' are, never its number or "& 2 more" (m-ahead.css .ah-sp.cut), each showing NAME_LEAST at least; (4)
    // else its number alone, ink (the best keeps its name longest: owner, 2026-10-25)
    for (const p of drawn.filter((x) => !quiet(x) && named(x) && wider(x))) {
      p.el.classList.add('cut');
      // (room depends on its own width: set until it holds, so the width checked is the one drawn)
      for (let i = 0; i < 6; i++) {
        const wd = most(p);
        if (Math.abs(wd - parseFloat(p.el.style.width)) < 0.5) break;
        p.el.style.width = `${wd}px`;
      }
      const body = p.el.querySelector('.ah-spb'),
        least = NAME_LEAST * parseFloat(getComputedStyle(body).fontSize);
      const shows = [...body.querySelectorAll('.ah-spn')].every(
        (n) => n.scrollWidth <= n.clientWidth + 0.5 || n.clientWidth >= least,
      );
      if (!shows || body.scrollWidth > body.clientWidth + 0.5) toOnly(p);
    }
    trim();
    // (its number alone only where its name had no room: each quiet one named again, the highest first, where it and
    // every plate beside it still fit in the room the steps after (2) left)
    // (never one beside an ink plate showing its number alone; nor where any plate's excess past its room grows; nor a
    // loss's: its number alone is its look, not a fit step, swapPlate .loss)
    const nearInk = new Set(
      drawn
        .filter((x) => !quiet(x) && !named(x))
        .flatMap((x) =>
          [...plateOf]
            .filter(
              ([q]) =>
                Math.abs(q.y - x.c.y) < 2 && (Math.abs(q.x + q.w - x.c.x) < q.w || Math.abs(x.c.x + x.c.w - q.x) < q.w),
            )
            .map(([, y]) => y),
        ),
    );
    // (its name tried at its own trims as far as they go, never at the type its own room alone allows: cramped; fitted
    // first, before the plates beside it, so none of theirs answers for it, and taking no other plate's trim)
    const excesses = () => new Map(drawn.map((q) => [q, Math.max(0, excess(q))]));
    const took = (x, k) => {
      const was = k.split(' ');
      return [...x.classList].some((c) => c !== 'noxp' && !was.includes(c));
    };
    for (const p of drawn
      .filter((x) => quiet(x) && !named(x) && !x.m.only && !x.el.matches('.loss') && !nearInk.has(x))
      .sort((a, b) => gain(b) - gain(a))) {
      const look = new Map([...decks.querySelectorAll('.ah-sp, .ah-tok')].map((x) => [x, x.className])),
        was = steps;
      p.was = excesses();
      p.el.classList.remove(yielded(p));
      fitNum(p.el, () => cramped(p), steps);
      trim();
      // (else restore every plate and token, the pitch's "xP" too, and reread each room; "xP" off is no plate's trim:
      // it only frees room)
      if (cramped(p) || [...look].some(([x, k]) => x !== p.el && took(x, k))) {
        delete p.was;
        for (const [x, k] of look) x.className = k;
        steps = was;
        trim();
      } else p.was = excesses();
    }
    // as wide as its words, never narrower than his card (the span), centred on him, moved aside only as far as a
    // touchline or a plated neighbour makes it, its middle over his card's middle third (the best's past its room over
    // the free turf: 2b)
    // (every room read before any width is set: a neighbour's is its words' at the step the fit ended on)
    const wide = new Map(
      drawn.map((p) => {
        const m = most(p);
        return [p, [Math.min(Math.max(p.c.w, Math.ceil(p.el.getBoundingClientRect().width)), m), m]];
      }),
    );
    for (const p of drawn) {
      const [wd, room] = wide.get(p),
        extra = wd - p.c.w;
      const r = Math.min(extra - Math.min(extra / 2, p.room[0]), p.room[1]),
        left = p.c.x - (extra - r),
        top = parseFloat(p.el.style.top);
      Object.assign(p.el.style, { width: `${wd}px`, left: `${left}px` });
      // (the most it may take, for the QA)
      p.el.dataset.room = String(Math.floor(room));
      // its target: up over the free turf across its width as drawn, to 44 px over his card at most (reachOf: never
      // onto a card in the next column)
      p.el.style.setProperty(
        '--up',
        `${Math.max(0, top - Math.max(reachOf({ n: p.el, x: left, y: top, w: wd }, walls), p.c.y - 44))}px`,
      );
    }
    // a sentence's plate (lineBest) as wide as its words, centred over its sellers in its row, inside the touchlines; a
    // row-mate's plate it meets gives way (no plate under another), his place left to his card, the Week sheet and ‹ ›
    if (spEl) {
      const sp = { el: spEl };
      sp.el.style.width = 'max-content';
      const wantOf = () => Math.ceil(Math.max(sp.el.getBoundingClientRect().width, sp.el.scrollWidth)) + 2,
        mid = (row0[0].c.x + row0.at(-1).c.x + row0.at(-1).c.w) / 2;
      // (its words' width, past any CSS cap on its box: scrollWidth; 2026-11-02, a 350 px sentence read 311 at 320)
      // (wider than the pitch: a plate's own trims first, its "xP" (oneLook) then its smaller type (PLATE_TRIMS); still
      // wider, three moves at 320: two lines, between its moves, up into the turf over them; never a name cut)
      let want = wantOf();
      for (const k of PLATE_TRIMS) {
        if (want <= W - 6) break;
        sp.el.classList.add(k);
        if (k === 'noxp') oneLook([...decks.querySelectorAll('.ah-sp, .ah-tok')], ['noxp']);
        want = wantOf();
      }
      if (want > W - 6) {
        const th = parseFloat(sp.el.style.height);
        sp.el.classList.add('two');
        Object.assign(sp.el.style, { height: `${2 * th}px`, top: `${span.y - 2 * th}px` });
      }
      const wd = Math.min(W - 6, want),
        left = Math.min(W - 3 - wd, Math.max(3, mid - wd / 2));
      Object.assign(sp.el.style, { width: `${wd}px`, left: `${left}px` });
      // (no taller than the turf over it across its own width, never onto a card above, its type smaller as a plate's
      // in less than its least height (swapPlate); .two: its line-height 1.15)
      const lines = sp.el.classList.contains('two') ? 2 : 1,
        room = span.y - reachOf({ n: sp.el, x: left, y: span.y, w: wd }, walls);
      // (smaller only: never a type larger than its own; 2026-11-02, a 17 px room set 16 px type on a 12 px plate, past the
      // pitch's edge at 320)
      if (parseFloat(sp.el.style.height) > room)
        Object.assign(sp.el.style, {
          height: `${room}px`,
          top: `${span.y - room}px`,
          fontSize: `${Math.min(parseFloat(getComputedStyle(sp.el).fontSize), Math.floor(room / (lines === 2 ? 2.3 : 1)) - 1)}px`,
        });
      const top = parseFloat(sp.el.style.top);
      sp.el.style.setProperty(
        '--up',
        `${Math.max(0, top - Math.max(reachOf({ n: sp.el, x: left, y: top, w: wd }, walls), span.y - 44))}px`,
      );
      for (const q of drawn) {
        const l = parseFloat(q.el.style.left),
          r = l + parseFloat(q.el.style.width);
        if (Math.abs(q.c.y - span.y) < 2 && r > left - 4 && l < left + wd + 4) {
          q.el.remove();
          D.drawn.delete(q.m.d.a);
        }
      }
    }
    // (the choices whose plates are drawn, for litShown; a sentence's sellers' singles too)
    D.drawnPl = new Set(
      drawn
        .filter((p) => p.el.isConnected)
        .map((p) => p.m.L.e.pl)
        .filter(Boolean),
    );
    if (spEl) D.drawnPl.add(row0[0].L.e.pl);
    reachLabels(root);
    // (as a landing's ink name plate: in 150 ms after 170 ms, m-ahead.css ah-in; Reduce Motion: the 150 ms fade, as
    // land's; none for a place's first choice drawn while the week checked)
    if (lights)
      for (const x of decks.querySelectorAll('.ah-sp:not(.first), .ah-tok.mv'))
        x.animate?.([{ opacity: 0 }, { opacity: 1 }], {
          duration: 150,
          delay: reduceMotion() ? 0 : 170,
          fill: 'backwards',
        });
    cardMarks(P, g);
    followRequestedPlace(P, g, M);
    sheetFollows(P, w, M);
  }
  return {
    renderDecks,
    spanOf,
    sheetFollows,
    swapPlate,
    placeLabel,
    statusLine,
    tokensOf,
    numParts,
    takeFrom,
    landMotion,
    land,
    openPlace,
    placeKey,
    closePlace,
  };
}
