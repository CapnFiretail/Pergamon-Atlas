// Meridian's map mathematics (pure; no DOM; also runs in Node). The map is drawn by
// map.js; the data is described in data/geography/README.md.
//
// World coordinates: Web Mercator with the world 1 wide, x from 0 (180° W) to 1
// (180° E), y down from 0 (85.05° N) to 1. The world repeats across: x and x + 1 are
// the same place. A camera { x, y, k } has the world point x, y in the middle of the
// view and draws the world k pixels wide.
//
//   project(lon, lat) → { x, y },  unproject(x, y) → { lon, lat }
//   TOP, BOTTOM              the map's edges: 84° N (Greenland whole) and 60° S (Cape
//                            Horn and the South Sandwich Islands; no Antarctica)
//   CENTER                   the middle of the whole world: 11.5° E, so that its two sides
//                            meet in the Bering Strait and no country is cut in two
//   minScale(size)           the smallest k: the whole world in view, in any shape of view
//   clamp(camera, size)      inside the edges and the scales. The world can be turned
//                            freely once it is twice as wide as the view; before that it
//                            is drawn towards its middle, and whole it stays there
//                            size: { w, h }; and bounds, to keep to a part of the world:
//                            { box, k }: k the smallest scale; the box can be moved about,
//                            its edge a little way into the view, and no further
//   toScreen(camera, size, p), toWorld(camera, size, p)
//   zoomAt(camera, size, k, p)   to scale k, keeping what is at screen point p there
//   fitBox(box, size, pad, maxK) the camera showing a box [x0, y0, x1, y1]
//   flight(a, b, size)       { length, at(t) }: a path from camera a to b that zooms
//                            out and in over long distances (van Wijk and Nuij, 2003)
//   approach(a, b, size)     the same, for places not too far apart (else it is flight): the
//                            scale and the place change together all the way, so that what
//                            it flies to moves steadily to the middle as it grows; the way
//                            back is the same path. It may show what lies beyond the edges
//   shift(a, b, size)        what changes in view from camera a to b, in px: [across, down, and
//                            how far a zoom moves the view's sides]
//   rounded(path, size)      the path kept to the map's edges and scales (clamp), but leaving and meeting them
//                            gently: held to them it would stand still and then break loose
//   span(path, size)         how far a path goes in all, as it is seen, in widths of the view
//   spring(x, v, ms)         a spring that comes to rest without swinging past, and does so in
//                            ms: { ms, left(t), speed(t) }, how far there is still to go, t ms on.
//                            x: how far at first; v: how fast that changes then (px per ms, say).
//                            Already faster towards rest than it needs: there sooner
//                            instead (but in no less than a third of ms: so fast, a little past it,
//                            a tenth of v × ms / 3 at most: better than a dead stop)
//   decode(level, scale?)    a level's file, ready to draw and to ask (scale: a lighter
//                            one, for scales up to that):
//                            { shapes: [{ id, polygons: [{ box, arcs, rings() }], coast,
//                            border, island }], arcs: [{ points, box }], coast, border,
//                            lakes: [{ box, rings }] }
//                            land (in the file): arcs that border on land it hasn't got
//   compose(level, part, id, kept)   the level with one country drawn as its parts: `part`,
//                            a level of its own, in place of the country `id`. kept: [{ id,
//                            box }], what stays of its land, as places of their own
//   arrange(level, moves)    the level with some shapes elsewhere and of another size. moves:
//                            id → [from, to], two boxes of the same proportions; lakes in them too
//   moved([from, to], x, y)  where that takes a point
//   enlarge(level, fine, insets)   the level with parts of it shown a second time, larger. insets:
//                            [{ of, box }], two boxes of the same proportions: every piece of land
//                            wholly in `of` is also drawn in `box`, from the level `fine`, as
//                            land of the same country. What lies wholly under `box` goes
//   contains(rings, x, y)    even-odd, so a hole (an enclave) is outside
//   distance(rings, x, y)    to the nearest edge
//   pick(level, x, y, { reach, dots })   the country's id at a world point, or null:
//                            a dot within its reach, then the country it is in, then
//                            one within `reach`. dots: [{ id, x, y }] as drawn
//   cross(l, m), cuts(l, x, y, w, h)   whether two lines [x0, y0, x1, y1] meet; whether one
//                           enters the box about x, y
//   place(boxes, pad)        which of these { x, y, w, h, priority } can be shown
//                            without touching: highest priority first → a Set
(function (root) {
  'use strict';
  const RAD = Math.PI / 180;
  const MAX_K = 250000;                 // past this the 1:10m data shows its grid
  const mod1 = n => n - Math.floor(n);
  const limit = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  const project = (lon, lat) => ({ x: (lon + 180) / 360, y: 0.5 - Math.asinh(Math.tan(lat * RAD)) / (2 * Math.PI) });
  const unproject = (x, y) => ({ lon: mod1(x) * 360 - 180, lat: Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) / RAD });
  const TOP = project(0, 84).y, BOTTOM = project(0, -60).y, CENTER = project(11.5, 0).x;

  // ── Camera ──────────────────────────────────────────────────────────────
  const minScale = size => (size.bounds ? size.bounds.k : Math.min(size.w, size.h / (BOTTOM - TOP)));
  const BEYOND = 0.45;                  // how much of half the view may lie past the bounds
  function clamp(c, size) {
    if (size.bounds) {
      const b = size.bounds.box, k = limit(c.k, size.bounds.k, MAX_K), turn = nearestX((b[0] + b[2]) / 2, c.x) - (b[0] + b[2]) / 2;
      const within = (v, from, to, half) => { const lo = from + half * (1 - BEYOND), hi = to - half * (1 - BEYOND); return lo < hi ? limit(v, lo, hi) : (from + to) / 2; };
      return { x: within(c.x - turn, b[0], b[2], size.w / 2 / k) + turn, y: within(c.y, b[1], b[3], size.h / 2 / k), k };
    }
    const k = limit(c.k, minScale(size), MAX_K), half = size.h / 2 / k, middle = nearestX(CENTER, c.x), free = limit((k - size.w) / size.w / 2, 0, 0.5);
    return { x: limit(c.x, middle - free, middle + free), y: 2 * half >= BOTTOM - TOP ? (TOP + BOTTOM) / 2 : limit(c.y, TOP + half, BOTTOM - half), k };
  }
  const toScreen = (c, size, p) => ({ x: (p.x - c.x) * c.k + size.w / 2, y: (p.y - c.y) * c.k + size.h / 2 });
  const toWorld = (c, size, p) => ({ x: c.x + (p.x - size.w / 2) / c.k, y: c.y + (p.y - size.h / 2) / c.k });
  function zoomAt(c, size, k, p) {
    const nk = limit(k, minScale(size), MAX_K), w = toWorld(c, size, p);
    return clamp({ x: w.x - (p.x - size.w / 2) / nk, y: w.y - (p.y - size.h / 2) / nk, k: nk }, size);
  }
  // The copy of x nearest to `to`: the short way round.
  const nearestX = (x, to) => x + Math.round(to - x);
  function fitBox(b, size, pad, maxK) {
    const w = Math.max(b[2] - b[0], 1e-9), h = Math.max(b[3] - b[1], 1e-9);
    const k = Math.min(Math.max(1, size.w - 2 * pad) / w, Math.max(1, size.h - 2 * pad) / h, maxK || MAX_K);
    return clamp({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k }, size);
  }
  function flight(a, b, size) {
    const RHO = 1.3, w0 = size.w / a.k, w1 = size.w / b.k, bx = nearestX(b.x, a.x);
    const dx = bx - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), r2 = RHO * RHO;
    let S, u, w;
    if (d < 1e-9 || d * a.k < 1) {
      S = Math.abs(Math.log(w1 / w0)) / RHO;
      u = t => t; w = t => w0 * Math.pow(w1 / w0, t);
    } else {
      const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d * d) / (2 * w0 * r2 * d), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d * d) / (2 * w1 * r2 * d);
      const s0 = -Math.asinh(b0), s1 = -Math.asinh(b1);
      S = (s1 - s0) / RHO;
      w = t => w0 * Math.cosh(s0) / Math.cosh(RHO * t * S + s0);
      u = t => w0 * (Math.cosh(s0) * Math.tanh(RHO * t * S + s0) - Math.sinh(s0)) / (r2 * d);
    }
    return { length: S, at: t => (t >= 1 ? { x: bx, y: b.y, k: b.k } : { x: a.x + dx * u(t), y: a.y + dy * u(t), k: size.w / w(t) }) };
  }

  function approach(a, b, size) {
    const bx = nearestX(b.x, a.x), B = { x: bx, y: b.y, k: b.k }, out = a.k <= b.k, p = out ? a : B, q = out ? B : a, dx = p.x - q.x, dy = p.y - q.y;      // p: the farther out
    if (Math.hypot(dx, dy) * p.k > Math.max(size.w, size.h)) return flight(a, b, size);
    return {
      length: Math.log(q.k / p.k),
      at(t) { if (t >= 1) return B; const s = out ? t : 1 - t, k = p.k * Math.pow(q.k / p.k, s), f = (1 - s) * p.k / k; return { x: q.x + dx * f, y: q.y + dy * f, k }; }
    };
  }

  // ── Data ────────────────────────────────────────────────────────────────
  // Leaves out points nearer than `gap` to the last one kept. Ends stay, so shapes still meet.
  function thin(p, gap) {
    const out = [p[0], p[1]], n = p.length;
    for (let i = 2; i < n - 2; i += 2) if (Number.isInteger(p[i]) || Math.hypot(p[i] - out[out.length - 2], p[i + 1] - out[out.length - 1]) >= gap) out.push(p[i], p[i + 1]);
    if (out.length < 8 && n >= 8) return p;               // too small to lose any
    out.push(p[n - 2], p[n - 1]);
    return Float64Array.from(out);
  }
  function joined(arcs, list) {
    let n = 0;
    list.forEach(a => { n += arcs[a < 0 ? ~a : a].points.length - 2; });
    const out = new Float64Array(n + 2);
    let at = 0;
    list.forEach((a, j) => {
      const p = arcs[a < 0 ? ~a : a].points;
      if (a >= 0) for (let i = j ? 2 : 0; i < p.length; i += 2) { out[at++] = p[i]; out[at++] = p[i + 1]; }
      else for (let i = p.length - (j ? 4 : 2); i >= 0; i -= 2) { out[at++] = p[i]; out[at++] = p[i + 1]; }
    });
    return out;
  }
  function decode(level, scale) {
    const q = level.grid;
    const arcs = level.arcs.map(d => {
      let p = new Float64Array(d.length);
      let x = 0, y = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < d.length; i += 2) {
        x += d[i]; y += d[i + 1];
        const X = p[i] = x / q, Y = p[i + 1] = y / q;
        if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      }
      if (scale) p = thin(p, 0.8 / scale);
      return { points: p, box: [x0, y0, x1, y1] };
    });
    const uses = new Uint8Array(arcs.length), land = new Set(level.land), coastal = a => uses[a] === 1 && !land.has(a);
    level.shapes.forEach(s => s.polygons.forEach(p => p.forEach(r => r.forEach(a => { uses[a < 0 ? ~a : a]++; }))));
    const shapes = level.shapes.map(s => {
      const own = [...new Set(s.polygons.flat(2).map(a => (a < 0 ? ~a : a)))];
      return {
        id: s.id,
        coast: own.filter(coastal), border: own.filter(a => !coastal(a)),
        island: own.every(coastal),
        polygons: s.polygons.map(p => {
          const box = [Infinity, Infinity, -Infinity, -Infinity];
          p[0].forEach(a => { const b = arcs[a < 0 ? ~a : a].box; box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[2]); box[3] = Math.max(box[3], b[3]); });
          let rings = null;                // put together when first needed
          return { box, arcs: p, rings: () => rings || (rings = p.map(r => joined(arcs, r))) };
        })
      };
    });
    const all = [...arcs.keys()];
    const lakes = (level.lakes || []).map(p => {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const rings = p.map(d => {
        let x = 0, y = 0;
        const out = new Float64Array(d.length);
        for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; const X = out[i] = x / q, Y = out[i + 1] = y / q; box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); }
        return scale ? thin(out, 0.8 / scale) : out;
      });
      return { box, rings };
    });
    return { name: level.level, maxScale: scale || level.maxScale || Infinity, shapes, arcs, coast: all.filter(coastal), border: all.filter(a => !coastal(a)), lakes };
  }
  const moved = ([a, b], x, y) => [b[0] + (x - a[0]) * (b[2] - b[0]) / (a[2] - a[0]), b[1] + (y - a[1]) * (b[3] - b[1]) / (a[3] - a[1])];
  function arrange(level, moves) {
    const each = (m, p) => { const out = new Float64Array(p.length); for (let i = 0; i < p.length; i += 2) [out[i], out[i + 1]] = moved(m, p[i], p[i + 1]); return out; };
    const box = (m, b) => [...moved(m, b[0], b[1]), ...moved(m, b[2], b[3])], arcs = level.arcs.slice();
    const shapes = level.shapes.map(s => {
      const m = moves.get(s.id);
      if (!m) return s;
      s.coast.concat(s.border).forEach(a => { arcs[a] = { points: each(m, level.arcs[a].points), box: box(m, level.arcs[a].box) }; });
      return Object.assign({}, s, { polygons: s.polygons.map(p => { let rings = null; return { box: box(m, p.box), arcs: p.arcs, rings: () => rings || (rings = p.arcs.map(r => joined(arcs, r))) }; }) });
    });
    const lakes = level.lakes.map(l => { const m = [...moves.values()].find(([a]) => l.box[0] >= a[0] && l.box[1] >= a[1] && l.box[2] <= a[2] && l.box[3] <= a[3]); return m ? { box: box(m, l.box), rings: l.rings.map(r => each(m, r)) } : l; });
    return Object.assign({}, level, { arcs, shapes, lakes });
  }
  function compose(level, part, id, kept) {
    const n = level.arcs.length, whole = level.shapes.find(s => s.id === id), own = a => (a < 0 ? ~a : a), on = a => a + n;
    const rest = kept.map(({ id, box: b }) => {
      const polygons = whole.polygons.filter(({ box: p }) => p[0] >= b[0] - 1e-3 && p[1] >= b[1] - 1e-3 && p[2] <= b[2] + 1e-3 && p[3] <= b[3] + 1e-3), used = new Set(polygons.flatMap(p => p.arcs.flat().map(own)));
      return { id, coast: whole.coast.filter(a => used.has(a)), border: whole.border.filter(a => used.has(a)), island: false, polygons };
    });
    const stay = new Set(rest.flatMap(s => s.coast.concat(s.border))), gone = new Set(whole.coast.concat(whole.border).filter(a => !stay.has(a))), left = list => list.filter(a => !gone.has(a));
    return {
      name: level.name, maxScale: level.maxScale, arcs: level.arcs.concat(part.arcs), lakes: level.lakes.concat(part.lakes),
      shapes: level.shapes.filter(s => s !== whole).concat(rest, part.shapes.map(s => Object.assign({}, s, { coast: s.coast.map(on), border: s.border.map(on), polygons: s.polygons.map(p => Object.assign({}, p, { arcs: p.arcs.map(r => r.map(a => (a < 0 ? a - n : a + n))) })) }))),
      coast: left(level.coast).concat(part.coast.map(on)), border: left(level.border).concat(part.border.map(on))
    };
  }
  const within = (b, o) => b[0] >= o[0] && b[1] >= o[1] && b[2] <= o[2] && b[3] <= o[3];
  function enlarge(level, fine, insets) {
    const arcs = level.arcs.slice(), coast = [], border = [], gone = new Set(), finer = new Map(fine.shapes.map(s => [s.id, s])), own = a => (a < 0 ? ~a : a);
    const shapes = level.shapes.map(s => {
      const stay = s.polygons.filter(p => !insets.some(i => within(p.box, i.box))), more = { coast: [], border: [], polygons: [] }, f = s.id && finer.get(s.id);
      if (stay.length < s.polygons.length) { const used = new Set(stay.flatMap(p => p.arcs.flat().map(own))); s.coast.concat(s.border).forEach(a => { if (!used.has(a)) gone.add(a); }); }
      if (f) insets.forEach(({ of, box }) => {
        const m = [of, box], shore = new Set(f.coast), made = new Map();
        const copy = a => {
          const i = own(a);
          if (!made.has(i)) {
            const { points, box: b } = fine.arcs[i], out = new Float64Array(points.length);
            for (let j = 0; j < points.length; j += 2) [out[j], out[j + 1]] = moved(m, points[j], points[j + 1]);
            made.set(i, arcs.length); (shore.has(i) ? more.coast : more.border).push(arcs.length);
            arcs.push({ points: out, box: [...moved(m, b[0], b[1]), ...moved(m, b[2], b[3])] });
          }
          return a < 0 ? ~made.get(i) : made.get(i);
        };
        f.polygons.filter(p => within(p.box, of)).forEach(p => { const list = p.arcs.map(r => r.map(copy)); let rings = null; more.polygons.push({ box: [...moved(m, p.box[0], p.box[1]), ...moved(m, p.box[2], p.box[3])], arcs: list, rings: () => rings || (rings = list.map(r => joined(arcs, r))) }); });
      });
      if (stay.length === s.polygons.length && !more.polygons.length) return s;
      coast.push(...more.coast); border.push(...more.border);
      return Object.assign({}, s, { polygons: stay.concat(more.polygons), coast: s.coast.filter(a => !gone.has(a)).concat(more.coast), border: s.border.filter(a => !gone.has(a)).concat(more.border) });
    });
    const left = list => list.filter(a => !gone.has(a));
    return { name: level.name, maxScale: level.maxScale, arcs, shapes, lakes: level.lakes, coast: left(level.coast).concat(coast), border: left(level.border).concat(border) };
  }

  // ── Asking ──────────────────────────────────────────────────────────────
  function contains(rings, x, y) {
    let inside = false;
    for (const r of rings) for (let i = 2; i < r.length; i += 2) {
      const ay = r[i - 1], by = r[i + 1];
      if ((ay > y) !== (by > y) && x < r[i - 2] + (r[i] - r[i - 2]) * (y - ay) / (by - ay)) inside = !inside;
    }
    return inside;
  }
  function distance(rings, x, y) {
    let best = Infinity;
    for (const r of rings) for (let i = 2; i < r.length; i += 2) {
      const ax = r[i - 2], ay = r[i - 1], dx = r[i] - ax, dy = r[i + 1] - ay, l = dx * dx + dy * dy;
      const t = l ? limit(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
    return best;
  }
  // Which polygons lie in each cell of a grid over the world, so that few are asked.
  const CELLS = 128;
  function grid(level) {
    const cells = new Array(CELLS * CELLS), cell = v => Math.floor(v * CELLS);
    level.shapes.forEach((s, i) => s.polygons.forEach(p => {
      const e = { i, p, id: s.id }, b = p.box, x1 = Math.min(cell(b[2]), cell(b[0]) + CELLS - 1);
      for (let y = Math.max(0, cell(b[1])); y <= Math.min(CELLS - 1, cell(b[3])); y++) for (let x = cell(b[0]); x <= x1; x++) { const at = y * CELLS + ((x % CELLS) + CELLS) % CELLS; (cells[at] || (cells[at] = [])).push(e); }
    }));
    return cells;
  }
  function pick(level, x, y, o = {}) {
    const reach = o.reach || 0;
    x = mod1(x);
    let best = null, bd = Infinity;
    (o.dots || []).forEach(d => { const e = Math.hypot(nearestX(d.x, x) - x, d.y - y); if (e <= Math.max(reach, d.r || 0) && e < bd) { bd = e; best = d.id; } });
    if (best) return best;
    const near = [], found = new Set(), cells = level.cells || (level.cells = grid(level));
    for (let cx = Math.floor((x - reach) * CELLS); cx <= Math.floor((x + reach) * CELLS); cx++) for (let cy = Math.max(0, Math.floor((y - reach) * CELLS)); cy <= Math.min(CELLS - 1, Math.floor((y + reach) * CELLS)); cy++) (cells[cy * CELLS + (cx + CELLS) % CELLS] || []).forEach(e => found.add(e));
    // Smallest country first: a level may leave out the hole a tiny enclave sits in.
    for (const { i, p, id } of [...found].sort((a, b) => b.i - a.i)) for (const X of [x, x - 1, x + 1]) {
      const b = p.box;
      if (X < b[0] - reach || X > b[2] + reach || y < b[1] - reach || y > b[3] + reach) continue;
      if (contains(p.rings(), X, y)) return id;
      if (reach && id) near.push([id, p, X]);
    }
    near.forEach(([id, p, X]) => { const e = distance(p.rings(), X, y); if (e <= reach && e < bd) { bd = e; best = id; } });
    return best;
  }

  function cross([ax, ay, bx, by], [cx, cy, dx, dy]) {
    const side = (px, py, qx, qy, x, y) => Math.sign((qx - px) * (y - py) - (qy - py) * (x - px));
    if (!side(ax, ay, bx, by, cx, cy) && !side(ax, ay, bx, by, dx, dy))        // along the same line: do they share any of it?
      return Math.max(Math.min(ax, bx), Math.min(cx, dx)) <= Math.min(Math.max(ax, bx), Math.max(cx, dx)) && Math.max(Math.min(ay, by), Math.min(cy, dy)) <= Math.min(Math.max(ay, by), Math.max(cy, dy));
    return side(ax, ay, bx, by, cx, cy) !== side(ax, ay, bx, by, dx, dy) && side(cx, cy, dx, dy, ax, ay) !== side(cx, cy, dx, dy, bx, by);
  }
  function cuts([ax, ay, bx, by], x, y, w, h) {
    let from = 0, to = 1;                  // the part of the line within the box so far
    for (const [p, d, lo, hi] of [[ax, bx - ax, x - w / 2, x + w / 2], [ay, by - ay, y - h / 2, y + h / 2]]) {
      if (!d) { if (p <= lo || p >= hi) return false; continue; }
      const s = (lo - p) / d, e = (hi - p) / d;
      from = Math.max(from, Math.min(s, e)); to = Math.min(to, Math.max(s, e));
    }
    return from < to;
  }

  function place(boxes, pad = 0) {
    const shown = [];
    [...boxes].sort((a, b) => b.priority - a.priority).forEach(b => {
      if (shown.every(s => Math.abs(s.x - b.x) * 2 >= s.w + b.w + 2 * pad || Math.abs(s.y - b.y) * 2 >= s.h + b.h + 2 * pad)) shown.push(b);
    });
    return new Set(shown);
  }

  function shift(a, b, size) { return [(nearestX(b.x, a.x) - a.x) * b.k, (b.y - a.y) * b.k, Math.log(b.k / a.k) * size.w / 2]; }
  function rounded(path, size) {
    const N = 120, off = [[], [], []];     // px from the path to where the edges and the scales would have it
    let any = false;
    for (let i = 0; i <= N; i++) { const p = path.at(i / N), c = clamp(p, size), d = shift(p, c, size); d.forEach((v, n) => { off[n].push(v); any = any || Math.abs(v) > 0.5; }); }
    if (!any) return path;
    off.forEach(d => {
      const from = d[0], to = d[N];        // it begins and ends where it did
      for (let i = 0; i <= N; i++) d[i] -= from + (to - from) * i / N;
      for (let n = 0; n < 128; n++) { let was = d[0]; for (let i = 1; i < N; i++) { const v = (was + 2 * d[i] + d[i + 1]) / 4; was = d[i]; d[i] = v; } }
    });
    return { length: path.length, at(t) {
      const p = path.at(t), i = Math.min(N - 1, Math.max(0, Math.floor(t * N))), f = Math.min(1, Math.max(0, t * N - i)), [x, y, z] = off.map(d => d[i] + (d[i + 1] - d[i]) * f), k = p.k * Math.exp(z * 2 / size.w);
      return { x: p.x + x / k, y: p.y + y / k, k };
    } };
  }
  function span(path, size) {
    let sum = 0;
    for (let i = 0, was = path.at(0); i < 24; i++) { const c = path.at((i + 1) / 24); sum += Math.hypot(...shift(was, c, size)); was = c; }
    return sum / size.w;
  }
  // The critically damped spring, e^(-wt) (x + (v + wx) t), with (1 - t / ms)^3 for the exponential.
  function spring(x, v, ms) {
    if (x * v < 0 && Math.abs(v) * ms > 3 * Math.abs(x)) ms = Math.max(ms / 3, 3 * Math.abs(x / v));
    const b = v * ms + 3 * x, at = t => Math.min(1, Math.max(0, t / ms));
    return {
      ms,
      left(t) { const u = at(t); return u === 1 ? 0 : Math.pow(1 - u, 3) * (x + b * u); },
      speed(t) { const u = at(t); return (1 - u) * (1 - u) * ((1 - u) * b - 3 * (x + b * u)) / ms; }
    };
  }

  const api = { shift, rounded, span, spring, TOP, BOTTOM, CENTER, MAX_K, project, unproject, minScale, clamp, toScreen, toWorld, zoomAt, nearestX, fitBox, flight, approach, decode, arrange, moved, compose, enlarge, contains, distance, pick, cross, cuts, place };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonMeridian = root.PergamonMeridian || {}; root.PergamonMeridian.geo = api; }
})(typeof window !== 'undefined' ? window : globalThis);
