// Snake (PergamonAtlas.V1/scripts/games/snake/): the rules (movement, growth,
// steering and rapid input, walls and the body, food, score, a full field,
// speeds), the clock (one loop, steady timing whatever the frame rate, pause,
// resume, restart, no catching up) driven by a fake frame scheduler, the
// personal best's storage, and that the deliberate glitches of commit 4d1a172
// are gone. Deterministic: random choices come from a seeded generator.
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const R = require('../../PergamonAtlas.V1/scripts/games/snake/rules.js');
const { createClock } = require('../../PergamonAtlas.V1/scripts/games/arcade/clock.js');
const Best = require('../../PergamonAtlas.V1/scripts/games/arcade/best.js').createBest('sn-hi');
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'PergamonAtlas.V1');

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const at = (s, x, y) => Object.assign({}, s, { food: { x, y } });
const head = s => s.snake[0];

// ── Rules ──────────────────────────────────────────────────────────────────
test('a new game: a snake of three heading right on the middle row, food on a free square', () => {
  const s = R.create(seeded(1));
  assert.deepEqual([s.cols, s.rows, R.COLS, R.ROWS], [24, 15, 24, 15]);
  assert.deepEqual(s.snake, [{ x: 8, y: 7 }, { x: 7, y: 7 }, { x: 6, y: 7 }]);
  assert.deepEqual([s.dir, s.score, s.over, s.queue], ['right', 0, null, []]);
  assert.ok(!s.snake.some(p => p.x === s.food.x && p.y === s.food.y), 'food is not on the snake');
  assert.ok(s.food.x >= 0 && s.food.x < 24 && s.food.y >= 0 && s.food.y < 15);
});

test('it moves one square a step, keeps its length, and grows by one when it eats', () => {
  let s = at(R.create(seeded(2)), 0, 0);
  const before = s;
  s = R.step(s);
  assert.deepEqual(head(s), { x: 9, y: 7 });
  assert.equal(s.snake.length, 3);
  assert.deepEqual(before.snake[0], { x: 8, y: 7 }, 'the old state is untouched');
  s = at(s, 10, 7);
  s = R.step(s, seeded(3));
  assert.deepEqual([head(s), s.snake.length, s.score, s.eaten, s.ate], [{ x: 10, y: 7 }, 4, R.POINTS, 1, true]);
  assert.equal(R.POINTS, 10);
  assert.ok(!s.snake.some(p => p.x === s.food.x && p.y === s.food.y), 'new food lands on a free square');
  s = R.step(s);
  assert.deepEqual([s.snake.length, s.ate], [4, false]);
});

test('steering: no reversing, no repeats, two quick turns between steps both count', () => {
  let s = R.create(seeded(4));
  assert.equal(R.steer(s, 'left'), s, 'reversing is ignored');
  assert.equal(R.steer(s, 'right'), s, 'the same way is ignored');
  assert.equal(R.steer(s, 'sideways'), s, 'not a direction');
  s = R.steer(s, 'up');
  s = R.steer(s, 'left');                                  // up then left, before the next step
  assert.deepEqual(s.queue, ['up', 'left']);
  assert.deepEqual(R.steer(s, 'down').queue, ['up', 'left'], 'at most two wait');
  s = R.step(s);
  assert.deepEqual([head(s), s.dir], [{ x: 8, y: 6 }, 'up']);
  s = R.step(s);
  assert.deepEqual([head(s), s.dir], [{ x: 7, y: 6 }, 'left']);
  // Two quick presses can't fold it back: right then left in one step.
  let t = R.create(seeded(5));
  t = R.steer(R.steer(t, 'up'), 'down');
  assert.deepEqual(t.queue, ['up'], 'down reverses the queued up');
  // A rapid burst: only valid turns survive, and the snake never dies of it.
  let u = R.create(seeded(6));
  for (const d of ['up', 'down', 'left', 'right', 'up', 'left', 'down']) u = R.steer(u, d);
  u = R.step(R.step(u));
  assert.equal(u.over, null);
});

test('walls and the body end the game; the square the tail leaves is free', () => {
  let s = R.create(seeded(7));
  for (let k = 0; k < 15; k++) s = R.step(at(s, 0, 0));
  assert.deepEqual([head(s).x, s.over], [23, null], 'at the right edge');
  s = R.step(at(s, 0, 0));
  assert.equal(s.over, 'wall');
  assert.equal(R.step(s), s, 'a finished game stays finished');
  assert.equal(R.steer(s, 'up'), s);
  for (const [dir, steps] of [['up', 7], ['down', 7]]) {
    let t = R.steer(at(R.create(seeded(8)), 0, 0), dir);
    for (let k = 0; k < steps + 1; k++) t = R.step(at(t, 0, 0));
    assert.equal(t.over, 'wall', dir);
  }
  // A snake of seven turning into its own body (not its tail): body.
  const body = { cols: 24, rows: 15, snake: [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 3, y: 5 }, { x: 3, y: 6 }, { x: 4, y: 6 }, { x: 5, y: 6 }, { x: 6, y: 6 }], dir: 'right', queue: ['down'], food: { x: 20, y: 0 }, score: 0, eaten: 0, steps: 0, ate: false, over: null };
  assert.equal(R.step(body).over, 'self');
  // Chasing its own tail in a tight loop is allowed: the tail moves on.
  const loop = { cols: 24, rows: 15, snake: [{ x: 5, y: 5 }, { x: 5, y: 6 }, { x: 4, y: 6 }, { x: 4, y: 5 }], dir: 'up', queue: ['left'], food: { x: 20, y: 0 }, score: 0, eaten: 0, steps: 0, ate: false, over: null };
  const moved = R.step(loop);
  assert.deepEqual([moved.over, head(moved)], [null, { x: 4, y: 5 }]);
  // But not when it is growing: the tail stays.
  assert.equal(R.step(Object.assign({}, loop, { food: { x: 4, y: 5 } })).over, 'self');
});

test('food is only ever placed on free squares, whatever the random number', () => {
  // Snakes of many lengths laid along a back-and-forth route, food just ahead:
  // after eating, the new food must be on a square the snake doesn't cover.
  const route = [];
  for (let y = 0; y < 15; y++) for (let k = 0; k < 24; k++) route.push({ x: y % 2 ? 23 - k : k, y });
  const way = (a, b) => (b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up');
  for (let n = 3; n < 355; n += 29) for (const r of [0, 0.3, 0.6, 0.999999]) {
    const snake = route.slice(0, n).reverse();
    const s = { cols: 24, rows: 15, snake, dir: way(route[n - 2], route[n - 1]), queue: [], food: route[n], score: 0, eaten: 0, steps: 0, ate: false, over: null };
    const next = R.step(R.steer(s, way(route[n - 1], route[n])), () => r);
    assert.equal(next.ate, true, `length ${n}: it eats`);
    assert.ok(next.food && !next.snake.some(p => p.x === next.food.x && p.y === next.food.y), `length ${n}, rand ${r}: food on a free square`);
    assert.equal(R.freeCells(next).length, 24 * 15 - n - 1);
  }
  assert.equal(R.freeCells(R.create(seeded(9))).length, 24 * 15 - 3);
});

test('filling the whole field is a win: no food left, the game ends', () => {
  // A 3 × 2 field, snake of 5, food on the last square.
  const s = { cols: 3, rows: 2, snake: [{ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], dir: 'right', queue: [], food: { x: 2, y: 1 }, score: 40, eaten: 4, steps: 0, ate: false, over: null };
  const full = R.step(s);
  assert.deepEqual([full.over, full.food, full.snake.length, full.score], ['full', null, 6, 50]);
  assert.equal(R.freeCells(full).length, 0);
  // A 4 × 3 field played to the end along a route through every square: the
  // snake eats every food, never dies, and finishes with the field full.
  const tour = [[0, 0], [0, 1], [0, 2], [1, 2], [1, 1], [2, 1], [2, 2], [3, 2], [3, 1], [3, 0], [2, 0], [1, 0]];
  const way = (a, b) => (b[0] > a[0] ? 'right' : b[0] < a[0] ? 'left' : b[1] > a[1] ? 'down' : 'up');
  const rand = seeded(10);
  let t = { cols: 4, rows: 3, snake: [{ x: 1, y: 1 }, { x: 1, y: 2 }, { x: 0, y: 2 }], dir: 'up', queue: [], food: null, score: 0, eaten: 0, steps: 0, ate: false, over: null };
  t.food = R.freeCells(t)[0];
  for (let k = 0; k < 500 && !t.over; k++) {
    const i = tour.findIndex(([x, y]) => x === head(t).x && y === head(t).y);
    t = R.step(R.steer(t, way(tour[i], tour[(i + 1) % tour.length])), rand);
  }
  assert.deepEqual([t.over, t.snake.length, t.eaten, t.food], ['full', 12, 9, null]);
});

test('three fixed speeds; eating never changes the speed', () => {
  assert.deepEqual(Object.keys(R.SPEEDS), ['slow', 'medium', 'fast']);
  assert.ok(R.SPEEDS.slow > R.SPEEDS.medium && R.SPEEDS.medium > R.SPEEDS.fast);
  assert.deepEqual(R.SPEEDS, { slow: 180, medium: 125, fast: 85 });
  let s = R.create(seeded(11));
  const keys = Object.keys(s).sort();
  s = R.step(at(s, 9, 7));
  assert.ok(!('speed' in s) && !('interval' in s), 'the state holds no speed to change');
  assert.deepEqual(Object.keys(s).sort(), keys);
});

// ── Clock ──────────────────────────────────────────────────────────────────
// A fake frame scheduler: frames are run by advancing time.
function frames() {
  let now = 0, nextId = 1;
  const queue = new Map();
  return {
    raf: cb => { const id = nextId++; queue.set(id, cb); return id; },
    caf: id => { queue.delete(id); },
    pending: () => queue.size,
    run(ms, every) {                                     // frames every `every` ms for `ms`
      for (let t = 0; t < ms; t += every) {
        now += every;
        const due = [...queue.entries()];
        queue.clear();
        due.forEach(([, cb]) => cb(now));
      }
    },
    skip(ms) { now += ms; }
  };
}

test('one step per interval, whatever the display refresh rate', () => {
  for (const hz of [30, 60, 120, 144]) {
    const f = frames();
    let ticks = 0;
    const c = createClock({ onTick: () => ticks++, raf: f.raf, caf: f.caf });
    c.start(125);
    f.run(5000, 1000 / hz);
    assert.ok(Math.abs(ticks - 40) <= 1, `${hz}Hz: ${ticks} steps in 5s at 125ms`);
    assert.equal(f.pending(), 1, `${hz}Hz: exactly one frame scheduled`);
  }
});

test('starting again never leaves a second loop running', () => {
  const f = frames();
  let ticks = 0;
  const c = createClock({ onTick: () => ticks++, raf: f.raf, caf: f.caf });
  for (let k = 0; k < 5; k++) c.start(100);              // rapid restarts
  assert.equal(f.pending(), 1);
  f.run(1000, 16);
  assert.ok(ticks >= 9 && ticks <= 10, `one loop's worth of steps: ${ticks}`);
  // Restart while paused, and from inside a step.
  c.pause(); c.start(100);
  assert.equal(f.pending(), 1);
  let n = 0;
  const d = createClock({ onTick: () => { n++; if (n === 3) d.start(100); }, raf: f.raf, caf: f.caf });
  d.start(100);
  f.run(1000, 16);
  assert.ok(f.pending() <= 2, 'one frame for each clock');
});

test('pause stops steps; resume carries on without making up the paused time', () => {
  const f = frames();
  let ticks = 0;
  const c = createClock({ onTick: () => ticks++, raf: f.raf, caf: f.caf });
  c.start(100);
  f.run(1000, 10);
  const before = ticks;
  c.pause();
  assert.deepEqual([c.state, f.pending()], ['paused', 0]);
  f.run(5000, 10);
  f.skip(60000);                                           // a minute in a hidden tab
  assert.equal(ticks, before, 'nothing while paused');
  c.resume();
  f.run(300, 10);
  assert.ok(ticks - before <= 3, `no catching up after resuming: ${ticks - before} steps in 0.3s`);
  c.resume();
  assert.equal(f.pending(), 1, 'resuming twice adds no loop');
  c.stop();
  assert.deepEqual([c.state, f.pending()], ['stopped', 0]);
  const stopped = ticks;
  f.run(1000, 10);
  assert.equal(ticks, stopped);
});

test('a long stall advances at most two steps, never a burst', () => {
  const f = frames();
  let ticks = 0;
  const c = createClock({ onTick: () => ticks++, raf: f.raf, caf: f.caf });
  c.start(100);
  f.run(32, 16);
  const before = ticks;
  f.skip(2000);                                            // the main thread was busy for 2s
  f.run(16, 16);
  assert.ok(ticks - before <= 2, `${ticks - before} steps after a 2s stall`);
});

test('a step that ends the game stops the clock at once', () => {
  const f = frames();
  let ticks = 0;
  const c = createClock({ onTick: () => { ticks++; if (ticks === 2) c.stop(); }, raf: f.raf, caf: f.caf });
  c.start(50);
  f.run(1000, 16);
  assert.deepEqual([ticks, c.state, f.pending()], [2, 'stopped', 0]);
});

// ── Personal best ──────────────────────────────────────────────────────────
function storage(initial) {
  const data = new Map(Object.entries(initial || {}));
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), data };
}

test('the personal best uses the existing key, and survives bad or missing storage', () => {
  assert.equal(Best.KEY, 'sn-hi');
  assert.equal(Best.read(storage({ 'sn-hi': '230' })), 230, 'an earlier best carries over');
  for (const bad of ['', 'abc', '-5', '1e9999', '12.5', 'NaN', '99999999999', ' ']) assert.equal(Best.read(storage({ 'sn-hi': bad })), 0, JSON.stringify(bad));
  assert.equal(Best.read(storage()), 0);
  const s = storage({ 'sn-hi': '50' });
  assert.equal(Best.write(40, s), false, 'not a new best');
  assert.equal(Best.write(60, s), true);
  assert.equal(s.data.get('sn-hi'), '60');
  for (const bad of [0, -10, 1.5, NaN, Infinity]) assert.equal(Best.write(bad, s), false);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(Best.read(broken), 0);
  assert.equal(Best.write(100, broken), false);
  const full = { getItem: () => null, setItem() { throw new Error('QuotaExceededError'); } };
  assert.equal(Best.write(100, full), false);
});

// ── The deliberate glitches are gone ───────────────────────────────────────
test('no trace of the deliberate glitches (commit 4d1a172) in the page or its scripts', () => {
  const files = ['games/snake/index.html', 'scripts/games/snake/rules.js', 'scripts/games/arcade/clock.js', 'scripts/games/snake/game.js', 'scripts/games/arcade/best.js', 'scripts/games/arcade/shell.js'];
  for (const f of files) {
    const src = readFileSync(path.join(SITE, f), 'utf8');
    for (const mark of ['_syncAccum', '_renderDebt', '_prevEatTick', '_tickN', '0xFFFF', 'setInterval']) {
      assert.ok(!src.includes(mark), `${f} has no ${mark}`);
    }
  }
  const page = readFileSync(path.join(SITE, 'games/snake/index.html'), 'utf8');
  assert.ok(!/<style>/.test(page), 'no inline styles');
  assert.deepEqual(page.match(/<script>[^<]*<\/script>/g), ["<script>loadSnippets('Games');</script>"], 'no inline game script');
});
