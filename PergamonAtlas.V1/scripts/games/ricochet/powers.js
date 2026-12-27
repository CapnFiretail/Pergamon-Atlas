// Ricochet's power-ups: the roster and what each one does. Part of the rules (rules.js
// calls it), so nothing here draws or makes a sound: that is power-art.js and
// effects.js. The player chooses which may appear (power-config.js).
//
//   ROSTER    [{ id, name, kind, slot, text, weight, … }]
//     kind      'offensive' | 'defensive' | 'mobility' | 'tactical'
//     slot      how it is used:
//               'weapon'   the fire key, for `ammo` presses: whatever is a shot
//               'special'  the special key, `ammo` times: whatever is worth the right
//                          moment or place. With a `time` it then works that long
//               'effect'   by itself, as it is taken, for `time` seconds
//     weight    how often it appears next to the others (3 common, 1 rare)
//   create(h) → the hooks rules.js calls; h = its own functions
//
// A tank carries one of each slot, and a new one replaces the old of its slot; a special
// with a time is an effect once used. Weapon shells don't count towards the five.
//
// In a match (all of it cleared with each new round):
//   m.powers  { spawn, on: { id: false … } }  pickups appear by themselves?, and which
//             may. Off unless the page asks: without it a match is ordinary Ricochet
//   m.items   pickups lying about { id, x, y, age }
//   m.mines   { owner, x, y, age, fuse }       m.clouds  { x, y, age }
//   m.beams   beams just fired { owner, points, age }
//   tank.weapon, tank.special { id, ammo }   tank.effect { id, left, time }   tank.safe (seconds)
//   tank.burst, tank.charge, tank.swap: something under way
//
// Pickups are placed by road, not by eye: a cell as far from one tank as from the
// other (one step of difference at most, two if there is none) and at least two from both.
(function (root) {
  'use strict';
  const M = typeof module === 'object' && module.exports ? require('./maze.js') : root.PergamonRicochet.maze;

  const ROSTER = [
    { id: 'scatter', name: 'Scatter Shot', kind: 'offensive', slot: 'weapon', ammo: 2, weight: 3, text: 'Two shots, five short-lived shells each.' },
    { id: 'burst', name: 'Burst Fire', kind: 'offensive', slot: 'weapon', ammo: 3, weight: 3, text: 'Three presses, three quick shells each.' },
    { id: 'pierce', name: 'Piercing Shot', kind: 'offensive', slot: 'weapon', ammo: 2, weight: 2, text: 'Two shells that pass through inner walls.' },
    { id: 'seeker', name: 'Seeker', kind: 'offensive', slot: 'weapon', ammo: 1, weight: 1, text: 'A slow shell that hunts the other tank.' },
    { id: 'beam', name: 'Prism Beam', kind: 'offensive', slot: 'weapon', ammo: 1, weight: 1, text: 'Charges, then strikes along three bounces.' },
    { id: 'shield', name: 'Shield', kind: 'defensive', slot: 'effect', time: 8, weight: 2, text: 'Takes one hit for you within 8 seconds.' },
    { id: 'mirror', name: 'Mirror Plate', kind: 'defensive', slot: 'special', ammo: 1, time: 2, weight: 1, text: 'For 2 seconds, shells bounce off as yours.' },
    { id: 'dial', name: 'Time Dial', kind: 'defensive', slot: 'effect', time: 5, weight: 2, text: 'Every shell but yours flies at half speed.' },
    { id: 'overdrive', name: 'Overdrive', kind: 'mobility', slot: 'effect', time: 6, weight: 3, text: 'Drive 50% faster and turn quicker.' },
    { id: 'ghost', name: 'Ghost Drive', kind: 'mobility', slot: 'special', ammo: 1, time: 5, weight: 2, text: 'Drive through inner walls for 5 seconds.' },
    { id: 'switch', name: 'Switch', kind: 'mobility', slot: 'special', ammo: 1, weight: 1, text: 'The two tanks trade places.' },
    { id: 'mines', name: 'Mines', kind: 'tactical', slot: 'special', ammo: 2, weight: 2, text: 'Two mines. They spare nobody, you included.' },
    { id: 'smoke', name: 'Smoke Screen', kind: 'tactical', slot: 'special', ammo: 1, weight: 2, text: 'A cloud that hides tanks and shells.' },
    { id: 'wrecker', name: 'Wrecking Shot', kind: 'tactical', slot: 'weapon', ammo: 2, weight: 2, text: 'Knocks down the first two walls it meets.' }
  ];
  const BY = {};
  ROSTER.forEach(p => { BY[p.id] = p; });

  const FIRST = 1.2, GAP = [3.5, 5.5], MOST = 3, LIE = 14, REACH = 15;
  const SCATTER = { angles: [-0.24, -0.12, 0, 0.12, 0.24], life: 0.95 };
  const BURST = { shells: 3, gap: 0.075 };
  const PIERCE = { life: 3 };
  const SEEKER = { life: 4.5, speed: 0.68, turn: 2.8, wait: 0.25 };
  const BEAM = { charge: 0.45, bounces: 3, show: 0.35 };
  const DIAL = 0.45, SAFE = 0.35, SWITCH = 0.55, OUT = 1, LAG = 0.25;
  const MINE = { arm: 0.9, reach: 12, fuse: 0.22, blast: 58, life: 25 };
  const CLOUD = { r: 125, life: 7 };

  function create(h) {
    const { STEP, SHELL, TANK } = h;
    const has = (t, id) => !!t.effect && t.effect.id === id;
    // From a point to a tank's hull.
    function gap(t, x, y) {
      const c = Math.cos(t.a), s = Math.sin(t.a), dx = x - t.x, dy = y - t.y;
      return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - TANK.hl), Math.max(0, Math.abs(dy * c - dx * s) - TANK.hw));
    }
    const walls = t => t.ghost && M.near(t.arena, t.x, t.y).some(w => h.shove(t.arena, h.boxOf(t), w));

    function reset(m) {
      m.items = []; m.mines = []; m.clouds = []; m.beams = [];
      m.drop = FIRST;
    }

    // ── Taking one ────────────────────────────────────────────────────────
    function effect(t, id, time) {
      t.effect = id ? { id, left: time, time } : null;
      t.boost = id === 'overdrive';
      t.ghost = id === 'ghost';
    }
    // Out of a wall by the shortest way there is.
    function free(m, t) {
      t.ghost = false;
      const { x, y } = t, other = m.tanks.find(o => o !== t);
      const ok = () => !M.near(m.arena, t.x, t.y).some(w => h.shove(m.arena, h.boxOf(t), w)) &&
        t.x > 20 && t.y > 20 && t.x < M.W - 20 && t.y < M.H - 20 && !(other.alive && h.push(h.boxOf(t), h.boxOf(other)));
      if (ok()) return;
      for (let r = 3; r < 75; r += 3) for (let k = 0; k < 16; k++) {
        t.x = x + Math.cos(k * Math.PI / 8) * r; t.y = y + Math.sin(k * Math.PI / 8) * r;
        if (ok()) return;
      }
      const c = M.cellOf(x, y, m.arena), p = M.spot(m.arena, c.c, c.r);
      t.x = p.x; t.y = p.y;
    }
    function take(m, side, id, events) {
      const t = m.tanks[side], p = BY[id];
      if (!p || !t.alive) return false;
      events.push({ type: 'pickup', side, id, x: t.x, y: t.y });
      if (p.slot === 'weapon') { t.weapon = { id, ammo: p.ammo }; t.burst = null; t.charge = null; }
      else if (p.slot === 'special') t.special = { id, ammo: p.ammo };
      else begin(m, t, id);
      return true;
    }
    function begin(m, t, id) {
      if (t.ghost && id !== 'ghost') free(m, t);
      effect(t, id, BY[id].time);
    }
    // The special key: true when there was something to use.
    function special(m, side, events) {
      const t = m.tanks[side];
      if (!t.alive || !t.special || t.lag > 0) return false;
      const id = t.special.id;
      if (id === 'mines') {
        let x = t.x - Math.cos(t.a) * 30, y = t.y - Math.sin(t.a) * 30;
        if (!M.sight(m.arena, t.x, t.y, x, y, 7)) { x = t.x; y = t.y; }
        m.mines.push({ owner: side, x, y, age: 0, fuse: null });
        events.push({ type: 'mine', side, x, y });
        t.lag = LAG;
      } else if (id === 'smoke') { m.clouds.push({ x: t.x, y: t.y, age: 0 }); events.push({ type: 'smoke', side, x: t.x, y: t.y }); }
      else if (id === 'switch') { t.swap = SWITCH; events.push({ type: 'swapping', side }); }
      else { begin(m, t, id); events.push({ type: 'special', side, id, x: t.x, y: t.y }); }
      if (--t.special.ammo <= 0) t.special = null;
      return true;
    }

    // ── Where they appear ─────────────────────────────────────────────────
    function place(m) {
      const d = m.tanks.map(t => { const c = M.cellOf(t.x, t.y, m.arena); return M.distances(m.arena, c.c, c.r); });
      for (const uneven of [0, 1, 2]) {
        const list = [];
        for (const { c, r } of M.cells(m.arena)) {
          const a = d[0][c][r], b = d[1][c][r], { x, y } = M.spot(m.arena, c, r);
          if (Math.min(a, b) < 2 || Math.abs(a - b) > uneven) continue;
          if (m.items.concat(m.mines).some(i => Math.hypot(i.x - x, i.y - y) < 60)) continue;
          list.push({ x, y });
        }
        if (list.length > (uneven < 2 ? 1 : 0)) return list[Math.floor(m.rand() * list.length)];
      }
      return null;
    }
    function draw(m) {
      const list = ROSTER.filter(p => m.powers.on[p.id] !== false && !m.items.some(i => i.id === p.id));
      let n = m.rand() * list.reduce((sum, p) => sum + p.weight, 0);
      return list.find(p => (n -= p.weight) < 0) || null;
    }
    function spawn(m, events) {
      if (!m.powers || !m.powers.spawn) return;
      m.drop -= STEP;
      if (m.drop > 0) return;
      m.drop = GAP[0] + m.rand() * (GAP[1] - GAP[0]);
      if (m.items.length >= MOST) return;
      const p = draw(m), at = p && place(m);
      if (!at) return;
      m.items.push({ id: p.id, x: at.x, y: at.y, age: 0 });
      events.push({ type: 'spawn', id: p.id, x: at.x, y: at.y });
    }

    // ── Every step, after driving ─────────────────────────────────────────
    function before(m, events) {
      spawn(m, events);
      m.items = m.items.filter(i => {
        i.age += STEP;
        const near = m.tanks.map((t, side) => ({ side, d: t.alive ? gap(t, i.x, i.y) : Infinity })).sort((a, b) => a.d - b.d || (m.round % 2 ? a.side - b.side : b.side - a.side))[0];
        if (near.d < REACH) { take(m, near.side, i.id, events); return false; }
        return i.age < LIE;
      });
      m.clouds = m.clouds.filter(c => (c.age += STEP) < CLOUD.life);
      m.beams = m.beams.filter(b => (b.age += STEP) < BEAM.show);
      m.tanks.forEach((t, side) => {
        if (!t.alive) return;
        t.arena = m.arena;
        if (t.safe > 0) t.safe -= STEP;
        if (t.lag > 0) t.lag -= STEP;
        if (t.effect) {
          t.effect.left -= STEP;
          // A ghost in a wall has a moment more to leave it, then is put out of it.
          if (t.effect.left <= 0 && !(walls(t) && t.effect.left > -OUT)) {
            const id = t.effect.id;
            if (id === 'ghost') free(m, t);
            effect(t, null);
            events.push({ type: 'ended', side, id, x: t.x, y: t.y });
          }
        }
        if (t.swap > 0 && (t.swap -= STEP) <= 0) {
          const [A, B] = m.tanks;
          t.swap = 0;
          if (A.alive && B.alive) {
            for (const k of ['x', 'y', 'a']) { const v = A[k]; A[k] = B[k]; B[k] = v; }
            [A, B].forEach(q => { q.v = 0; q.w = 0; if (!q.ghost) free(m, q); });
            events.push({ type: 'switched', ax: A.x, ay: A.y, bx: B.x, by: B.y });
          }
        }
      });
    }

    // ── The fire key with a weapon ────────────────────────────────────────
    function shell(m, side, events, more, turn) {
      const t = m.tanks[side];
      const b = h.launch(m.arena, { x: t.x, y: t.y, a: t.a + (turn || 0) }, side, q => events.push({ type: 'ricochet', x: q.x, y: q.y, owner: side }), more);
      b.id = m.nextId++;
      b.extra = true;
      m.shells.push(b);
      return b;
    }
    const muzzle = (t, side, id) => ({ type: 'fire', side, power: id, x: t.x + Math.cos(t.a) * TANK.muzzle, y: t.y + Math.sin(t.a) * TANK.muzzle, a: t.a });
    // True when the press was for the weapon (or can't be answered now).
    function fire(m, side, events) {
      const t = m.tanks[side];
      if (t.charge || t.burst || walls(t)) return true;
      if (!t.weapon) return false;
      const id = t.weapon.id;
      if (id === 'beam') { t.charge = BEAM.charge; events.push({ type: 'charge', side }); }
      else if (id === 'burst') t.burst = { left: BURST.shells, wait: 0 };
      else {
        if (id === 'scatter') for (const a of SCATTER.angles) shell(m, side, events, { life: SCATTER.life }, a);
        if (id === 'pierce') shell(m, side, events, { pierce: true, life: PIERCE.life });
        if (id === 'seeker') shell(m, side, events, { seek: true, life: SEEKER.life, slow: SEEKER.speed });
        if (id === 'wrecker') shell(m, side, events, { wreck: 2 });
        events.push(muzzle(t, side, id));
      }
      if (--t.weapon.ammo <= 0) t.weapon = null;
      t.cooldown = SHELL.cooldown;
      t.want = 0;
      return true;
    }
    // Where a beam fired now goes, and the tank it ends at (its own too, once it is back).
    function trace(m, side) {
      const t = m.tanks[side], b = h.launch(m.arena, t, side), points = [{ x: t.x, y: t.y }];
      let armed = b.bounces > 0, bounces = b.bounces;
      for (let i = 0; i < 700 && b.bounces <= BEAM.bounces; i++) {
        h.fly(m.arena, b, 1 / 90);
        if (b.bounces !== bounces) { bounces = b.bounces; armed = true; points.push({ x: b.x, y: b.y }); }
        for (const [i2, q] of m.tanks.entries()) {
          if (!q.alive) continue;
          const on = h.touches(q, b, -2);
          if (i2 === side && !armed) { if (!on) armed = true; continue; }
          if (!on) continue;
          points.push({ x: b.x, y: b.y });
          return { points, hits: has(q, 'mirror') ? [] : [i2] };
        }
      }
      points.push({ x: b.x, y: b.y });
      return { points, hits: [] };
    }

    // ── Shells ────────────────────────────────────────────────────────────
    // How much slower than usual a shell flies.
    const pace = (m, b) => (b.slow || 1) * (has(m.tanks[1 - b.owner], 'dial') ? DIAL : 1);
    function guide(m, b) {
      const t = m.tanks[1 - b.owner];
      if (!b.seek || b.age < SEEKER.wait || !t.alive) return;
      let to = t;
      if (M.sight(m.arena, b.x, b.y, t.x, t.y, 6)) { /* straight at it */ }
      else {
        const goal = M.cellOf(t.x, t.y), at = M.cellOf(b.x, b.y);
        const d = M.distances(m.arena, goal.c, goal.r);
        const next = M.open(m.arena, at.c, at.r).sort((p, q) => d[p.c][p.r] - d[q.c][q.r])[0];
        if (next) to = { x: M.mid(next.c), y: M.mid(next.r) };
      }
      const now = Math.atan2(b.vy, b.vx), off = Math.atan2(to.y - b.y, to.x - b.x) - now;
      const a = now + Math.max(-SEEKER.turn * STEP, Math.min(SEEKER.turn * STEP, Math.atan2(Math.sin(off), Math.cos(off))));
      b.vx = Math.cos(a) * SHELL.speed; b.vy = Math.sin(a) * SHELL.speed;
    }
    // Flies a wrecking shell: the inner wall it would bounce off comes down instead.
    function wreck(m, b, dt, events) {
      const was = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, bounces: b.bounces };
      if (!h.fly(m.arena, b, dt)) return false;
      const flipX = b.vx !== was.vx, r = SHELL.r + 3;
      const edge = M.edgeAt(m.arena, was.x + (flipX ? Math.sign(was.vx) * r : 0), was.y + (flipX ? 0 : Math.sign(was.vy) * r));
      if (!edge) return true;
      M.demolish(m.arena, edge);
      Object.assign(b, was);
      b.wreck--;
      events.push({ type: 'breach', x: edge.x, y: edge.y, tall: edge.tall, owner: b.owner });
      return h.fly(m.arena, b, dt);
    }
    // A shell or blast meets a tank: true if the tank is out.
    function hurts(m, i, events) {
      const t = m.tanks[i];
      if (t.safe > 0) return false;
      if (!has(t, 'shield')) return true;
      effect(t, null);
      t.safe = SAFE;
      events.push({ type: 'absorb', side: i, x: t.x, y: t.y });
      return false;
    }
    // Off a mirror plate; false when there is none.
    function deflect(m, i, b, events) {
      const t = m.tanks[i];
      if (!has(t, 'mirror')) return false;
      const c = Math.cos(t.a), s = Math.sin(t.a), dx = b.x - t.x, dy = b.y - t.y;
      let u = dx * c + dy * s, w = dy * c - dx * s, vu = b.vx * c + b.vy * s, vw = b.vy * c - b.vx * s;
      const out = SHELL.r + 1;
      if (Math.abs(u) / TANK.hl > Math.abs(w) / TANK.hw) { const k = u < 0 ? -1 : 1; vu = Math.abs(vu) * k; u = (TANK.hl + out) * k; }
      else { const k = w < 0 ? -1 : 1; vw = Math.abs(vw) * k; w = (TANK.hw + out) * k; }
      b.x = t.x + u * c - w * s; b.y = t.y + u * s + w * c;
      b.vx = vu * c - vw * s; b.vy = vu * s + vw * c;
      b.owner = i; b.armed = false; b.bounces = 0; b.extra = true;
      events.push({ type: 'deflect', side: i, x: b.x, y: b.y });
      if (!b.pierce && M.blocked(m.arena, b.x, b.y, SHELL.r - 1)) b.age = Infinity;   // no room beside a wall: it breaks
      return true;
    }

    // ── Every step, after the shells: → [[side, by], …] ───────────────────
    function after(m, events) {
      const hits = [];
      m.tanks.forEach((t, side) => {
        if (!t.alive) return;
        if (t.burst && (t.burst.wait -= STEP) <= 0 && !walls(t)) {
          shell(m, side, events);
          events.push(muzzle(t, side, 'burst'));
          t.burst = t.burst.left > 1 ? { left: t.burst.left - 1, wait: BURST.gap } : null;
        }
        if (t.charge && (t.charge -= STEP) <= 0) {
          t.charge = null;
          const ray = trace(m, side);
          m.beams.push({ owner: side, points: ray.points, age: 0 });
          events.push({ type: 'beam', side, x: t.x, y: t.y });
          for (const i of ray.hits) if (hurts(m, i, events)) hits.push([i, side]);
        }
      });
      m.mines = m.mines.filter(q => {
        q.age += STEP;
        if (q.fuse === null) {
          if (q.age > MINE.life) return false;
          if (q.age < MINE.arm) return true;
          const shot = m.shells.findIndex(b => Math.hypot(b.x - q.x, b.y - q.y) < 13);
          if (shot >= 0) { m.shells.splice(shot, 1); q.fuse = 0; }
          else if (m.tanks.some(t => t.alive && gap(t, q.x, q.y) < MINE.reach)) { q.fuse = MINE.fuse; events.push({ type: 'fuse', x: q.x, y: q.y }); }
          else return true;
        }
        if ((q.fuse -= STEP) > 0) return true;
        events.push({ type: 'blast', x: q.x, y: q.y, owner: q.owner, r: MINE.blast });
        for (const o of m.mines) if (o !== q && o.fuse === null && Math.hypot(o.x - q.x, o.y - q.y) < MINE.blast) o.fuse = 0.1;
        m.tanks.forEach((t, i) => {
          if (!t.alive || gap(t, q.x, q.y) > MINE.blast - 14 || !(gap(t, q.x, q.y) < 4 || M.sight(m.arena, q.x, q.y, t.x, t.y, 1))) return;
          if (hurts(m, i, events)) hits.push([i, q.owner]);
        });
        return false;
      });
      return hits;
    }
    // In smoke, seen from (x0, y0)? Close to, one sees through it.
    const hidden = (m, x, y, x0, y0) => m.clouds.some(c => c.age > 0.2 && Math.hypot(x - c.x, y - c.y) < CLOUD.r * 0.85) && Math.hypot(x - x0, y - y0) > 110;
    return { reset, take, special, before, fire, trace, pace, guide, wreck, hurts, deflect, after, hidden, inWall: walls };
  }

  const api = { ROSTER, BY, create, MINE, CLOUD, BEAM, SWITCH, LIE, GAP, FIRST };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PergamonRicochet.powers = api;
})(typeof window !== 'undefined' ? window : globalThis);
