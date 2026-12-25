// Pong rules, physics and Atlas AI (games/pong/). No DOM and no clock: the page
// calls step() STEP-second steps on the arcade clock, so play is the same at
// any refresh rate. tests/games/pong.test.mjs plays it directly.
//
// The court is 800 × 500 units; y grows downwards. Player 1 (gold) is on the
// left; on the right is player 2 (silver): Atlas AI or a second person.
//   match     first to WIN points. When it is won nothing more happens (no
//             scoring after the match).
//   serve     the ball waits at the centre for SERVE_WAIT seconds, then goes
//             out at up to 25° from level. Serves alternate sides, the first
//             to player 1, so neither side receives more.
//   speed     each serve starts at SERVE_SPEED; every paddle return adds RAMP
//             (5%), never past MAX_SPEED.
//   paddles   keys move a paddle at PADDLE_SPEED; a pointer puts its centre
//             where the pointer is. They stay on the court.
//   returns   the angle is set by where the ball meets the paddle: level in
//             the middle, up to MAX_BOUNCE (50°) at the ends, never steep.
//             The meeting is found along the ball's whole path through the
//             step (swept), so no speed can carry it through a paddle.
//   Atlas AI  plays the right paddle with what anyone watching knows: where
//             the ball is and where it is heading. It looks again every
//             `react` seconds and aims at where the ball will arrive (bounces
//             included, on Medium and Hard), misjudging each approach by up to
//             `miss` units (one error per approach, as a person makes; more
//             than the paddle's half-height sometimes misses), and moves at
//             most `speed` units a second. Measured against a fair player
//             (tests/games/pong.test.mjs), Easy loses, Medium is a contest
//             and Hard concedes points but rarely matches:
//               Easy    slow, late and loose, and only follows the ball's height
//               Medium  reads the bounces, with some error
//               Hard    quick and close, and aims its returns away from you
//             While the ball moves away it drifts back to the middle.
//
// create({ rand, mode: 'ai'|'two', level: 'easy'|'medium'|'hard' }).
// step(s, { left: { move, target }, right: { move, target } }) → events
// ({ type: 'serve'|'paddle'|'wall'|'point'|'over', side }). move: -1 up, 1 down;
// target: a y, or null.
(function (root) {
  'use strict';

  const W = 800, H = 500;
  const STEP = 1 / 120;
  const WIN = 7;
  const PADDLE_W = 12, PADDLE_H = 84, PADDLE_GAP = 28;
  const PADDLE_SPEED = 560;
  const BALL_R = 7;
  const SERVE_SPEED = 380, RAMP = 1.05, MAX_SPEED = 820;
  const SERVE_WAIT = 0.9;                                   // seconds
  const SERVE_ANGLE = 25 * Math.PI / 180;
  const MAX_BOUNCE = 50 * Math.PI / 180;
  const LEVELS = {
    easy:   { speed: 220, react: 0.32, miss: 85, predict: false, aim: false },
    medium: { speed: 320, react: 0.18, miss: 60, predict: true,  aim: false },
    hard:   { speed: 480, react: 0.08, miss: 30, predict: true,  aim: true }
  };

  function create(o) {
    const opts = o || {};
    const s = {
      w: W, h: H,
      rand: opts.rand || Math.random,
      mode: opts.mode === 'two' ? 'two' : 'ai',
      level: LEVELS[opts.level] ? opts.level : 'medium',
      score: { left: 0, right: 0 },
      left: { x: PADDLE_GAP, y: (H - PADDLE_H) / 2, w: PADDLE_W, h: PADDLE_H },
      right: { x: W - PADDLE_GAP - PADDLE_W, y: (H - PADDLE_H) / 2, w: PADDLE_W, h: PADDLE_H },
      ball: null,
      serveTo: 'left',                                     // who receives the next serve
      wait: 0,                                             // steps until the serve
      over: false, winner: null,
      rally: 0,
      ai: { next: 0, aimY: H / 2, coming: false, err: 0 }
    };
    placeBall(s);
    return s;
  }

  // The ball at the centre, waiting to be served.
  function placeBall(s) {
    s.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: BALL_R, speed: SERVE_SPEED };
    s.wait = Math.round(SERVE_WAIT / STEP);
    s.rally = 0;
  }
  function serve(s) {
    const a = (s.rand() * 2 - 1) * SERVE_ANGLE;
    const dir = s.serveTo === 'left' ? -1 : 1;
    s.ball.vx = dir * SERVE_SPEED * Math.cos(a);
    s.ball.vy = SERVE_SPEED * Math.sin(a);
    s.ball.speed = SERVE_SPEED;
    s.serveTo = s.serveTo === 'left' ? 'right' : 'left';
  }

  const clampY = y => Math.max(0, Math.min(H - PADDLE_H, y));
  function movePaddle(p, ctl) {
    if (!ctl) return;
    if (ctl.target !== null && ctl.target !== undefined) p.y = clampY(ctl.target - p.h / 2);
    else if (ctl.move) p.y = clampY(p.y + ctl.move * PADDLE_SPEED * STEP);
  }

  // Where the ball will be (its y) when it reaches x, walls included.
  function arrival(s, x) {
    const b = s.ball;
    if (!b.vx) return H / 2;
    const t = (x - b.x) / b.vx;
    if (t < 0) return H / 2;
    let y = b.y + b.vy * t;
    const lo = b.r, span = H - 2 * b.r;
    y -= lo;
    const period = 2 * span;
    y = ((y % period) + period) % period;
    if (y > span) y = period - y;
    return y + lo;
  }
  function thinkAI(s) {
    const L = LEVELS[s.level], b = s.ball, p = s.right;
    // One misjudgement per approach, as a person makes: drawn when the ball
    // turns toward Atlas, kept until it turns away.
    const coming = b.vx > 0;
    if (coming !== s.ai.coming) { s.ai.coming = coming; s.ai.err = (s.rand() * 2 - 1) * L.miss; s.ai.next = 0; }
    if (s.ai.next > 0) s.ai.next--;
    else {
      s.ai.next = Math.round(L.react / STEP);
      const miss = s.ai.err;
      if (b.vx > 0) {
        let y = L.predict ? arrival(s, p.x - b.r) : b.y;
        // Hard aims to strike off-centre, sending the ball away from player 1.
        if (L.aim) y += (s.left.y + PADDLE_H / 2 < H / 2 ? -1 : 1) * PADDLE_H * 0.28;
        s.ai.aimY = y + miss;
      } else {
        s.ai.aimY = H / 2 + miss / 2;                        // back to the middle
      }
    }
    const want = clampY(s.ai.aimY - PADDLE_H / 2);
    const most = L.speed * STEP;
    p.y += Math.max(-most, Math.min(most, want - p.y));
  }

  // The swept paddle test: did the ball's front cross the paddle's face during
  // this step, within the paddle's height at that moment?
  function meets(b, x0, y0, p, side) {
    const face = side === 'left' ? p.x + p.w : p.x;
    const front0 = side === 'left' ? x0 - b.r : x0 + b.r;
    const front1 = side === 'left' ? b.x - b.r : b.x + b.r;
    const crossed = side === 'left' ? front0 >= face && front1 <= face : front0 <= face && front1 >= face;
    if (!crossed) return null;
    const t = front0 === front1 ? 0 : (face - front0) / (front1 - front0);
    const y = y0 + (b.y - y0) * t;
    if (y + b.r < p.y || y - b.r > p.y + p.h) return null;
    return { y };
  }
  function bounce(s, side, y, events) {
    const b = s.ball, p = s[side];
    const off = Math.max(-1, Math.min(1, (y - (p.y + p.h / 2)) / (p.h / 2 + b.r)));
    const a = off * MAX_BOUNCE;
    b.speed = Math.min(MAX_SPEED, b.speed * RAMP);
    b.vx = (side === 'left' ? 1 : -1) * b.speed * Math.cos(a);
    b.vy = b.speed * Math.sin(a);
    b.x = side === 'left' ? p.x + p.w + b.r : p.x - b.r;
    b.y = y;
    s.rally++;
    events.push({ type: 'paddle', side, at: off });
  }

  function step(s, input) {
    const events = [];
    if (s.over) return events;
    const inp = input || {};
    movePaddle(s.left, inp.left);
    if (s.mode === 'two') movePaddle(s.right, inp.right);
    else thinkAI(s);

    const b = s.ball;
    if (s.wait > 0) {
      if (--s.wait === 0) { serve(s); events.push({ type: 'serve', side: b.vx < 0 ? 'left' : 'right' }); }
      return events;
    }
    const x0 = b.x, y0 = b.y;
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    // Walls mirror the ball, so a bounce loses no distance.
    if (b.y - b.r < 0) { b.y = 2 * b.r - b.y; b.vy = Math.abs(b.vy); events.push({ type: 'wall' }); }
    else if (b.y + b.r > H) { b.y = 2 * (H - b.r) - b.y; b.vy = -Math.abs(b.vy); events.push({ type: 'wall' }); }

    if (b.vx < 0) { const m = meets(b, x0, y0, s.left, 'left'); if (m) bounce(s, 'left', m.y, events); }
    else if (b.vx > 0) { const m = meets(b, x0, y0, s.right, 'right'); if (m) bounce(s, 'right', m.y, events); }

    const out = b.x + b.r < 0 ? 'right' : b.x - b.r > W ? 'left' : null;  // who scores
    if (out) {
      s.score[out]++;
      events.push({ type: 'point', side: out });
      if (s.score[out] >= WIN) { s.over = true; s.winner = out; events.push({ type: 'over', side: out }); }
      else placeBall(s);
    }
    return events;
  }

  const api = { W, H, STEP, WIN, PADDLE_W, PADDLE_H, PADDLE_SPEED, BALL_R, SERVE_SPEED, RAMP, MAX_SPEED, SERVE_WAIT, MAX_BOUNCE, LEVELS, create, step, arrival };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PergamonPong = root.PergamonPong || {}).rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
