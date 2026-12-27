// Atlas Handbook › Library › Elements: small shared parts, drawn by their own
// styles. Documented so far: the icon buttons (styles/game-elements.css). The site-wide
// buttons, fields, tags and icons are still planned.
//
// Every example is the real markup with the real classes, in a side panel
// (.game-side) as in a game; the controls work. Entries use the Widgets page's
// catalogue styles (hb-widget, hb-stage, hb-facts).
(function () {
  'use strict';
  const ns = window.PergamonHandbook = window.PergamonHandbook || {};
  const app = ns.app;
  if (!app) return;
  const SITE_DIR = 'PergamonAtlas.V1/';
  const SVG = 'http://www.w3.org/2000/svg';

  // An icon from the shared set.
  function shared(id, when) {
    const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use');
    s.setAttribute('class', 'game-icon');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    if (when) s.dataset.when = when;
    u.setAttribute('href', '/images/icons/controls.svg#' + id);
    s.append(u);
    return s;
  }

  function render(view, ctx) {
    const { el, chip } = ctx;
    view.append(ctx.header('Elements', 'Small shared parts. Documented so far: the icon buttons of a game’s controls. The site-wide buttons, fields, tags and icons are still planned; until then, the live site is their reference.'));

    const list = el('div', 'hb-widgets');
    view.append(list);

    function entry(id, title, text, sample, facts) {
      const art = el('article', 'hb-widget');
      art.id = 'element-' + id;
      const head = el('header', 'hb-widget-head');
      const h = el('h2', 'pa-type-section-title-large', title);
      h.id = 'element-title-' + id;
      art.setAttribute('aria-labelledby', h.id);
      const chips = el('div', 'hb-chips');
      chips.append(chip('Game element', 'active'), chip('Live', 'muted'));
      head.append(h, chips);
      art.append(head, el('p', 'pa-type-body hb-widget-text', text));
      const fig = el('figure', 'hb-stage');
      const bar = el('div', 'hb-stage-bar');
      bar.append(el('figcaption', 'pa-type-caption hb-muted', 'Live: the shared styles in a side panel, as in a game.'));
      const body = el('div', 'hb-stage-body');
      const side = el('div', 'game-side hb-element-sample');
      sample(side);
      body.append(side);
      fig.append(bar, body);
      art.append(fig);
      const dl = el('dl', 'hb-facts');
      facts.forEach(([k, v]) => {
        const row = el('div', 'hb-fact');
        const dd = el('dd', 'pa-type-body-small');
        v.forEach((part, i) => {
          if (i) dd.append(' ');
          if (k === 'Source') dd.append(el('code', 'hb-code', SITE_DIR + part));
          else if (part.code) dd.append(el('code', 'hb-code', part.code)); else dd.append(part);
        });
        row.append(el('dt', 'pa-type-label hb-muted', k), dd);
        dl.append(row);
      });
      art.append(dl);
      list.append(art);
    }

    entry('icon-buttons', 'Icon buttons', 'A small command shown by its icon alone: help, sound, settings, back. Heavy round strokes from one shared set, quiet until pointed at. For the few commands everyone knows by their picture; anything else gets a word.', side => {
      const make = (name, attrs, ...icons) => {
        const b = el('button', 'game-icon-button');
        b.type = 'button';
        b.setAttribute('aria-label', name);
        b.title = name;
        for (const k in attrs) b.setAttribute(k, attrs[k]);
        b.append(...icons);
        return b;
      };
      const row = el('div', 'game-icon-buttons');
      const help = make('Controls (example)', { 'aria-expanded': 'false' }, shared('help'));
      const sound = make('Sound (example)', { 'aria-pressed': 'true' }, shared('sound-on', 'on'), shared('sound-off', 'off'));
      const gear = make('Advanced settings (example)', { 'aria-expanded': 'true' }, shared('gear'));
      const flip = (b, a) => b.addEventListener('click', () => b.setAttribute(a, String(b.getAttribute(a) !== 'true')));
      flip(help, 'aria-expanded'); flip(sound, 'aria-pressed'); flip(gear, 'aria-expanded');
      const off = make('Back (example, not available)', {}, shared('back'));
      off.disabled = true;
      row.append(help, sound, gear, off);
      const set = el('div', 'game-icon-buttons');
      set.style.flexWrap = 'wrap';
      set.style.gap = 'var(--space-4)';
      ['help', 'sound-on', 'sound-off', 'gear', 'sliders', 'restart', 'back', 'next'].forEach(id => set.append(shared(id)));
      const a = el('section', 'game-section'), b = el('section', 'game-section');
      a.append(el('h3', 'game-label', 'At rest, on, open, disabled'), row);
      b.append(el('h3', 'game-label', 'The set'), set);
      side.append(a, b);
    }, [
      ['Structure', [{ code: '.game-icon-button' }, 'around one', { code: '.game-icon' }, ', an <svg> whose <use> names an icon in', { code: 'images/icons/controls.svg' }, '. Several in a row:', { code: '.game-icon-buttons' }, '. A new icon is a new symbol there, on the same 24px grid.']],
      ['States', ['Hover: the hover surface and primary text. Pressed: the icon gives a little. Open (', { code: 'aria-expanded="true"' }, '): the soft accent and accent text, also under the pointer. On or off (', { code: 'aria-pressed' }, '): two icons marked', { code: 'data-when="on"' }, 'and', { code: 'data-when="off"' }, ', of which one shows. Keyboard focus: the focus ring, just inside, so no panel clips it. Disabled: faded to 45%.']],
      ['Sizes', ['44px square, control radius; the icon 22px with 2.3px strokes and round ends.']],
      ['Accessibility', [{ code: 'aria-label' }, 'is required, with the same words as a', { code: 'title' }, '. A button that switches keeps its name and changes', { code: 'aria-pressed' }, '; never both. One that can run out while focused (a stepper) uses a guarded', { code: 'aria-disabled' }, ', or focus is lost.']],
      ['Used on', ['Ricochet’s settings. The arcade bar’s outlined buttons (Library › Layouts), the header’s, Meridian’s and Admin Mode’s are older and drawn by their own styles.']],
      ['Source', ['styles/game-elements.css', 'images/icons/controls.svg']]
    ]);
  }

  app.register('library/elements', { render });
  ns.elementsPage = { render };
})();
