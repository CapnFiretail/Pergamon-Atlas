// Connect Four page (games/connect-four/): draws the compact Page Heading from
// the game's record, the board and its falling discs, and keeps the side panel
// (round, status, colour, scores, mode, difficulty, controls) in step. Rules,
// scores and who starts: rules.js. Atlas AI: ai.js. Layout:
// styles/game-workspace.css; side panel: styles/game-elements.css; look:
// styles/games/connect-four.css.
//
//   modes     'local' (Two Players on one device; the default) and 'ai' (Atlas
//             AI, ai.js, run here; no external service). Against Atlas AI you
//             choose gold or silver (the selector beside the Round label) and a
//             difficulty; gold always starts, so as silver Atlas AI opens.
//             Changing the mode, your colour or the difficulty, or Reset
//             scores, starts a new match. Scores are for this visit only.
//   input     each column is one button covering the whole column (pointer,
//             touch, Enter, Space). One tab stop for the board: the arrow keys,
//             Home and End move between columns; 1–7 drop straight into a column
//             while the board has focus. Hovering or focusing a playable column
//             shows a faint disc where yours would land. A full column says so.
//   moves     a move is applied at once and its disc animated as it falls, so
//             the next player can answer while it lands. The round's end is
//             announced at once and shown on the board (the winning line,
//             the rest dimmed) when its last disc lands. Atlas AI moves once
//             your disc has landed, after a short pause; its answer carries the
//             match's token and is refused if anything changed meanwhile
//             (restart, mode, colour, difficulty, reset). Reduced motion: discs
//             appear in place.
//
// Needs, loaded before it: data/entries.js (the record), the Page Heading
// component, rules.js, ai.js. Markup it fills: [data-game="connect-four"].
(function () {
  'use strict';
  const NS = window.PergamonConnectFour || {};
  const R = NS.rules, A = NS.ai;
  const C = window.PergamonComponents;
  const root = document.querySelector('[data-game="connect-four"]');
  if (!R || !A || !root) return;

  const AI_NAME = 'Atlas AI';
  const AI_PAUSE = 350;
  const NAME = { G: 'Gold', S: 'Silver' };
  const MODE_NOTES = {
    local: 'Two players take turns on this device.',
    ai: 'Gold always starts. Choose your colour beside the round number.'
  };
  const LEVEL_NOTES = {
    easy: 'Atlas AI plays casually and leaves openings.',
    medium: 'Atlas AI takes its chances and blocks yours.',
    hard: 'Atlas AI looks many moves ahead.'
  };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ── Heading: the game's record names it ────────────────────────────────
  const lib = window.PergamonGameLibrary;
  const record = lib && lib.games && lib.games['connect-four'];
  const title = (record && record.name) || 'Connect Four';
  const slot = root.querySelector('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title, emblem: 'games' });
    slot.replaceWith(heading.element);
  }

  // ── Elements ───────────────────────────────────────────────────────────
  const $ = sel => root.querySelector(sel);
  const boardEl = $('.c4-board');
  const gridEl = $('.c4-grid');
  const roundEl = $('#c4-round-label');
  const statusEl = $('.game-status');
  const modeNote = $('[data-note="mode"]');
  const levelNote = $('[data-note="level"]');
  const colourPicker = $('.game-segmented--compact');
  const aiOnly = $('[data-only="ai"]');
  const tiles = { G: $('.game-score[data-side="G"]'), S: $('.game-score[data-side="S"]'), draw: $('.game-score[data-side="draw"]') };

  const slots = [];
  for (let i = 0; i < R.SIZE; i++) {
    const s = document.createElement('div');
    s.className = 'c4-slot';
    s.style.gridArea = `${Math.floor(i / R.COLS) + 1} / ${(i % R.COLS) + 1}`;
    gridEl.append(s);
    slots.push(s);
  }
  const ghost = document.createElement('span');
  ghost.className = 'c4-disc c4-disc--ghost';
  ghost.setAttribute('aria-hidden', 'true');

  const columns = [];
  for (let c = 0; c < R.COLS; c++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'c4-column';
    b.style.gridColumn = String(c + 1);
    b.tabIndex = c === 3 ? 0 : -1;
    b.dataset.col = String(c);
    b.addEventListener('click', () => choose(c));
    b.addEventListener('pointerenter', () => { hover = c; preview(); });
    b.addEventListener('pointerleave', () => { if (hover === c) { hover = -1; preview(); } });
    b.addEventListener('focus', () => { focusCol = c; columns.forEach((x, k) => { x.tabIndex = k === c ? 0 : -1; }); preview(); });
    b.addEventListener('blur', () => { if (focusCol === c) { focusCol = -1; preview(); } });
    gridEl.append(b);
    columns.push(b);
  }

  // ── State ──────────────────────────────────────────────────────────────
  let mode = 'local', human = R.GOLD, level = 'medium';
  let m = R.newMatch({ mode, human, level });
  let hover = -1, focusCol = -1;
  let falling = 0;               // discs still falling
  let timer = 0, flashTimer = 0, flash = '';
  const vsAI = () => m.mode === 'ai';
  const thinking = () => R.aiTurn(m);
  const canPlay = () => !m.result && !thinking();
  const nameOf = p => (vsAI() ? (p === m.human ? 'You' : AI_NAME) : NAME[p]);

  function disc(p) {
    const d = document.createElement('span');
    d.className = 'c4-disc c4-disc--' + (p === R.GOLD ? 'gold' : 'silver');
    d.setAttribute('aria-hidden', 'true');
    return d;
  }

  // ── Rounds and matches ─────────────────────────────────────────────────
  function stopAll() {
    clearTimeout(timer); clearTimeout(flashTimer);
    timer = 0; flash = '';
    slots.forEach(s => { s.getAnimations({ subtree: true }).forEach(a => a.cancel()); s.textContent = ''; s.classList.remove('is-win'); });
    falling = 0;
    boardEl.removeAttribute('data-result');
  }
  function begin(next) {
    stopAll();
    m = next;
    draw();
    if (thinking()) scheduleAI();
  }
  const newMatch = () => begin(R.newMatch({ mode, human, level }));
  const restart = () => begin(R.nextRound(m));

  // ── Moves ──────────────────────────────────────────────────────────────
  function choose(col) {
    if (m.result) return;
    if (thinking()) return;
    if (R.landing(m.board, col) < 0) { say(`Column ${col + 1} is full.`); nudge(col); return; }
    apply(R.play(m, col));
  }
  function apply(next) {
    if (!next) return;
    const index = next.last, row = Math.floor(index / R.COLS);
    m = next;
    const d = disc(m.board[index]);
    slots[index].append(d);
    falling++;
    const landed = () => {
      falling = Math.max(0, falling - 1);
      if (m.result && m.last === index) showResult();
      if (thinking() && m.last === index) scheduleAI();
      draw();
    };
    if (reduced.matches || !d.animate) landed();
    else {
      const pitch = slots[R.COLS] ? slots[R.COLS].offsetTop - slots[0].offsetTop : d.offsetHeight;
      const from = -(row + 1) * pitch - 4;
      const ms = 220 + 45 * row;
      const anim = d.animate([
        { transform: `translateY(${from}px)`, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
        { transform: 'translateY(0)', offset: 0.78, easing: 'ease-out' },
        { transform: 'translateY(-7%)', offset: 0.89, easing: 'ease-in' },
        { transform: 'translateY(0)' }
      ], { duration: ms });
      anim.finished.then(landed, () => {});      // cancelled by a restart: nothing to do
    }
    draw();
  }
  function scheduleAI() {
    if (falling) return;                         // after the last disc lands
    clearTimeout(timer);
    const token = m.token;
    timer = setTimeout(() => {
      timer = 0;
      if (!thinking() || m.token !== token) return;
      const col = A.choose(m.board, m.turn, m.level);
      apply(R.play(m, col, token));
    }, AI_PAUSE);
    draw();
  }
  function showResult() {
    if (m.result.cells) m.result.cells.forEach(i => slots[i].classList.add('is-win'));
    boardEl.dataset.result = m.result.draw ? 'draw' : 'win';
  }

  // A short message in the status line, then back to the round's status.
  function say(text) {
    clearTimeout(flashTimer);
    flash = text;
    draw();
    flashTimer = setTimeout(() => { flash = ''; draw(); }, 1600);
  }
  function nudge(col) {
    const b = columns[col];
    b.classList.remove('is-refused');
    void b.offsetWidth;
    b.classList.add('is-refused');
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  function statusText() {
    if (flash) return flash;
    const r = m.result;
    if (r) {
      if (r.draw) return 'Draw. The board is full.';
      if (!vsAI()) return `${NAME[r.winner]} wins the round.`;
      return r.winner === m.human ? 'You win the round.' : `${AI_NAME} wins the round.`;
    }
    if (thinking()) return m.moves === 0 ? `${AI_NAME} starts this round.` : `${AI_NAME} is thinking…`;
    return vsAI() ? `Your turn. You are ${NAME[m.human].toLowerCase()}.` : `${NAME[m.turn]}’s turn.`;
  }
  function preview() {
    const col = hover >= 0 ? hover : focusCol;
    const row = col >= 0 && canPlay() ? R.landing(m.board, col) : -1;
    if (row < 0) { ghost.remove(); return; }
    ghost.className = 'c4-disc c4-disc--ghost c4-disc--' + (m.turn === R.GOLD ? 'gold' : 'silver');
    slots[row * R.COLS + col].append(ghost);
  }
  function draw() {
    roundEl.textContent = `Round ${m.round}`;
    statusEl.textContent = statusText();
    const locked = !canPlay();
    boardEl.setAttribute('aria-busy', String(thinking()));
    columns.forEach((b, c) => {
      const free = R.landing(m.board, c) + 1;
      b.setAttribute('aria-label', `Column ${c + 1}, ` + (free ? `${free} ${free === 1 ? 'space' : 'spaces'} free` : 'full') + (m.result ? '' : `. ${NAME[m.turn]} to play`));
      b.setAttribute('aria-disabled', String(locked || !free));
      b.classList.toggle('is-full', !free);
    });
    ['G', 'S'].forEach(p => {
      tiles[p].toggleAttribute('data-turn', !m.result && m.turn === p);
      tiles[p].querySelector('.game-score-name').textContent = nameOf(p);
    });
    Object.keys(tiles).forEach(k => { tiles[k].querySelector('.game-score-value').textContent = String(m.scores[k]); });
    colourPicker.hidden = !vsAI();
    aiOnly.hidden = !vsAI();
    modeNote.textContent = MODE_NOTES[m.mode];
    levelNote.textContent = LEVEL_NOTES[m.level];
    preview();
  }

  // ── Keyboard: one tab stop; arrows, Home and End move; 1–7 drop ─────────
  gridEl.addEventListener('keydown', e => {
    const at = columns.indexOf(document.activeElement);
    if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    let to = -1;
    if (e.key === 'ArrowLeft') to = Math.max(0, at - 1);
    else if (e.key === 'ArrowRight') to = Math.min(R.COLS - 1, at + 1);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = R.COLS - 1;
    else if (/^[1-7]$/.test(e.key)) { e.preventDefault(); columns[+e.key - 1].focus(); choose(+e.key - 1); return; }
    if (to < 0) return;
    e.preventDefault();
    columns[to].focus();
  });

  // ── Controls: mode, colour and difficulty start a new match ─────────────
  function choice(name, set) {
    root.querySelectorAll(`input[name="${name}"]`).forEach(input => {
      if (input.checked) set(input.value);
      input.addEventListener('change', () => { if (input.checked) { set(input.value); newMatch(); } });
    });
  }
  choice('c4-mode', v => { mode = v; });
  choice('c4-colour', v => { human = v; });
  choice('c4-level', v => { level = v; });
  $('[data-action="restart"]').addEventListener('click', restart);
  $('[data-action="reset"]').addEventListener('click', newMatch);

  newMatch();
})();
