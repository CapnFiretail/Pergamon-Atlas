// Atlas Studio status presentation: one place that turns a status into the words
// shown for it, so sections never invent a state. Built only from existing
// Studio classes (styles/studio.css) and the shell's helpers; no data is fetched here.
//
//   PergamonStudio.status.STATES       id → { label, text }
//   PergamonStudio.status.card(ctx, { name, icon, state, text, detail })
//                                      → <li> with a static card: name, a status
//                                        chip (text, not colour alone) and a note.
//                                        ctx: the section's render context
//                                        ({ el, chip, icon }, studio.js)
//
// 'unknown' means no verified data source is connected: nothing is claimed.
// Only add a state here once a verified source can really produce it.
(function () {
  'use strict';
  const ns = window.PergamonStudio = window.PergamonStudio || {};

  const STATES = {
    unknown: { label: 'Unknown', text: 'No verified data source is connected yet.' },
    unavailable: { label: 'Unavailable', text: 'The data source could not be read.' }
  };

  function card({ el, chip, icon }, o) {
    const state = STATES[o.state] || STATES.unknown;
    const li = el('li');
    const box = el('article', 'st-card');
    const name = el('h2', 'st-card-name pa-type-section-title', o.name);
    const head = el('div', 'st-card-head');
    head.append(icon(o.icon, 'st-icon st-card-icon'), name);
    const body = el('div', 'st-card-text');
    const chips = el('div', 'st-chips');
    chips.append(chip(state.label));
    body.append(chips, el('p', 'pa-type-body-small', o.text || state.text));
    box.append(head, body);
    if (o.detail) box.append(el('p', 'st-card-address pa-type-caption', o.detail));
    li.append(box);
    return li;
  }

  ns.status = { STATES, card };
})();
