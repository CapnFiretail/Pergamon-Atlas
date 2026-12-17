// Tic-Tac-Toe page (games/tic-tac-toe/): draws the compact Page Heading from the
// game's record, plays rounds on the board, and keeps the side panel (round
// status, mark, scores, mode, controls) in step. Rules and Atlas AI: rules.js.
// Layout: styles/game-workspace.css; look: styles/games/tic-tac-toe.css.
//
//   modes     'local' (Two Players, on one device; the default) and 'ai' (Atlas
//             AI: rules.js's perfect-play minimax, run here; no external service).
//   mark      against Atlas AI you choose X or O (the selector beside the Round
//             label, shown in that mode only); Atlas AI plays the other.
//   rounds    X always starts against Atlas AI: you if you chose X, Atlas AI if
//             you chose O, every round. In Two Players, X starts the first round
//             of a match and who starts then alternates after every finished
//             round. Restart round replays an unfinished round with the same
//             starter; after a finished one it starts the next. Changing the mode
//             or your mark, or Reset scores, starts a new match.
//   scores    X, O and draws, for this visit only (nothing is stored).
//   input     the cells are buttons (pointer, touch, Enter, Space); the arrow
//             keys move between them (one tab stop for the board). Cells stay
//             focusable while unplayable (aria-disabled) so focus is never lost.
//
// Needs, loaded before it: data/entries.js (the record), the Page Heading
// component, rules.js. Markup it fills: [data-game="tic-tac-toe"] in the page.
(function () {
  'use strict';
  const R = window.PergamonTicTacToe && window.PergamonTicTacToe.rules;
  const C = window.PergamonComponents;
  const root = document.querySelector('[data-game="tic-tac-toe"]');
  if (!R || !root) return;

  const SVG = 'http://www.w3.org/2000/svg';
  const AI_DELAY = 450;
  const AI = 'Atlas AI';
  const NOTES = {
    local: 'Two players take turns on this device.',
    ai: 'Atlas AI plays perfectly. The best you can do is a draw.'
  };

  // ── Heading: the game's record names it ────────────────────────────────
  const lib = window.PergamonGameLibrary;
  const record = lib && lib.games && lib.games['tic-tac-toe'];
  const name = (record && record.name) || 'Tic-Tac-Toe';
  const slot = root.querySelector('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title: name, emblem: 'games' });
    slot.replaceWith(heading.element);
  }

  // ── Elements ───────────────────────────────────────────────────────────
  const $ = sel => root.querySelector(sel);
  const boardEl = $('.ttt-board');
  const statusEl = $('.game-status');
  const noteEl = $('.game-note');
  const markPicker = $('.game-segmented--compact');
  const tiles = { X: $('.game-score[data-mark="X"]'), O: $('.game-score[data-mark="O"]'), draw: $('.game-score[data-mark="draw"]') };

  function mark(m) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 100 100');
    s.setAttribute('class', 'ttt-mark ttt-mark--' + m.toLowerCase());
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    const parts = m === 'X' ? [['path', { d: 'M28 28 72 72' }], ['path', { d: 'M72 28 28 72' }]] : [['circle', { cx: 50, cy: 50, r: 24 }]];
    parts.forEach(([tag, attrs]) => {
      const p = document.createElementNS(SVG, tag);
      Object.entries(attrs).forEach(([k, v]) => p.setAttribute(k, v));
      p.setAttribute('pathLength', '1');
      s.append(p);
    });
    return s;
  }
  root.querySelectorAll('[data-icon]').forEach(n => n.replaceWith(mark(n.dataset.icon)));

  const cells = [];
  for (let i = 0; i < 9; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ttt-cell';
    b.tabIndex = i === 4 ? 0 : -1;
    b.addEventListener('click', () => humanMove(i));
    b.addEventListener('keydown', e => arrows(e, i));
    cells.push(b);
    boardEl.append(b);
  }

  // ── State ──────────────────────────────────────────────────────────────
  let mode = 'local', human = 'X';
  let board, turn, starter = 'X', roundStarter = 'X', result = null, busy = false, timer = 0;
  let scores = { X: 0, O: 0, draw: 0 };
  const vsAI = () => mode === 'ai';
  const ai = () => R.other(human);
  const nameOf = m => (vsAI() ? (m === human ? 'You' : AI) : 'Player ' + m);

  function newRound() {
    clearTimeout(timer);
    busy = false;
    board = Array(9).fill('');
    roundStarter = turn = vsAI() ? 'X' : starter;   // against Atlas AI, X always starts
    result = null;
    cells.forEach(c => { c.textContent = ''; c.classList.remove('is-win'); });
    boardEl.removeAttribute('data-result');
    draw();
    if (vsAI() && turn === ai()) aiTurn();
  }
  function newMatch() {
    scores = { X: 0, O: 0, draw: 0 };
    starter = 'X';
    newRound();
  }

  function humanMove(i) {
    if (result || busy || board[i]) return;
    if (vsAI() && turn !== human) return;
    place(i);
  }
  function place(i) {
    board[i] = turn;
    cells[i].append(mark(turn));
    const end = R.outcome(board);
    if (end) {
      result = end;
      if (end.draw) scores.draw++;
      else { scores[end.winner]++; end.line.forEach(j => cells[j].classList.add('is-win')); }
      boardEl.dataset.result = end.draw ? 'draw' : 'win';
      starter = R.other(roundStarter);              // the next round's starter (Two Players)
    } else {
      turn = R.other(turn);
    }
    draw();
    if (!result && vsAI() && turn === ai()) aiTurn();
  }
  function aiTurn() {
    busy = true;
    draw();
    timer = setTimeout(() => {
      busy = false;
      const i = R.bestMove(board, ai());
      if (i !== null) place(i);
    }, AI_DELAY);
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  function statusText() {
    if (result) {
      if (result.draw) return 'Draw.';
      if (!vsAI()) return `Player ${result.winner} wins the round.`;
      return result.winner === human ? 'You win the round.' : `${AI} wins the round.`;
    }
    if (busy) return board.every(v => !v) ? `${AI} starts this round.` : `${AI} is thinking…`;
    return vsAI() ? `Your turn. You are ${human}.` : `Player ${turn}’s turn.`;
  }
  function draw() {
    statusEl.textContent = statusText();
    const locked = !!result || busy || (vsAI() && turn !== human);
    boardEl.setAttribute('aria-busy', String(busy));
    cells.forEach((c, i) => {
      const r = Math.floor(i / 3) + 1, col = (i % 3) + 1;
      c.setAttribute('aria-label', `Row ${r}, column ${col}, ${board[i] || 'empty'}`);
      c.setAttribute('aria-disabled', String(locked || !!board[i]));
    });
    ['X', 'O'].forEach(m => {
      tiles[m].toggleAttribute('data-turn', !result && turn === m);
      tiles[m].querySelector('.game-score-name').textContent = nameOf(m);
    });
    Object.keys(tiles).forEach(k => { tiles[k].querySelector('.game-score-value').textContent = String(scores[k]); });
    markPicker.hidden = !vsAI();
    noteEl.textContent = NOTES[mode];
  }

  // ── Keyboard: one tab stop, arrows move ────────────────────────────────
  function arrows(e, i) {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    const r = Math.min(2, Math.max(0, Math.floor(i / 3) + step[0]));
    const c = Math.min(2, Math.max(0, (i % 3) + step[1]));
    const next = r * 3 + c;
    cells.forEach((cell, j) => { cell.tabIndex = j === next ? 0 : -1; });
    cells[next].focus();
  }
  boardEl.addEventListener('focusin', e => {
    const j = cells.indexOf(e.target);
    if (j >= 0) cells.forEach((cell, k) => { cell.tabIndex = k === j ? 0 : -1; });
  });

  // ── Controls: mode and mark start a new match ──────────────────────────
  function choice(name, set) {
    root.querySelectorAll(`input[name="${name}"]`).forEach(input => {
      if (input.checked) set(input.value);
      input.addEventListener('change', () => { if (input.checked) { set(input.value); newMatch(); } });
    });
  }
  choice('ttt-mode', v => { mode = v; });
  choice('ttt-mark', v => { human = v; });
  $('[data-action="restart"]').addEventListener('click', newRound);
  $('[data-action="reset"]').addEventListener('click', newMatch);

  newMatch();
})();
