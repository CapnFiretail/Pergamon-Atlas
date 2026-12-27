// Ricochet's rules and physics, apart from its page (game.js), drawing (art.js,
// effects.js) and Atlas AI (ai.js). Fixed steps of 1/120 s, so a match is the same at
// any frame rate, and nothing here is random but the arenas (maze.js).
//
//   create({ mode, rand, powers })
//                              a match: mode 'ai' (tank 1 is Atlas AI) or 'two'
//   step(m, [input0, input1])  one step → events. An input is { forward, back,
//                              left, right, fire, special }; the last two are
//                              presses, not holds. special uses what a power-up
//                              left for it and does nothing without one
//   give(m, side, id)          a power-up for a tank now (powers.js) → events
//   restartRound(m)            the same round in a new arena, no point to anyone.
//                              Once a round is decided it starts the next one
//
//   m.phase    'ready'  a short count-in, nobody moves
//              'live'   the fight
//              'over'   the round is decided: shells are gone, the survivor can
//                       still drive, and the next round starts by itself
//   m.score    [n, n], kept for the whole match; m.round counts from 1
//   m.tanks    { x, y, a, v, w, alive, cooldown, … } (a: heading in radians)
//   m.powers   power-ups: off unless set (powers.js, which also lists what they add
//              to a match and to a tank)
//   m.shells   { id, owner, x, y, vx, vy, age, bounces, armed }
//   events     { type: 'round' | 'go' | 'fire' | 'ricochet' | 'expire' |
//              'destroy' | 'over', … }
//
// Decisions worth knowing:
//   - Shells bounce exactly (angle in = angle out) and always off one axis, so a
//     bank shot can be read from the walls. Atlas AI predicts with the same code.
//   - A shell can't hit the tank that fired it until it has left it or bounced;
//     fired point-blank into a wall it comes straight back.
//   - Hits are judged on both tanks in the same step. A tank hit within TRADE
//     seconds of the first makes the round a draw: no point, whoever was "first".
//   - A tank destroyed by its own shell gives the point to the other.
//   - A step never leaves a tank inside a wall or another tank: what can't be
//     pushed clear goes back to where it was.
(function (root) {
  'use strict';
  const M = typeof module === 'object' && module.exports ? require('./maze.js') : root.PergamonRicochet.maze;

  const Powers = typeof module === 'object' && module.exports ? require('./powers.js') : root.PergamonRicochet.powers;

  const STEP = 1 / 120;
  const TANK = { hl: 22, hw: 17, muzzle: 31, forward: 172, back: 128, accel: 760, brake: 1150, turn: 3.3, turnAccel: 30 };
  const SHELL = { r: 4.5, speed: 285, life: 7, max: 5, cooldown: 0.2, buffer: 0.12, forgive: 1.5 };
  const READY = 1.0, OVER = 1.7, TRADE = 0.12;
  const EPS = 0.01;

  // ── Shapes ──────────────────────────────────────────────────────────────
  // The push that takes box A (a tank) clear of box B, or null when they don't
  // touch. Boxes: centre, unit axis (c, s), half length and width.
  const boxOf = t => ({ x: t.x, y: t.y, c: Math.cos(t.a), s: Math.sin(t.a), hl: TANK.hl, hw: TANK.hw });
  const wallBox = w => ({ x: w.x + w.w / 2, y: w.y + w.h / 2, c: 1, s: 0, hl: w.w / 2, hw: w.h / 2 });
  function push(A, B) {
    const dx = A.x - B.x, dy = A.y - B.y;
    let best = Infinity, nx = 0, ny = 0;
    for (const [ax, ay] of [[A.c, A.s], [-A.s, A.c], [B.c, B.s], [-B.s, B.c]]) {
      const reach = A.hl * Math.abs(ax * A.c + ay * A.s) + A.hw * Math.abs(ay * A.c - ax * A.s) +
        B.hl * Math.abs(ax * B.c + ay * B.s) + B.hw * Math.abs(ay * B.c - ax * B.s);
      const d = dx * ax + dy * ay, over = reach - Math.abs(d);
      if (over <= EPS) return null;
      if (over < best) { best = over; const k = d < 0 ? -1 : 1; nx = ax * k; ny = ay * k; }
    }
    return { x: nx * best, y: ny * best };
  }
  const shove = (arena, A, w) => push(A, w.box || (w.box = wallBox(w)));
  // (A ghost, a power-up, is held by the outer walls only.)
  function outOfWalls(arena, t) {
    for (let i = 0; i < 8; i++) {
      let hit = false;
      for (const w of t.ghost ? M.outer(arena) : M.near(arena, t.x, t.y)) {
        const p = shove(arena, boxOf(t), w);
        if (p) { t.x += p.x; t.y += p.y; hit = true; }
      }
      if (!hit) return true;
    }
    return false;
  }
  const toward = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

  // ── Tanks ───────────────────────────────────────────────────────────────
  // One tank for dt seconds, walls included. Atlas AI tries its moves with it too.
  function drive(arena, t, inp, dt) {
    const x = t.x, y = t.y, a = t.a;
    const go = (inp.forward ? 1 : 0) - (inp.back ? 1 : 0), turn = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const k = t.boost ? 1.5 : 1;
    const top = go > 0 ? TANK.forward * k : go < 0 ? -TANK.back * k : 0;
    const slowing = go === 0 || t.v * go < 0;
    t.v = toward(t.v, top, (slowing ? TANK.brake : TANK.accel) * k * dt);
    t.w = toward(t.w, turn * TANK.turn * (t.boost ? 1.2 : 1), TANK.turnAccel * dt);
    t.a += t.w * dt;
    if (t.a > Math.PI) t.a -= 2 * Math.PI; else if (t.a < -Math.PI) t.a += 2 * Math.PI;
    const c = Math.cos(t.a), s = Math.sin(t.a);
    t.x += c * t.v * dt;
    t.y += s * t.v * dt;
    if (!outOfWalls(arena, t)) { t.x = x; t.y = y; t.a = a; t.v = 0; t.w = 0; return; }
    // Against a wall the tank keeps only the speed it really makes along it.
    const made = ((t.x - x) * c + (t.y - y) * s) / dt;
    if (Math.abs(made) < Math.abs(t.v) - 1) t.v += (made - t.v) * 0.3;
  }
  function apart(arena, A, B, before) {
    for (let i = 0; i < 6; i++) {
      const p = push(boxOf(A), boxOf(B));
      if (!p) return;
      A.x += p.x / 2; A.y += p.y / 2;
      B.x -= p.x / 2; B.y -= p.y / 2;
      A.v *= 0.92; B.v *= 0.92;
      if (!outOfWalls(arena, A) || !outOfWalls(arena, B)) break;
    }
    if (!push(boxOf(A), boxOf(B)) && outOfWalls(arena, A) && outOfWalls(arena, B)) return;
    [A, B].forEach((t, i) => { Object.assign(t, before[i]); t.v = 0; t.w = 0; });
  }

  // ── Shells ──────────────────────────────────────────────────────────────
  // Moves a shell for dt; true if it bounced. One axis at a time, so it always
  // turns off a face, never off a seam or a corner's diagonal.
  function fly(arena, b, dt) {
    let bounced = false;
    for (const [p, v, o, size, osize] of AXES) {
      const from = b[p];
      let to = from + b[v] * dt, face = null;
      for (const w of b.pierce ? M.outer(arena) : M.near(arena, b.x, b.y)) {
        if (b[o] + SHELL.r <= w[o] || b[o] - SHELL.r >= w[o] + w[osize]) continue;
        if (to + SHELL.r <= w[p] || to - SHELL.r >= w[p] + w[size]) continue;
        const f = b[v] > 0 ? w[p] - SHELL.r : w[p] + w[size] + SHELL.r;
        if (face === null || (b[v] > 0 ? f < face : f > face)) face = f;
      }
      if (face !== null) { to = 2 * face - to; b[v] = -b[v]; bounced = true; }
      b[p] = to;
    }
    if (bounced) b.bounces++;
    return bounced;
  }
  const AXES = [['x', 'vx', 'y', 'w', 'h'], ['y', 'vy', 'x', 'h', 'w']];

  function touches(t, b, extra) {
    const c = Math.cos(t.a), s = Math.sin(t.a), dx = b.x - t.x, dy = b.y - t.y;
    const u = Math.max(0, Math.abs(dx * c + dy * s) - (TANK.hl - SHELL.forgive));
    const w = Math.max(0, Math.abs(dy * c - dx * s) - (TANK.hw - SHELL.forgive));
    const r = SHELL.r + (extra || 0);
    return u * u + w * w < r * r;
  }
  // The shell a tank would fire now. It starts inside the hull's front and is
  // flown out to the muzzle, so a barrel against a wall can't fire through it.
  // `more` is what a power-up adds to it.
  function launch(arena, t, owner, onBounce, more) {
    const c = Math.cos(t.a), s = Math.sin(t.a), from = TANK.hl - SHELL.r - 6;
    const b = { id: 0, owner, x: t.x + c * from, y: t.y + s * from, vx: c * SHELL.speed, vy: s * SHELL.speed, age: 0, bounces: 0, armed: false };
    if (more) Object.assign(b, more);
    const n = 8, dt = (TANK.muzzle - from) / SHELL.speed / n;
    for (let i = 0; i < n; i++) if (fly(arena, b, dt) && onBounce) onBounce(b);
    return b;
  }

  const P = Powers.create({ STEP, SHELL, TANK, push, shove, boxOf, wallBox, fly, launch, touches });

  // ── A match ─────────────────────────────────────────────────────────────
  const tank = s => ({ x: s.x, y: s.y, a: s.a > Math.PI ? s.a - 2 * Math.PI : s.a, v: 0, w: 0, alive: true, cooldown: 0, want: 0, weapon: null, special: null, lag: 0, effect: null, burst: null, charge: null, swap: 0, safe: 0 });
  function setUp(m) {
    m.arena = M.generate(m.rand);
    m.tanks = m.arena.spawns.map(tank);
    m.shells = [];
    P.reset(m);
    m.phase = 'ready';
    m.timer = READY;
    m.winner = null;
  }
  function create(o) {
    o = o || {};
    const m = { mode: o.mode === 'two' ? 'two' : 'ai', rand: o.rand || Math.random, score: [0, 0], round: 1, nextId: 1, powers: o.powers || null };
    setUp(m);
    return m;
  }
  function restartRound(m) {
    if (m.phase === 'over') m.round++;
    setUp(m);
  }
  const active = (m, side) => m.shells.reduce((n, b) => n + (b.owner === side && !b.extra ? 1 : 0), 0);

  function shoot(m, side, events) {
    const t = m.tanks[side];
    const b = launch(m.arena, t, side, q => events.push({ type: 'ricochet', x: q.x, y: q.y, owner: side }));
    b.id = m.nextId++;
    m.shells.push(b);
    t.cooldown = SHELL.cooldown;
    t.want = 0;
    events.push({ type: 'fire', side, x: t.x + Math.cos(t.a) * TANK.muzzle, y: t.y + Math.sin(t.a) * TANK.muzzle, a: t.a });
  }
  function give(m, side, id) {
    const events = [];
    if (m.phase !== 'over') P.take(m, side, id, events);
    return events;
  }
  function step(m, inputs) {
    const events = [];
    m.timer -= STEP;
    if (m.phase === 'ready') {
      if (m.timer <= EPS / 10) { m.phase = 'live'; m.timer = Infinity; events.push({ type: 'go' }); }
      return events;
    }
    if (m.phase === 'over' && m.timer <= 0) {
      m.round++;
      setUp(m);
      events.push({ type: 'round', round: m.round });
      return events;
    }

    const before = m.tanks.map(t => ({ x: t.x, y: t.y, a: t.a }));
    m.tanks.forEach((t, i) => { if (t.alive) drive(m.arena, t, inputs[i] || {}, STEP); });
    if (m.tanks[0].alive && m.tanks[1].alive) apart(m.arena, m.tanks[0], m.tanks[1], before);
    if (m.phase === 'over') return events;
    P.before(m, events);

    m.tanks.forEach((t, i) => {
      if (!t.alive) return;
      if ((inputs[i] || {}).special) P.special(m, i, events);
      t.cooldown = Math.max(0, t.cooldown - STEP);
      t.want = (inputs[i] || {}).fire ? SHELL.buffer : Math.max(0, t.want - STEP);
      if (t.want > 0 && t.cooldown === 0 && P.fire(m, i, events)) return;
      if (t.want > 0 && t.cooldown === 0 && active(m, i) < SHELL.max) shoot(m, i, events);
    });

    const hit = [null, null];
    m.shells = m.shells.filter(b => {
      const dt = STEP * P.pace(m, b);
      b.age += b.slow ? STEP : dt;
      P.guide(m, b);
      if (b.age >= (b.life || SHELL.life)) { events.push({ type: 'expire', x: b.x, y: b.y, owner: b.owner }); return false; }
      if (b.wreck ? P.wreck(m, b, dt, events) : fly(m.arena, b, dt)) {
        events.push({ type: 'ricochet', x: b.x, y: b.y, owner: b.owner });
      }
      if (b.bounces) b.armed = true;
      let gone = false;
      m.tanks.forEach((t, i) => {
        if (!t.alive) return;
        const on = touches(t, b);
        if (i === b.owner && !b.armed) { if (!on && P.pace(m, b) > 0.6) b.armed = true; return; }   // slowed below a tank's speed, it is safe to its own until it bounces
        if (!on || gone || P.deflect(m, i, b, events)) return;
        gone = true;
        const by = b.owner;
        if (P.hurts(m, i, events) && hit[i] === null) hit[i] = by;
      });
      return !gone;
    });
    for (const [i, by] of P.after(m, events)) if (hit[i] === null) hit[i] = by;
    hit.forEach((by, i) => {
      if (by === null) return;
      m.tanks[i].alive = false;
      events.push({ type: 'destroy', side: i, by, x: m.tanks[i].x, y: m.tanks[i].y, a: m.tanks[i].a });
      if (m.timer === Infinity) m.timer = TRADE;
    });

    const left = m.tanks.filter(t => t.alive).length;
    if (left === 0 || (left === 1 && m.timer <= 0)) {
      m.winner = left ? (m.tanks[0].alive ? 0 : 1) : null;
      if (m.winner !== null) m.score[m.winner]++;
      m.phase = 'over';
      m.timer = OVER;
      for (const b of m.shells) events.push({ type: 'expire', x: b.x, y: b.y, owner: b.owner });
      m.shells = [];
      events.push({ type: 'over', winner: m.winner });
    }
    return events;
  }

  const api = { STEP, shove, TANK, SHELL, READY, OVER, TRADE, create, step, give, restartRound, powers: P, active, drive, fly, launch, touches, push, boxOf, wallBox };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PergamonRicochet.rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
