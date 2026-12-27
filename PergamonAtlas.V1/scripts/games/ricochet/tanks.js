// Ricochet's tanks: four liveries, and the three styles they can be drawn in. Looks only: the
// rules know one tank (rules.js, TANK: 44 × 34, its muzzle 31 ahead of the middle), and
// every design fills that box, so what is seen is what can be hit.
//
//   TANKS                  red, green, blue, yellow: { name, body, dark, light }
//   DESIGNS                [{ id, name, shape, paint }]: the Tank Style setting's choices, a
//                          matter of taste only. The first is the default. Another style is
//                          another entry here: the setting and its test go by this list
//     shape(g)               its outline as a path (the shadow is made from it)
//     paint(g, P, o)         drawn facing right about 0, 0 in livery P
//   tank(g, t, livery, o)  a tank { x, y, a }; o = { design, recoil }: a design's id and
//                          its barrel's recoil, 0 to 1
//   rgb(c, alpha)          a colour [r, g, b] as CSS
(function (root) {
  'use strict';
  const TANKS = {
    red: { name: 'Red', body: [226, 72, 77], dark: [138, 32, 40], light: [255, 154, 148] },
    green: { name: 'Green', body: [52, 168, 100], dark: [22, 92, 54], light: [142, 224, 172] },
    blue: { name: 'Blue', body: [62, 132, 240], dark: [26, 66, 146], light: [156, 198, 255] },
    yellow: { name: 'Yellow', body: [240, 188, 44], dark: [146, 100, 10], light: [255, 228, 142] }
  };
  const INK = [22, 25, 30];
  const rgb = (c, a) => a === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  function box(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  }
  function disc(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }
  function fill(g, color, edge, width) {
    g.fillStyle = rgb(color); g.fill();
    if (edge) { g.lineWidth = width || 2; g.strokeStyle = rgb(edge); g.stroke(); }
  }

  // ── The styles ──────────────────────────────────────────────────────────
  // A block, a turret and a barrel in one flat colour: nothing else.
  const simple = {
    id: 'simple', name: 'Simple',
    shape(g) { box(g, -22, -17, 44, 34, 4); },
    paint(g, P, o) {
      box(g, -21, -16, 42, 32, 3.5); fill(g, P.body, P.dark);
      box(g, 0 - o.recoil * 5, -4.5, 30, 9, 1.5); fill(g, P.body, P.dark);
      disc(g, -1, 0, 10); fill(g, P.body, P.dark);
    }
  };
  // A big round body between two dark rails: a counter from a board game.
  const roundel = {
    id: 'roundel', name: 'Roundel',
    shape(g) { box(g, -22, -17, 44, 34, 5); },
    paint(g, P, o) {
      box(g, -21.5, -16.5, 43, 33, 5); fill(g, P.dark, INK, 1.2);
      box(g, 6 - o.recoil * 5, -5, 24.5, 10, 2.5); fill(g, P.light, P.dark, 1.8);
      disc(g, -1, 0, 15); fill(g, P.body, P.dark, 1.8);
      disc(g, -1, 0, 7); fill(g, P.light);
    }
  };
  // Two rounded tracks and a glossy turret in a heavy outline, as the Rally power-ups have.
  // The approved study's own paths: don't redraw them.
  const OUTLINE = [21, 26, 37];
  const rally = {
    id: 'rally', name: 'Rally',
    shape(g) { box(g, -22, -17, 44, 34, 8); },
    paint(g, P, o) {
      const rim = (d, color, width) => { const p = new Path2D(d); g.fillStyle = rgb(color); g.fill(p); g.lineWidth = width || 2; g.strokeStyle = rgb(OUTLINE); g.stroke(p); };
      const line = (d, width) => { g.lineWidth = width; g.strokeStyle = rgb(P.light); g.stroke(new Path2D(d)); };
      g.save();
      g.lineJoin = g.lineCap = 'round';
      rim('M-11 -16h22q10 0 10 10v12q0 10 -10 10h-22q-10 0 -10 -10v-12q0 -10 10 -10Z', P.dark);
      rim('M-15 -16h30q6 0 6 6v0q0 6 -6 6h-30q-6 0 -6 -6v0q0 -6 6 -6Z', P.body);
      rim('M-15 4h30q6 0 6 6v0q0 6 -6 6h-30q-6 0 -6 -6v0q0 -6 6 -6Z', P.body);
      line('M-15 -12H-8M10 -12H14M-15 8H-11', 2);
      g.save();
      g.translate(-o.recoil * 5, 0);                          // the barrel alone
      rim('M7 -5h19q4 0 4 4v2q0 4 -4 4h-19q-4 0 -4 -4v-2q0 -4 4 -4Z', P.body);
      line('M17 -2H26', 2);
      g.restore();
      rim('M-14 0a12 12 0 1 0 24 0a12 12 0 1 0 -24 0Z', P.body, 2.4);
      g.fillStyle = rgb(P.dark); g.fill(new Path2D('M-11 5Q1 14 8 0Q8 9 -2 11Q-8 11 -11 5'));
      line('M-9 -3Q-7 -8 -2 -8', 2.8);
      g.restore();
    }
  };
  const DESIGNS = [simple, roundel, rally];
  const design = id => DESIGNS.find(d => d.id === id) || simple;

  function tank(g, t, livery, o) {
    o = o || {};
    const d = design(o.design);
    g.save();
    g.translate(t.x + 2, t.y + 3.5); g.rotate(t.a);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    d.shape(g); g.fill();
    g.restore();
    g.save();
    g.translate(t.x, t.y); g.rotate(t.a);
    d.paint(g, TANKS[livery], { recoil: o.recoil || 0 });
    g.restore();
  }

  const api = { TANKS, DESIGNS, design, tank, rgb, box, INK };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonRicochet = root.PergamonRicochet || {}; root.PergamonRicochet.tanks = api; }
})(typeof window !== 'undefined' ? window : globalThis);
