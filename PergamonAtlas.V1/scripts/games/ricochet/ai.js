// Atlas AI for Ricochet: a driver for one tank. It answers with the same input a
// player's keys give (rules.js), so it has the same speed, shells and cooldown.
//
//   createAI({ side, rand })   → { input(m): { forward, back, left, right, fire, special? },
//                                  reset() for a new round, debug }
//
// What keeps it human:
//   - it sees the other tank SIGHT seconds late, and a shell only NOTICE seconds
//     after it was fired or last bounced, within REACH of itself;
//   - it thinks about ten times a second, looking at a few firing angles each time,
//     so a bank shot takes it a moment to find;
//   - its hand is not steady: every shot is off by a random error, more for banks.
//
// How it plays, first that applies:
//   dodge    a shell it has noticed will pass through it: try nine ways of driving
//            with the real physics and take the one that stays farthest clear
//   aim      a shot (direct with a lead, or off one or two walls) would hit and
//            wouldn't come back at it: turn to it and fire
//   retreat  after a burst, or nearly out of shells: a corner out of sight
//   fetch    a pickup it can reach about as soon as the other tank
//   hunt     drive to the other tank by the shortest way
//
// Power-ups (powers.js) it takes and uses as a player does: by driving over them and
// pressing fire or the special key (`ready`: when each is worth it). It doesn't aim into smoke or at a mirror plate, goes round mines, or shoots
// one that bars the only way.
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const M = node ? require('./maze.js') : root.PergamonRicochet.maze;
  const R = node ? require('./rules.js') : root.PergamonRicochet.rules;

  const SIGHT = 0.17, NOTICE = 0.2, REACH = 330;
  const THINK = 12;                                          // steps between thoughts: 0.1 s
  const ANGLES = 14;                                         // firing angles looked at in a thought
  const ERROR = { direct: 0.075, bank: 0.05 };              // radians, one standard deviation
  const GAP = [0.5, 1.1];                                   // seconds between its shots
  const LOOK = 1.9;                                          // seconds of flight it foresees for a shot
  const DT = 1 / 60;
  const MOVES = [
    {}, { forward: 1 }, { back: 1 }, { forward: 1, left: 1 }, { forward: 1, right: 1 },
    { back: 1, left: 1 }, { back: 1, right: 1 }, { left: 1 }, { right: 1 }
  ];
  const turnTo = a => Math.atan2(Math.sin(a), Math.cos(a));

  function createAI(o) {
    const side = o.side, rand = o.rand || Math.random;
    const between = (lo, hi) => lo + rand() * (hi - lo);
    const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.73;
    const eyes = new WeakMap();                            // shell → when it was last seen to turn
    let s;
    function reset() {
      s = { n: 0, past: [], dodge: null, aim: null, gap: between(0.3, 0.7), burst: 0, burstMax: 2 + Math.floor(rand() * 3), hide: 0, goal: null, held: 0, special: false, still: 0, unstick: 0, unstickMove: null, mode: 'hunt' };
    }
    reset();

    // ── Dodging ───────────────────────────────────────────────────────────
    function noticed(m, me) {
      return m.shells.filter(b => {
        let e = eyes.get(b);
        if (!e || e.bounces !== b.bounces) eyes.set(b, e = { bounces: b.bounces, at: b.age });
        return b.age - e.at >= NOTICE && Math.hypot(b.x - me.x, b.y - me.y) < REACH && !R.powers.hidden(m, b.x, b.y, me.x, me.y);
      });
    }
    function danger(m, me, shells, move, time) {
      const t = { x: me.x, y: me.y, a: me.a, v: me.v, w: me.w, boost: me.boost, ghost: me.ghost };
      const flying = shells.map(b => Object.assign({}, b));
      let least = 99;
      for (let k = 0; k < time / DT; k++) {
        R.drive(m.arena, t, move, DT);
        for (const b of flying) {
          R.fly(m.arena, b, DT * R.powers.pace(m, b));
          if (R.touches(t, b, 3)) return k * DT - 10;          // hit: later is better
          least = Math.min(least, Math.hypot(b.x - t.x, b.y - t.y));
        }
      }
      return least;
    }

    // ── Shooting ──────────────────────────────────────────────────────────
    // Flies a shell fired at angle `a`: when it would hit the other tank, or null
    // when it wouldn't, or would pass through this one first.
    function shot(m, me, foe, a) {
      const b = R.launch(m.arena, { x: me.x, y: me.y, a }, side, null, { pierce: !!me.weapon && me.weapon.id === 'pierce' });
      const still = { x: foe.x, y: foe.y, a: foe.a };
      const vx = Math.cos(foe.a) * foe.v, vy = Math.sin(foe.a) * foe.v;
      let clearOfMe = false;
      for (let t = 0; t < LOOK; t += DT) {
        R.fly(m.arena, b, DT);
        if (b.bounces > 2) return null;
        const lead = Math.min(t, 0.55) * 0.8;
        still.x = foe.x + vx * lead; still.y = foe.y + vy * lead;
        if (R.touches(still, b)) return { t, bounces: b.bounces };
        const on = R.touches(me, b, 6);
        if (!on) clearOfMe = true; else if (clearOfMe || b.bounces) return null;
      }
      return null;
    }
    function findShot(m, me, foe) {
      const direct = Math.atan2(foe.y - me.y, foe.x - me.x);
      const list = [direct, direct + between(-0.25, 0.25), direct + between(-0.5, 0.5), me.a];
      for (let i = 0; i < ANGLES; i++) list.push(me.a + between(-Math.PI, Math.PI));
      if (s.aim) list.push(s.aim.a);
      let best = null;
      for (const a of list) {
        const hit = shot(m, me, foe, a);
        if (!hit) continue;
        const cost = hit.t + hit.bounces * 0.25 + Math.abs(turnTo(a - me.a)) * 0.45 + (hit.bounces && Math.abs(foe.v) > 60 ? hit.t * 0.6 : 0);
        if (cost < 2.4 && (!best || cost < best.cost)) best = { a, cost, bounces: hit.bounces, t: hit.t };
      }
      return best;
    }

    // ── Getting about ─────────────────────────────────────────────────────
    function hideout(m, me, foe) {
      const from = M.cellOf(me.x, me.y, m.arena), at = M.cellOf(foe.x, foe.y, m.arena);
      const mine = M.distances(m.arena, from.c, from.r), theirs = M.distances(m.arena, at.c, at.r);
      let best = null;
      for (const { c, r } of M.cells(m.arena)) {
        const p = M.spot(m.arena, c, r);
        if (mine[c][r] < 1 || mine[c][r] > 5 || theirs[c][r] < 2 || mine[c][r] >= theirs[c][r] + 2) continue;
        if (M.sight(m.arena, p.x, p.y, foe.x, foe.y, 1)) continue;
        const v = M.ways(m.arena, c, r) * 0.5 - mine[c][r] * 0.4 + rand();
        if (!best || v > best.v) best = { v, c, r };
      }
      return best;
    }
    function route(m, me, goal) {
      let at = M.cellOf(me.x, me.y, m.arena);
      if (me.ghost && (s.hide > 0 || s.fetch || (!s.seen && s.close > 250))) return M.spot(m.arena, goal.c, goal.r);
      let dist = M.distances(m.arena, goal.c, goal.r);
      if (m.mines.length) {
        const shut = new Set(m.mines.map(q => { const c = M.cellOf(q.x, q.y, m.arena); return M.key(m.arena, c.c, c.r); }));
        shut.delete(M.key(m.arena, at.c, at.r));
        const round = M.distances(m.arena, goal.c, goal.r, shut);
        s.barred = round[at.c][at.r] < 0;
        if (!s.barred) dist = round;
      }
      let to = { x: M.mid(at.c), y: M.mid(at.r) };
      for (let i = 0; i < 4 && dist[at.c][at.r] > 0; i++) {
        const next = M.open(m.arena, at.c, at.r).filter(p => dist[p.c][p.r] >= 0).sort((p, q) => dist[p.c][p.r] - dist[q.c][q.r])[0];
        const x = M.mid(next.c), y = M.mid(next.r);
        if (!M.sight(m.arena, me.x, me.y, x, y, 23)) break;     // farther on only by a lane it fits
        to = { x, y }; at = next;
      }
      return to;
    }

    // The nearest pickup worth driving to: not one the other tank will have first.
    function pickup(m, me, foe) {
      const a = M.cellOf(me.x, me.y, m.arena), b = M.cellOf(foe.x, foe.y, m.arena);
      const mine = M.distances(m.arena, a.c, a.r), theirs = M.distances(m.arena, b.c, b.r);
      return m.items.map(i => M.cellOf(i.x, i.y, m.arena)).filter(c => mine[c.c][c.r] <= 6 && mine[c.c][c.r] <= theirs[c.c][c.r] + 1)
        .sort((p, q) => mine[p.c][p.r] - mine[q.c][q.r])[0] || null;
    }
    // What to do with the fire key when it carries something that isn't a plain shot.
    function special(m, me, foe, blind) {
      const id = me.weapon.id;
      if (id !== 'seeker') return false;
      if (s.gap > 0 || s.dodge) return true;
      const at = M.cellOf(foe.x, foe.y, m.arena), here = M.cellOf(me.x, me.y, m.arena);
      const far = M.distances(m.arena, at.c, at.r)[here.c][here.r];
      if (far <= 9 && !blind) { const to = route(m, me, at); s.aim = { a: Math.atan2(to.y - me.y, to.x - me.x), bounces: 0, t: 0, e: 0 }; }
      return true;
    }

    // Is this the moment for the special it carries?
    function ready(m, me, foe) {
      const id = me.special.id;
      s.held += THINK * R.STEP;
      if (id === 'mirror') return !!s.dodge && !me.effect;
      if (id === 'smoke') return !!s.dodge || (s.hide > 0 && s.seen);
      if (id === 'switch') return (!!s.dodge && s.worst < 0) || (s.held > 4 && s.seen);
      const at = M.cellOf(foe.x, foe.y, m.arena), here = M.cellOf(me.x, me.y, m.arena);
      const far = M.distances(m.arena, at.c, at.r)[here.c][here.r];
      if (id === 'ghost') return !me.effect && !s.seen && far >= 4;
      return !s.dodge && far >= 1 && far <= 5 && Math.abs(me.v) > 60 && !m.mines.some(q => Math.hypot(q.x - me.x, q.y - me.y) < 130);
    }

    function think(m, me, foe) {
      const blind = R.powers.hidden(m, foe.x, foe.y, me.x, me.y);
      if (blind && s.known) foe = Object.assign({}, foe, s.known); else s.known = { x: foe.x, y: foe.y };
      const shells = noticed(m, me);
      // Once dodging it goes on until standing still and driving on are both safe
      // too: a way out that is dropped half way leads back into the shell.
      const before = s.dodge;
      s.dodge = null;
      if (shells.length && !(me.effect && me.effect.id === 'mirror') && [s.last || {}].concat(before ? [{}, { forward: 1 }] : []).some(move => danger(m, me, shells, move, 0.9) < 34)) {
        let best = null;
        for (const move of MOVES) {
          const v = danger(m, me, shells, move, 0.9) + (move === before ? 5 : 0);
          if (!best || v > best.v) best = { v, move };
        }
        s.dodge = best.move; s.worst = best.v;
      }
      const left = R.SHELL.max - R.active(m, side);
      const old = s.aim;
      s.aim = null;
      const plate = m.tanks[1 - side].effect && m.tanks[1 - side].effect.id === 'mirror';
      if (me.weapon && special(m, me, foe, blind)) { /* done */ }
      else if (s.gap <= 0 && (left > 0 || me.weapon) && !s.dodge && !blind && !plate) {
        const found = findShot(m, me, foe);
        if (found && !(me.weapon && me.weapon.id === 'scatter' && found.t > 0.85)) {
          // The hand's error belongs to the shot: it isn't drawn again while aiming.
          const e = old && Math.abs(turnTo(old.a - found.a)) < 0.12 ? old.e : gauss() * (found.bounces ? ERROR.bank : ERROR.direct);
          s.aim = Object.assign(found, { e });
        }
      }
      if (s.hide <= 0 && (s.burst >= s.burstMax || (left === 0 && !me.weapon))) {
        s.goal = hideout(m, me, foe);
        s.hide = s.goal ? between(0.8, 1.7) : 0;
        s.burst = 0; s.burstMax = 2 + Math.floor(rand() * 3);
      }
      if (s.hide <= 0) s.goal = M.cellOf(foe.x, foe.y, m.arena);
      s.fetch = m.items.length ? pickup(m, me, foe) : null;
      s.to = route(m, me, s.fetch || s.goal);
      s.close = Math.hypot(foe.x - me.x, foe.y - me.y);
      s.seen = M.sight(m.arena, me.x, me.y, foe.x, foe.y, 3);
      const mine = s.barred && !s.aim && !s.dodge && s.gap <= 0 && m.mines.find(q => q.age > 1 && Math.hypot(q.x - me.x, q.y - me.y) > 90 && Math.hypot(q.x - me.x, q.y - me.y) < 330 && M.sight(m.arena, me.x, me.y, q.x, q.y, 5));
      if (mine) s.aim = { a: Math.atan2(mine.y - me.y, mine.x - me.x), bounces: 1, t: 0, e: 0 };
      s.barred = false;
      if (me.special) s.special = ready(m, me, foe); else s.held = 0;
    }

    // Turn to an angle: -1, 0 or 1, letting go early enough to stop on it.
    function steer(me, a, within) {
      const off = turnTo(a - me.a) - me.w * Math.abs(me.w) / (2 * R.TANK.turnAccel);
      return Math.abs(off) < within ? 0 : off < 0 ? -1 : 1;
    }
    const keys = (go, turn, fire) => ({ forward: go > 0, back: go < 0, right: turn > 0, left: turn < 0, fire: !!fire });

    function act(m, me, foe) {
      if (me.charge) { s.mode = 'aim'; return keys(0, 0); }
      if (s.dodge) { s.mode = 'dodge'; return keys((s.dodge.forward || 0) - (s.dodge.back || 0), (s.dodge.right || 0) - (s.dodge.left || 0)); }
      if (s.aim) {
        s.mode = 'aim';
        const a = s.aim.a + s.aim.e, off = Math.abs(turnTo(a - me.a));
        if (off < 0.022) {
          s.gap = between(GAP[0], GAP[1]); s.burst++; s.aim = null;
          return keys(0, 0, true);
        }
        return keys(!s.aim.bounces && off < 0.5 && s.close > 260 ? 1 : 0, steer(me, a, 0.012));
      }
      if (s.unstick > 0) { s.mode = 'unstick'; return s.unstickMove; }
      s.mode = s.fetch ? 'fetch' : s.hide > 0 ? 'retreat' : 'hunt';
      const dx = s.to.x - me.x, dy = s.to.y - me.y, d = Math.hypot(dx, dy);
      if (s.hide <= 0 && s.seen && s.close < 230 && !s.fetch) {
        const face = Math.atan2(foe.y - me.y, foe.x - me.x);
        return keys(s.close < 130 ? -1 : 0, steer(me, face, 0.05));
      }
      if (d < 16) return keys(0, s.hide > 0 ? steer(me, Math.atan2(foe.y - me.y, foe.x - me.x), 0.1) : 0);
      const a = Math.atan2(dy, dx), off = Math.abs(turnTo(a - me.a));
      // Backing out is quicker than turning round for a short way.
      if (off > 2.3 && d < 130) return keys(-1, steer(me, turnTo(a + Math.PI), 0.06));
      return keys(off < (d < 60 ? 0.35 : 0.7) ? 1 : 0, steer(me, a, 0.05));
    }

    return {
      reset,
      get debug() { return s; },
      input(m) {
        const me = m.tanks[side], other = m.tanks[1 - side];
        if (m.phase !== 'live' || !me.alive || !other.alive) return {};
        s.past.push({ x: other.x, y: other.y, a: other.a, v: other.v });
        if (s.past.length > Math.round(SIGHT / R.STEP)) s.past.shift();
        const foe = s.past[0];
        s.gap -= R.STEP; s.hide -= R.STEP; s.unstick -= R.STEP;
        if (s.n++ % THINK === 0) think(m, me, foe);
        const out = act(m, me, foe);
        // Never onto a mine it can see: let go of the pedal, unless it is dodging.
        if (m.mines.length && !s.dodge && (out.forward || out.back)) {
          const k = (out.forward ? 1 : -1) * 34, x = me.x + Math.cos(me.a) * k, y = me.y + Math.sin(me.a) * k;
          if (m.mines.some(q => Math.hypot(q.x - x, q.y - y) < 36 && Math.hypot(q.x - me.x, q.y - me.y) > 25)) { out.forward = !out.forward; out.back = !out.back; }
        }
        // Pushing at something without moving: back off another way.
        if ((out.forward || out.back) && Math.abs(me.v) < 15) s.still += R.STEP; else s.still = 0;
        if (s.still > 0.45) {
          s.still = 0; s.unstick = between(0.3, 0.55);
          s.unstickMove = keys(out.forward ? -1 : 1, rand() < 0.5 ? -1 : 1);
        }
        s.last = out;
        if (!s.special) return out;
        s.special = false;
        return Object.assign({}, out, { special: true });
      }
    };
  }

  const api = { createAI, SIGHT, NOTICE };
  if (node) module.exports = api;
  else root.PergamonRicochet.ai = api;
})(typeof window !== 'undefined' ? window : globalThis);
