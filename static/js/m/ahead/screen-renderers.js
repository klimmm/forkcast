// Connect the Ahead rendering and interaction parts to their shared mount.

import { headPart } from './screen-head.js';
import { linePart } from './screen-line.js';
import { ticketPart } from './screen-ticket.js';
import { decksPart } from './screen-decks.js';
import { placePart } from './screen-place.js';
import { weekPart } from './screen-week.js';
import { weekSheetPart } from './screen-week-sheet.js';
import { whyPartView } from './screen-why.js';
import { rowsPart } from './screen-rows.js';
import { planWhyPart } from './screen-plan-why.js';
import { pitchPart } from './screen-pitch.js';
import { touchPart } from './screen-touch.js';

export function wireScreenRenderers(V) {
  return Object.assign(
    V,
    headPart(V),
    linePart(V),
    ticketPart(V),
    decksPart(V),
    placePart(V),
    weekPart(V),
    weekSheetPart(V),
    whyPartView(V),
    rowsPart(V),
    planWhyPart(V),
    pitchPart(V),
    touchPart(V),
  );
}
