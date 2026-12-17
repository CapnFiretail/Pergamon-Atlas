// Snake page (games/snake/): draws the compact Page Heading from the game's
// record, runs the game on its clock, draws the field on a canvas and keeps the
// arcade shell (score, best, pause, settings, cards, instructions) in step.
// Rules: rules.js. Timing: clock.js. Personal best: best.js. Layout:
// styles/arcade-workspace.css; the field's colours: styles/games/snake.css.
//
//   phases    'ready' (the start card), 'playing', 'paused' (the paused card)
//             and 'over' (the game-over card). Start, Resume, Restart and Play
//             again are buttons on the cards; the pause button in the bar
//             pauses and resumes. Starting moves focus to the field.
//   speed     Slow, Medium or Fast, in Settings (the bar's second button). The
//             speed is fixed for a whole game. Chosen during a game, it applies
//             from the next one (the note under it says so) and Restart uses it
//             at once. Opening Settings during play pauses the game.
//   keyboard  arrows and W A S D steer; Space, P or Escape pause; Space or P
//             resume. Handled only when focus is on the page itself or inside
//             the game, never in fields or the site's other controls, and the
//             keys' usual scrolling is stopped only while they steer or pause.
//   touch     a swipe on the field steers, and keeps steering as the finger
//             changes direction. The field stops the page from scrolling only
//             while a game is being played.
//   hidden    leaving the tab pauses the game; nothing moves while it is
//             hidden and nothing is made up on return.
//   best      kept in this browser (best.js); shown in the bar.
//   access    the canvas is described as an image; the score and best are text;
//             starting, pausing, resuming and the end of a game are announced.
//             The game itself needs sight of the field: it is not playable
//             with a screen reader alone.
//
// Needs, loaded before it: data/entries.js (the record), the Page Heading
// component, rules.js, clock.js, best.js. Markup it fills: [data-game="snake"].
(function () {
  'use strict';
  const NS = window.PergamonSnake || {};
  const R = NS.rules, CL = NS.clock, B = NS.best;
  const C = window.PergamonComponents;
  const root = document.querySelector('[data-game="snake"]');
  if (!R || !CL || !B || !root) return;

  const SPEED_NAME = { slow: 'Slow', medium: 'Medium', fast: 'Fast' };
  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right'
  };
  const SWIPE = 18;                                   // px a finger moves to steer
  const PULSE_MS = 260;
  const ENDINGS = { wall: 'You hit the wall.', self: 'You ran into yourself.', full: 'You filled the whole field.' };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ── Heading: the game's record names it ────────────────────────────────
  const lib = window.PergamonGameLibrary;
  const record = lib && lib.games && lib.games.snake;
  const title = (record && record.name) || 'Snake';
  const slot = root.querySelector('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title, emblem: 'games' });
    slot.replaceWith(heading.element);
  }

  // ── Elements ───────────────────────────────────────────────────────────
  const $ = sel => root.querySelector(sel);
  const shell = $('.arcade-workspace');
  const field = $('.arcade-field');
  const canvas = $('.snake-canvas');
  const g = canvas.getContext('2d');
  const overlay = $('[data-overlay]');
  const cardTitle = $('[data-overlay-title]');
  const cardText = $('[data-overlay-text]');
  const playBtn = $('[data-action="play"]');
  const restartBtn = $('[data-action="restart"]');
  const pauseBtn = $('[data-action="pause"]');
  const settingsBtn = $('[data-action="settings"]');
  const popover = $('#snake-settings');
  const speedNote = $('[data-note="speed"]');
  const scoreEl = $('[data-stat="score"]');
  const bestEl = $('[data-stat="best"]');
  const announcer = $('[data-announce]');

  // ── State ──────────────────────────────────────────────────────────────
  let s = R.create();
  let phase = 'ready';
  let speed = 'medium', chosen = 'medium';        // the game's speed; the one Settings shows
  let best = B.read();
  let newBest = false;
  let pulses = [];
  const clock = CL.createClock({ onTick: tick, onFrame: render });
  const inRound = () => phase === 'playing' || phase === 'paused';

  // ── The game ───────────────────────────────────────────────────────────
  function tick() {
    s = R.step(s);
    if (s.ate) {
      scoreEl.textContent = String(s.score);
      if (!reduced.matches && s.snake[0]) pulses.push({ x: s.snake[0].x, y: s.snake[0].y, t: performance.now() });
    }
    if (s.over) end();
  }
  function start() {
    closeSettings(false);
    speed = chosen;
    s = R.create();
    pulses = [];
    newBest = false;
    phase = 'playing';
    clock.start(R.SPEEDS[speed]);
    field.focus({ preventScroll: true });
    announce(`Game started at ${SPEED_NAME[speed].toLowerCase()} speed.`);
    update();
  }
  function pause() {
    if (phase !== 'playing') return;
    clock.pause();
    phase = 'paused';
    announce('Paused.');
    update();
  }
  function resume() {
    if (phase !== 'paused') return;
    closeSettings(false);
    phase = 'playing';
    clock.resume();
    field.focus({ preventScroll: true });
    announce('Resumed.');
    update();
  }
  function end() {
    clock.stop();
    phase = 'over';
    pulses = [];
    newBest = B.write(s.score);
    if (newBest) best = s.score;
    announce(`Game over. ${ENDINGS[s.over] || ''} Score ${s.score}.` + (newBest ? ' A new best.' : ''));
    update();
    if (shell.contains(document.activeElement) || document.activeElement === document.body) playBtn.focus({ preventScroll: true });
  }
  function steer(dir) { if (phase === 'playing') s = R.steer(s, dir); }

  // ── The shell: cards, bar, settings ────────────────────────────────────
  function card() {
    if (phase === 'playing') return null;
    if (phase === 'ready') return { title, text: 'Eat to grow. Keep clear of the walls and your own tail.', play: 'Start', restart: false };
    if (phase === 'paused') return { title: 'Paused', text: `Score ${s.score}`, play: 'Resume', restart: true };
    const won = s.over === 'full';
    return { title: won ? 'Field cleared' : 'Game over', text: `${ENDINGS[s.over] || ''} Score ${s.score}${newBest ? '. A new best!' : '.'}`, play: 'Play again', restart: false };
  }
  function update() {
    const c = card();
    overlay.hidden = !c;
    if (c) {
      cardTitle.textContent = c.title;
      cardText.textContent = c.text;
      playBtn.textContent = c.play;
      restartBtn.hidden = !c.restart;
    }
    scoreEl.textContent = String(s.score);
    bestEl.textContent = String(best);
    pauseBtn.disabled = !inRound();
    pauseBtn.setAttribute('aria-label', phase === 'paused' ? 'Resume' : 'Pause');
    pauseBtn.querySelector('[data-icon="pause"]').hidden = phase === 'paused';
    pauseBtn.querySelector('[data-icon="resume"]').hidden = phase !== 'paused';
    field.classList.toggle('is-playing', phase === 'playing');
    speedNote.textContent = inRound() && chosen !== speed
      ? `${SPEED_NAME[chosen]} starts with your next game. Restart to use it now.`
      : 'The speed stays the same for the whole game.';
    render();
  }
  function announce(text) { announcer.textContent = text; }

  function openSettings() {
    if (phase === 'playing') pause();
    popover.hidden = false;
    settingsBtn.setAttribute('aria-expanded', 'true');
    const checked = popover.querySelector('input:checked');
    if (checked) checked.focus({ preventScroll: true });
  }
  function closeSettings(returnFocus) {
    if (popover.hidden) return;
    popover.hidden = true;
    settingsBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) settingsBtn.focus({ preventScroll: true });
  }

  playBtn.addEventListener('click', () => { if (phase === 'paused') resume(); else start(); });
  restartBtn.addEventListener('click', start);
  pauseBtn.addEventListener('click', () => { if (phase === 'playing') pause(); else resume(); });
  settingsBtn.addEventListener('click', () => { if (popover.hidden) openSettings(); else closeSettings(true); });
  document.addEventListener('pointerdown', e => {
    if (!popover.hidden && !popover.contains(e.target) && !settingsBtn.contains(e.target)) closeSettings(false);
  });
  root.querySelectorAll('input[name="snake-speed"]').forEach(input => {
    if (input.checked) chosen = speed = input.value;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      chosen = input.value;
      if (!inRound()) speed = chosen;
      update();
    });
  });

  // ── Keyboard ───────────────────────────────────────────────────────────
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    const onPage = t === document.body || t === document.documentElement;
    if (!onPage && !shell.contains(t)) return;              // the site's other controls keep their keys
    if (popover.contains(t)) {
      if (e.key === 'Escape') { e.preventDefault(); closeSettings(true); }
      return;                                               // the speed radios keep their arrows
    }
    const control = t !== field && /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(t.tagName);
    const dir = KEYS[e.key];
    if (dir) {
      if (phase === 'playing') { e.preventDefault(); steer(dir); }
      return;
    }
    const isPause = e.key === ' ' || e.key === 'p' || e.key === 'P';
    if (e.key === 'Escape' && phase === 'playing') { e.preventDefault(); pause(); return; }
    if (!isPause || control) return;                        // a focused button answers Space itself
    if (phase === 'playing') { e.preventDefault(); pause(); }
    else if (phase === 'paused') { e.preventDefault(); resume(); }
  });

  // ── Touch: swipes on the field ─────────────────────────────────────────
  let origin = null;
  field.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    origin = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  field.addEventListener('pointermove', e => {
    if (!origin || e.pointerId !== origin.id) return;
    const dx = e.clientX - origin.x, dy = e.clientY - origin.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    origin = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => field.addEventListener(type, () => { origin = null; }));

  // ── Leaving the tab pauses ─────────────────────────────────────────────
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // ── Drawing ────────────────────────────────────────────────────────────
  let W = 0, H = 0, colors = {};
  function readColors() {
    const cs = getComputedStyle(field);
    const v = n => cs.getPropertyValue('--snake-' + n).trim();
    colors = { field: v('field'), grid: v('grid'), head: v('head'), body: v('body'), tail: v('tail'), eye: v('eye'), food: v('food'), shine: v('food-shine'), pulse: v('pulse') };
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = Math.max(1, Math.round(field.clientWidth * dpr));
    H = Math.max(1, Math.round(field.clientHeight * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    render();
  }
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(c); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
  function mix(a, b, t) {
    const x = hex(a), y = hex(b);
    if (!x || !y) return a;
    return 'rgb(' + x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(' ') + ')';
  }
  function box(x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    g.fill();
  }
  function render() {
    if (!W || !H) return;
    const cw = W / s.cols, ch = H / s.rows;
    const line = Math.max(1, Math.round(W / 900));
    g.fillStyle = colors.field;
    g.fillRect(0, 0, W, H);
    g.fillStyle = colors.grid;
    for (let x = 1; x < s.cols; x++) g.fillRect(Math.round(x * cw), 0, line, H);
    for (let y = 1; y < s.rows; y++) g.fillRect(0, Math.round(y * ch), W, line);

    const at = (p, inset) => {
      const x0 = Math.round(p.x * cw), y0 = Math.round(p.y * ch);
      const x1 = Math.round((p.x + 1) * cw), y1 = Math.round((p.y + 1) * ch);
      const k = Math.max(1, Math.round(Math.min(cw, ch) * inset));
      return [x0 + k, y0 + k, x1 - x0 - 2 * k, y1 - y0 - 2 * k];
    };
    const r = Math.max(1, Math.round(Math.min(cw, ch) * 0.14));

    if (s.food) {
      const [x, y, w, h] = at(s.food, 0.2);
      g.fillStyle = colors.food; box(x, y, w, h, r);
      g.fillStyle = colors.shine; box(x + w * 0.2, y + h * 0.2, Math.max(1, w * 0.24), Math.max(1, h * 0.24), r / 2);
    }

    const n = s.snake.length;
    for (let i = n - 1; i >= 1; i--) {
      const [x, y, w, h] = at(s.snake[i], 0.07);
      g.fillStyle = mix(colors.body, colors.tail, n > 2 ? (i - 1) / (n - 2) : 0);
      box(x, y, w, h, r);
    }
    if (n) {
      const head = s.snake[0];
      const [x, y, w, h] = at(head, 0.04);
      g.fillStyle = colors.head; box(x, y, w, h, r);
      // Eyes, towards the way it is heading.
      const e = Math.max(2, Math.round(Math.min(w, h) * 0.18));
      const near = 0.24, far = 0.62;
      const spots = {
        right: [[far, near], [far, 1 - near - 0.18]], left: [[1 - far - 0.18, near], [1 - far - 0.18, 1 - near - 0.18]],
        up: [[near, 1 - far - 0.18], [1 - near - 0.18, 1 - far - 0.18]], down: [[near, far], [1 - near - 0.18, far]]
      }[s.dir];
      g.fillStyle = colors.eye;
      spots.forEach(([fx, fy]) => g.fillRect(Math.round(x + w * fx), Math.round(y + h * fy), e, e));
    }

    // A brief ring where food was eaten.
    if (pulses.length) {
      const now = performance.now();
      pulses = pulses.filter(p => now - p.t < PULSE_MS);
      g.strokeStyle = colors.pulse;
      pulses.forEach(p => {
        const age = (now - p.t) / PULSE_MS;
        const grow = Math.min(cw, ch) * 0.55 * age;
        g.globalAlpha = 0.55 * (1 - age);
        g.lineWidth = Math.max(1, Math.round(Math.min(cw, ch) * 0.08));
        g.strokeRect(Math.round(p.x * cw - grow), Math.round(p.y * ch - grow), Math.round(cw + 2 * grow), Math.round(ch + 2 * grow));
      });
      g.globalAlpha = 1;
    }
  }

  readColors();
  new MutationObserver(() => { readColors(); render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-palette'] });
  if (window.ResizeObserver) new ResizeObserver(resize).observe(field);
  window.addEventListener('resize', resize);
  resize();
  update();

  // For the browser tests: the state and clock, read-only.
  window.PergamonSnake.debug = { state: () => s, phase: () => phase, clock: () => clock, speed: () => speed };
})();
