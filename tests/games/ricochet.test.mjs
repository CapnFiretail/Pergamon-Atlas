// Ricochet (PergamonAtlas.V1/scripts/games/ricochet/): thousands of arenas (one size,
// connected, no dead ends, fair and unalike), tanks (weight, walls, each other),
// shells (exact bounces, lifetime, limit, their own tank), rounds (points, draws,
// restarts), the same match at every frame rate, and Atlas AI (finds the other tank,
// dodges, banks, plays by a player's rules). Deterministic: a seeded generator.
//
//   node --test "tests/games/ricochet.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const at = f => '../../PergamonAtlas.V1/scripts/games/' + f;
const M = require(at('ricochet/maze.js')), R = require(at('ricochet/rules.js')), { createAI } = require(at('ricochet/ai.js'));
const { createClock } = require(at('arcade/clock.js'));

function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const live = (seed = 1, mode = 'two') => { const m = R.create({ mode, rand: seeded(seed) }); while (m.phase !== 'live') R.step(m, [{}, {}]); return m; };
// An arena with only its outer walls and those given, tanks placed by the test.
function field(walls = [], a = {}, b = {}) {
  const m = live();
  const arena = m.arena;
  arena.walls = arena.walls.slice(0, 4).concat(walls);
  arena.cells = arena.cells.map(c => c.map(() => arena.walls));
  for (const side of [arena.east, arena.south]) for (const c of side) c.fill(false);
  Object.assign(m.tanks[0], { x: 200, y: 300, a: 0 }, a);
  Object.assign(m.tanks[1], { x: 900, y: 550, a: 0 }, b);
  return m;
}
const run = (m, n, i0 = {}, i1 = {}) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...R.step(m, [i0, i1])); return ev; };
const secs = s => Math.round(s / R.STEP);
const inWall = m => m.tanks.some(t => t.alive && M.near(m.arena, t.x, t.y).some(w => { const p = R.push(R.boxOf(t), R.wallBox(w)); return p && Math.hypot(p.x, p.y) > 0.05; }));

test('arenas: 4,000 of one size, connected, no dead ends, with fair starts and both kinds of ground', () => {
  const seen = new Set(), styles = {}, walls = [];
  for (let i = 1; i <= 4000; i++) {
    const a = M.generate(seeded(i * 7919));
    assert.deepEqual(a.walls.slice(0, 4).map(w => [w.x, w.y, w.w, w.h]), [[0, 0, M.W, 10], [0, M.H - 10, M.W, 10], [0, 0, 10, M.H], [M.W - 10, 0, 10, M.H]]);
    const d = M.distances(a, 0, 0);
    for (let c = 0; c < M.COLS; c++) for (let r = 0; r < M.ROWS; r++) {
      assert.ok(d[c][r] >= 0, `arena ${i}: every cell can be reached`);
      assert.ok(M.open(a, c, r).length >= 2, `arena ${i}: no dead end`);
    }
    const [p, q] = a.spawns.map(s => M.cellOf(s.x, s.y));
    assert.ok(M.distances(a, p.c, p.r)[q.c][q.r] >= 7, `arena ${i}: starts far apart by road`);
    assert.equal(M.open(a, p.c, p.r).length, M.open(a, q.c, q.r).length, `arena ${i}: starts equally exposed`);
    assert.ok(!M.sight(a, a.spawns[0].x, a.spawns[0].y, a.spawns[1].x, a.spawns[1].y, 1), `arena ${i}: starts out of sight`);
    for (const s of a.spawns) assert.ok(M.sight(a, s.x, s.y, s.x + Math.cos(s.a) * 100, s.y + Math.sin(s.a) * 100, 23), `arena ${i}: a tank starts facing a way it can drive`);
    const g = M.ground(a);
    assert.ok(g.rooms >= 2 && g.passages >= 6, `arena ${i}: open ground and passages`);
    seen.add(JSON.stringify([a.east, a.south]));
    styles[a.style] = (styles[a.style] || 0) + 1;
    walls.push(M.count(a));
  }
  assert.equal(seen.size, 4000, 'no layout twice');
  assert.deepEqual(Object.keys(styles).sort(), Object.keys(M.STYLES).sort());
  assert.ok(Math.min(...walls) >= 23 && Math.max(...walls) <= 36 && new Set(walls).size > 12, 'dense and sparse ones');
});

test('mirror arenas are the same from either end', () => {
  let n = 0;
  for (let i = 1; n < 100; i++) {
    const a = M.generate(seeded(i * 31));
    if (a.style !== 'mirror') continue;
    n++;
    for (let c = 0; c < M.COLS - 1; c++) for (let r = 0; r < M.ROWS; r++) assert.equal(a.east[c][r], a.east[M.COLS - 2 - c][M.ROWS - 1 - r]);
    assert.ok(near(a.spawns[0].x + a.spawns[1].x, M.W) && near(a.spawns[0].y + a.spawns[1].y, M.H));
  }
});

test('a tank gathers speed, brakes to a stop, reverses more slowly, and turns on the spot', () => {
  const m = field();
  const t = m.tanks[0];
  run(m, 6, { forward: true });
  assert.ok(t.v > 20 && t.v < R.TANK.forward / 2, 'not at once');
  run(m, secs(0.4), { forward: true });
  assert.ok(near(t.v, R.TANK.forward));
  const x = t.x;
  run(m, secs(0.3));
  assert.ok(t.v === 0 && t.x - x > 4 && t.x - x < 20, 'a short glide');
  run(m, secs(0.4), { back: true });
  assert.ok(near(t.v, -R.TANK.back));
  run(m, secs(0.3));
  const p = { x: t.x, y: t.y, a: t.a };
  run(m, secs(0.5), { right: true });
  assert.ok(t.a > p.a + 1 && near(t.x, p.x) && near(t.y, p.y));
  const a = t.a;
  run(m, secs(0.5), { left: true, right: true });
  assert.ok(Math.abs(t.a - a) < 0.25, 'both turning keys cancel');
});

test('walls: a tank stops at them, slides along them, and is never inside one', () => {
  const m = field([{ x: 400, y: 0, w: 10, h: 610 }]);
  run(m, secs(3), { forward: true });
  assert.ok(near(m.tanks[0].x, 400 - R.TANK.hl, 0.1), 'nose against the wall');
  const s = field([{ x: 400, y: 0, w: 10, h: 610 }], { a: 0.9 });
  run(s, secs(1.2), { forward: true });
  assert.ok(s.tanks[0].y > 380, 'it slides on along it');
  // Two tanks driven at random for ten minutes in fifty mazes, ramming included.
  const r = seeded(77);
  for (let k = 0; k < 50; k++) {
    const g = live(k + 100);
    let i0 = {}, i1 = {};
    for (let n = 0; n < secs(12); n++) {
      if (n % 20 === 0) [i0, i1] = [0, 1].map(() => { const q = r(); return { forward: q < 0.7, back: q > 0.8, left: r() < 0.4, right: r() < 0.4 }; });
      R.step(g, [i0, i1]);
      assert.ok(!inWall(g), `maze ${k}: no tank in a wall`);
      const p = R.push(R.boxOf(g.tanks[0]), R.boxOf(g.tanks[1]));
      assert.ok(!p || Math.hypot(p.x, p.y) < 0.1, `maze ${k}: no tank in another`);
    }
  }
});

test('tanks push each other and neither passes through', () => {
  const m = field([], { x: 300, y: 300 }, { x: 380, y: 300, a: Math.PI });
  run(m, secs(1), { forward: true });
  assert.ok(m.tanks[1].x > 400 && m.tanks[1].x - m.tanks[0].x >= 2 * R.TANK.hl - 0.1, 'the other is pushed along');
  run(m, secs(6), { forward: true });
  assert.ok(m.tanks[1].x <= M.W - 10 - R.TANK.hl + 0.1, 'up to the wall and no farther');
});

test('shells: a constant speed, exact bounces, seven seconds, then gone', () => {
  const m = field([], { x: 200, y: 200, a: 0.6 }, { x: 60, y: 560 });
  m.tanks[1].x = m.tanks[1].y = -500;                        // nobody to hit
  R.step(m, [{ fire: true }, {}]);
  const b = m.shells[0];
  let speed = 0, bounces = 0;
  const vx = Math.abs(b.vx), vy = Math.abs(b.vy);
  m.tanks[0].x = m.tanks[0].y = -500;
  const ev = [];
  for (let i = 0; i < secs(R.SHELL.life) - 3; i++) {
    ev.push(...R.step(m, [{}, {}]));
    if (!m.shells.length) break;
    assert.ok(near(Math.abs(b.vx), vx) && near(Math.abs(b.vy), vy), 'angle in, angle out');
    assert.ok(b.x > 10 && b.x < M.W - 10 && b.y > 10 && b.y < M.H - 10, 'never past a wall');
    speed = Math.hypot(b.vx, b.vy);
  }
  bounces = ev.filter(e => e.type === 'ricochet').length;
  assert.ok(near(speed, R.SHELL.speed) && bounces >= 3 && bounces === b.bounces);
  assert.ok(run(m, 6).some(e => e.type === 'expire') && !m.shells.length);
  assert.deepEqual(m.score, [0, 0]);
});

test('a bank shot goes where the mirror says', () => {
  // From (200,300) off the top wall's face (y 10 + the shell's radius) to (600,300).
  const face = 10 + R.SHELL.r;
  const m = field([], { x: 200, y: 300, a: Math.atan2(-(300 - face), 200) }, { x: 600, y: 300, a: 0 });
  const ev = [];
  R.step(m, [{ fire: true }, {}]);
  while (m.shells.length) ev.push(...R.step(m, [{}, {}]));
  assert.equal(ev.filter(e => e.type === 'ricochet').length, 1);
  assert.deepEqual(ev.filter(e => e.type === 'destroy').map(e => [e.side, e.by]), [[1, 0]]);
});

test('five shells at a time and a pause between them; a press just too early still fires', () => {
  const m = field([], { x: 100, y: 300, a: -Math.PI / 2 + 0.2 }, { x: 60, y: 560 });
  let fired = 0, first = null, second = null;
  for (let i = 0; i < secs(1.6); i++) for (const e of R.step(m, [{ fire: true }, {}])) if (e.type === 'fire') { fired++; if (fired === 1) first = i; if (fired === 2) second = i; }
  assert.ok(m.tanks[0].alive, 'it lived to fire them all');
  assert.equal(fired, R.SHELL.max);
  assert.ok(R.active(m, 0) <= R.SHELL.max);
  assert.ok(second - first >= secs(R.SHELL.cooldown), 'not faster than the cooldown');
  const q = field([], { x: 100, y: 300, a: 0.3 });
  R.step(q, [{ fire: true }, {}]);
  run(q, secs(R.SHELL.cooldown) - 8);
  R.step(q, [{ fire: true }, {}]);
  assert.equal(R.active(q, 0), 1);
  run(q, 12);
  assert.equal(R.active(q, 0), 2);
  run(q, secs(0.5));
  assert.equal(R.active(q, 0), 2, 'one press, one shell');
});

test('your own shell: harmless as it leaves, deadly once it is back; never through a wall', () => {
  const m = field([], { x: 300, y: 300, a: 0 }, { x: 900, y: 80 });
  R.step(m, [{ fire: true }, {}]);
  run(m, secs(0.5), { forward: true });
  assert.ok(m.tanks[0].alive, 'driving after it is safe');
  const back = field([], { x: 300, y: 300, a: Math.PI }, { x: 900, y: 80 });
  R.step(back, [{ fire: true }, {}]);
  const ev = run(back, secs(2.5));
  assert.deepEqual(ev.filter(e => e.type === 'destroy').map(e => [e.side, e.by]), [[0, 0]]);
  assert.deepEqual(back.score, [0, 1], 'the point is the other player’s');
  const flush = field([{ x: 400, y: 0, w: 10, h: 610 }], { x: 400 - R.TANK.hl, y: 300, a: 0 }, { x: 460, y: 300 });
  R.step(flush, [{ fire: true }, {}]);
  run(flush, secs(0.3));
  assert.ok(!flush.tanks[0].alive && flush.tanks[1].alive, 'a barrel against a wall fires back, not through');
});

test('rounds: one point, then a new arena by itself, the score kept', () => {
  const m = field([], { x: 300, y: 300, a: 0 }, { x: 600, y: 300 });
  const old = m.arena;
  R.step(m, [{ fire: true }, {}]);
  const ev = run(m, secs(1.4));
  assert.equal(ev.filter(e => e.type === 'over').length, 1);
  assert.deepEqual([m.score, m.phase, m.winner, m.shells.length], [[1, 0], 'over', 0, 0]);
  const x = m.tanks[0].x;
  run(m, secs(0.2), { forward: true, fire: true });
  assert.ok(m.tanks[0].x > x && m.shells.length === 0, 'the winner may drive, not fire');
  const more = run(m, secs(R.OVER));
  assert.ok(more.some(e => e.type === 'round') && m.arena !== old && m.round === 2 && m.tanks.every(t => t.alive));
  assert.deepEqual(m.score, [1, 0]);
  const p = { ...m.tanks[0] };
  if (m.phase === 'ready') { R.step(m, [{ forward: true, fire: true }, {}]); assert.ok(m.tanks[0].x === p.x && !m.shells.length, 'nobody moves in the count-in'); }
});

test('both hit together, or within a moment: a draw, no point, whichever tank is which', () => {
  for (const gap of [0, 6, 10]) for (const first of [0, 1]) {
    const m = field([], { x: 300, y: 300, a: 0 }, { x: 600, y: 300, a: Math.PI });
    // Two shells on lines of their own, one `gap` steps behind.
    const mk = (owner, x, y, vx) => ({ id: owner + 1, owner, x, y, vx, vy: 0, age: 0, bounces: 0, armed: true });
    m.shells = [mk(0, 500 - (first === 0 ? 0 : gap * R.STEP * R.SHELL.speed), 306, R.SHELL.speed), mk(1, 400 + (first === 1 ? 0 : gap * R.STEP * R.SHELL.speed), 294, -R.SHELL.speed)];
    const ev = run(m, secs(1));
    assert.equal(ev.filter(e => e.type === 'destroy').length, 2, `gap ${gap}`);
    assert.deepEqual(ev.filter(e => e.type === 'over').map(e => e.winner), [null]);
    assert.deepEqual(m.score, [0, 0]);
  }
});

test('Restart Round: a new arena for the same round, no point, the score kept', () => {
  const m = live(9);
  m.score = [3, 2]; m.round = 6;
  R.step(m, [{ fire: true }, {}]);
  const old = m.arena;
  R.restartRound(m);
  assert.ok(m.arena !== old && m.phase === 'ready' && !m.shells.length);
  assert.deepEqual([m.score, m.round], [[3, 2], 6]);
  // In the moment between a hit and the decision, too.
  const h = field([], { x: 300, y: 300, a: 0 }, { x: 600, y: 300 });
  R.step(h, [{ fire: true }, {}]);
  while (h.tanks[1].alive) R.step(h, [{}, {}]);
  assert.equal(h.phase, 'live');
  R.restartRound(h);
  assert.deepEqual([h.score, h.round], [[0, 0], 1]);
});

test('the same match at 30, 60, 75, 144 and 240 frames a second', () => {
  const play = hz => {
    let cb = null, t = 0, n = 0;
    const m = R.create({ mode: 'two', rand: seeded(4) });
    const c = createClock({ raf: f => { cb = f; return 1; }, caf: () => { cb = null; }, maxSteps: 8, onTick: () => { n++; if (n <= 600) R.step(m, [{ forward: n % 200 < 120, right: n % 90 < 30, fire: n % 50 === 0 }, { back: n % 150 < 70, left: n % 70 < 30, fire: n % 64 === 0 }]); } });
    c.start(R.STEP * 1000);
    while (t < 5200) { const f = cb; cb = null; f(t); t += 1000 / hz; }
    assert.ok(Math.abs(n - 5200 / (R.STEP * 1000)) < 8, `${hz} Hz keeps real time (${n} steps)`);
    return JSON.stringify([m.tanks, m.shells.map(b => [b.x, b.y]), m.score, m.round]);
  };
  const want = play(60);
  for (const hz of [30, 75, 144, 240]) assert.equal(play(hz), want, `${hz} Hz`);
});

test('Atlas AI finds and beats a tank that does nothing, in forty mazes', () => {
  const m = R.create({ mode: 'ai', rand: seeded(12) }), ai = createAI({ side: 1, rand: seeded(13) });
  const times = [];
  for (let t = 0; times.length < 40; t++) {
    assert.ok(t < secs(45), `round ${m.round}: it gets there`);
    for (const e of R.step(m, [{}, ai.input(m)])) if (e.type === 'round') { times.push(t * R.STEP); t = 0; ai.reset(); }
  }
  assert.ok(m.score[1] >= 34, `it wins (${m.score})`);
  assert.ok(m.score[0] + 0 <= 6, 'and seldom hits itself');
});

test('Atlas AI dodges better than standing still, but can be hit', () => {
  // A shell comes straight at it down an open field, in time to be noticed.
  let hit = 0;
  const n = 60;
  for (let k = 0; k < n; k++) {
    const r = seeded(500 + k), a = r() * 6.28;
    const m = field([], { x: 60, y: 60 }, { x: 500, y: 300, a: r() * 6.28 - 3.14 });
    const ai = createAI({ side: 1, rand: r });
    m.tanks[0].x = 60;
    m.shells = [{ id: 1, owner: 0, x: 500 - Math.cos(a) * 230, y: 300 - Math.sin(a) * 230, vx: Math.cos(a) * R.SHELL.speed, vy: Math.sin(a) * R.SHELL.speed, age: 0, bounces: 0, armed: true }];
    for (let i = 0; i < secs(1.1) && m.tanks[1].alive; i++) { const q = ai.input(m); q.fire = false; R.step(m, [{}, q]); }
    if (!m.tanks[1].alive) hit++;
  }
  assert.ok(hit < n * 0.5, `most are dodged (${hit} of ${n} hit)`);
  assert.ok(hit > 0, 'not all');
});

test('Atlas AI banks shots at a tank it has no straight line to, with nothing but a player’s keys', () => {
  const r = seeded(99), m = R.create({ rand: r }), ai = createAI({ side: 1, rand: r });
  let banked = 0, off = 0;
  const keys = new Set();
  while (m.round <= 40) {
    const q = ai.input(m);
    Object.keys(q).forEach(k => keys.add(k));
    for (const e of R.step(m, [{}, q])) {
      if (e.type === 'fire' && !M.sight(m.arena, m.tanks[1].x, m.tanks[1].y, m.tanks[0].x, m.tanks[0].y, 1)) banked++;
      if (e.type === 'destroy' && e.side === 0 && e.by === 1 && !M.sight(m.arena, m.tanks[1].x, m.tanks[1].y, e.x, e.y, 1)) off++;
      if (e.type === 'round') ai.reset();
    }
    assert.ok(R.active(m, 1) <= R.SHELL.max);
  }
  assert.deepEqual([...keys].sort(), ['back', 'fire', 'forward', 'left', 'right']);
  assert.ok(banked >= 10 && off >= 5, `it tries them and they work (${banked} fired, ${off} hits)`);
});
