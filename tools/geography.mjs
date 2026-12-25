// What the builds of Meridian's geographic data share (build-geography.mjs, build-states.mjs):
// boundaries kept once, simplification, the levels of detail and their files.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const reader = source => name => JSON.parse(readFileSync(path.resolve(source, name + '.geojson'), 'utf8')).features;
export const polygonsOf = f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
export const r7 = n => Math.round(n * 1e7) / 1e7;
export const writer = folder => (name, data) => { const s = JSON.stringify(data) + '\n'; writeFileSync(path.join(folder, name), s); return s.length; };

// ── Shared boundaries ───────────────────────────────────────────────────
// The source gives every country its own outline; neighbours repeat the same points. Here
// each stretch of boundary (an arc) is kept once, and rings are lists of arcs (~i: arc i
// backwards), as in TopoJSON. list: [{ name, iso, polygons }], in degrees.
export function topologyOf(list) {
  const ids = new Map(), points = [];
  const idOf = c => { const k = Math.round(c[0] * 1e6) + ',' + Math.round(c[1] * 1e6); let i = ids.get(k); if (i === undefined) { ids.set(k, i = points.length); points.push([Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6]); } return i; };
  const ring = r => { const out = []; r.forEach(c => { const i = idOf(c); if (i !== out[out.length - 1]) out.push(i); }); if (out[0] === out[out.length - 1]) out.pop(); return out; };
  const features = list.map(f => ({ name: f.name, iso: f.iso, rings: f.polygons.map(p => p.map(ring).filter(r => r.length > 2)) }));
  // An arc ends where a point has different neighbours in different outlines.
  const seen = new Map(), junction = new Set();
  const each = fn => features.forEach(f => f.rings.forEach(p => p.forEach(fn)));
  each(r => r.forEach((v, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], k = a < b ? a + ',' + b : b + ',' + a, old = seen.get(v); if (old === undefined) seen.set(v, k); else if (old !== k) junction.add(v); }));
  const arcs = [], index = new Map();
  const arcOf = list => {
    const n = list.length, back = list[0] !== list[n - 1] ? list[0] > list[n - 1] : list[1] > list[n - 2], one = back ? list.slice().reverse() : list, k = one.join();
    if (!index.has(k)) index.set(k, arcs.push(one.map(i => points[i])) - 1);
    return back ? ~index.get(k) : index.get(k);
  };
  const split = r => {
    let from = r.findIndex(v => junction.has(v));
    const alone = from < 0;
    if (alone) from = r.indexOf(r.reduce((a, b) => Math.min(a, b)));
    const turned = r.slice(from).concat(r.slice(0, from + 1)), out = [];
    for (let i = 1, a = 0; i < turned.length; i++) if (i === turned.length - 1 || (!alone && junction.has(turned[i]))) { out.push(arcOf(turned.slice(a, i + 1))); a = i; }
    return out;
  };
  return { type: 'Topology', arcs, objects: { countries: { type: 'GeometryCollection', geometries: features.map(f => ({ type: 'MultiPolygon', name: f.name, iso: f.iso, arcs: f.rings.map(p => p.map(split)) })) } } };
}

// ── Levels of detail ────────────────────────────────────────────────────
// k: the largest scale (pixels across the world) the level is drawn at; what is smaller
// than `px` pixels there is simplified away. q: the coordinate grid.
export const LEVELS = [
  { name: 'world', k: 4000, px: 0.8, q: 2 ** 15 },
  { name: 'region', k: 32000, px: 0.8, q: 2 ** 18 },
  { name: 'detail', k: Infinity, px: 0, q: 2 ** 21 }
];
// Lakes smaller than this (square pixels, at the scale beside it) are left out of a level.
export const LAKES = { world: [90, 4000], region: [600, 32000], detail: [600, 90000] };

const area2 = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
// Visvalingam: each point's weight is the triangle it would take away, in the order the
// smallest go. Ends stay.
export function weigh(pts) {
  const n = pts.length, w = new Float64Array(n).fill(Infinity), prev = pts.map((_, i) => i - 1), next = pts.map((_, i) => i + 1), live = new Float64Array(n).fill(Infinity);
  const heap = [], less = (i, j) => live[heap[i]] < live[heap[j]], at = new Int32Array(n).fill(-1);
  const swap = (i, j) => { const t = heap[i]; heap[i] = heap[j]; heap[j] = t; at[heap[i]] = i; at[heap[j]] = j; };
  const upHeap = i => { while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; } };
  const down = i => { for (;;) { let m = i; const l = 2 * i + 1; if (l < heap.length && less(l, m)) m = l; if (l + 1 < heap.length && less(l + 1, m)) m = l + 1; if (m === i) return; swap(i, m); i = m; } };
  for (let i = 1; i < n - 1; i++) { live[i] = area2(pts[i - 1], pts[i], pts[i + 1]); at[i] = heap.push(i) - 1; upHeap(at[i]); }
  let max = 0;
  while (heap.length) {
    const i = heap[0]; swap(0, heap.length - 1); heap.pop(); at[i] = -1; if (heap.length) down(0);
    max = Math.max(max, live[i]); w[i] = max;
    const a = prev[i], b = next[i]; next[a] = b; prev[b] = a;
    for (const j of [a, b]) if (at[j] >= 0) { live[j] = area2(pts[prev[j]], pts[j], pts[next[j]]); upHeap(at[j]); down(at[j]); }
  }
  return w;
}
export function lighter(p, w, limit) {
  let out = p.filter((_, j) => w[j] >= limit);
  const closed = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1];
  if (closed && out.length < 5) { const keep = new Set([...w.keys()].slice(1, -1).sort((a, b) => w[b] - w[a]).slice(0, 4)); out = p.filter((_, j) => j === 0 || j === p.length - 1 || keep.has(j)); }
  return out;
}
export const ringOf = (arcsList, r) => { const out = []; r.forEach(i => { const a = i < 0 ? arcsList[~i].slice().reverse() : arcsList[i]; a.forEach((p, j) => { if (j || !out.length) out.push(p); }); }); return out; };
export const ringArea = r => { let s = 0; for (let i = 1; i < r.length; i++) s += r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1]; return Math.abs(s) / 2; };
export const boxOf = r => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; r.forEach(([x, y]) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }); return [a, b, c, d]; };

// Largest polygon first; the biggest place first, so an enclave is drawn over the one around
// it, and asked before it.
export function measured(shapes, arcs) {
  shapes.forEach(c => { c.polys = c.arcs.map(p => ({ arcs: p, ring: ringOf(arcs, p[0]) })).map(p => Object.assign(p, { area: ringArea(p.ring), box: boxOf(p.ring) })).sort((a, b) => b.area - a.area); });
  return shapes.sort((a, b) => b.polys[0].area - a.polys[0].area);
}
// Lakes, projected: [[ring]] → what writeLevels takes, the largest first.
export const lakesOf = list => list.map(p => p.map(pts => ({ pts, weights: weigh(pts), area: ringArea(pts) }))).sort((a, b) => b[0].area - a[0].area);

// ── The files, one a level ──────────────────────────────────────────────
// land: which arcs are borders with land that isn't in these files (build-states.mjs).
export function writeLevels(write, { shapes, arcs, weights, lakes, land }) {
  for (const L of LEVELS) {
    const limit = L.px ? (L.px / L.k) ** 2 : 0, index = new Map(), out = [];
    let points = 0;
    const code = pts => { const flat = []; let px = 0, py = 0; pts.forEach(([x, y], j) => { const X = Math.round(x * L.q), Y = Math.round(y * L.q); if (j && X === px && Y === py) return; flat.push(X - px, Y - py); px = X; py = Y; }); return flat; };
    const use = a => {
      const i = a < 0 ? ~a : a;
      if (!index.has(i)) {
        const flat = code(lighter(arcs[i], weights[i], limit));
        if (flat.length < 4) flat.push(0, 0);
        points += flat.length / 2;
        index.set(i, out.push(flat) - 1);
      }
      return a < 0 ? ~index.get(i) : index.get(i);
    };
    const list = shapes.map(c => ({ id: c.id, polygons: c.polys.filter((p, i) => i === 0 || p.area >= limit * 2).map(p => p.arcs.filter((r, i) => i === 0 || ringArea(ringOf(arcs, r)) >= limit).map(r => r.map(use))) }));
    const [least, at] = LAKES[L.name], water = lakes.filter(p => p[0].area * at * at >= least).map(p => p.filter((r, i) => i === 0 || r.area * at * at >= least / 4).map(r => code(lighter(r.pts, r.weights, limit))));
    console.log(L.name + '.json', out.length, 'arcs', points, 'points', water.length, 'lakes', write(L.name + '.json', { schema: 2, level: L.name, maxScale: Number.isFinite(L.k) ? L.k : null, grid: L.q, arcs: out, shapes: list, lakes: water, ...(land && { land: [...index.keys()].filter(i => land.has(i)).map(i => index.get(i)) }) }), 'bytes');
  }
}
