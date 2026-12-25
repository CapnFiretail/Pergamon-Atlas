// Pong page (games/pong/): runs a match on the arcade clock, draws the court
// on a canvas and keeps the arcade shell (scores, mode, pause, settings, cards,
// instructions) in step. Rules, physics and Atlas AI: rules.js. Timing and the
// shell's plumbing: scripts/games/arcade/clock.js, shell.js. Layout:
// styles/arcade-workspace.css; the court's colours: styles/games/pong.css.
//
//   phases    'ready' (the start card), 'playing', 'paused', 'over' (the
//             result card). Start and Play again always begin a new match.
//   settings  Opponent (Atlas AI, the default, or Two players) and Atlas AI's
//             level (Easy, Medium, the default, or Hard), in Settings. A match
//             keeps the settings it started with: chosen during one, they apply
//             from the next (Settings says so). Opening Settings pauses.
//   keyboard  Atlas AI: W S or ↑ ↓ move your (gold, left) paddle. Two players:
//             W S the gold paddle, ↑ ↓ the silver one, both at once. Held keys
//             are let go on key release and when the window loses focus. Space
//             or P pauses and resumes, Escape pauses (the shell). The keys are
//             the game's only while a match is being played; otherwise the page
//             keeps them (arrows scroll).
//   pointer   a mouse over the court moves the gold paddle with Atlas AI. A
//             finger (or a pressed mouse) moves the paddle on its own half of
//             the court, so two players can share a touch screen, one finger
//             each; with Atlas AI any finger moves the gold paddle. Moving never
//             starts or pauses anything; only the card's buttons start.
//   hidden    leaving the tab pauses (the shell).
//   access    the court is described; the scores, and who plays (Atlas AI's
//             level in its label), are text; serves, points
//             and the result are announced. Playing needs sight of the court.
//
// Needs, loaded before it: data/entries.js, the Page Heading component, the
// arcade modules, rules.js. Markup it fills: [data-game="pong"].
(function () {
  'use strict';
  const A = window.PergamonArcade || {};
  const R = (window.PergamonPong || {}).rules;
  const root = document.querySelector('[data-game="pong"]');
  if (!R || !A.clock || !A.shell || !root) return;
  const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  let chosen = { mode: 'ai', level: 'medium' };              // what Settings shows
  let s = R.create(chosen);
  let phase = 'ready';
  const held = {};
  const pointers = new Map();                               // pointerId → side
  const target = { left: null, right: null };
  let ticks = 0;

  const shell = A.shell.createShell({ root, id: 'pong', title: 'Pong', phase: () => phase, pause, resume });
  const $ = sel => root.querySelector(sel);
  const field = shell.field;
  const canvas = $('.pong-canvas');
  const g = canvas.getContext('2d');
  const note = $('[data-note="settings"]');
  const levelSection = $('[data-section="level"]');
  const clock = A.clock.createClock({ onTick: tick, onFrame: render, maxSteps: 8 });

  // ── The match ──────────────────────────────────────────────────────────
  const name = side => side === 'left' ? (s.mode === 'ai' ? 'You' : 'Player 1') : (s.mode === 'ai' ? 'Atlas' : 'Player 2');
  const inMatch = () => phase === 'playing' || phase === 'paused';

  function control(side) {
    let up, down;
    if (side === 'left') {
      up = held.w || (s.mode === 'ai' && held.ArrowUp);
      down = held.s || (s.mode === 'ai' && held.ArrowDown);
    } else {
      up = held.ArrowUp; down = held.ArrowDown;
    }
    const move = (down ? 1 : 0) - (up ? 1 : 0);
    if (move) target[side] = null;                            // a key takes the paddle back from the pointer
    return { move, target: target[side] };
  }
  function tick() {
    ticks++;
    const events = R.step(s, { left: control('left'), right: control('right') });
    for (const e of events) {
      if (e.type === 'point') { scores(); if (!s.over) announce(`${name(e.side)} ${e.side === 'left' && s.mode === 'ai' ? 'score' : 'scores'}. ${s.score.left}–${s.score.right}.`); }
      else if (e.type === 'over') end();
    }
  }
  function start() {
    s = R.create(chosen);
    phase = 'playing';
    letGo();
    clock.start(R.STEP * 1000);
    shell.focusField();
    labels();
    update();
    announce(s.mode === 'ai' ? `Match started against Atlas AI, ${LEVEL_NAME[s.level].toLowerCase()}. First to ${R.WIN}.` : `Two-player match started. First to ${R.WIN}.`);
  }
  function pause() {
    if (phase !== 'playing') return;
    clock.pause();
    phase = 'paused';
    letGo();
    announce('Paused.');
    update();
  }
  function resume() {
    if (phase !== 'paused') return;
    phase = 'playing';
    clock.resume();
    shell.focusField();
    announce('Resumed.');
    update();
  }
  function end() {
    clock.stop();
    phase = 'over';
    letGo();
    announce(`${result()} ${s.score.left}–${s.score.right}.`);
    update();
    shell.focusPlay();
  }
  function letGo() {
    for (const k in held) held[k] = false;
    pointers.clear();
    target.left = target.right = null;
  }
  function result() {
    if (s.mode === 'ai') return s.winner === 'left' ? 'You win!' : 'Atlas AI wins.';
    return s.winner === 'left' ? 'Player 1 wins!' : 'Player 2 wins!';
  }

  // ── The shell ──────────────────────────────────────────────────────────
  function card() {
    if (phase === 'playing') return null;
    if (phase === 'ready') return {
      title: shell.title,
      text: chosen.mode === 'ai'
        ? `First to ${R.WIN} against Atlas AI (${LEVEL_NAME[chosen.level]}). You play the gold paddle on the left. Opponent and level are in Settings.`
        : `First to ${R.WIN}. Player 1 plays the gold paddle on the left, player 2 the silver one on the right.`,
      play: 'Start'
    };
    if (phase === 'paused') return { title: 'Paused', text: `${name('left')} ${s.score.left}, ${name('right')} ${s.score.right}. First to ${R.WIN}.`, play: 'Resume', restart: true };
    return { title: result(), text: `${s.score.left}–${s.score.right}.`, play: 'Play again' };
  }
  function scores() {
    $('[data-stat="left"]').textContent = String(s.score.left);
    $('[data-stat="right"]').textContent = String(s.score.right);
  }
  function labels() {
    // The bar names the match being played; between matches, the one Start begins.
    const m = inMatch() || phase === 'over' ? s : chosen;
    $('[data-name="left"]').textContent = m.mode === 'ai' ? 'You' : 'Player 1';
    $('[data-name="right"]').textContent = m.mode === 'ai' ? `Atlas · ${LEVEL_NAME[m.level]}` : 'Player 2';
    const hintKeys = chosen.mode === 'ai'
      ? 'W and S, or the up and down arrows, move your paddle. Space or P pauses.'
      : 'Player 1: W and S. Player 2: the up and down arrows. Space or P pauses.';
    const hintTouch = chosen.mode === 'ai'
      ? 'Drag on the court to move your paddle.'
      : 'Each player drags on their own half of the court.';
    $('[data-hint="keys"]').textContent = hintKeys;
    $('[data-hint="touch"]').textContent = hintTouch;
  }
  function settingsNote() {
    levelSection.hidden = chosen.mode !== 'ai';
    const differs = inMatch() && (chosen.mode !== s.mode || (chosen.mode === 'ai' && chosen.level !== s.level));
    note.textContent = differs ? 'Your choice applies from the next match.' : 'A match keeps its settings to the end.';
  }
  function update() {
    shell.card(card());
    shell.sync();
    scores();
    labels();
    settingsNote();
    render();
  }
  const announce = text => shell.announce(text);
  shell.onPlay(() => { if (phase === 'paused') resume(); else start(); });
  shell.onRestart(start);

  root.querySelectorAll('input[name="pong-mode"], input[name="pong-level"]').forEach(input => {
    if (input.checked) chosen[input.name === 'pong-mode' ? 'mode' : 'level'] = input.value;
    input.addEventListener('change', () => {
      chosen = Object.assign({}, chosen, { [input.name === 'pong-mode' ? 'mode' : 'level']: input.value });
      if (!inMatch()) { s = R.create(chosen); phase = phase === 'over' ? 'ready' : phase; }
      update();
    });
  });

  // ── Keyboard ───────────────────────────────────────────────────────────
  const KEY = { w: 'w', W: 'w', s: 's', S: 's', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown' };
  shell.keys(e => {
    const k = KEY[e.key];
    if (!k) return false;
    if (phase !== 'playing') return e.key.startsWith('Arrow') ? 'pass' : false;
    held[k] = true;
    return true;
  });
  shell.onKeyUp(e => { const k = KEY[e.key]; if (k) held[k] = false; });
  shell.onBlur(letGo);

  // ── Pointer ────────────────────────────────────────────────────────────
  const toCourt = e => {
    const r = canvas.getBoundingClientRect();
    return r.width ? { x: ((e.clientX - r.left) / r.width) * R.W, y: ((e.clientY - r.top) / r.height) * R.H } : null;
  };
  const sideAt = p => s.mode === 'ai' || p.x < R.W / 2 ? 'left' : 'right';
  const fromCard = e => e.target.closest && e.target.closest('[data-overlay]');
  field.addEventListener('pointerdown', e => {
    if (phase !== 'playing' || fromCard(e)) return;
    const p = toCourt(e);
    if (!p) return;
    const side = sideAt(p);
    pointers.set(e.pointerId, side);
    target[side] = p.y;
  });
  field.addEventListener('pointermove', e => {
    if (phase !== 'playing' || fromCard(e)) return;
    const p = toCourt(e);
    if (!p) return;
    const side = pointers.get(e.pointerId);
    if (side) target[side] = p.y;
    else if (e.pointerType === 'mouse' && s.mode === 'ai') target.left = p.y;
  });
  const lift = e => { pointers.delete(e.pointerId); };
  field.addEventListener('pointerup', lift);
  field.addEventListener('pointercancel', lift);

  // ── Drawing ────────────────────────────────────────────────────────────
  let W = 0, H = 0, colors = {};
  function readColors() { colors = shell.colors('pong', ['court', 'line', 'gold', 'gold-edge', 'silver', 'silver-edge', 'ball']); }
  function paddle(p, top, edge) {
    const grad = g.createLinearGradient(p.x, 0, p.x + p.w, 0);
    grad.addColorStop(0, top);
    grad.addColorStop(1, edge);
    g.fillStyle = grad;
    g.beginPath();
    if (g.roundRect) g.roundRect(p.x, p.y, p.w, p.h, p.w / 2); else g.rect(p.x, p.y, p.w, p.h);
    g.fill();
  }
  function render() {
    if (!W || !H) return;
    const k = W / R.W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = colors.court;
    g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = colors.line;
    for (let y = 8; y < R.H; y += 28) g.fillRect(R.W / 2 - 1.5, y, 3, 14);
    paddle(s.left, colors.gold, colors.goldEdge);
    paddle(s.right, colors.silver, colors.silverEdge);
    const b = s.ball;
    g.fillStyle = colors.ball;
    // Waiting to serve, the ball pulses gently (not under reduced motion).
    if (s.wait > 0 && phase === 'playing' && !reduced.matches) g.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(s.wait * R.STEP * 5));
    g.beginPath();
    g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  readColors();
  shell.onTheme(() => { readColors(); render(); });
  shell.fit(canvas, (w, h) => { W = w; H = h; render(); });
  update();

  // For the browser tests: the state and clock, read-only.
  window.PergamonPong.debug = { state: () => s, phase: () => phase, clock: () => clock, ticks: () => ticks, chosen: () => chosen };
})();
