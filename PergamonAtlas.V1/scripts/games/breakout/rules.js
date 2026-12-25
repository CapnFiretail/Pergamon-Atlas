// Breakout rules and physics (games/breakout/): the field, the bricks of each
// level, the paddle, the ball and its collisions, scoring, lives and levels.
// No DOM and no clock: the page calls step() a fixed number of times per
// second (STEP, on the arcade clock), so the game runs the same at any refresh
// rate. tests/games/breakout.test.mjs plays it directly.
//
// The field is 640 × 480 units (4:3); y grows downwards.
//   bricks    six rows of twelve, coloured by row (red, orange, yellow, green,
//             blue, violet: the rainbow rows in every level); the top rows are
//             worth more (60 down to 10 points). Each level uses one of six
//             arrangements (wall, pyramid, checkerboard, columns, diamond,
//             arch), in order, then repeats them faster.
//   paddle    moves by keys at PADDLE_SPEED or follows the pointer exactly; it
//             can't leave the field
//   ball      rests on the paddle and follows it until launched. Its speed is
//             set by the level (BASE + LEVEL_STEP per level) and creeps up
//             with every PADDLE_BUMP paddle hits, never past MAX_SPEED. A
//             paddle hit sends it off at an angle set by where it struck (up
//             to 60° from straight up), so it never runs flat; walls and
//             bricks only reflect it.
//   collisions  each step moves the ball along x, then along y, and resolves
//             each axis separately, so a side hit and a face hit are told
//             apart; a step moves the ball less than its radius (and far less
//             than a brick or the paddle is thick), so it can't pass through
//             anything. At most one brick breaks per step.
//   lives     three; the ball falling past the paddle costs one and puts the
//             ball back on the (re-centred) paddle; the bricks stay as they
//             are. No lives left: s.over.
//
// step(s, input) → events: an array of { type: 'brick'|'paddle'|'wall'|
// 'life'|'clear'|'over', ... } for the page's feedback. input: { move: -1|0|1
// (keys), target: x or null (pointer), launch: bool }.
(function (root) {
  'use strict';

  const W = 640, H = 480;
  const STEP = 1 / 120;                        // seconds per step
  const COLS = 12, ROWS = 6;
  const BRICK_TOP = 64, BRICK_GAP = 4, BRICK_SIDE = 16, BRICK_H = 18;
  const BRICK_W = (W - 2 * BRICK_SIDE - (COLS - 1) * BRICK_GAP) / COLS;
  const POINTS = [60, 50, 40, 30, 20, 10];
  const PADDLE_W = 88, PADDLE_H = 12, PADDLE_Y = H - 40;
  const PADDLE_SPEED = 620;                    // units per second, by keys
  const BALL_R = 6;
  const BASE = 300, LEVEL_STEP = 28, PADDLE_BUMP = 10, BUMP = 10, MAX_SPEED = 560;
  const MAX_ANGLE = Math.PI / 3;               // 60° either side of straight up
  const LIVES = 3;

  // The arrangements: true where a brick stands.
  const LAYOUTS = [
    () => true,                                                         // wall
    (r, c) => c >= r && c < COLS - r,                                   // pyramid (point down)
    (r, c) => (r + c) % 2 === 0,                                        // checkerboard
    (r, c) => c % 4 !== 3,                                              // columns
    (r, c) => Math.abs(c - 5.5) + Math.abs(r - 2.5) <= 5,               // diamond
    (r, c) => r < 2 || c < 2 || c >= COLS - 2                            // arch
  ];
  const LAYOUT_NAMES = ['Wall', 'Pyramid', 'Checkerboard', 'Columns', 'Diamond', 'Arch'];

  const levelSpeed = level => Math.min(MAX_SPEED, BASE + LEVEL_STEP * (level - 1));

  function bricksFor(level) {
    const fits = LAYOUTS[(level - 1) % LAYOUTS.length];
    const list = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!fits(r, c)) continue;
      list.push({ row: r, col: c, x: BRICK_SIDE + c * (BRICK_W + BRICK_GAP), y: BRICK_TOP + r * (BRICK_H + BRICK_GAP), w: BRICK_W, h: BRICK_H, alive: true });
    }
    return list;
  }

  function create(level) {
    const s = { w: W, h: H, level: 1, score: 0, lives: LIVES, over: false, cleared: false, hits: 0, speed: BASE, bricks: [], paddle: null, ball: null };
    startLevel(s, level || 1);
    return s;
  }
  function startLevel(s, level) {
    s.level = level;
    s.bricks = bricksFor(level);
    s.cleared = false;
    s.hits = 0;
    s.speed = levelSpeed(level);
    s.paddle = { x: (W - PADDLE_W) / 2, y: PADDLE_Y, w: PADDLE_W, h: PADDLE_H };
    rest(s);
  }
  // Back on the paddle, waiting to launch.
  function rest(s) {
    const p = s.paddle;
    s.ball = { x: p.x + p.w / 2, y: p.y - BALL_R - 1, vx: 0, vy: 0, r: BALL_R, stuck: true };
  }
  function nextLevel(s) {
    if (!s.cleared || s.over) return false;
    startLevel(s, s.level + 1);
    return true;
  }

  function launch(s) {
    const b = s.ball;
    if (!b.stuck || s.over || s.cleared) return false;
    // Away from the nearer wall, 20° off vertical: predictable.
    const angle = (b.x < W / 2 ? 1 : -1) * (Math.PI / 9);
    b.vx = s.speed * Math.sin(angle);
    b.vy = -s.speed * Math.cos(angle);
    b.stuck = false;
    return true;
  }

  function movePaddle(s, input) {
    const p = s.paddle;
    if (input.target !== null && input.target !== undefined) p.x = input.target - p.w / 2;
    else if (input.move) p.x += input.move * PADDLE_SPEED * STEP;
    p.x = Math.max(0, Math.min(W - p.w, p.x));
  }

  const overlaps = (b, k) => b.x + b.r > k.x && b.x - b.r < k.x + k.w && b.y + b.r > k.y && b.y - b.r < k.y + k.h;

  // Move along one axis and resolve walls and bricks on that axis.
  function moveAxis(s, axis, events, state) {
    const b = s.ball;
    if (axis === 'x') {
      b.x += b.vx * STEP;
      if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx); events.push({ type: 'wall' }); }
      else if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); events.push({ type: 'wall' }); }
    } else {
      b.y += b.vy * STEP;
      if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy); events.push({ type: 'wall' }); }
    }
    // The brick hit on this axis: the one overlapping most.
    let hit = null, best = 0;
    for (const k of s.bricks) {
      if (!k.alive || !overlaps(b, k)) continue;
      const depth = axis === 'x'
        ? Math.min(b.x + b.r - k.x, k.x + k.w - (b.x - b.r))
        : Math.min(b.y + b.r - k.y, k.y + k.h - (b.y - b.r));
      if (!hit || depth > best) { hit = k; best = depth; }
    }
    if (!hit) return;
    if (axis === 'x') {
      if (b.vx > 0) { b.x = hit.x - b.r; b.vx = -Math.abs(b.vx); } else { b.x = hit.x + hit.w + b.r; b.vx = Math.abs(b.vx); }
    } else {
      if (b.vy > 0) { b.y = hit.y - b.r; b.vy = -Math.abs(b.vy); } else { b.y = hit.y + hit.h + b.r; b.vy = Math.abs(b.vy); }
    }
    if (state.broke) return;                     // one brick per step; this one only turns the ball
    state.broke = true;
    hit.alive = false;
    s.score += POINTS[hit.row];
    events.push({ type: 'brick', brick: hit, points: POINTS[hit.row] });
  }

  function step(s, input) {
    const events = [];
    if (s.over || s.cleared) return events;
    const inp = input || {};
    movePaddle(s, inp);
    const b = s.ball, p = s.paddle;
    if (b.stuck) {
      b.x = p.x + p.w / 2;
      b.y = p.y - b.r - 1;
      if (inp.launch) launch(s);
      return events;
    }
    const state = { broke: false };
    moveAxis(s, 'x', events, state);
    moveAxis(s, 'y', events, state);

    // The paddle: only a ball coming down onto its face.
    if (b.vy > 0 && b.y + b.r >= p.y && b.y - b.r <= p.y + p.h && b.x + b.r >= p.x && b.x - b.r <= p.x + p.w && b.y <= p.y + p.h / 2) {
      s.hits++;
      if (s.hits % PADDLE_BUMP === 0) s.speed = Math.min(MAX_SPEED, s.speed + BUMP);
      const t = Math.max(-1, Math.min(1, (b.x - (p.x + p.w / 2)) / (p.w / 2)));
      const angle = t * MAX_ANGLE;
      b.vx = s.speed * Math.sin(angle);
      b.vy = -s.speed * Math.cos(angle);
      b.y = p.y - b.r;
      events.push({ type: 'paddle', at: t });
    }

    if (b.y - b.r > H) {
      s.lives--;
      if (s.lives <= 0) { s.lives = 0; s.over = true; events.push({ type: 'over' }); }
      else {
        s.paddle.x = (W - PADDLE_W) / 2;
        rest(s);
        events.push({ type: 'life' });
      }
      return events;
    }
    if (!s.bricks.some(k => k.alive)) { s.cleared = true; events.push({ type: 'clear' }); }
    return events;
  }

  const speedOf = b => Math.hypot(b.vx, b.vy);
  const layoutName = level => LAYOUT_NAMES[(level - 1) % LAYOUTS.length];

  const api = {
    W, H, STEP, COLS, ROWS, POINTS, BALL_R, PADDLE_W, PADDLE_Y, PADDLE_SPEED, BASE, LEVEL_STEP, PADDLE_BUMP, MAX_SPEED, MAX_ANGLE, LIVES, LAYOUT_NAMES,
    create, step, launch, nextLevel, bricksFor, levelSpeed, speedOf, layoutName
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PergamonBreakout = root.PergamonBreakout || {}).rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
