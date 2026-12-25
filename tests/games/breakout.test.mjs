// Breakout (PergamonAtlas.V1/scripts/games/breakout/rules.js): launching from
// the paddle, the paddle's bounds, walls, paddle-directed rebounds, bricks
// (scoring, side and face hits, one per step, no tunnelling at top speed),
// lives, levels and their arrangements, speed bounds; and the arcade clock
// (scripts/games/arcade/clock.js) running the physics at 120 steps a second
// whatever the refresh rate. Deterministic.
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../PergamonAtlas.V1/scripts/games/breakout/rules.js');
const { createClock } = require('../../PergamonAtlas.V1/scripts/games/arcade/clock.js');

const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
// A state with no bricks but the ones given (and one out of the way, so the
// level isn't cleared), and the ball placed and moving.
const AWAY = { x: 620, y: 0, w: 20, h: 8, row: 5, col: 11 };
function lab(bricks, ball) {
  const s = R.create();
  s.bricks = bricks.concat(AWAY).map(k => Object.assign({ row: 0, col: 0, alive: true }, k));
  Object.assign(s.ball, { stuck: false }, ball);
  return s;
}

test('a new game: 72 bricks, three lives, the ball resting on the centred paddle', () => {
  const s = R.create();
  assert.equal(s.bricks.length, 72);
  assert.equal(s.lives, 3);
  assert.equal(s.level, 1);
  assert.ok(s.ball.stuck);
  assert.ok(near(s.ball.x, s.paddle.x + s.paddle.w / 2));
  assert.ok(s.ball.y + s.ball.r <= s.paddle.y, 'on top of the paddle');
  assert.ok(near(s.paddle.x + s.paddle.w / 2, R.W / 2));
});

test('the resting ball follows the paddle; the paddle stays in the field', () => {
  const s = R.create();
  for (let i = 0; i < 400; i++) R.step(s, { move: -1 });
  assert.equal(s.paddle.x, 0, 'stops at the left wall');
  assert.ok(near(s.ball.x, s.paddle.w / 2), 'the ball came along');
  R.step(s, { target: 10000 });
  assert.equal(s.paddle.x, R.W - s.paddle.w, 'pointer past the right edge: stops at the wall');
  R.step(s, { target: 200 });
  assert.ok(near(s.paddle.x + s.paddle.w / 2, 200), 'the pointer places the paddle’s centre exactly');
  assert.ok(near(s.ball.x, 200));
  const keys = R.create();
  R.step(keys, { move: 1 });
  assert.ok(near(keys.paddle.x - (R.W - R.PADDLE_W) / 2, R.PADDLE_SPEED * R.STEP), 'keys move at a fixed speed per step');
});

test('launching: once, at the level’s speed, away from the nearer wall', () => {
  const s = R.create();
  R.step(s, { target: 150 });
  R.step(s, { launch: true });
  assert.equal(s.ball.stuck, false);
  assert.ok(near(R.speedOf(s.ball), R.levelSpeed(1)));
  assert.ok(s.ball.vx > 0 && s.ball.vy < 0, 'up and to the right from the left half');
  assert.equal(R.launch(s), false, 'already in flight');
  const t = R.create();
  R.step(t, { target: 500 });
  R.step(t, { launch: true });
  assert.ok(t.ball.vx < 0, 'up and to the left from the right half');
});

test('walls reflect without changing speed', () => {
  const s = lab([], { x: 10, y: 200, vx: -300, vy: -100 });
  const v = R.speedOf(s.ball);
  for (let i = 0; i < 20; i++) R.step(s, {});
  assert.ok(s.ball.vx > 0, 'left wall');
  assert.ok(near(R.speedOf(s.ball), v));
  const top = lab([], { x: 300, y: 10, vx: 50, vy: -300 });
  for (let i = 0; i < 20; i++) R.step(top, {});
  assert.ok(top.ball.vy > 0, 'top wall');
});

test('paddle rebounds follow where the ball strikes: straight up in the middle, 60° at the ends', () => {
  const hitAt = t => {
    const s = R.create();
    const p = s.paddle;
    Object.assign(s.ball, { stuck: false, x: p.x + p.w / 2 + t * p.w / 2, y: p.y - 8, vx: 0, vy: 300 });
    for (let i = 0; i < 10 && s.ball.vy > 0; i++) R.step(s, {});
    return Math.atan2(s.ball.vx, -s.ball.vy);
  };
  assert.ok(near(hitAt(0), 0, 1e-9), 'centre: straight up');
  assert.ok(near(hitAt(1), R.MAX_ANGLE, 1e-9), 'right end: 60° right');
  assert.ok(near(hitAt(-1), -R.MAX_ANGLE, 1e-9), 'left end: 60° left');
  assert.ok(near(hitAt(0.5), R.MAX_ANGLE / 2, 1e-9), 'halfway: 30°');
  assert.ok(hitAt(-0.3) < 0 && hitAt(0.3) > 0);
});

test('bricks: a face hit turns the ball back, a side hit turns it sideways; scored by row', () => {
  const face = lab([{ x: 300, y: 100, w: 40, h: 18, row: 0 }], { x: 320, y: 130, vx: 0, vy: -300 });
  for (let i = 0; i < 30; i++) R.step(face, {});
  assert.equal(face.bricks[0].alive, false);
  assert.ok(face.ball.vy > 0, 'bounced down');
  assert.equal(face.score, R.POINTS[0]);

  const side = lab([{ x: 300, y: 100, w: 40, h: 18, row: 5 }], { x: 280, y: 109, vx: 300, vy: 0.0001 });
  for (let i = 0; i < 30; i++) R.step(side, {});
  assert.equal(side.bricks[0].alive, false);
  assert.ok(side.ball.vx < 0, 'bounced back left');
  assert.equal(side.score, R.POINTS[5]);
});

test('one brick per step, even into the seam between two', () => {
  const two = [{ x: 280, y: 100, w: 40, h: 18 }, { x: 320, y: 100, w: 40, h: 18 }];
  const s = lab(two, { x: 320, y: 125, vx: 0, vy: -500 });
  let most = 0;
  for (let i = 0; i < 60; i++) {
    const broke = R.step(s, {}).filter(e => e.type === 'brick').length;
    most = Math.max(most, broke);
  }
  assert.equal(most, 1);
  assert.equal(s.bricks.filter(k => !k.alive).length, 1, 'the ball bounced away after one');
  // A ball pressed into a brick doesn't break it again: it is gone after one hit.
  assert.equal(s.score, R.POINTS[0]);
});

test('no tunnelling: at top speed, at every angle, the ball always meets a thin brick and the paddle', () => {
  for (let deg = -60; deg <= 60; deg += 2) {
    const a = deg * Math.PI / 180;
    const s = lab([{ x: 0, y: 100, w: R.W, h: 18 }], { x: 320, y: 300, vx: R.MAX_SPEED * Math.sin(a), vy: -R.MAX_SPEED * Math.cos(a) });
    let n = 0;
    while (s.bricks[0].alive && n++ < 400) R.step(s, {});
    assert.equal(s.bricks[0].alive, false, `${deg}°: the brick was hit`);
    assert.ok(s.ball.y > 100 + 18, `${deg}°: the ball stayed below it`);
  }
  assert.ok(R.MAX_SPEED * R.STEP < R.BALL_R, 'a step is shorter than the ball’s radius');
  for (let deg = -60; deg <= 60; deg += 5) {
    const s = R.create();
    const p = s.paddle, a = deg * Math.PI / 180;
    s.bricks = [Object.assign({ alive: true }, AWAY)];
    Object.assign(s.ball, { stuck: false, x: p.x + p.w / 2, y: 200, vx: R.MAX_SPEED * Math.sin(a) * 0.2, vy: R.MAX_SPEED });
    let n = 0;
    while (s.ball.vy > 0 && n++ < 400) R.step(s, {});
    assert.ok(s.ball.vy < 0 && s.lives === 3, `${deg}°: the paddle caught it`);
  }
});

test('losing the ball costs a life, re-centres the paddle and keeps the bricks', () => {
  const s = R.create();
  s.bricks[0].alive = false; s.bricks[5].alive = false;
  R.step(s, { target: 100 });
  Object.assign(s.ball, { stuck: false, x: 600, y: R.H - 2, vx: 0, vy: 300 });
  const ev = [];
  for (let i = 0; i < 10; i++) ev.push(...R.step(s, {}));
  assert.ok(ev.some(e => e.type === 'life'));
  assert.equal(s.lives, 2);
  assert.ok(s.ball.stuck);
  assert.ok(near(s.paddle.x + s.paddle.w / 2, R.W / 2));
  assert.equal(s.bricks.filter(k => !k.alive).length, 2, 'the level was not reset');
  // Out of lives.
  s.lives = 1;
  Object.assign(s.ball, { stuck: false, x: 600, y: R.H - 2, vx: 0, vy: 300 });
  for (let i = 0; i < 10; i++) R.step(s, {});
  assert.equal(s.over, true);
  assert.equal(s.lives, 0);
  const score = s.score;
  R.step(s, { launch: true, move: 1 });
  assert.equal(s.score, score, 'nothing happens after the game');
  assert.equal(R.launch(s), false);
});

test('clearing a level; the next has a new arrangement, the same score and lives, a faster ball', () => {
  const s = R.create();
  s.score = 500; s.lives = 2;
  s.bricks.forEach((k, i) => { k.alive = i === 0; });
  const k = s.bricks[0];
  Object.assign(s.ball, { stuck: false, x: k.x + k.w / 2, y: k.y + k.h + 20, vx: 0, vy: -300 });
  const ev = [];
  for (let i = 0; i < 40 && !s.cleared; i++) ev.push(...R.step(s, {}));
  assert.ok(s.cleared && ev.some(e => e.type === 'clear'));
  assert.deepEqual(R.step(s, { launch: true }), [], 'nothing moves until the next level');
  assert.ok(R.nextLevel(s));
  assert.equal(s.level, 2);
  assert.equal(s.score, 500 + R.POINTS[0]);
  assert.equal(s.lives, 2);
  assert.ok(s.ball.stuck);
  assert.ok(s.speed > R.levelSpeed(1));
  assert.notEqual(s.bricks.length, 72, 'the pyramid, not the wall');
  assert.equal(R.nextLevel(s), false, 'only after clearing');
});

test('six distinct arrangements in rainbow rows, then they repeat faster; speeds bounded', () => {
  const sig = level => R.bricksFor(level).map(k => k.row * 12 + k.col).join();
  const seen = new Set();
  for (let level = 1; level <= 6; level++) {
    const b = R.bricksFor(level);
    assert.ok(b.length >= 30, `level ${level}: ${b.length} bricks`);
    assert.ok(new Set(b.map(k => k.row)).size === 6, `level ${level}: all six colours`);
    seen.add(sig(level));
  }
  assert.equal(seen.size, 6);
  assert.equal(sig(7), sig(1));
  assert.ok(R.levelSpeed(7) > R.levelSpeed(1));
  for (let level = 1; level <= 40; level++) assert.ok(R.levelSpeed(level) <= R.MAX_SPEED);
  assert.equal(R.levelSpeed(40), R.MAX_SPEED);
});

test('long play: speed never passes the cap, the ball never runs flat or leaves the field', () => {
  const s = R.create();
  s.bricks = R.bricksFor(1);
  let steps = 0, bumps = 0, last = s.speed;
  R.step(s, { launch: true });
  while (steps++ < 200000 && !s.over) {
    // A paddle that follows the ball, off-centre a little to vary the angles.
    R.step(s, { target: s.ball.x + Math.sin(steps / 997) * 30, launch: true });
    if (s.cleared) R.nextLevel(s);
    const b = s.ball;
    if (b.stuck) continue;
    const v = R.speedOf(b);
    assert.ok(v <= R.MAX_SPEED + 1e-6);
    assert.ok(Math.abs(b.vy) >= v * Math.cos(R.MAX_ANGLE) - 1e-6, 'at least 30° off horizontal');
    assert.ok(b.x >= b.r - 1e-9 && b.x <= R.W - b.r + 1e-9 && b.y >= b.r - 1e-9);
    if (s.speed > last) { bumps++; last = s.speed; }
  }
  assert.ok(s.level >= 2, `cleared levels: reached ${s.level}`);
  assert.ok(bumps > 0, 'paddle hits sped the ball up');
});

test('the arcade clock runs 120 physics steps a second at 30, 60, 120 and 144 Hz', () => {
  for (const hz of [30, 60, 120, 144]) {
    let now = 0, queued = null, steps = 0;
    const raf = cb => { queued = cb; return 1; };
    const clock = createClock({ onTick: () => steps++, raf, caf: () => { queued = null; }, maxSteps: 8 });
    clock.start(R.STEP * 1000);
    for (let f = 0; f < hz * 5; f++) { now += 1000 / hz; const cb = queued; queued = null; if (cb) cb(now); }
    // The first frame only starts the clock: one frame's worth of steps is the allowance.
    assert.ok(Math.abs(steps - 600) <= Math.ceil(120 / hz) + 1, `${hz} Hz: ${steps} steps in 5 s`);
  }
});
