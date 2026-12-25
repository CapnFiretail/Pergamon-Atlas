// Pong (PergamonAtlas.V1/scripts/games/pong/rules.js): serving (wait, angle,
// alternation), walls, paddle returns (angle by where it meets, speed ramp and
// cap, no passing through at any speed), scoring to 7 and nothing after it,
// both players' paddles moving at once, pointer placement, and Atlas AI at each
// level (within its speed, reading only the ball, stronger levels winning more,
// its prediction exact). Deterministic: a seeded generator.
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../PergamonAtlas.V1/scripts/games/pong/rules.js');

function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const waitSteps = Math.round(R.SERVE_WAIT / R.STEP);
const run = (s, n, inp) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...R.step(s, typeof inp === 'function' ? inp(s) : inp)); return ev; };
// Place the ball in flight.
const fly = (s, b) => { s.wait = 0; Object.assign(s.ball, b); s.ball.speed = Math.hypot(s.ball.vx, s.ball.vy); };

test('a new match: 0–0, paddles centred, the ball waiting at the centre', () => {
  const s = R.create({ rand: seeded(1) });
  assert.deepEqual(s.score, { left: 0, right: 0 });
  assert.equal(s.mode, 'ai');
  assert.equal(s.level, 'medium');
  assert.ok(near(s.left.y + R.PADDLE_H / 2, R.H / 2) && near(s.right.y + R.PADDLE_H / 2, R.H / 2));
  assert.ok(s.ball.x === R.W / 2 && s.ball.y === R.H / 2 && s.ball.vx === 0);
  assert.equal(R.create({ mode: 'nonsense', level: 'nonsense' }).level, 'medium');
});

test('serves: after the wait, toward player 1 first, then alternating, at up to 25°', () => {
  const s = R.create({ rand: seeded(2), mode: 'two' });
  const ev = run(s, waitSteps, {});
  assert.ok(ev.some(e => e.type === 'serve'), 'served when the wait ran out');
  assert.equal(run(R.create({ rand: seeded(2) }), waitSteps - 1, {}).length, 0, 'not before');
  assert.ok(s.ball.vx < 0, 'the first serve goes to player 1');
  const sides = [];
  for (let k = 0; k < 6; k++) {
    const t = R.create({ rand: seeded(10 + k), mode: 'two' });
    t.serveTo = k % 2 ? 'right' : 'left';
    run(t, waitSteps, {});
    sides.push(t.ball.vx < 0 ? 'left' : 'right');
    assert.ok(Math.abs(Math.atan2(t.ball.vy, Math.abs(t.ball.vx))) <= 25 * Math.PI / 180 + 1e-9);
    assert.ok(near(Math.hypot(t.ball.vx, t.ball.vy), R.SERVE_SPEED));
  }
  assert.deepEqual(sides, ['left', 'right', 'left', 'right', 'left', 'right']);
  // After a point the next serve goes the other way.
  fly(s, { x: 5, y: 10, vx: -400, vy: 0 });
  s.left.y = 400;
  run(s, 10, {});
  assert.equal(s.score.right, 1);
  run(s, waitSteps, {});
  assert.ok(s.ball.vx > 0, 'second serve to player 2');
});

test('walls reflect the ball', () => {
  const s = R.create({ mode: 'two' });
  fly(s, { x: 400, y: 10, vx: 100, vy: -300 });
  run(s, 10, {});
  assert.ok(s.ball.vy > 0 && s.ball.y >= s.ball.r);
  fly(s, { x: 400, y: R.H - 10, vx: 100, vy: 300 });
  run(s, 10, {});
  assert.ok(s.ball.vy < 0 && s.ball.y <= R.H - s.ball.r);
});

test('returns: level from the middle, 50° at the ends, 5% faster each time, capped', () => {
  const angleAt = off => {
    const s = R.create({ mode: 'two' });
    const p = s.left;
    fly(s, { x: p.x + p.w + 30, y: p.y + p.h / 2 + off * (p.h / 2 + R.BALL_R), vx: -400, vy: 0 });
    run(s, 20, {});
    return Math.atan2(s.ball.vy, s.ball.vx);
  };
  assert.ok(near(angleAt(0), 0, 1e-9));
  assert.ok(near(angleAt(1), R.MAX_BOUNCE, 1e-9));
  assert.ok(near(angleAt(-1), -R.MAX_BOUNCE, 1e-9));
  assert.ok(angleAt(0.4) > 0 && angleAt(0.4) < R.MAX_BOUNCE);

  const s = R.create({ mode: 'two' });
  fly(s, { x: 400, y: 250, vx: -R.SERVE_SPEED, vy: 0 });
  let returns = 0;
  for (let i = 0; i < 20000 && returns < 30; i++) {
    const ev = R.step(s, { left: { target: s.ball.y }, right: { target: s.ball.y } });
    for (const e of ev) if (e.type === 'paddle') {
      returns++;
      assert.ok(near(s.ball.speed, Math.min(R.MAX_SPEED, R.SERVE_SPEED * Math.pow(R.RAMP, returns)), 1e-6));
    }
  }
  assert.equal(returns, 30);
  assert.equal(s.ball.speed, R.MAX_SPEED, 'capped');
});

test('no passing through a paddle at top speed, at any height on it', () => {
  for (const side of ['left', 'right']) for (let off = -1; off <= 1; off += 0.1) {
    const s = R.create({ mode: 'two' });
    const p = s[side];
    const dir = side === 'left' ? -1 : 1;
    // Start so the ball's front lands exactly on either side of the face over several phases.
    for (const phase of [0, 0.3, 0.7]) {
      const t = R.create({ mode: 'two' });
      const q = t[side];
      const startX = side === 'left' ? q.x + q.w + t.ball.r + 40 + phase * R.MAX_SPEED * R.STEP : q.x - t.ball.r - 40 - phase * R.MAX_SPEED * R.STEP;
      fly(t, { x: startX, y: q.y + q.h / 2 + off * (q.h / 2), vx: dir * R.MAX_SPEED, vy: 0 });
      const ev = run(t, 30, {});
      assert.ok(ev.some(e => e.type === 'paddle' && e.side === side), `${side} ${off.toFixed(1)} ${phase}: returned`);
      assert.deepEqual(t.score, { left: 0, right: 0 });
    }
    assert.ok(p);
  }
});

test('a missed ball scores for the other side; first to 7 wins; then nothing scores', () => {
  const s = R.create({ mode: 'two', rand: seeded(3) });
  const lose = side => {
    run(s, s.wait, {});
    fly(s, side === 'left' ? { x: 40, y: 5, vx: -500, vy: 0 } : { x: R.W - 40, y: 5, vx: 500, vy: 0 });
    s.left.y = s.right.y = R.H - R.PADDLE_H;
    return run(s, 20, {});
  };
  for (let k = 0; k < 6; k++) lose('left');
  assert.equal(s.score.right, 6);
  assert.equal(s.over, false);
  lose('right');
  assert.deepEqual(s.score, { left: 1, right: 6 });
  const ev = lose('left');
  assert.ok(ev.some(e => e.type === 'over' && e.side === 'right'));
  assert.equal(s.over, true);
  assert.equal(s.winner, 'right');
  fly(s, { x: 40, y: 5, vx: -500, vy: 0 });
  run(s, 50, {});
  assert.deepEqual(s.score, { left: 1, right: 7 }, 'nothing scores after the match');
});

test('two players: both paddles move at once, by keys and by pointer, within the court', () => {
  const s = R.create({ mode: 'two' });
  const l0 = s.left.y, r0 = s.right.y;
  run(s, 12, { left: { move: -1 }, right: { move: 1 } });
  assert.ok(near(s.left.y, l0 - 12 * R.PADDLE_SPEED * R.STEP, 1e-6));
  assert.ok(near(s.right.y, r0 + 12 * R.PADDLE_SPEED * R.STEP, 1e-6));
  run(s, 400, { left: { move: -1 }, right: { move: 1 } });
  assert.equal(s.left.y, 0);
  assert.equal(s.right.y, R.H - R.PADDLE_H);
  R.step(s, { left: { target: 100 }, right: { target: 9999 } });
  assert.ok(near(s.left.y + R.PADDLE_H / 2, 100));
  assert.equal(s.right.y, R.H - R.PADDLE_H);
  const ai = R.create();
  const before = ai.right.y;
  R.step(ai, { right: { target: 0 } });
  assert.ok(Math.abs(ai.right.y - before) <= R.LEVELS.medium.speed * R.STEP + 1e-9, 'with Atlas AI, the right paddle is not the player’s');
});

test('Atlas AI: never faster than its level, prediction exact, reads only the ball', () => {
  // arrival() against a step-by-step flight with walls.
  const s = R.create({ mode: 'two' });
  fly(s, { x: 100, y: 60, vx: 300, vy: -520 });
  s.right.y = -1000; s.left.y = -1000;                     // out of the way
  const start = { ball: Object.assign({}, s.ball) };
  let n = 0;
  while (s.ball.x < 600 && n++ < 2000) R.step(s, {});
  const predicted = R.arrival(start, s.ball.x);
  assert.ok(Math.abs(s.ball.y - predicted) < 1e-6, `predicted ${predicted.toFixed(3)}, flew to ${s.ball.y.toFixed(3)} after bouncing`);

  for (const level of ['easy', 'medium', 'hard']) {
    const t = R.create({ level, rand: seeded(7) });
    let y = t.right.y, most = 0;
    run(t, 3000, u => { most = Math.max(most, Math.abs(u.right.y - y)); y = u.right.y; return { left: { target: u.ball.y } }; });
    assert.ok(most <= R.LEVELS[level].speed * R.STEP + 1e-9, `${level}: at most its speed per step`);
  }
  // Same visible situation, different hidden seed for the human: AI's decision
  // depends only on its own rand and the public state.
  const a = R.create({ level: 'hard', rand: seeded(5) });
  const b = R.create({ level: 'hard', rand: seeded(5) });
  b.secret = { anything: true };
  run(a, 500, {}); run(b, 500, {});
  assert.equal(a.right.y, b.right.y);
});

test('Atlas AI levels: against the same fair player, Easy loses, Medium contests, Hard concedes least; matches end', () => {
  // A fair player: follows the ball's height, misjudging each approach by up to 70 units.
  const player = rand => { let coming = false, err = 0; return s => { const c = s.ball.vx < 0; if (c !== coming) { coming = c; err = (rand() * 2 - 1) * 70; } return { left: { target: c ? s.ball.y + err : R.H / 2 } }; }; };
  const r = {};
  for (const level of ['easy', 'medium', 'hard']) {
    r[level] = { conceded: 0, lost: 0, unfinished: 0 };
    for (let seed = 1; seed <= 10; seed++) {
      const s = R.create({ level, rand: seeded(seed * 31) });
      const h = player(seeded(seed * 97 + 5));
      let n = 0;
      while (!s.over && n++ < 120 * 60 * 10) R.step(s, h(s));
      r[level].conceded += s.score.left;
      if (s.winner === 'left') r[level].lost++;
      if (!s.over) r[level].unfinished++;
    }
  }
  const msg = JSON.stringify(r);
  assert.ok(r.easy.lost >= 8, 'Easy is beatable: ' + msg);
  assert.ok(r.medium.lost >= 1 && r.medium.lost <= 6, 'Medium is a contest: ' + msg);
  assert.ok(r.hard.conceded > 0 && r.hard.conceded < r.medium.conceded && r.medium.conceded < r.easy.conceded, msg);
  assert.ok(r.easy.unfinished + r.medium.unfinished + r.hard.unfinished === 0, 'every match finished within ten minutes');
});
