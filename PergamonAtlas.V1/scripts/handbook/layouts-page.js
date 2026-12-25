// Atlas Handbook › Library › Layouts: page structures, drawn by the site's own
// layout styles. Documented so far:
//
//   Split game workspace    a game page: the compact Page Heading over a 70/30
//                           gameplay panel and side panel (styles/game-workspace.css)
//   Arcade workspace        an arcade game: one panel, score and tools above a
//                           large landscape field, cards over it, instructions
//                           below (styles/arcade-workspace.css)
//   Dual-board workspace    two boards side by side under one head, a switch
//                           between them when narrow (styles/dual-workspace.css)
//   Three-column workspace  configuration, a central stage and a record column;
//                           the stage first when narrow (styles/trio-workspace.css)
//
// The previews use the real stylesheets and the real Page Heading component; the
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
    view.append(ctx.header('Layouts', 'Page structures: how a page’s panels are arranged and how they respond to the space they have. Four documented so far, all for game pages; other pages are described in their own sections.'));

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
    art.append(head, el('p', 'pa-type-body hb-widget-text', 'A game page: the compact Page Heading, then the game in a large panel with everything about the match beside it, in the homepage’s 70/30 proportion. For games with a board and a match to follow. Tic-Tac-Toe established it; Connect Four and Blackjack use it too. Arcade games use the arcade workspace below.'));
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
      ['Used on', ['Tic-Tac-Toe, Connect Four, Blackjack.']],
      ['Source', ['styles/game-workspace.css', 'games/tic-tac-toe/index.html', 'games/connect-four/index.html', 'games/blackjack/index.html']]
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
    dual(list, ctx, C);
    trio(list, ctx, C);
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
    art.append(head, el('p', 'pa-type-body hb-widget-text', 'An arcade game page: the compact Page Heading, then one panel that is all game. The score and a few compact controls sit above a large landscape field; starting, pausing and the end of a game are cards over the field; one line of instructions sits below. No side panel: the field gets the room. Snake established it.'));
    list.append(art);

    function sample(narrow) {
      const page = el('div', 'game-page hb-layout-sample hb-arcade-sample');
      if (narrow) page.dataset.narrow = '';
      if (C.pageHeading) {
        const heading = C.pageHeading({ level: 3, variant: 'compact' });
        heading.apply({ title: 'Snake', emblem: 'games' });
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
      ['Intended use', ['Real-time games played on one field, such as Snake, where the game wants all the room and the match has little to show beyond a score. Games with a board and a match to follow use the split workspace.']],
      ['Structure', [{ code: '.game-page' }, ', the compact Page Heading, then', { code: '.arcade-workspace' }, '(one panel) holding', { code: '.arcade-column' }, ':', { code: '.arcade-bar' }, '(stats and tools),', { code: '.arcade-field' }, '(with', { code: '.arcade-overlay' }, 'and its', { code: '.arcade-card' }, '), then', { code: '.arcade-hint' }, '.']],
      ['Score and controls', ['Score and best at the bar’s left, Label over a Numeric value. At its right, 44px icon buttons (Control surface) for pause and settings; settings open a small panel (', { code: '.arcade-popover' }, ') under them, holding game elements such as a segmented control.']],
      ['Cards', ['One card over a dimmed field for each state outside play: start, paused, game over. A Section title, a line of Body, small, and game buttons. Focus moves to the card’s main button.']],
      ['Gameplay first', ['The field is the largest element and stays landscape (', { code: '--arcade-ratio' }, ', 8:5 by default; Breakout sets 4:3) at every width. Its width is chosen so the whole field fits the window’s height (', { code: '--arcade-reserve' }, ' is the room the header, heading and bar take) and never exceeds the panel.']],
      ['Responsive', ['Follows the panel’s width, not the window’s: the column shrinks with it (at least 320px where there is room); at 480px and narrower the padding, gaps, numbers and cards get smaller. The hint shows keyboard words for fine pointers, touch words for coarse ones.']],
      ['Surfaces', ['The panel is the Panel surface; tools the Control surface; the cards a Card surface. The field’s own colours belong to the game (Foundations › Colours, exceptions).']],
      ['Not included', ['No game loop or drawing: each game keeps its own. The layout places the parts and styles the states.']],
      ['Used on', ['Snake, Breakout, Pong, Ember & Tide. Their shared behaviour (cards, pause, keys, settings panel, a fixed-step clock, the best score) is', { code: 'scripts/games/arcade/' }, '.']],
      ['Source', ['styles/arcade-workspace.css', 'scripts/games/arcade/shell.js', 'games/snake/index.html', 'games/breakout/index.html', 'games/pong/index.html', 'games/ember-and-tide/index.html']]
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

  // Shared by the entries below: a heading with chips, an intro, a live figure, facts.
  function entry(list, ctx, id, title, intro) {
    const { el, chip } = ctx;
    const art = el('article', 'hb-widget');
    art.id = 'layout-' + id;
    const head = el('header', 'hb-widget-head');
    const h = el('h2', 'pa-type-section-title-large', title);
    h.id = 'layout-title-' + id;
    art.setAttribute('aria-labelledby', h.id);
    const chips = el('div', 'hb-chips');
    chips.append(chip('Layout', 'active'), chip('Live preview', 'muted'));
    head.append(h, chips);
    art.append(head, el('p', 'pa-type-body hb-widget-text', intro));
    list.append(art);
    return art;
  }
  function figure(art, ctx, caption, sample) {
    const { el } = ctx;
    const fig = el('figure', 'hb-stage');
    const bar = el('div', 'hb-stage-bar');
    bar.append(el('figcaption', 'pa-type-caption hb-muted', caption));
    const body = el('div', 'hb-stage-body');
    body.append(el('p', 'pa-type-label hb-muted hb-example-name', 'At this width'), sample(false),
      el('p', 'pa-type-label hb-muted hb-example-name', '400px wide'), sample(true));
    fig.append(bar, body);
    art.append(fig);
  }
  function facts(art, ctx, rows) {
    const { el } = ctx;
    const dl = el('dl', 'hb-facts');
    rows.forEach(([k, v]) => {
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
  function pageWith(ctx, C, title, narrow) {
    const page = ctx.el('div', 'game-page hb-layout-sample');
    if (narrow) page.dataset.narrow = '';
    if (C.pageHeading) {
      const heading = C.pageHeading({ level: 3, variant: 'compact' });
      heading.apply({ title, emblem: 'games' });
      page.append(heading.element);
    }
    return page;
  }

  // The dual-board workspace: two boards, one head.
  function dual(list, ctx, C) {
    const { el } = ctx;
    const art = entry(list, ctx, 'dual-workspace', 'Dual-Board Workspace',
      'A game played on two boards at once: the compact Page Heading, then one panel with the match’s status, score and actions across the top and the two boards side by side beneath, each under its own heading. When the panel is too narrow for both, a switch shows one board at a time. Battleship established it.');
    function sample(narrow) {
      const page = pageWith(ctx, C, 'Battleship', narrow);
      const work = el('section', 'dual-workspace');
      const head = el('div', 'dual-head');
      head.append(el('div', 'pa-type-caption hb-layout-standin', 'Status'), el('div', 'pa-type-caption hb-layout-standin', 'Score · New game'));
      const sw = el('div', 'game-segmented dual-switch');
      ['Your fleet', 'Enemy waters'].forEach((t, i) => {
        const lab = el('label', 'game-segment');
        const inp = el('input');
        inp.type = 'radio'; inp.name = 'hb-dual-' + (narrow ? 'n' : 'w'); inp.checked = !i;
        inp.addEventListener('change', () => boards.forEach((b, k) => b.classList.toggle('is-shown', k === i)));
        lab.append(inp, t);
        sw.append(lab);
      });
      const wrap = el('div', 'dual-boards');
      const boards = ['Your fleet', 'Enemy waters'].map((t, i) => {
        const b = el('div', 'dual-board' + (i ? '' : ' is-shown'));
        const bh = el('div', 'dual-board-head');
        bh.append(el('p', 'game-label', t));
        b.append(bh, el('div', 'pa-type-caption hb-layout-standin hb-layout-standin--game', 'A board'));
        wrap.append(b);
        return b;
      });
      work.append(head, sw, wrap);
      page.append(work);
      return page;
    }
    figure(art, ctx, 'Live: the layout’s own styles with stand-in boards, at this panel’s width and at 400px (one board, with the switch).', sample);
    facts(art, ctx, [
      ['Intended use', ['Games with two boards the player needs to see together, such as a player’s own fleet and the opponent’s waters. Supporting panels (a harbour of pieces to place) go in a board’s column, under it.']],
      ['Structure', [{ code: '.game-page' }, ', the compact Page Heading, then', { code: '.dual-workspace' }, '(one panel):', { code: '.dual-head' }, '(status, score, actions),', { code: '.dual-switch' }, '(a segmented control), and', { code: '.dual-boards' }, 'holding two', { code: '.dual-board' }, 'columns, each with a', { code: '.dual-board-head' }, '.']],
      ['Responsive', ['Follows the page’s own width: above 760px both boards show side by side and the switch is hidden; at 760px and narrower the switch appears and only the', { code: '.is-shown' }, 'board shows. The game moves the switch to the board where play is.']],
      ['Surfaces', ['The panel is the Panel surface; the head’s parts are game elements. The boards’ own colours belong to the game (Foundations › Colours, exceptions).']],
      ['Not included', ['No board drawing or turn logic: the game draws its boards and decides which one to show.']],
      ['Used on', ['Battleship.']],
      ['Source', ['styles/dual-workspace.css', 'games/battleship/index.html']]
    ]);
  }

  // The three-column workspace: configuration, stage, record.
  function trio(list, ctx, C) {
    const { el } = ctx;
    const art = entry(list, ctx, 'trio-workspace', 'Three-Column Workspace',
      'A deep strategy game: the compact Page Heading, then three panels — the game’s configuration and status at the left, the board in the centre, the record of the game (history, captures, tools) at the right. When space runs short the board always comes first. Chess Forge established it.');
    function sample(narrow) {
      const page = pageWith(ctx, C, 'Chess Forge', narrow);
      const work = el('div', 'trio-workspace');
      const stage = el('section', 'trio-stage');
      stage.append(el('div', 'pa-type-caption hb-layout-standin', 'Player · clock'), el('div', 'pa-type-caption hb-layout-standin hb-layout-standin--game', 'The board'), el('div', 'pa-type-caption hb-layout-standin', 'Player · clock'));
      const left = el('section', 'trio-left');
      ['Status', 'Opponent', 'Level', 'Time', 'New game'].forEach(t => left.append(el('div', 'pa-type-caption hb-layout-standin', t)));
      const right = el('div', 'trio-right');
      ['History', 'Captured', 'Tools'].forEach(t => { const c = el('section', 'trio-card'); c.append(el('div', 'pa-type-caption hb-layout-standin', t)); right.append(c); });
      work.append(stage, left, right);
      page.append(work);
      return page;
    }
    figure(art, ctx, 'Live: the layout’s own styles with stand-in content, at this panel’s width and at 400px (one column, the board first).', sample);
    facts(art, ctx, [
      ['Intended use', ['Games with a central board, real settings and a record worth reading during play (move history, captures). Simpler board games use the split workspace.']],
      ['Structure', [{ code: '.game-page' }, ', the compact Page Heading, then', { code: '.trio-workspace' }, ':', { code: '.trio-left' }, '(configuration, a Panel),', { code: '.trio-stage' }, '(the board, a Panel and a size container) and', { code: '.trio-right' }, '(a stack of', { code: '.trio-card' }, 'Panels). The stage comes first in the markup.']],
      ['Proportion', ['5, 11 and 6 parts, with', { code: '--layout-gutter' }, 'between; the side columns keep at least 220px and 240px.']],
      ['Responsive', ['Follows the page’s width: above 1100px three columns; at 1100px and narrower the stage and the record side by side, the configuration under the stage; at 720px and narrower one column — stage, configuration, record — with tighter padding.']],
      ['Surfaces', ['Every column is the Panel surface; inside them, game elements. The board’s own colours belong to the game (Foundations › Colours, exceptions).']],
      ['Not included', ['No board, rules or clocks: the game draws the stage.']],
      ['Used on', ['Chess Forge.']],
      ['Source', ['styles/trio-workspace.css', 'games/chess-forge/index.html']]
    ]);
  }

  app.register('library/layouts', { render });
  ns.layoutsPage = { render };
})();
