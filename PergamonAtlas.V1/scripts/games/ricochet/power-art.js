// How Ricochet's power-ups look in the arena, in arena units. Draws what the match
// holds (powers.js) and keeps nothing but the pictures (images/games/ricochet/power-*.svg).
//
//   KINDS                      each kind's colour, as in the pictures
//   icon(id)                   a power-up's picture, as an address: the one place it is
//                              worked out. The approved set is Rally (2026-12-26), as it was
//                              delivered: don't redraw it; 40 x 40, a clear background
//   ground(g, m, C, time)      pickups and mines: under the tanks
//   clouds(g, m, C)            smoke: over tanks and shells, under the walls
//   above(g, m, C, ids, calm, keys)  beams, what a tank carries and has working. Nothing is
//                              shown of a tank in smoke. keys[side]: the key that uses
//                              a tank's special, shown beside it (null: none)
(function (root) {
  'use strict';
  const X = root.PergamonRicochet, A = X.art, P = X.powers, M = X.maze;
  const KINDS = { offensive: [255, 104, 70], defensive: [72, 175, 255], mobility: [255, 211, 68], tactical: [176, 138, 255] };
  const icon = id => `/images/games/ricochet/power-${id}.svg`;
  const pictures = {};
  P.ROSTER.forEach(p => { const i = new Image(); i.src = icon(p.id); pictures[p.id] = i; });
  function picture(g, id, x, y, size) {
    const i = pictures[id];
    if (i.complete && i.naturalWidth) g.drawImage(i, x - size / 2, y - size / 2, size, size);
  }
  const color = id => KINDS[P.BY[id].kind];
  const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };

  function ground(g, m, C, calm) {
    for (const q of m.mines) {
      const ready = q.age >= P.MINE.arm, lit = q.fuse !== null || (!calm && q.age % 1.2 < 0.16) || !ready;
      circle(g, q.x, q.y + 1.5, 11); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fill();
      circle(g, q.x, q.y, 10); g.fillStyle = A.rgb([44, 38, 60]); g.fill();
      g.lineWidth = 2; g.strokeStyle = A.rgb(KINDS.tactical); g.stroke();
      circle(g, q.x, q.y, 3.6); g.fillStyle = A.rgb(!ready ? [255, 210, 110] : lit ? [255, 90, 80] : [120, 40, 50]); g.fill();
      if (q.fuse !== null) { circle(g, q.x, q.y, P.MINE.blast); g.strokeStyle = 'rgba(255,90,80,0.8)'; g.stroke(); }
    }
    for (const i of m.items) {
      const left = P.LIE - i.age;
      if (left < 3 && !calm && left % 0.4 < 0.14) continue;    // about to go
      const pop = Math.min(1, i.age / 0.25), size = 40 * (0.5 + 0.5 * pop) + (calm ? 0 : Math.sin(i.age * 4) * 1.6);
      g.save(); g.translate(0, (i.y + 20) * 0.7); g.scale(1, 0.3); circle(g, i.x, i.y + 20, 15); g.restore(); g.fillStyle = 'rgba(0,0,0,0.22)'; g.fill();
      if (i.age < 0.6) { circle(g, i.x, i.y, 24 + 40 * i.age); g.lineWidth = 2; g.strokeStyle = A.rgb(color(i.id), 1 - i.age / 0.6); g.stroke(); }
      picture(g, i.id, i.x, i.y, size);
    }
  }

  const PUFFS = [[0, 0, 0.62], [-0.45, -0.2, 0.5], [0.45, -0.22, 0.5], [-0.3, 0.42, 0.5], [0.34, 0.4, 0.5], [0, -0.5, 0.48], [0.62, 0.12, 0.36], [-0.64, 0.14, 0.36]];
  function clouds(g, m, C) {
    for (const c of m.clouds) {
      const r = P.CLOUD.r * Math.min(1, 0.4 + c.age * 2.4), k = Math.min(1, c.age * 5, (P.CLOUD.life - c.age) / 1.1);
      const tone = C.dark ? [92, 106, 118] : [226, 234, 238];
      for (const [x, y, s] of PUFFS) {
        const px = c.x + x * r + Math.sin(c.age * 0.8 + x * 9) * 4, py = c.y + y * r + Math.cos(c.age * 0.7 + y * 9) * 4;
        const f = g.createRadialGradient(px, py, 0, px, py, s * r);
        f.addColorStop(0, A.rgb(tone, k)); f.addColorStop(0.72, A.rgb(tone, 0.94 * k)); f.addColorStop(1, A.rgb(tone, 0));
        g.fillStyle = f; circle(g, px, py, s * r); g.fill();
      }
    }
  }

  function ray(g, points, color, alpha, width) {
    g.lineCap = g.lineJoin = 'round';
    g.beginPath(); points.forEach((p, i) => { if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
    g.strokeStyle = A.rgb(color, alpha); g.lineWidth = width; g.stroke();
    g.lineCap = 'butt';
  }
  function above(g, m, C, ids, calm, keys) {
    for (const b of m.beams) {
      const k = 1 - b.age / P.BEAM.show, P2 = A.TANKS[ids[b.owner]];
      ray(g, b.points, P2.body, 0.5 * k, 14 * k + 2);
      ray(g, b.points, C.dark ? [255, 252, 240] : P2.dark, k, 4 * k + 1);
    }
    m.tanks.forEach((t, side) => {
      if (!t.alive || m.phase === 'over' || X.rules.powers.hidden(m, t.x, t.y, -1e4, -1e4)) return;
      if (t.charge) {
        const k = 1 - t.charge / P.BEAM.charge;
        ray(g, X.rules.powers.trace(m, side).points, A.TANKS[ids[side]].body, 0.25 + 0.5 * k, 1.5);
        circle(g, t.x + Math.cos(t.a) * 33, t.y + Math.sin(t.a) * 33, 3 + 6 * k); g.fillStyle = A.rgb([255, 244, 214], 0.9); g.fill();
      }
      if (t.swap > 0) for (const q of m.tanks) { circle(g, q.x, q.y, 24 + 60 * t.swap); g.lineWidth = 3; g.strokeStyle = A.rgb(KINDS.mobility, 0.9); g.stroke(); }
      if (t.effect) {
        const { id, left, time } = t.effect, c = color(id);
        if (id === 'shield' || id === 'mirror') {
          circle(g, t.x, t.y, 31); g.fillStyle = A.rgb(c, 0.06); g.fill();
          g.lineWidth = id === 'mirror' ? 3.5 : 2; g.strokeStyle = A.rgb(id === 'mirror' ? (C.dark ? [214, 236, 255] : [40, 96, 150]) : c, 0.85); g.stroke();
        }
        if (id === 'overdrive' && t.v > 60) {                  // a flame at the back, no longer than the tank
          const n = calm ? 14 : 11 + 5 * Math.sin(left * 60), c0 = Math.cos(t.a), s0 = Math.sin(t.a);
          for (const w of [-9, 9]) {
            const x = t.x - c0 * 22 - s0 * w, y = t.y - s0 * 22 + c0 * w;
            g.beginPath(); g.moveTo(x - s0 * 4, y + c0 * 4); g.lineTo(x - c0 * n, y - s0 * n); g.lineTo(x + s0 * 4, y - c0 * 4); g.closePath();
            g.fillStyle = A.rgb(c); g.fill();
          }
        }
        // The time it has left, as an arc that empties; it flickers at the end.
        if (left > 1.2 || calm || left % 0.3 > 0.1) {
          g.lineWidth = 3; g.strokeStyle = A.rgb(C.dark ? c : c.map(v => v * 0.72));
          g.beginPath(); g.arc(t.x, t.y, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, left / time)); g.stroke();
        }
      }
      // What it carries, in a row above it (below at the top edge): the weapon, then
      // the special with its key.
      const row = [t.weapon, t.special].filter(Boolean), y = t.y + (t.y < 72 ? 54 : -54);
      row.forEach((q, i) => {
        const key = q === t.special && keys && keys[side], wide = key ? 52 : 40;
        const x = Math.max(24, Math.min(M.W - 24 - (row.length > 1 ? 56 : 30), t.x + (row.length > 1 ? (i ? 8 : -46) : -wide / 2 + 11)));
        picture(g, q.id, x, y, 28);
        for (let k = 0; k < q.ammo; k++) { circle(g, x + 17, y + (k - (q.ammo - 1) / 2) * 7, 2.3); g.fillStyle = A.rgb(C.dark ? [255, 252, 244] : [22, 25, 30]); g.fill(); }
        if (!key) return;
        const lit = calm || Math.sin(performance.now() / 180) > -0.4;
        A.box(g, x + 23, y - 9, 18, 18, 4);
        g.fillStyle = A.rgb(lit ? color(q.id) : [70, 80, 90]); g.fill();
        g.fillStyle = A.rgb(lit ? [22, 25, 30] : [235, 240, 244]);
        g.font = '700 13px Manrope, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(key, x + 32, y + 1);
      });
    });
    // A shell the other tank's dial holds back.
    for (const b of m.shells) if (X.rules.powers.pace(m, b) < 0.6) { circle(g, b.x, b.y, 10); g.lineWidth = 1.5; g.strokeStyle = A.rgb(KINDS.defensive, 0.9); g.stroke(); }
  }

  X.powerArt = { KINDS, icon, ground, clouds, above };
})(window);
