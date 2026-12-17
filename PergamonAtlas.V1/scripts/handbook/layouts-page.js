// Atlas Handbook › Library › Layouts: page structures, drawn by the site's own
// layout styles. Documented so far:
//
//   Split game workspace   a game page: the compact Page Heading over a 70/30
//                          gameplay panel and side panel (styles/game-workspace.css)
//
// The previews use the real stylesheet and the real Page Heading component; the
// panels hold labelled stand-ins rather than a game. Entries use the Widgets
// page's catalogue styles (hb-widget, hb-stage, hb-facts).
(function () {
  'use strict';
  const ns = window.PergamonHandbook = window.PergamonHandbook || {};
  const app = ns.app;
  if (!app) return;
  const SITE_DIR = 'PergamonAtlas.V1/';

  function render(view, ctx) {
    const { el, chip } = ctx;
    const C = window.PergamonComponents || {};
    view.append(ctx.header('Layouts', 'Page structures: how a page’s panels are arranged and how they respond to the space they have. One documented so far; other pages are described in their own sections.'));

    const list = el('div', 'hb-widgets');
    view.append(list);

    const art = el('article', 'hb-widget');
    art.id = 'layout-game-workspace';
    const head = el('header', 'hb-widget-head');
    const h = el('h2', 'pa-type-section-title-large', 'Split Game Workspace');
    h.id = 'layout-title-game-workspace';
    art.setAttribute('aria-labelledby', h.id);
    const chips = el('div', 'hb-chips');
    chips.append(chip('Layout', 'active'), chip('Live preview', 'muted'));
    head.append(h, chips);
    art.append(head, el('p', 'pa-type-body hb-widget-text', 'A game page: the compact Page Heading, then the game in a large panel with everything about the match beside it, in the homepage’s 70/30 proportion. The first game page on the design system, Tic-Tac-Toe, established it; the other games move to it one at a time.'));
    list.append(art);

    // A preview: the real layout with stand-ins, at the stage's width and narrow.
    function sample(narrow) {
      const page = el('div', 'game-page hb-layout-sample');
      if (narrow) page.dataset.narrow = '';
      if (C.pageHeading) {
        const heading = C.pageHeading({ level: 3, variant: 'compact' });
        heading.apply({ title: 'Tic-Tac-Toe', emblem: 'games' });
        page.append(heading.element);
      }
      const work = el('div', 'game-workspace');
      const stage = el('div', 'game-stage');
      stage.append(el('div', 'pa-type-caption hb-layout-standin hb-layout-standin--game', 'The game, centred'));
      const side = el('div', 'game-side');
      ['Round status', 'Score', 'Mode', 'Controls'].forEach(t => side.append(el('div', 'pa-type-caption hb-layout-standin', t)));
      work.append(stage, side);
      page.append(work);
      return page;
    }
    const fig = el('figure', 'hb-stage');
    const bar = el('div', 'hb-stage-bar');
    bar.append(el('figcaption', 'pa-type-caption hb-muted', 'Live: the layout’s own styles with stand-in content, at this panel’s width and at 400px (stacked).'));
    const body = el('div', 'hb-stage-body');
    body.append(el('p', 'pa-type-label hb-muted hb-example-name', 'At this width'), sample(false),
      el('p', 'pa-type-label hb-muted hb-example-name', '400px wide'), sample(true));
    fig.append(bar, body);
    art.append(fig);

    const dl = el('dl', 'hb-facts');
    [
      ['Structure', [{ code: '.game-page' }, '(a size container): the compact Page Heading, then', { code: '.game-workspace' }, ':', { code: '.game-stage' }, '(the game) and', { code: '.game-side' }, '(round status, score, mode, controls), a widget gutter apart.']],
      ['Proportion', ['14 and 6 of the Atlas Grid’s 20 columns, the homepage’s Featured and Atlas Navigation split, with', { code: '--layout-gutter' }, 'between.']],
      ['Responsive', ['Follows the page’s own width, not the window’s: at 860px and narrower the panels stack, the game first (the side panel would otherwise be under 260px). At 480px, tighter padding.']],
      ['Surfaces', ['Both panels are the Panel surface: surface colour, 1px border, panel radius. Inside them, the game uses Card surfaces, Item selection and Control buttons.']],
      ['Game panel', ['The game is centred both ways; the panel is at least 480px tall side by side, and as tall as the side panel.']],
      ['Side panel', ['A column of sections a Label apart: round status (Section title, announced), score (Numeric), mode (a segmented control, Tab), then the controls (Button) at the foot. By default, a game’s small settings go at the right of a section’s label, as the same control made compact (Tic-Tac-Toe’s X/O choice beside Round, against Atlas AI only), and the gameplay panel holds the game alone. A game may make an intentional exception, such as a control that only makes sense on the board, when it says why.']],
      ['Heading', ['The compact Page Heading, the page’s <h1>, titled from the game’s record (', { code: 'data/entries.js' }, '), in the Game title role. See Widgets › Page Heading.']],
      ['Not included', ['No game framework: each game keeps its own rules and drawing. The layout only places its panels.']],
      ['Used on', ['Tic-Tac-Toe.']],
      ['Source', ['styles/game-workspace.css', 'games/tic-tac-toe/index.html']]
    ].forEach(([k, v]) => {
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
  }

  app.register('library/layouts', { render });
  ns.layoutsPage = { render };
})();
