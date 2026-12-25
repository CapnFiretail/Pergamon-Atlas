// Atlas Handbook › Library › Elements: small shared parts, drawn by their own
// styles. Documented so far: the game elements (styles/game-elements.css),
// extracted from Tic-Tac-Toe's side panel when Connect Four became the second
// game to use them; Snake's arcade shell uses the segmented control, buttons,
// labels and notes. The site-wide buttons, fields, tags and icons are still
// planned.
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

  // A plain disc or bar icon for the examples (games put their own marks here).
  function icon(kind) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 20 20');
    s.setAttribute('class', 'game-score-icon');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.innerHTML = kind === 'draw'
      ? '<path d="M5 8h10M5 12h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      : kind === 'filled' ? '<circle cx="10" cy="10" r="7" fill="currentColor"/>'
        : '<circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/>';
    return s;
  }

  function render(view, ctx) {
    const { el, chip } = ctx;
    view.append(ctx.header('Elements', 'Small shared parts. Documented so far: the game elements, the controls every game page shares. The site-wide buttons, fields, tags and icons are still planned; until then, the live site is their reference.'));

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

    function segmented(name, options, opts) {
      const o = opts || {};
      const group = el('div', 'game-segmented' + (o.compact ? ' game-segmented--compact' : ''));
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', o.label);
      options.forEach(([value, text, checked]) => {
        const label = el('label', 'game-segment');
        const input = document.createElement('input');
        input.type = 'radio'; input.name = name; input.value = value; input.autocomplete = 'off'; input.checked = !!checked;
        label.append(input);
        if (o.compact) { label.append(icon(value === 'a' ? 'filled' : 'ring'), el('span', 'pa-visually-hidden', text)); } else label.append(text);
        group.append(label);
      });
      return group;
    }

    entry('section', 'Section, label and status', 'A side-panel section: its label, an optional compact control at the label’s right, then its content. The round section holds the status line, which says whose turn it is or how the round ended, and a note.', side => {
      const sec = el('section', 'game-section');
      const head = el('div', 'game-section-head');
      head.append(el('h3', 'game-label', 'Round 2'), segmented('hb-el-side', [['a', 'Play the filled side', true], ['b', 'Play the ring side']], { compact: true, label: 'Your side' }));
      const status = el('p', 'game-status', 'Your turn.');
      sec.append(head, status, el('p', 'game-note', 'A note: a sentence of help or context, under the control it explains.'));
      side.append(sec);
    }, [
      ['Structure', [{ code: '.game-section' }, '(a <section> or <fieldset>), its', { code: '.game-label' }, '(the label, or the fieldset’s legend). With a control at the label’s right:', { code: '.game-section-head' }, '. Then', { code: '.game-status' }, 'and', { code: '.game-note' }, '.']],
      ['Roles', ['Label for the label, Section title for the status, Caption for the note.']],
      ['Accessibility', ['Give the status role="status" so changes are announced. A fieldset’s legend names its radios.']],
      ['Used on', ['Tic-Tac-Toe and Connect Four (the round, with the mark or colour choice beside it); Blackjack’s side panel; Battleship’s head and harbour; Chess Forge’s configuration and record; the settings of Snake (speed) and Pong (opponent, level).']],
      ['Source', ['styles/game-elements.css']]
    ]);

    entry('scores', 'Score tiles', 'A row of equal tiles, one per side and one for draws: an icon, a name, a number. The side whose turn it is shows as the selected item.', side => {
      const sec = el('section', 'game-section');
      const scores = el('div', 'game-scores');
      [['filled', 'You', '3', true], ['draw', 'Draws', '1', false], ['ring', 'Atlas AI', '2', false]].forEach(([k, name, n, turn]) => {
        const tile = el('div', 'game-score');
        if (turn) tile.setAttribute('data-turn', '');
        tile.append(icon(k), el('p', 'game-score-name', name), el('p', 'game-score-value', n));
        scores.append(tile);
      });
      sec.append(el('h3', 'game-label', 'Score'), scores);
      side.append(sec);
    }, [
      ['Structure', [{ code: '.game-scores' }, 'of', { code: '.game-score' }, 'tiles, each an icon (the game’s mark, or', { code: '.game-score-icon' }, '), then', { code: '.game-score-name' }, 'and', { code: '.game-score-value' }, '. Any number of tiles, equally wide.']],
      ['States', [{ code: '[data-turn]' }, 'on the tile of the side to move: the soft accent and an accent border (selected Item).']],
      ['Roles', ['Caption for the name (one line, cut short with an ellipsis), Numeric at 28px for the number.']],
      ['Surfaces', ['Each tile is a Card surface on the panel: background colour, border, card radius.']],
      ['Used on', ['Tic-Tac-Toe (X, draws, O), Connect Four (gold, draws, silver), Blackjack (balance, wager, last round), Battleship (battles won by you and by Atlas).']],
      ['Source', ['styles/game-elements.css']]
    ]);

    entry('segmented', 'Segmented control', 'A choice of one from a few, on native radio buttons: arrow keys move between options and the choice is a form value. Equal options, any number; the chosen one is the selected item. The compact form holds icons only, for beside a label.', side => {
      const a = el('fieldset', 'game-section');
      a.append(el('legend', 'game-label', 'Mode'), segmented('hb-el-mode', [['local', 'Two Players', true], ['ai', 'Atlas AI']], { label: 'Mode' }));
      const b = el('fieldset', 'game-section');
      b.append(el('legend', 'game-label', 'Difficulty'), segmented('hb-el-level', [['easy', 'Easy'], ['medium', 'Medium', true], ['hard', 'Hard']], { label: 'Difficulty' }), el('p', 'game-note', 'Three options share the width the same way as two.'));
      side.append(a, b);
    }, [
      ['Structure', [{ code: '.game-segmented' }, 'of', { code: '.game-segment' }, 'labels, each around a radio and its text. Compact:', { code: '.game-segmented--compact' }, ', 40px options holding an icon and a visually hidden name.']],
      ['States', ['Hover: the hover surface. Chosen: the soft accent, accent text and an inset accent ring. Keyboard focus: the focus ring around the option. Compact options not chosen are faded.']],
      ['Roles', ['Tab for the options’ text.']],
      ['Sizes', ['Options at least 44px tall (compact: 32px), equally wide.']],
      ['Used on', ['Mode in Tic-Tac-Toe and Connect Four; Connect Four’s difficulty; Snake’s speed; Pong’s opponent and level; Battleship’s ship direction and board switch; Chess Forge’s opponent, side, level and time. Compact: Tic-Tac-Toe’s X/O and Connect Four’s gold/silver.']],
      ['Source', ['styles/game-elements.css']]
    ]);

    entry('buttons', 'Game buttons', 'A game’s actions: one primary (accent fill) and the rest secondary (outlined). In a side panel they sit two to a row at its foot.', side => {
      const actions = el('div', 'game-actions');
      const primary = el('button', 'game-button is-primary', 'Restart round');
      primary.type = 'button';
      const secondary = el('button', 'game-button', 'Reset scores');
      secondary.type = 'button';
      const off = el('button', 'game-button', 'Resign');
      off.type = 'button';
      off.disabled = true;
      actions.append(primary, secondary, off);
      side.append(actions);
    }, [
      ['Structure', [{ code: '.game-button' }, '(secondary), with', { code: '.is-primary' }, 'for the main action; in the side panel, inside', { code: '.game-actions' }, '(two columns, pushed to the panel’s foot).']],
      ['States', ['Hover: an accent border (primary: the accent’s hover colour). Keyboard focus: the focus ring. Disabled (the native', { code: 'disabled' }, 'attribute, as on Resign before a move): faded to 45%, no hover, the ordinary cursor; used for actions that will become available, not to hide ones that never apply.']],
      ['Roles', ['Button.']],
      ['Sizes', ['At least 44px tall.']],
      ['Used on', ['Every game: Tic-Tac-Toe and Connect Four (Restart round, Reset scores); Blackjack (Deal, Hit, Stand, Double, Split, Clear bet); Battleship (Start battle, Random fleet, Clear, New game); Chess Forge (New game, history navigation, Flip board, Resign, Claim draw); the arcade cards of Snake, Breakout and Pong (Start, Resume, Restart, Play again).']],
      ['Source', ['styles/game-elements.css']]
    ]);
  }

  app.register('library/elements', { render });
  ns.elementsPage = { render };
})();
