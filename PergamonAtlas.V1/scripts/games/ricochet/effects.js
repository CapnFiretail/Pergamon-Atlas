// Ricochet's effects: muzzle flashes, sparks, smoke, wrecks and the
// screen's shake. Only for show: nothing here is read by the rules. In arena units.
//
//   createEffects({ calm })   calm() is true under reduced motion: no shake, no
//                             flying debris, and explosions are a still flash
//   fx.event(e, ids)          an event of rules.js; ids = the two tanks' colours
//   fx.drive(m)               once a frame: shell trails
//   fx.update(dt)             seconds since the last frame, not steps
//   fx.under(g, C)            what lies on the floor: scorches
//   fx.over(g, C)             what flies above the tanks
//   fx.shake()                { x, y } to offset the arena by now
//   fx.recoil[side]           for art.tank
//   fx.clear()                a new arena
//
// Everything has a cap, so a long match costs no more than a short one.
(function (root) {
  'use strict';
  const X = root.PergamonRicochet, A = X.art, R = X.rules;
  const BITS = 260;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function createEffects(o) {
    let bits = [], marks = [], quake = 0;
    const fx = { recoil: [0, 0] };
    const add = b => { b.t = 0; bits.push(b); if (bits.length > BITS) bits.shift(); };
    function sparks(x, y, color, n, speed) {
      for (let i = 0; i < n; i++) { const a = rnd(0, 7), v = rnd(0.35, 1) * speed; add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.12, 0.3), color }); }
    }
    function smoke(x, y, n, size, spread) {
      for (let i = 0; i < n; i++) { const a = rnd(0, 7), v = rnd(0, spread); add({ kind: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(0.5, 1) * size, life: rnd(0.4, 0.9) }); }
    }

    fx.event = (e, ids) => {
      const calm = o.calm();
      if (e.type === 'fire') {
        fx.recoil[e.side] = 1;
        add({ kind: 'flash', x: e.x, y: e.y, a: e.a, life: 0.09, color: A.TANKS[ids[e.side]].light });
        if (!calm) smoke(e.x, e.y, 3, 7, 26);
      } else if (e.type === 'ricochet') {
        add({ kind: 'ring', x: e.x, y: e.y, r: 11, life: 0.18, color: A.TANKS[ids[e.owner]].body });
        if (!calm) sparks(e.x, e.y, A.TANKS[ids[e.owner]].light, 5, 150);
      } else if (e.type === 'expire') {
        smoke(e.x, e.y, calm ? 1 : 3, 6, 14);
      } else if (e.type === 'pickup' || e.type === 'special' || e.type === 'ended' || e.type === 'absorb' || e.type === 'deflect') {
        const c = e.id ? X.powerArt.KINDS[X.powers.BY[e.id].kind] : [150, 208, 255];
        add({ kind: 'ring', x: e.x, y: e.y, r: e.type === 'absorb' ? 74 : e.type === 'deflect' ? 20 : 50, life: e.type === 'deflect' ? 0.2 : 0.4, color: c });
        if (!calm && e.type !== 'ended') sparks(e.x, e.y, c, e.type === 'absorb' ? 22 : 9, e.type === 'absorb' ? 260 : 170);
      } else if (e.type === 'switched') {
        for (const [x, y] of [[e.ax, e.ay], [e.bx, e.by]]) add({ kind: 'ring', x, y, r: 60, life: 0.4, color: X.powerArt.KINDS.mobility });
      } else if (e.type === 'breach') {
        add({ kind: 'ring', x: e.x, y: e.y, r: 46, life: 0.3, color: X.powerArt.KINDS.tactical });
        if (!calm) for (let i = 0; i < 14; i++) add({ kind: 'chunk', x: e.x + (e.tall ? 0 : rnd(-45, 45)), y: e.y + (e.tall ? rnd(-45, 45) : 0), vx: rnd(-90, 90), vy: rnd(-90, 90), a: rnd(0, 7), w: rnd(-9, 9), s: rnd(5, 11), life: rnd(0.4, 0.9), color: [120, 134, 146] });
      } else if (e.type === 'blast') {
        add({ kind: 'blast', x: e.x, y: e.y, r: e.r, life: 0.35, color: [255, 200, 120] });
        marks.push({ x: e.x, y: e.y, a: 0 });
        if (!calm) { quake = Math.max(quake, 0.6); sparks(e.x, e.y, [255, 210, 140], 16, 260); smoke(e.x, e.y, 7, 15, 60); }
      } else if (e.type === 'destroy') {
        const P = A.TANKS[ids[e.side]];
        marks.push({ x: e.x, y: e.y, a: rnd(0, 7) });
        add({ kind: 'blast', x: e.x, y: e.y, r: 62, life: calm ? 0.35 : 0.42, color: P.light });
        add({ kind: 'ring', x: e.x, y: e.y, r: 96, life: 0.5, color: P.body });
        if (calm) return;
        quake = 1;
        sparks(e.x, e.y, P.light, 26, 330);
        smoke(e.x, e.y, 14, 20, 80);
        for (let i = 0; i < 16; i++) { const a = rnd(0, 7), v = rnd(60, 260); add({ kind: 'chunk', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: rnd(0, 7), w: rnd(-14, 14), s: rnd(3, 8), life: rnd(0.7, 1.4), color: i % 3 ? P.body : P.dark }); }
      }
    };
    fx.drive = m => {
      for (const b of m.shells) {
        const q = b.trail || (b.trail = []);
        const e = q[q.length - 1];
        if (!e || Math.hypot(b.x - e.x, b.y - e.y) > 5) { q.push({ x: b.x, y: b.y }); if (q.length > 9) q.shift(); }
      }
    };
    fx.update = dt => {
      for (const b of bits) {
        b.t += dt;
        if (b.vx === undefined) continue;
        const drag = Math.exp(-dt * (b.kind === 'chunk' ? 3.2 : 2));
        b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= drag; b.vy *= drag;
        if (b.w) { b.a += b.w * dt; b.w *= drag; }
      }
      bits = bits.filter(b => b.t < b.life);
      quake = Math.max(0, quake - dt * 2.8);
      for (const i of [0, 1]) fx.recoil[i] = Math.max(0, fx.recoil[i] - dt * 7);
    };
    fx.shake = () => { const k = quake * quake * 7; return k ? { x: rnd(-k, k), y: rnd(-k, k) } : { x: 0, y: 0 }; };

    fx.under = g => {
      for (const s of marks) {
        const k = g.createRadialGradient(s.x, s.y, 4, s.x, s.y, 44);
        k.addColorStop(0, 'rgba(0,0,0,0.5)'); k.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = k; g.beginPath(); g.arc(s.x, s.y, 44, 0, 7); g.fill();
      }
    };
    fx.trail = (g, b, id, C) => {
      const q = b.trail;
      if (!q) return;
      const P = A.TANKS[id];
      q.forEach((p, i) => {
        g.fillStyle = A.rgb(C.dark ? P.body : P.dark, 0.34 * (i + 1) / q.length);
        g.beginPath(); g.arc(p.x, p.y, 1.2 + 2.6 * (i + 1) / q.length, 0, 7); g.fill();
      });
    };
    fx.over = (g, C) => {
      for (const b of bits) {
        const k = b.t / b.life, out = 1 - k;
        if (b.kind === 'spark') {
          g.strokeStyle = A.rgb(C.dark ? b.color : C.top, out); g.lineWidth = 1.8;
          g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.035, b.y - b.vy * 0.035); g.stroke();
        } else if (b.kind === 'smoke') {
          g.fillStyle = A.rgb(C.smoke, 0.3 * out);
          g.beginPath(); g.arc(b.x, b.y, b.r * (0.6 + k * 0.8), 0, 7); g.fill();
        } else if (b.kind === 'ring') {
          g.strokeStyle = A.rgb(b.color, 0.9 * out); g.lineWidth = 1 + 3 * out;
          g.beginPath(); g.arc(b.x, b.y, b.r * (0.25 + 0.75 * Math.sqrt(k)), 0, 7); g.stroke();
        } else if (b.kind === 'blast') {
          const r = b.r * (0.45 + 0.55 * Math.sqrt(k));
          const f = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
          f.addColorStop(0, A.rgb([255, 250, 232], out)); f.addColorStop(0.45, A.rgb([255, 176, 70], 0.85 * out)); f.addColorStop(1, A.rgb([224, 84, 40], 0));
          g.fillStyle = f; g.beginPath(); g.arc(b.x, b.y, r, 0, 7); g.fill();
        } else if (b.kind === 'flash') {
          g.save(); g.translate(b.x, b.y); g.rotate(b.a);
          g.fillStyle = A.rgb([255, 236, 178], out);
          g.beginPath(); g.moveTo(-3, -4); g.lineTo(17, 0); g.lineTo(-3, 4); g.closePath(); g.fill();
          g.beginPath(); g.arc(0, 0, 6.5, 0, 7); g.fill();
          g.restore();
        } else if (b.kind === 'chunk') {
          g.save(); g.translate(b.x, b.y); g.rotate(b.a);
          g.fillStyle = A.rgb(b.color, Math.min(1, out * 2));
          g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s / 1.5);
          g.restore();
        }
      }
    };
    fx.clear = () => { bits = []; marks = []; quake = 0; fx.recoil = [0, 0]; };
    fx.count = () => bits.length + marks.length;
    return fx;
  }

  X.effects = { createEffects };
})(window);
