// Ricochet's drawing: the arena and the shells, in arena units (maze.js). It draws what
// it is given and keeps nothing. The tanks are tanks.js (passed on from here: TANKS,
// DESIGNS, tank, rgb); sparks and explosions are effects.js; the colours come
// from the page's theme (game.js, styles/games/ricochet.css).
//
//   floor(g, C)               a plain chart: a little light in the middle and a
//                             graticule on the cells, as Meridian's sea
//   shadows(g, arena, C, grow)  the walls' shadows: under the tanks
//   walls(g, arena, C, grow)  the walls, 0 to 1 of the way up: slate, with one lit edge
//   shell(g, b, id, C, fade)  a shell with its owner's ring; fade near its end
//
// A wall is drawn exactly where it stands (its rectangle in the maze): its depth is
// inside that, only its shadow outside.
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const M = node ? require('./maze.js') : root.PergamonRicochet.maze;
  const T = node ? require('./tanks.js') : root.PergamonRicochet.tanks;
  const { TANKS, rgb, box, INK } = T;

  function floor(g, C) {
    const x = M.W / 2, y = M.H / 2;
    g.fillStyle = rgb(C.floor);
    g.fillRect(0, 0, M.W, M.H);
    const glow = g.createRadialGradient(x, y, 60, x, y, 620);
    glow.addColorStop(0, rgb(C.glow)); glow.addColorStop(1, rgb(C.glow, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, M.W, M.H);
    g.lineWidth = 1;
    g.strokeStyle = rgb(C.line, 0.55);
    g.beginPath();
    for (let c = 1; c < M.COLS; c++) { g.moveTo(5 + c * M.CELL, 0); g.lineTo(5 + c * M.CELL, M.H); }
    for (let r = 1; r < M.ROWS; r++) { g.moveTo(0, 5 + r * M.CELL); g.lineTo(M.W, 5 + r * M.CELL); }
    g.stroke();
  }

  // The walls at `k` of their length. The outer four always stand.
  function parts(arena, k) {
    return arena.walls.map((w, i) => {
      if (i < 4 || k >= 1) return w;
      return w.w > w.h ? { x: w.x + w.w * (1 - k) / 2, y: w.y, w: w.w * k, h: w.h } : { x: w.x, y: w.y + w.h * (1 - k) / 2, w: w.w, h: w.h * k };
    });
  }
  function shadows(g, arena, C, grow) {
    const list = parts(arena, grow === undefined ? 1 : grow);
    // One path each, so where walls meet the shadow isn't doubled.
    for (const [d, alpha] of [[2, 0.34], [5, 0.2]]) {
      g.fillStyle = C.dark ? `rgba(0,0,0,${alpha})` : `rgba(30,48,60,${alpha * 0.5})`;
      g.beginPath();
      for (const w of list) g.rect(w.x + d * 0.6, w.y + d, w.w, w.h);
      g.fill();
    }
  }
  function walls(g, arena, C, grow) {
    const list = parts(arena, grow === undefined ? 1 : grow);
    // Every side, then every edge, then every top, so joined walls read as one.
    const all = (color, x, y, w, h, r) => {
      g.fillStyle = rgb(color);
      for (const p of list) { box(g, p.x + x, p.y + y, Math.max(0, p.w + w), Math.max(0, p.h + h), r); g.fill(); }
    };
    all(C.side, 0, 0, 0, 0, 2.5);
    all(C.edge, 0.5, 0.3, -1, -2.3, 2.2);
    all(C.top, 0.8, 1.3, -1.6, -3.3, 2);
  }
  function shell(g, b, id, C, fade) {
    const P = TANKS[id];
    g.globalAlpha = fade === undefined ? 1 : fade;
    if (b.seek) {                                            // a seeker is a triangle that points where it goes
      const k = 1 / Math.hypot(b.vx, b.vy), c = b.vx * k, s = b.vy * k;
      g.beginPath();
      g.moveTo(b.x + c * 13, b.y + s * 13); g.lineTo(b.x - c * 8 - s * 9, b.y - s * 8 + c * 9); g.lineTo(b.x - c * 8 + s * 9, b.y - s * 8 - c * 9);
      g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 2.5; g.strokeStyle = rgb(C.dark ? [255, 252, 244] : INK); g.stroke();
      g.fillStyle = rgb(P.body); g.fill();
      g.globalAlpha = 1;
      return;
    }
    g.beginPath(); g.arc(b.x, b.y, 5.8, 0, Math.PI * 2);
    g.fillStyle = rgb(C.dark ? P.body : P.dark); g.fill();
    g.beginPath(); g.arc(b.x, b.y, 3.5, 0, Math.PI * 2);
    g.fillStyle = rgb(C.dark ? [255, 252, 244] : INK); g.fill();
    // What a power-up made of it: a ring for each kind, about the same shell.
    const ring = b.pierce ? [255, 160, 130] : b.wreck ? [190, 150, 255] : null;
    if (ring) {
      g.strokeStyle = rgb(C.dark ? ring : ring.map(v => v * 0.62)); g.lineWidth = 1.8;
      if (b.wreck) g.strokeRect(b.x - 8, b.y - 8, 16, 16);
      else { const k = 15 / Math.hypot(b.vx, b.vy); g.beginPath(); g.moveTo(b.x - b.vx * k, b.y - b.vy * k); g.lineTo(b.x + b.vx * k, b.y + b.vy * k); g.stroke(); }
    }
    g.globalAlpha = 1;
  }

  const api = { TANKS, DESIGNS: T.DESIGNS, design: T.design, tank: T.tank, rgb, box, floor, shadows, walls, shell };
  if (node) module.exports = api;
  else root.PergamonRicochet.art = api;
})(typeof window !== 'undefined' ? window : globalThis);
