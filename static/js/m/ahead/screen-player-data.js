// Ahead player-data plates and fixture rating controls.

import { fill, fmt, h, roving, statusInfo } from '../../ui.js';
import { COPY, pricePlate } from '../calls.js';

const FIXTURE_RATING_KEY = 'fc:ahead:fixture-rating';
const PLATE_KEY = 'fc:ahead:plate';

export const fixtureRating = (ctx) => (ctx.api.local.get(FIXTURE_RATING_KEY) === 'elo_fdr' ? 'elo_fdr' : 'fdr');

export function playerDataPart(V) {
  const pdBtn = h('button.ah-pp.ah-pdbtn', {
    type: 'button',
    'aria-haspopup': 'dialog',
    onClick: () => {
      playerDataSheet();
    },
  });
  const ratingBtn = h('button.ah-ratingbtn', {
    type: 'button',
    hidden: true,
    'aria-label': 'Training Elo',
    onClick: () => toggleFixtureRating(),
  });
  const pdControls = h('div.ah-pp.ah-pdcontrols', null, ratingBtn, pdBtn);

  const PLATES = [
    // the sheet's names are the pill's, word for word (the spoken label says more)
    { key: 'fxpts', label: 'Points + opponent', spoken: 'Points and opponent', short: 'Points + opp', second: 'both' },
    { key: 'opp', label: 'Opponent', short: 'Opponent', second: 'fx' },
    { key: 'pts', label: 'Points', spoken: 'Points only', short: 'Points', second: 'pts' },
    {
      key: 'price',
      label: 'Price',
      spoken: 'Current price',
      short: 'Price',
      field: 'price',
      text: (_id, p) => fmt.money(p?.price),
    },
    // FPL pays back what it sells him for (half the profit): a buy of the plan's is sold at what he costs today
    {
      key: 'sell',
      label: 'Selling',
      spoken: 'Selling price',
      short: 'Selling',
      field: 'price',
      ok: () => sellOf().size > 0,
      text: (id, p) => fmt.money(V.S.sell?.get(Number(id)) ?? p?.price),
    },
    // FPL's Progress towards the next price change, as its pitch shows it: pricePlate
    {
      key: 'pchg',
      label: 'Price change',
      spoken: 'Price change progress',
      short: 'Price change',
      field: 'price_progress',
      text: (_id, p) => pricePlate(p).text,
      bar: (_id, p) => pricePlate(p),
    },
    {
      key: 'own',
      label: 'Owned',
      spoken: 'Ownership',
      short: 'Owned',
      field: 'sel_pct',
      text: (_id, p) => fmt.pct(p?.sel_pct),
    },
    { key: 'form', label: 'Form', short: 'Form', field: 'form', text: (_id, p) => fmt.num(p?.form) },
    {
      key: 'chance',
      label: 'Chance',
      spoken: 'Chance of playing',
      short: 'Chance',
      field: 'status',
      text: (_id, p) => {
        const st = statusInfo(p?.status, p?.chance);
        return st.chance != null ? `${st.chance}%` : st.tone === 'ok' ? '100%' : st.label;
      },
    },
  ];

  // ---------------------------------------------------------------- F16 Player data: what the second plate shows

  /** FPL's "Player data" options this bundle can back (a field it carries): the second plate's content (mountPitch
   *  `second`), the sheet's label and the button's short one. */
  const sellOf = () => {
    const { ctx } = V;
    return new Map(
      (ctx.data?.base?.squad || []).filter((x) => x.sell_price != null).map((x) => [Number(x.id), x.sell_price]),
    );
  };
  const hasField = (f) => {
    const { ctx } = V;
    return !!ctx.bundle?.players?.fields?.includes(f);
  };
  const plateOk = (x) => (!x.field || hasField(x.field)) && (x.ok?.() ?? true);
  /** The chosen option (this browser's, localStorage: ctx.api.local never throws), the default when the bundle can't
   *  back it → {key, label, short, second}. */
  function plateOf() {
    const { S, ctx } = V;
    const k = ctx.api.local.get(PLATE_KEY);
    const x = PLATES.find((o) => o.key === k && plateOk(o)) ?? PLATES[0];
    if (x.key === 'sell') S.sell = sellOf();
    return { ...x, second: x.second ?? { label: x.label, text: x.text, bar: x.bar } };
  }
  function renderPdBtn() {
    const x = plateOf();
    fill(pdBtn, h('span.ah-pdl', null, x.short), h('span.ah-chev', { 'aria-hidden': 'true' }));
    pdBtn.setAttribute('aria-label', `Player data: ${x.spoken ?? x.label}`);
    const elo = fixtureRating(V.ctx) === 'elo_fdr';
    ratingBtn.hidden = x.second !== 'both' && x.second !== 'fx';
    ratingBtn.textContent = elo ? 'Elo' : 'FDR';
    ratingBtn.setAttribute('aria-pressed', String(elo));
    ratingBtn.title = elo ? 'Training Elo' : 'Official FPL FDR';
  }
  function toggleFixtureRating() {
    V.ctx.api.local.set(FIXTURE_RATING_KEY, fixtureRating(V.ctx) === 'elo_fdr' ? 'fdr' : 'elo_fdr');
    V.render();
  }
  /** FPL's "Player data" sheet: a radio list; a choice re-draws the plates, is kept in this browser and closes it. */
  function playerDataSheet() {
    const { ctx, render } = V;
    const now = plateOf().key;
    ctx.sheets.open({
      title: 'Player data',
      detent: 'large',
      cls: 'ah-pdsheet',
      build(body, sheet) {
        body.append(
          roving(
            h(
              'div.ah-pd',
              { role: 'radiogroup', 'aria-label': 'Player data' },
              PLATES.filter(plateOk).map((x) =>
                h(
                  'button.ah-pdo',
                  {
                    type: 'button',
                    role: 'radio',
                    'aria-checked': String(x.key === now),
                    dataset: { plate: x.key },
                    'aria-label': x.spoken ?? x.label,
                    onClick: () => {
                      ctx.api.local.set(PLATE_KEY, x.key);
                      sheet.close();
                      render();
                    },
                  },
                  h('span', null, x.label),
                  h('span.ah-radio', { 'aria-hidden': 'true' }),
                ),
              ),
            ),
            { pick: (b) => b.click() },
          ),
        );
        // Shirts: Drawn | Official (kits.js kitSourceRow: this browser's, applies to every shirt at once; the sheet stays)
        body.append(ctx.kits.kitSourceRow());
        // Both sources share the same five-colour scale.
        body.append(
          h(
            'p.ah-fdr',
            { 'aria-label': 'Opponent colours: fixture difficulty from very easy to very hard' },
            h('span', null, 'Opponent colour:'),
            [
              ['1', 'very easy'],
              ['2', 'easy'],
              ['3', 'average'],
              ['4', 'hard'],
              ['5', 'very hard'],
            ].map(([n, t]) => h(`span.ah-fdrc.fdr-${n}`, { 'aria-hidden': 'true' }, t)),
          ),
        );
        if (fixtureRating(V.ctx) === 'elo_fdr') {
          body.append(
            h('p.ah-fdr', null, 'Elo colours rank opponents in each gameweek. Unrated fixtures are left plain.'),
          );
        }
        // …and its case, the venue (pitch.oppText: one style on every screen)
        body.append(h('p.ah-fdr', null, h('span', null, 'Opponent name:'), COPY.oppCase));
        // the forecast's scale and noise are model internals: the You sheet's Dev mode section shows them
      },
    });
  }
  return { pdControls, plateOf, renderPdBtn };
}
