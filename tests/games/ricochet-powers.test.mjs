// Ricochet's power-ups (PergamonAtlas.V1/scripts/games/ricochet/powers.js): each one's
// effect and how it meets the others, where pickups appear (reachable, fair), what may
// appear, that a round's end clears everything, that without them nothing of theirs is
// there, and Atlas AI taking and using them. Deterministic: a seeded generator. Ordinary
// play is tests/games/ricochet.test.mjs.
//
//   node --test "tests/games/ricochet-powers.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const at = f => '../../PergamonAtlas.V1/scripts/games/ricochet/' + f;
const M = require(at('maze.js')), R = require(at('rules.js')), P = require(at('powers.js')), { createAI } = require(at('ai.js'));

function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const secs = s => Math.round(s / R.STEP);
const match = (seed = 1, powers = null, mode = 'two') => { const m = R.create({ mode, rand: seeded(seed), powers }); while (m.phase !== 'live') R.step(m, [{}, {}]); return m; };
// Only the inner walls given ([c, r, 'east' | 'south']); tanks where the test wants them.
function field(walls = [], a = {}, b = {}) {
  const m = match();
  for (const side of [m.arena.east, m.arena.south]) for (const c of side) c.fill(false);
  m.arena.east[0][0] = true;
  for (const [c, r, side] of walls) m.arena[side][c][r] = true;
  M.demolish(m.arena, { c: 0, r: 0, tall: true });
  Object.assign(m.tanks[0], { x: 255, y: 255, a: 0 }, a);
  Object.assign(m.tanks[1], { x: 855, y: 555, a: 0 }, b);
  return m;
}
const run = (m, s, i0 = {}, i1 = {}) => { const ev = []; for (let i = 0; i < secs(s); i++) ev.push(...R.step(m, [i0, i1])); return ev; };
const press = (m, side = 0) => R.step(m, side ? [{}, { fire: true }] : [{ fire: true }, {}]);
// Given and used at once, by the special key.
const use = (m, side, id) => { R.give(m, side, id); return R.step(m, side ? [{}, { special: true }] : [{ special: true }, {}]); };
const of = (ev, type) => ev.filter(e => e.type === type);
const inWall = (m, t) => M.near(m.arena, t.x, t.y).some(w => { const p = R.push(R.boxOf(t), R.wallBox(w)); return p && Math.hypot(p.x, p.y) > 0.05; });

test('the roster: ids, kinds, a line about each, and a time or a number of presses', () => {
  assert.equal(new Set(P.ROSTER.map(p => p.id)).size, P.ROSTER.length);
  for (const p of P.ROSTER) {
    assert.ok(['offensive', 'defensive', 'mobility', 'tactical'].includes(p.kind) && p.name && p.text.length < 80 && p.weight > 0, p.id);
    assert.ok(p.slot === 'weapon' || p.slot === 'special' ? p.ammo > 0 : p.slot === 'effect' && p.time > 0, p.id);
  }
  for (const k of ['offensive', 'defensive', 'mobility', 'tactical']) assert.ok(P.ROSTER.filter(p => p.kind === k).length >= 3, k);
});

test('without power-ups nothing appears and nothing is carried', () => {
  for (const powers of [null, { spawn: false, on: {} }]) {
    const m = match(3, powers);
    const ev = run(m, 20);
    assert.ok(!m.items.length && !of(ev, 'spawn').length && m.tanks.every(t => !t.weapon && !t.effect && !t.special));
  }
});

test('the special key: nothing without something to use; it never fires; the fire key never uses it', () => {
  const m = field();
  assert.equal(R.step(m, [{ special: true }, { special: true }]).length, 0);
  for (const p of P.ROSTER.filter(q => q.slot === 'special')) {
    const q = field();
    R.give(q, 0, p.id);
    assert.ok(q.tanks[0].special.id === p.id && !q.tanks[0].effect && !q.clouds.length && !q.tanks[0].swap, `${p.id} waits`);
    assert.equal(of(press(q), 'fire').length, 1);
    assert.equal(q.tanks[0].special.ammo, p.ammo, `${p.id}: fire is a plain shot`);
    q.shells = [];
    const ev = R.step(q, [{ special: true }, {}]);
    assert.ok(!of(ev, 'fire').length && !q.shells.length && ev.length, `${p.id}: used, no shell`);
    assert.equal(q.tanks[0].special ? q.tanks[0].special.ammo : 0, p.ammo - 1);
  }
});

test('pickups: reachable, no nearer one tank than the other, never on top of each other, only those allowed', () => {
  let n = 0;
  const seen = {};
  for (let k = 1; k <= 300; k++) {
    const m = match(k * 17, { spawn: true, on: { smoke: false } });
    for (let i = 0; i < secs(13); i++) for (const e of R.step(m, [{}, {}])) {
      if (e.type !== 'spawn') continue;
      n++; seen[e.id] = (seen[e.id] || 0) + 1;
      const c = M.cellOf(e.x, e.y);
      const [a, b] = m.tanks.map(t => { const q = M.cellOf(t.x, t.y); return M.distances(m.arena, q.c, q.r)[c.c][c.r]; });
      assert.ok(a >= 2 && b >= 2 && Math.abs(a - b) <= 2, `${a} and ${b} steps`);
      assert.ok(m.items.length <= 3 && m.items.every((q, x) => m.items.every((o, y) => x === y || Math.hypot(q.x - o.x, q.y - o.y) > 60)));
    }
  }
  assert.ok(n >= 700, `${n} pickups`);
  assert.ok(!seen.smoke && Object.keys(seen).length === P.ROSTER.length - 1, 'all but the one switched off');
  assert.ok(seen.scatter > 1.8 * seen.beam, 'common ones more often than rare ones');
});

test('a pickup is taken by driving over it, by the tank that reaches it, and goes by itself after a while', () => {
  const m = field();
  m.items.push({ id: 'shield', x: 355, y: 255, age: 0 });
  const ev = run(m, 0.7, { forward: true });
  assert.deepEqual(of(ev, 'pickup').map(e => [e.side, e.id]), [[0, 'shield']]);
  assert.ok(m.tanks[0].effect.id === 'shield' && !m.items.length);
  m.items.push({ id: 'beam', x: 555, y: 455, age: P.LIE - 0.1 });
  run(m, 0.2);
  assert.ok(!m.items.length);
});

test('Scatter: five shells at once, short-lived, beside the usual five', () => {
  const m = field();
  R.give(m, 0, 'scatter');
  press(m);
  assert.equal(m.shells.length, 5);
  assert.equal(R.active(m, 0), 0);
  assert.equal(m.tanks[0].weapon.ammo, 1);
  run(m, 1);
  assert.equal(m.shells.length, 0);
});

test('Burst: three shells a press, three presses, then the usual shot', () => {
  const m = field([], { y: 105 }, { x: 105, y: 555 });
  R.give(m, 0, 'burst');
  let fired = 0;
  for (let k = 0; k < 3; k++) { fired += of(press(m), 'fire').length + of(run(m, 0.35), 'fire').length; m.shells = []; }
  assert.equal(fired, 9);
  assert.equal(m.tanks[0].weapon, null);
  assert.equal(of(press(m), 'fire').length, 1);
});

test('Piercing: through an inner wall to the tank behind it; off the outer ones', () => {
  const m = field([[4, 2, 'east']], {}, { x: 755, y: 255 });
  R.give(m, 0, 'pierce');
  press(m);
  assert.deepEqual(of(run(m, 2.5), 'destroy').map(e => [e.side, e.by]), [[1, 0]]);
  const o = field([[4, 2, 'east']]);
  R.give(o, 0, 'pierce');
  press(o);
  assert.equal(of(run(o, 2.8), 'ricochet').length, 1);
});

test('Seeker: finds its way round a wall, slower than a shell', () => {
  let hits = 0;
  for (let k = 0; k < 4; k++) {
    const m = field([[4, 1, 'east'], [4, 2, 'east']], { x: 355, y: 255, a: -0.6 + k * 0.4 }, { x: 655, y: 255 });
    R.give(m, 0, 'seeker');
    press(m);
    assert.ok(R.powers.pace(m, m.shells[0]) < 0.7);
    if (of(run(m, 4.4), 'destroy').some(e => e.side === 1)) hits++;
  }
  assert.ok(hits >= 3, `${hits} of 4`);
});

test('Prism Beam: a moment to charge, then a hit at once, round a corner too', () => {
  const m = field([], {}, { x: 855, y: 255 });
  R.give(m, 0, 'beam');
  press(m);
  run(m, 0.3);
  assert.ok(m.tanks[1].alive);
  const ev = run(m, 0.25);
  assert.ok(of(ev, 'beam').length === 1 && of(ev, 'destroy').length === 1);
  const face = 10 + R.SHELL.r;
  const c = field([], { x: 205, y: 305, a: Math.atan2(-(305 - face), 200) }, { x: 605, y: 305 });
  R.give(c, 0, 'beam');
  press(c);
  assert.ok(of(run(c, 0.6), 'destroy').some(e => e.side === 1), 'off the top wall');
  assert.ok(R.powers.trace(c, 0).points.length <= 6);
  assert.ok(m.tanks[0].alive, 'it ends at the tank it meets, and doesn’t come back through it');
});

test('Shield: one hit, whatever it is; the next one counts', () => {
  for (const id of [null, 'pierce', 'beam', 'scatter']) {
    const m = field([], {}, { x: 455, y: 255 });
    R.give(m, 1, 'shield');
    if (id) R.give(m, 0, id);
    press(m);
    const ev = run(m, 0.9);
    assert.ok(of(ev, 'absorb').length === 1 && m.tanks[1].alive && !m.tanks[1].effect, id || 'a shell');
    m.tanks[0].weapon = null; m.shells = [];
    press(m);
    assert.equal(of(run(m, 1), 'destroy').length, 1, 'then it is an ordinary tank');
  }
});

test('Mirror Plate: a shell goes back as yours; not a mine', () => {
  const m = field([], {}, { x: 455, y: 255, a: Math.PI });
  use(m, 1, 'mirror');
  press(m);
  const ev = run(m, 2.2);
  assert.ok(of(ev, 'deflect').length >= 1);
  assert.deepEqual(of(ev, 'destroy').map(e => [e.side, e.by]), [[0, 1]]);
  assert.deepEqual(m.score, [0, 1]);
  const q = field([], {}, { x: 555, y: 255 });
  use(q, 1, 'mirror');
  q.mines.push({ owner: 0, x: 555, y: 255, age: 1, fuse: null });
  assert.ok(of(run(q, 0.5), 'destroy').some(e => e.side === 1));
});

test('Time Dial: the other’s shells slow down, yours don’t, and nobody runs into their own', () => {
  const m = field([], {}, { x: 855, y: 355, a: Math.PI });
  R.give(m, 1, 'dial');
  press(m); press(m, 1);
  const [a, b] = m.shells, x = [a.x, b.x];
  run(m, 0.5);
  assert.ok(Math.abs(a.x - x[0]) < 0.55 * Math.abs(b.x - x[1]));
  run(m, 0.8, { forward: true });
  assert.ok(m.tanks[0].alive, 'driving after a slowed shell is safe');
});

test('Overdrive: half as fast again, then as before', () => {
  const m = field([], { x: 105, y: 105 });
  R.give(m, 0, 'overdrive');
  run(m, 0.6, { forward: true });
  assert.ok(Math.abs(m.tanks[0].v - 1.5 * R.TANK.forward) < 1);
  run(m, 6);
  run(m, 0.4, { back: true });
  assert.ok(Math.abs(m.tanks[0].v) <= R.TANK.back + 1e-6 && !m.tanks[0].boost);
});

test('Ghost Drive: through inner walls, not the outer; no firing inside one; never left in a wall', () => {
  const m = field([[2, 2, 'east']]);
  use(m, 0, 'ghost');
  let blocked = 0;
  for (let i = 0; i < secs(1); i++) { const inside = inWall(m, m.tanks[0]), ev = R.step(m, [{ forward: true, fire: inside && i % 10 === 0 }, {}]); if (inside && inWall(m, m.tanks[0])) { blocked++; assert.equal(of(ev, 'fire').length, 0); } m.shells = []; }
  assert.ok(blocked > 10 && m.tanks[0].x > 340);
  run(m, 3.5, { back: true });
  assert.ok(m.tanks[0].x >= 10 + R.TANK.hl - 0.1);
  for (let k = 0; k < 40; k++) {                            // it ends wherever the tank is
    const q = match(k * 13 + 5), r = seeded(k + 1);
    use(q, 0, 'ghost');
    q.tanks[0].effect.left = 0.3 + r() * 1.5;
    run(q, 0.4 + r() * 2.8, { forward: true, left: r() < 0.5 });
    run(q, 1.2);
    assert.ok(!q.tanks[0].ghost && !inWall(q, q.tanks[0]), `run ${k}`);
  }
});

test('Switch: the tanks trade places, shells stay on their way', () => {
  const m = field([], {}, { a: 1 });
  use(m, 0, 'switch');
  assert.equal(m.tanks[0].x, 255);
  run(m, P.SWITCH + 0.05);
  assert.deepEqual([m.tanks[0].x, m.tanks[0].y, m.tanks[1].x, m.tanks[1].y], [855, 555, 255, 255]);
});

test('Mines: left behind without a shot, then deadly to either tank; a shell sets one off; walls shelter', () => {
  const m = field();
  use(m, 0, 'mines');
  assert.ok(m.mines.length === 1 && m.shells.length === 0 && m.mines[0].x < m.tanks[0].x);
  run(m, 1, { forward: true });
  assert.ok(m.tanks[0].alive, 'time to leave');
  m.shells = [];
  assert.ok(of(run(m, 2, { back: true }), 'destroy').some(e => e.side === 0), 'its own tank too');
  const s = field([], {}, { x: 505, y: 255 });
  s.mines.push({ owner: 1, x: 465, y: 255, age: 2, fuse: 9 });
  s.mines[0].fuse = null; s.tanks[1].x = 520;
  press(s);
  const ev = run(s, 1);
  assert.ok(of(ev, 'blast').length === 1 && of(ev, 'destroy').some(e => e.side === 1), 'shot, it takes who is near');
  const w = field([[4, 2, 'east']], {}, { x: 540, y: 255, a: Math.PI / 2 });
  w.mines.push({ owner: 0, x: 480, y: 255, age: 2, fuse: 0.01 });
  run(w, 0.1);
  assert.ok(w.tanks[1].alive, 'not through a wall');
});

test('Smoke: hides from a distance, not close to, and lifts', () => {
  const m = field([], {}, { x: 555, y: 255 });
  use(m, 1, 'smoke');
  run(m, 0.5);
  assert.ok(R.powers.hidden(m, 555, 255, 255, 255) && !R.powers.hidden(m, 555, 255, 480, 255));
  run(m, 7);
  assert.ok(!m.clouds.length);
});

test('Wrecking Shot: takes down two inner walls and flies on; the arena stays sound', () => {
  const m = field([[3, 2, 'east'], [5, 2, 'east'], [7, 2, 'east']], {}, { y: 105 });
  R.give(m, 0, 'wrecker');
  press(m);
  const ev = run(m, 2.2);
  assert.equal(of(ev, 'breach').length, 2);
  assert.deepEqual([3, 5, 7].map(c => m.arena.east[c][2]), [false, false, true]);
  assert.ok(of(ev, 'ricochet').length >= 1, 'the third turns it');
  assert.deepEqual(m.arena.walls.slice(0, 4).map(w => [w.w, w.h]), [[M.W, 10], [M.W, 10], [10, M.H], [10, M.H]]);
});

test('one of each slot at a time: the newer replaces the older', () => {
  const m = field();
  use(m, 0, 'ghost');
  for (const id of ['scatter', 'smoke', 'beam', 'mines', 'overdrive']) R.give(m, 0, id);
  assert.deepEqual([m.tanks[0].weapon.id, m.tanks[0].special.id, m.tanks[0].effect.id, m.tanks[0].ghost, m.tanks[0].boost], ['beam', 'mines', 'overdrive', false, true]);
});

test('a new round, and a restart clear every trace, the score stays', () => {
  for (const how of ['round', 'restart']) {
    const m = field([], {}, { x: 455, y: 255 });
    for (const p of P.ROSTER) if (p.id !== 'shield' && p.id !== 'mirror') { if (p.slot === 'special') use(m, 0, p.id); R.give(m, 0, p.id); }
    m.items.push({ id: 'beam', x: 755, y: 55, age: 0 }); m.mines.push({ owner: 0, x: 755, y: 555, age: 0, fuse: null });
    m.score = [2, 5];
    if (how === 'restart') R.restartRound(m);
    else { m.tanks[1].x = 555; m.tanks[0].weapon = null; m.tanks[0].swap = 0; press(m); for (let i = 0; i < secs(6) && m.round === 1; i++) R.step(m, [{}, {}]); assert.equal(m.round, 2); }
    assert.ok(!m.items.length && !m.mines.length && !m.clouds.length && !m.beams.length && !m.shells.length, how);
    assert.ok(m.tanks.every(t => !t.weapon && !t.special && !t.effect && !t.boost && !t.ghost && !t.swap && !t.charge && !t.burst), how);
    assert.equal(m.score[1], 5);
  }
});

test('Atlas AI takes pickups and uses each one, by a player’s keys; no tank ends in a wall', () => {
  const used = new Set(), taken = [0, 0];
  for (const only of [null, ...P.ROSTER.filter(p => p.slot !== 'effect').map(p => p.id)]) {
    const r = seeded(41), m = R.create({ mode: 'ai', rand: r, powers: { spawn: !only, on: {} } });
    const bots = [0, 1].map(side => createAI({ side, rand: r }));
    if (only) R.give(m, 1, only);
    for (let i = 0; i < secs(only ? 40 : 300); i++) {
      const q = bots.map(b => b.input(m));
      for (const e of R.step(m, q)) {
        if (e.type === 'pickup') taken[e.side]++;
        if (e.type === 'fire' && e.power) used.add(e.power);
        if (e.type === 'beam') used.add('beam');
        const did = { mine: 'mines', smoke: 'smoke', swapping: 'switch', special: e.id }[e.type];
        if (did) used.add(did);
        if (e.type === 'round') { bots.forEach(b => b.reset()); if (only) R.give(m, 1, only); }
      }
      assert.ok(m.tanks.every(t => !t.alive || t.ghost || !inWall(m, t)));
    }
    if (!only) assert.ok(taken[0] >= 3 && taken[1] >= 3 && taken[0] + taken[1] >= 12, `both take some (${taken})`);
  }
  assert.deepEqual([...used].sort(), P.ROSTER.filter(p => p.slot !== 'effect').map(p => p.id).sort());
});
