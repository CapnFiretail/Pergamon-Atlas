// Ricochet's arenas: a new maze every round on a fixed board. Knows nothing of
// tanks, scores or drawing; tests/games/ricochet.test.mjs checks thousands.
//
//   COLS, ROWS, CELL, WALL   the board: 10 × 6 cells of 100 units, walls 10
//                            thick on the lines between them (90 clear)
//   W, H                     its size with the outer walls: always the same
//   generate(rand)           → arena:
//     east[c][r], south[c][r]  true where a wall stands on that side of a cell
//     walls                    those walls and the outer ones as rectangles
//                              { x, y, w, h }, touching runs joined into one, so
//                              nothing catches on a seam
//     spawns                   two { x, y, a }: mid-cell, facing an open side
//     style                    which recipe made it (STYLES)
//   near(arena, x, y)        the walls close to a point (a cell and 40 about it)
//   open(arena, c, r)        the cells one can drive to from a cell
//   distances(arena, c, r, shut?)  steps from a cell to every cell, [c][r]; -1 where
//                            shut (a Set of c * ROWS + r) bars the way
//   edgeAt(arena, x, y)      the inner wall at a point, one cell long, or null;
//   demolish(arena, edge)    takes it away (a power-up; walls only ever go)
//   sight(arena, x0, y0, x1, y1, half)  is the straight lane, `half` wide to
//                            each side, free of walls?
//   outer(arena)             the walls nothing passes through
//   cells(arena), spot(arena, c, r), key(arena, c, r), ways(arena, c, r)
//                            every cell; its middle; a number for it; its exits
//
// How: a random spanning tree joins every cell, so nothing can be cut off; rooms
// are cleared for open fighting; dead ends are opened; then walls go until the
// style's number is left. A layout is kept only if it has both open ground and
// passages and a fair pair of starts: far apart by road, out of each other's
// sight, each with two ways out and equally exposed. 'mirror' layouts are the same
// seen from either end.
(function (root) {
  'use strict';
  const COLS = 10, ROWS = 6, CELL = 100, WALL = 10;
  const W = COLS * CELL + WALL, H = ROWS * CELL + WALL;
  const STYLES = {
    warren: { rooms: [1, 1], walls: [31, 36] },              // tight and twisting
    mixed: { rooms: [1, 2], walls: [28, 33] },
    courts: { rooms: [3, 4], walls: [23, 29] },              // wide rooms, long banks
    mirror: { rooms: [1, 1], walls: [24, 32], mirror: true }
  };
  const PICK = ['warren', 'mixed', 'mixed', 'courts', 'mirror'];
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const TRIES = 400;

  const mid = n => WALL / 2 + (n + 0.5) * CELL;
  const cellOf = (x, y) => ({
    c: Math.max(0, Math.min(COLS - 1, Math.floor((x - WALL / 2) / CELL))),
    r: Math.max(0, Math.min(ROWS - 1, Math.floor((y - WALL / 2) / CELL)))
  });
  const inside = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS;

  function walled(a, c, r, d) {
    const [dx, dy] = DIRS[d];
    if (!inside(c + dx, r + dy)) return true;
    return d === 0 ? a.east[c][r] : d === 1 ? a.south[c][r] : d === 2 ? a.east[c - 1][r] : a.south[c][r - 1];
  }
  function clear(a, c, r, d) {
    const [dx, dy] = DIRS[d];
    if (!inside(c + dx, r + dy)) return;
    const set = (c0, r0, d0) => {
      if (d0 === 0) a.east[c0][r0] = false; else if (d0 === 1) a.south[c0][r0] = false;
      else if (d0 === 2) a.east[c0 - 1][r0] = false; else a.south[c0][r0 - 1] = false;
    };
    set(c, r, d);
    if (a.mirror) set(COLS - 1 - c, ROWS - 1 - r, (d + 2) % 4);
  }
  const open = (a, c, r) => DIRS.map((d, i) => walled(a, c, r, i) ? null : { c: c + d[0], r: r + d[1], d: i }).filter(Boolean);

  function distances(a, c, r, shut) {
    const dist = Array.from({ length: COLS }, () => Array(ROWS).fill(-1));
    const queue = [{ c, r }];
    dist[c][r] = 0;
    for (let i = 0; i < queue.length; i++) for (const n of open(a, queue[i].c, queue[i].r)) {
      if (dist[n.c][n.r] < 0 && !(shut && shut.has(n.c * ROWS + n.r))) { dist[n.c][n.r] = dist[queue[i].c][queue[i].r] + 1; queue.push(n); }
    }
    return dist;
  }
  function count(a) {
    let n = 0;
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) { if (c < COLS - 1 && a.east[c][r]) n++; if (r < ROWS - 1 && a.south[c][r]) n++; }
    return n;
  }

  // ── Walls as rectangles ─────────────────────────────────────────────────
  function rectangles(a) {
    const out = [{ x: 0, y: 0, w: W, h: WALL }, { x: 0, y: H - WALL, w: W, h: WALL }, { x: 0, y: 0, w: WALL, h: H }, { x: W - WALL, y: 0, w: WALL, h: H }];
    const run = (lines, along, has, make) => {
      for (let l = 0; l < lines; l++) for (let i = 0, from = -1; i <= along; i++) {
        if (i < along && has(l, i)) { if (from < 0) from = i; }
        else if (from >= 0) { out.push(make(l, from, i - from)); from = -1; }
      }
    };
    run(COLS - 1, ROWS, (c, r) => a.east[c][r], (c, r, n) => ({ x: (c + 1) * CELL, y: r * CELL, w: WALL, h: n * CELL + WALL }));
    run(ROWS - 1, COLS, (r, c) => a.south[c][r], (r, c, n) => ({ x: c * CELL, y: (r + 1) * CELL, w: n * CELL + WALL, h: WALL }));
    return out;
  }
  function index(a) {
    const m = 40;
    a.cells = Array.from({ length: COLS }, (_, c) => Array.from({ length: ROWS }, (_, r) => a.walls.filter(w =>
      w.x < (c + 1) * CELL + WALL + m && w.x + w.w > c * CELL - m && w.y < (r + 1) * CELL + WALL + m && w.y + w.h > r * CELL - m)));
  }
  function edgeAt(a, x, y) {
    let best = null, least = Infinity;
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) for (const tall of [true, false]) {
      if (!(tall ? c < COLS - 1 && a.east[c][r] : r < ROWS - 1 && a.south[c][r])) continue;
      const left = tall ? (c + 1) * CELL : c * CELL, top = tall ? r * CELL : (r + 1) * CELL;
      const w = tall ? WALL : CELL + WALL, h = tall ? CELL + WALL : WALL;
      if (x < left - 2 || y < top - 2 || x > left + w + 2 || y > top + h + 2) continue;
      const d = Math.hypot(x - left - w / 2, y - top - h / 2);
      if (d < least) { least = d; best = { c, r, tall, x: left + w / 2, y: top + h / 2 }; }
    }
    return best;
  }
  function demolish(a, e) {
    (e.tall ? a.east : a.south)[e.c][e.r] = false;
    a.walls = rectangles(a);
    index(a);
  }
  const near = (a, x, y) => { const p = cellOf(x, y); return a.cells[p.c][p.r]; };
  function blocked(a, x, y, half) {
    for (const w of near(a, x, y)) if (x + half > w.x && x - half < w.x + w.w && y + half > w.y && y - half < w.y + w.h) return true;
    return false;
  }
  function sight(a, x0, y0, x1, y1, half) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8));
    for (let i = 0; i <= n; i++) if (blocked(a, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, half)) return false;
    return true;
  }

  const CELLS = [];
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) CELLS.push({ c, r });
  const outer = a => a.walls.slice(0, 4);
  const cells = () => CELLS;
  const spot = (a, c, r) => ({ x: mid(c), y: mid(r) });
  const key = (a, c, r) => c * ROWS + r;
  const ways = (a, c, r) => open(a, c, r).length;

  // ── One attempt ─────────────────────────────────────────────────────────
  function attempt(rand, style) {
    const S = STYLES[style];
    const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
    const pick = list => list[Math.floor(rand() * list.length)];
    const a = {
      style, mirror: !!S.mirror,
      east: Array.from({ length: COLS }, () => Array(ROWS).fill(true)),
      south: Array.from({ length: COLS }, () => Array(ROWS).fill(true))
    };
    // The tree: usually on from the newest cell (long passages), sometimes from any.
    // A mirrored one is joined pair by pair instead (Kruskal's way), or its two halves
    // would open each other up.
    if (a.mirror) {
      const group = Array.from({ length: COLS * ROWS }, (_, i) => i);
      const find = i => { while (group[i] !== i) i = group[i]; return i; };
      const list = [];
      for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) for (const d of [0, 1]) if (inside(c + DIRS[d][0], r + DIRS[d][1])) list.push([c, r, d]);
      while (list.length) {
        const [c, r, d] = list.splice(int(0, list.length - 1), 1)[0];
        const p = c * ROWS + r, q = (c + DIRS[d][0]) * ROWS + r + DIRS[d][1], last = COLS * ROWS - 1;
        if (find(p) === find(q)) continue;
        clear(a, c, r, d);
        group[find(p)] = find(q);
        group[find(last - p)] = find(last - q);                // the far cell is the same count from the end
      }
    }
    const seen = new Set(), live = a.mirror ? [] : [{ c: int(0, COLS - 1), r: int(0, ROWS - 1) }];
    if (live.length) seen.add(live[0].c * ROWS + live[0].r);
    while (live.length) {
      const i = rand() < 0.7 ? live.length - 1 : int(0, live.length - 1);
      const { c, r } = live[i];
      const ways = DIRS.map((d, k) => k).filter(k => inside(c + DIRS[k][0], r + DIRS[k][1]) && !seen.has((c + DIRS[k][0]) * ROWS + r + DIRS[k][1]));
      if (!ways.length) { live.splice(i, 1); continue; }
      const k = pick(ways), n = { c: c + DIRS[k][0], r: r + DIRS[k][1] };
      clear(a, c, r, k);
      seen.add(n.c * ROWS + n.r);
      live.push(n);
    }
    for (let n = int(S.rooms[0], S.rooms[1]); n > 0; n--) {
      const w = int(2, 3), h = w === 3 ? 2 : int(2, 3), c0 = int(0, COLS - w), r0 = int(0, ROWS - h);
      for (let c = c0; c < c0 + w; c++) for (let r = r0; r < r0 + h; r++) { if (c < c0 + w - 1) clear(a, c, r, 0); if (r < r0 + h - 1) clear(a, c, r, 1); }
    }
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      if (open(a, c, r).length > 1) continue;
      const ways = [0, 1, 2, 3].filter(d => walled(a, c, r, d) && inside(c + DIRS[d][0], r + DIRS[d][1]));
      clear(a, c, r, pick(ways));
    }
    const target = int(S.walls[0], S.walls[1]);
    for (let guard = 0; count(a) > target && guard < 2000; guard++) clear(a, int(0, COLS - 1), int(0, ROWS - 1), int(0, 1));
    return a;
  }

  // Both kinds of ground: 2 × 2 blocks with nothing in them, and cells walled on
  // two opposite sides.
  function ground(a) {
    let rooms = 0, passages = 0;
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      if (c < COLS - 1 && r < ROWS - 1 && !a.east[c][r] && !a.east[c][r + 1] && !a.south[c][r] && !a.south[c + 1][r]) rooms++;
      const w = [0, 1, 2, 3].map(d => walled(a, c, r, d));
      if ((w[0] && w[2]) || (w[1] && w[3])) passages++;
    }
    return { rooms, passages };
  }
  function starts(a, rand) {
    const pairs = [];
    for (let c = 0; c < 4; c++) for (let r = 0; r < ROWS; r++) {
      const ways = open(a, c, r).length;
      if (ways < 2) continue;
      const dist = distances(a, c, r);
      for (let c2 = COLS - 4; c2 < COLS; c2++) for (let r2 = 0; r2 < ROWS; r2++) {
        if (a.mirror && (c2 !== COLS - 1 - c || r2 !== ROWS - 1 - r)) continue;
        if (dist[c2][r2] < 7 || open(a, c2, r2).length !== ways) continue;
        if (sight(a, mid(c), mid(r), mid(c2), mid(r2), 1)) continue;
        pairs.push([{ c, r }, { c: c2, r: r2 }]);
      }
    }
    if (!pairs.length) return null;
    const pair = pairs[Math.floor(rand() * pairs.length)];
    if (rand() < 0.5) pair.reverse();
    return pair.map(p => {
      const ways = open(a, p.c, p.r);
      return { x: mid(p.c), y: mid(p.r), a: ways[Math.floor(rand() * ways.length)].d * Math.PI / 2 };
    });
  }

  function generate(rand) {
    rand = rand || Math.random;
    const style = PICK[Math.floor(rand() * PICK.length)];
    for (let i = 0; i < TRIES; i++) {
      const a = attempt(rand, style);
      const g = ground(a);
      if (g.rooms < 2 || g.passages < 6 || count(a) < STYLES[style].walls[0]) continue;   // rooms can clear too much
      a.walls = rectangles(a);
      index(a);
      a.spawns = starts(a, rand);
      if (a.spawns) return a;
    }
    throw new Error('Ricochet: no arena in ' + TRIES + ' tries');   // most tries succeed: this needs a broken rand
  }

  const api = { COLS, ROWS, CELL, WALL, W, H, STYLES, generate, edgeAt, demolish, outer, cells, spot, key, ways, near, open, distances, sight, blocked, cellOf, mid, count, ground };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonRicochet = root.PergamonRicochet || {}; root.PergamonRicochet.maze = api; }
})(typeof window !== 'undefined' ? window : globalThis);
