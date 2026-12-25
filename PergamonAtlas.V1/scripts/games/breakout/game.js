// Breakout page (games/breakout/): runs the game on the arcade clock, draws
// the field on a canvas and keeps the arcade shell (score, best, level, lives,
// pause, cards, instructions) in step. Rules and physics: rules.js. Timing,
// personal best and the shell's plumbing: the arcade modules
// (scripts/games/arcade/clock.js, best.js, shell.js). Layout:
// styles/arcade-workspace.css; the field's colours: styles/games/breakout.css.
//
//   phases    'ready' (the start card), 'playing', 'paused' (the paused card),
//             'level' (a level cleared: its card) and 'over' (game over).
//             After Start, after each life and each level the ball rests on
//             the paddle until launched; a cue over the field says how.
//   clock     120 physics steps a second whatever the screen's refresh rate
//             (up to 8 a frame, so a 30 Hz screen keeps real time); one clock
//             for the page's life, stopped between levels and games.
//   pointer   moving the mouse over the field, or dragging a finger on it,
//             puts the paddle's centre under the pointer (the field's
//             position is converted to the game's units, so it is exact at any
//             size). After a lost ball the paddle is centred until the pointer
//             moves again. A click or a tap (a press that doesn't move) launches; it
//             is one event (pointerup), so mouse and touch never launch twice.
//   keyboard  ← → or A D move the paddle while held; Space launches; P or
//             Escape pause, P resumes (the shell). Pressing a key hands the
//             paddle back from the pointer. The keys are the game's only while
//             a game is being played; otherwise the page keeps them.
//   hidden    leaving the tab pauses (the shell).
//   best      kept in this browser under 'pa-breakout-best' (arcade/best.js).
//   access    the canvas is described; score, best, level and lives are text;
//             starts, lost lives, levels and the end are announced. Playing
//             needs sight of the field.
//
// Needs, loaded before it: data/entries.js, the Page Heading component, the
// arcade modules, rules.js. Markup it fills: [data-game="breakout"].
(function () {
  'use strict';
  const A = window.PergamonArcade || {};
  const R = (window.PergamonBreakout || {}).rules;
  const root = document.querySelector('[data-game="breakout"]');
  if (!R || !A.clock || !A.best || !A.shell || !root) return;
  const B = A.best.createBest('pa-breakout-best');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const FADE_MS = 180;
  const TAP = 12;                                      // px a press may move and still launch

  let s = R.create();
  let phase = 'ready';
  let best = B.read(), newBest = false;
  const held = { left: false, right: false };
  let target = null, launchQueued = false;
  let fading = [];
  let ticks = 0;                                       // physics steps run, for the tests

  const shell = A.shell.createShell({ root, id: 'breakout', title: 'Breakout', phase: () => phase, pause, resume });
  const $ = sel => root.querySelector(sel);
  const field = shell.field;
  const canvas = $('.breakout-canvas');
  const g = canvas.getContext('2d');
  const cue = $('.breakout-cue');
  const stat = name => $(`[data-stat="${name}"]`);
  const clock = A.clock.createClock({ onTick: tick, onFrame: render, maxSteps: 8 });

  // ── The game ───────────────────────────────────────────────────────────
  function tick() {
    ticks++;
    const events = R.step(s, { move: (held.right ? 1 : 0) - (held.left ? 1 : 0), target, launch: launchQueued });
    launchQueued = false;
    for (const e of events) {
      if (e.type === 'brick') {
        if (!reduced.matches) fading.push({ k: e.brick, t: performance.now() });
        stats();
      } else if (e.type === 'life') {
        target = null;                                  // the paddle starts centred; the pointer takes it again when it moves
        announce(`Ball lost. ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`);
        stats();
      } else if (e.type === 'clear') {
        clock.stop();
        phase = 'level';
        announce(`Level ${s.level} cleared. Score ${s.score}.`);
        update();
        shell.focusPlay();
      } else if (e.type === 'over') {
        end();
      }
    }
    if (cue.hidden !== !(phase === 'playing' && s.ball.stuck)) update();
  }
  function begin() {
    phase = 'playing';
    held.left = held.right = false;
    launchQueued = false;
    clock.start(R.STEP * 1000);
    shell.focusField();
    update();
  }
  function start() {
    s = R.create();
    newBest = false;
    fading = [];
    begin();
    announce('Game started. Launch the ball when you’re ready.');
  }
  function nextLevel() {
    R.nextLevel(s);
    fading = [];
    begin();
    announce(`Level ${s.level}: ${R.layoutName(s.level).toLowerCase()}.`);
  }
  function pause() {
    if (phase !== 'playing') return;
    clock.pause();
    phase = 'paused';
    held.left = held.right = false;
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
    fading = [];
    newBest = B.write(s.score);
    if (newBest) best = s.score;
    announce(`Game over on level ${s.level}. Score ${s.score}.` + (newBest ? ' A new best.' : ''));
    update();
    shell.focusPlay();
  }

  // ── The shell ──────────────────────────────────────────────────────────
  function card() {
    if (phase === 'playing') return null;
    if (phase === 'ready') return { title: shell.title, text: 'Clear every brick with the ball. Keep it in play with the paddle: where it strikes the paddle sets its angle.', play: 'Start' };
    if (phase === 'paused') return { title: 'Paused', text: `Level ${s.level}. Score ${s.score}.`, play: 'Resume', restart: true };
    if (phase === 'level') return { title: `Level ${s.level} cleared`, text: `Score ${s.score}. Next: ${R.layoutName(s.level + 1).toLowerCase()}, a little faster.`, play: `Start level ${s.level + 1}` };
    return { title: 'Game over', text: `You reached level ${s.level}. Score ${s.score}${newBest ? '. A new best!' : '.'}`, play: 'Play again' };
  }
  function stats() {
    stat('score').textContent = String(s.score);
    stat('best').textContent = String(Math.max(best, 0));
    stat('level').textContent = String(s.level);
    stat('lives').textContent = String(s.lives);
  }
  function update() {
    shell.card(card());
    shell.sync();
    cue.hidden = !(phase === 'playing' && s.ball.stuck);
    stats();
    render();
  }
  const announce = text => shell.announce(text);
  shell.onPlay(() => {
    if (phase === 'paused') resume();
    else if (phase === 'level') nextLevel();
    else start();
  });
  shell.onRestart(start);

  // ── Keyboard ───────────────────────────────────────────────────────────
  const LEFT = { ArrowLeft: 1, a: 1, A: 1 }, RIGHT = { ArrowRight: 1, d: 1, D: 1 };
  shell.keys((e, { control }) => {
    if (phase !== 'playing') return LEFT[e.key] || RIGHT[e.key] || e.key.startsWith('Arrow') ? 'pass' : false;
    if (LEFT[e.key]) { held.left = true; target = null; return true; }
    if (RIGHT[e.key]) { held.right = true; target = null; return true; }
    if (e.key === ' ' && !control) { launchQueued = true; return true; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return true;   // no scrolling mid-game
    return false;
  });
  shell.onKeyUp(e => { if (LEFT[e.key]) held.left = false; if (RIGHT[e.key]) held.right = false; });
  shell.onBlur(() => { held.left = held.right = false; });

  // ── Pointer: the paddle follows; a tap or click launches ──────────────
  const toGame = clientX => {
    const r = canvas.getBoundingClientRect();
    return r.width ? ((clientX - r.left) / r.width) * R.W : null;
  };
  const fromCard = e => e.target.closest && e.target.closest('[data-overlay]');
  let press = null;
  field.addEventListener('pointermove', e => {
    if (phase !== 'playing' || fromCard(e)) return;
    if (e.pointerType !== 'mouse' && !press) return;   // fingers move it only while down
    target = toGame(e.clientX);
  });
  field.addEventListener('pointerdown', e => {
    if (phase !== 'playing' || fromCard(e)) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'mouse') target = toGame(e.clientX);
  });
  field.addEventListener('pointerup', e => {
    const p = press;
    press = null;
    if (!p || p.id !== e.pointerId || phase !== 'playing' || fromCard(e)) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP && s.ball.stuck) launchQueued = true;
  });
  field.addEventListener('pointercancel', () => { press = null; });

  // ── Drawing ────────────────────────────────────────────────────────────
  let W = 0, H = 0, colors = {};
  function readColors() {
    colors = shell.colors('breakout', ['field', 'line', 'row-1', 'row-2', 'row-3', 'row-4', 'row-5', 'row-6', 'shine', 'paddle', 'paddle-edge', 'ball']);
    colors.rows = [colors.row1, colors.row2, colors.row3, colors.row4, colors.row5, colors.row6];
  }
  function rect(x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    g.fill();
  }
  function render() {
    if (!W || !H) return;
    const k = W / R.W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = colors.field;
    g.fillRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, 0, 0);
    // A faint line where the paddle runs.
    g.fillStyle = colors.line;
    g.fillRect(0, R.PADDLE_Y + 22, R.W, 1);

    for (const b of s.bricks) {
      if (!b.alive) continue;
      brick(b, 1);
    }
    if (fading.length) {
      const now = performance.now();
      fading = fading.filter(f => now - f.t < FADE_MS);
      fading.forEach(f => brick(f.k, 1 - (now - f.t) / FADE_MS));
    }

    const p = s.paddle;
    const grad = g.createLinearGradient(0, p.y, 0, p.y + p.h);
    grad.addColorStop(0, colors.paddle);
    grad.addColorStop(1, colors.paddleEdge);
    g.fillStyle = grad;
    rect(p.x, p.y, p.w, p.h, p.h / 2);

    const b = s.ball;
    g.fillStyle = colors.ball;
    g.beginPath();
    g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    g.fill();
  }
  function brick(b, alpha) {
    g.globalAlpha = alpha;
    const grow = (1 - alpha) * 3;
    g.fillStyle = colors.rows[b.row];
    rect(b.x - grow, b.y - grow, b.w + 2 * grow, b.h + 2 * grow, 3);
    g.fillStyle = colors.shine;
    g.fillRect(b.x + 2, b.y + 2, b.w - 4, 3);
    g.globalAlpha = 1;
  }

  readColors();
  shell.onTheme(() => { readColors(); render(); });
  shell.fit(canvas, (w, h) => { W = w; H = h; render(); });
  update();

  // For the browser tests: the state and clock, read-only.
  window.PergamonBreakout.debug = { state: () => s, phase: () => phase, clock: () => clock, ticks: () => ticks };
})();
