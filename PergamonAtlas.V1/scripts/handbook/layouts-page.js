// Atlas Handbook › Library › Layouts: page structures, drawn by the site's own
// layout styles. Documented so far:
//
//   Split game workspace   a game page: the compact Page Heading over a 70/30
//                          gameplay panel and side panel (styles/game-workspace.css)
//   Arcade workspace       an arcade game: one panel, score and tools above a large
//                          landscape field, cards over it (styles/arcade-workspace.css)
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
    view.append(ctx.header('Layouts', 'Page structures: how a page’s panels are arranged and how they respond to the space they have. Two documented so far, both for game pages; other pages are described in their own sections.'));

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

    arcade(list, ctx, C);
  }

  // The arcade workspace: one panel, gameplay first.
  function arcade(list, ctx, C) {
    const { el, chip } = ctx;
    const art = el('article', 'hb-widget');
    art.id = 'layout-arcade-workspace';
    const head = el('header', 'hb-widget-head');
    const h = el('h2', 'pa-type-section-title-large', 'Arcade Workspace');
    h.id = 'layout-title-arcade-workspace';
    art.setAttribute('aria-labelledby', h.id);
    const chips = el('div', 'hb-chips');
    chips.append(chip('Layout', 'active'), chip('Live preview', 'muted'));
    head.append(h, chips);
    art.append(head, el('p', 'pa-type-body hb-widget-text', 'An arcade game page: the compact Page Heading, then one panel that is all game. The score and a few compact controls sit above a large landscape field; starting, pausing and the end of a game are cards over the field; one line of instructions sits below. No side panel: the field gets the room. Ricochet uses it.'));
    list.append(art);

    function sample(narrow) {
      const page = el('div', 'game-page hb-layout-sample hb-arcade-sample');
      if (narrow) page.dataset.narrow = '';
      if (C.pageHeading) {
        const heading = C.pageHeading({ level: 3, variant: 'compact' });
        heading.apply({ title: 'Ricochet', emblem: 'games' });
        page.append(heading.element);
      }
      const shell = el('div', 'arcade-workspace');
      const col = el('div', 'arcade-column');
      const bar = el('div', 'arcade-bar');
      const stats = el('dl', 'arcade-stats');
      [['Score', '40'], ['Best', '120']].forEach(([k, v]) => {
        const st = el('div', 'arcade-stat');
        st.append(el('dt', 'game-label', k), el('dd', 'arcade-stat-value', v));
        stats.append(st);
      });
      const tools = el('div', 'arcade-tools');
      [['Pause', '<path d="M9 6v12M15 6v12"/>'], ['Settings', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>']].forEach(([name, path]) => {
        const b = el('button', 'arcade-tool');
        b.type = 'button';
        b.setAttribute('aria-label', name + ' (example)');
        b.innerHTML = '<svg class="arcade-tool-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + path + '</svg>';
        tools.append(b);
      });
      bar.append(stats, tools);
      const field = el('div', 'arcade-field');
      field.append(el('div', 'pa-type-caption hb-layout-standin hb-arcade-standin', 'The game’s field, landscape'));
      const overlay = el('div', 'arcade-overlay');
      const card = el('div', 'arcade-card');
      const actions = el('div', 'arcade-card-actions');
      const play = el('button', 'game-button is-primary', 'Resume');
      play.type = 'button';
      const again = el('button', 'game-button', 'Restart');
      again.type = 'button';
      actions.append(play, again);
      card.append(el('p', 'arcade-card-title', 'Paused'), el('p', 'arcade-card-text', 'Score 40'), actions);
      overlay.append(card);
      field.append(overlay);
      col.append(bar, field, el('p', 'game-note arcade-hint', 'One line of instructions.'));
      shell.append(col);
      page.append(shell);
      return page;
    }
    const fig = el('figure', 'hb-stage');
    const bar = el('div', 'hb-stage-bar');
    bar.append(el('figcaption', 'pa-type-caption hb-muted', 'Live: the layout’s own styles with a stand-in field and the paused card, at this panel’s width and at 400px.'));
    const body = el('div', 'hb-stage-body');
    body.append(el('p', 'pa-type-label hb-muted hb-example-name', 'At this width'), sample(false),
      el('p', 'pa-type-label hb-muted hb-example-name', '400px wide'), sample(true));
    fig.append(bar, body);
    art.append(fig);

    const dl = el('dl', 'hb-facts');
    [
      ['Intended use', ['Real-time games played on one field, such as Ricochet, where the game wants all the room and the match has little to show beyond a score. Games with a board and a match to follow use the split workspace.']],
      ['Structure', [{ code: '.game-page' }, ', the compact Page Heading, then', { code: '.arcade-workspace' }, '(one panel) holding', { code: '.arcade-column' }, ':', { code: '.arcade-bar' }, '(stats and tools),', { code: '.arcade-field' }, '(with', { code: '.arcade-overlay' }, 'and its', { code: '.arcade-card' }, '), then', { code: '.arcade-hint' }, '.']],
      ['Score and controls', ['Score and best at the bar’s left, Label over a Numeric value. At its right, 44px icon buttons (Control surface) for pause and settings; settings open a small panel (', { code: '.arcade-popover' }, ') under them, holding game elements such as a segmented control.']],
      ['Cards', ['One card over a dimmed field for each state outside play: start, paused, game over. A Section title, a line of Body, small, and game buttons. Focus moves to the card’s main button.']],
      ['Gameplay first', ['The field is the largest element and stays landscape (', { code: '--arcade-ratio' }, ', 8:5 by default) at every width. Its width is chosen so the whole field fits the window’s height (', { code: '--arcade-reserve' }, ' is the room the header, heading and bar take) and never exceeds the panel.']],
      ['Responsive', ['Follows the panel’s width, not the window’s: the column shrinks with it (at least 320px where there is room); at 480px and narrower the padding, gaps, numbers and cards get smaller. The hint shows keyboard words for fine pointers, touch words for coarse ones.']],
      ['Surfaces', ['The panel is the Panel surface; tools the Control surface; the cards a Card surface. The field’s own colours belong to the game (Foundations › Colours, exceptions).']],
      ['Not included', ['No game loop or drawing: each game keeps its own. The layout places the parts and styles the states.']],
      ['Used on', ['Ricochet. Its shared behaviour (cards, pause, keys, settings panel, a fixed-step clock) is', { code: 'scripts/games/arcade/' }, '.']],
      ['Source', ['styles/arcade-workspace.css', 'scripts/games/arcade/shell.js', 'games/ricochet/index.html']]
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
