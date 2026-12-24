#!/usr/bin/env node
// Builds the geographic data in PergamonAtlas.V1/data/geography/ (format, source and
// licences: its README.md) from Natural Earth's 1:10m countries and lakes.
//
//   node tools/build-geography.mjs <Natural Earth folder> <topojson-client package folder>
//
// The first holds ne_10m_admin_0_countries.geojson and ne_10m_lakes.geojson, of the version
// the README names; the second is the unpacked npm package. Both are needed only to build,
// never by the site: keep them outside the repository.
//
// What it does: finds the boundaries neighbours share; names and ids; joins leased areas
// to their country; leaves Antarctica out; projects to Mercator; simplifies each shared
// boundary once, so neighbours always meet; and works out where labels go.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, client] = process.argv.slice(2);
if (!source || !client) { console.error('Usage: node tools/build-geography.mjs <Natural Earth folder> <topojson-client folder>'); process.exit(1); }
const topojson = createRequire(import.meta.url)(path.resolve(client, 'dist/topojson-client.js'));
const G = createRequire(import.meta.url)('../PergamonAtlas.V1/scripts/games/meridian/geo.js');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'PergamonAtlas.V1', 'data', 'geography');
const read = name => JSON.parse(readFileSync(path.resolve(source, name + '.geojson'), 'utf8')).features;
const polygonsOf = f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);

// ── Shared boundaries ───────────────────────────────────────────────────
// The source gives every country its own outline; neighbours repeat the same points. Here
// each stretch of boundary (an arc) is kept once, and rings are lists of arcs (~i: arc i
// backwards), as in TopoJSON.
const topo = (() => {
  const ids = new Map(), points = [];
  const idOf = c => { const k = Math.round(c[0] * 1e6) + ',' + Math.round(c[1] * 1e6); let i = ids.get(k); if (i === undefined) { ids.set(k, i = points.length); points.push([Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6]); } return i; };
  const ring = r => { const out = []; r.forEach(c => { const i = idOf(c); if (i !== out[out.length - 1]) out.push(i); }); if (out[0] === out[out.length - 1]) out.pop(); return out; };
  const features = read('ne_10m_admin_0_countries').filter(f => f.properties.NAME !== 'Antarctica').map(f => ({ name: f.properties.NAME, iso: f.properties.ISO_A2_EH !== '-99' ? f.properties.ISO_A2_EH : f.properties.ISO_A2, rings: polygonsOf(f).map(p => p.map(ring).filter(r => r.length > 2)) }));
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
})();

// ── Levels of detail ────────────────────────────────────────────────────
// k: the largest scale (pixels across the world) the level is drawn at; what is smaller
// than `px` pixels there is simplified away. q: the coordinate grid.
const LEVELS = [
  { name: 'world', k: 4000, px: 0.8, q: 2 ** 15 },
  { name: 'region', k: 32000, px: 0.8, q: 2 ** 18 },
  { name: 'detail', k: Infinity, px: 0, q: 2 ** 21 }
];
// Lakes smaller than this (square pixels, at the scale beside it) are left out of a level.
const LAKES = { world: [90, 4000], region: [600, 32000], detail: [600, 90000] };

// ── Who is who ──────────────────────────────────────────────────────────
// ids are ISO 3166-1 alpha-2, or 'x-…' for places
// ISO has no code for. Names are CLDR's English ones, except:
const NAMES = {
  CD: 'Democratic Republic of the Congo', CG: 'Republic of the Congo', CI: 'Côte d’Ivoire', CZ: 'Czechia', FK: 'Falkland Islands', HK: 'Hong Kong',
  MM: 'Myanmar', MO: 'Macao', PS: 'Palestine', TR: 'Türkiye', MK: 'North Macedonia', SZ: 'Eswatini', US: 'United States', BA: 'Bosnia and Herzegovina',
  AG: 'Antigua and Barbuda', KN: 'Saint Kitts and Nevis', LC: 'Saint Lucia', VC: 'Saint Vincent and the Grenadines', PM: 'Saint Pierre and Miquelon',
  BL: 'Saint Barthélemy', MF: 'Saint Martin', SH: 'Saint Helena', ST: 'São Tomé and Príncipe', TT: 'Trinidad and Tobago', TC: 'Turks and Caicos Islands',
  WF: 'Wallis and Futuna', GS: 'South Georgia and the South Sandwich Islands', HM: 'Heard and McDonald Islands', UM: 'U.S. Outlying Islands'
};
// Shorter where the full name is unwieldy on a map.
const LABELS = { CD: 'DR Congo', CG: 'Congo', GS: 'South Georgia', AE: 'UAE', BA: 'Bosnia & Herz.', CF: 'Central African Rep.', VC: 'St. Vincent', KN: 'St. Kitts & Nevis', AG: 'Antigua & Barbuda', ST: 'São Tomé & Príncipe', TF: 'French Southern Terr.', PM: 'St. Pierre & Miquelon', TC: 'Turks & Caicos Is.', MP: 'N. Mariana Is.', IO: 'British Indian Ocean Terr.' };
const UNCODED = {
  Kosovo: ['XK', 'Kosovo'], Somaliland: ['x-somaliland', 'Somaliland'], 'N. Cyprus': ['x-north-cyprus', 'Northern Cyprus'], 'Clipperton I.': ['CP', 'Clipperton Island'],
  Akrotiri: ['x-akrotiri-dhekelia', 'Akrotiri and Dhekelia'], Dhekelia: ['x-akrotiri-dhekelia', 'Akrotiri and Dhekelia'],
  // Leased or administered parts, joined to the country they lie in or belong to.
  Baikonur: ['KZ'], 'USNB Guantanamo Bay': ['CU'], 'Cyprus U.N. Buffer Zone': ['CY'], 'Coral Sea Is.': ['AU'], 'Brazilian I.': ['BR']
};
// Drawn as land, never named or selectable: nobody's undisputed territory.
const UNCLAIMED = ['Siachen Glacier', 'Spratly Is.', 'Bajo Nuevo Bank', 'Serranilla Bank', 'Scarborough Reef', 'Bir Tawil', 'Southern Patagonian Ice Field'];
const cldr = new Intl.DisplayNames(['en'], { type: 'region' });
const lon = i => topo.arcs[i < 0 ? ~i : i][0][0];

const groups = new Map();              // id → { id, name, parts: [geometry] }
const land = [];
const add = (id, name, g) => { if (!groups.has(id)) groups.set(id, { id, name: null, parts: [] }); const c = groups.get(id); if (name) c.name = name; c.parts.push(g); };
for (const g of topo.objects.countries.geometries) {
  const n = g.name;
  if (UNCLAIMED.includes(n)) { land.push(g); continue; }
  if (n === 'Indian Ocean Ter.') {      // two ISO territories in one: Cocos lies west of 100° E, Christmas Island east
    g.arcs.forEach(p => { const id = lon(p[0][0]) < 100 ? 'CC' : 'CX'; add(id, cldr.of(id), { type: 'Polygon', arcs: p }); });
    continue;
  }
  if (UNCODED[n]) { add(UNCODED[n][0], UNCODED[n][1], g); continue; }
  if (!/^[A-Z]{2}$/.test(g.iso)) throw new Error('No code for: ' + n);
  add(g.iso, NAMES[g.iso] || cldr.of(g.iso), g);
}
// Several parts become one shape, without the boundaries between them. One part is left as it is.
const join = parts => (parts.length > 1 ? topojson.mergeArcs(topo, parts).arcs : parts[0].type === 'Polygon' ? [parts[0].arcs] : parts[0].arcs);
const shapes = [...groups.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
shapes.forEach(c => { if (!c.name) throw new Error('No name: ' + c.id); c.arcs = join(c.parts); });
shapes.push({ id: null, arcs: join(land) });

// ── Project ─────────────────────────────────────────────────────────────
// Land that reaches the 180° meridian is cut there in the source; map.js closes the cut.
const place = c => { const m = G.project(c[0], c[1]); return [m.x, m.y]; };
const arcs = topo.arcs.map(a => a.map(place));
const area2 = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));

// Visvalingam: each point's weight is the triangle it would take away, in the order the
// smallest go. Ends stay.
function weigh(pts) {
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
const weights = arcs.map(weigh);
const simplify = (i, limit) => lighter(arcs[i], weights[i], limit);
function lighter(p, w, limit) {
  let out = p.filter((_, j) => w[j] >= limit);
  const closed = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1];
  if (closed && out.length < 5) { const keep = new Set([...w.keys()].slice(1, -1).sort((a, b) => w[b] - w[a]).slice(0, 4)); out = p.filter((_, j) => j === 0 || j === p.length - 1 || keep.has(j)); }
  return out;
}
const ringOf = (arcsList, r) => { const out = []; r.forEach(i => { const a = i < 0 ? arcsList[~i].slice().reverse() : arcsList[i]; a.forEach((p, j) => { if (j || !out.length) out.push(p); }); }); return out; };
const ringArea = r => { let s = 0; for (let i = 1; i < r.length; i++) s += r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1]; return Math.abs(s) / 2; };
const boxOf = r => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; r.forEach(([x, y]) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }); return [a, b, c, d]; };

// Largest polygon first.
shapes.forEach(c => { c.polys = c.arcs.map(p => ({ arcs: p, ring: ringOf(arcs, p[0]) })).map(p => Object.assign(p, { area: ringArea(p.ring), box: boxOf(p.ring) })).sort((a, b) => b.area - a.area); });
// Biggest country first, so an enclave is drawn over the country around it, and asked before it.
shapes.sort((a, b) => b.polys[0].area - a.polys[0].area);

// ── Labels: where a name sits ───────────────────────────────────────────
// An anchor { x, y, w, h }: a point well inside, and the room for text around it. The
// first is the best; a big country has more, for when only part of it is in view.
function anchors(poly) {
  const rings = poly.arcs.map(r => ringOf(arcs.map((a, i) => coarse[i]), r));
  const [x0, y0, x1, y1] = poly.box, W = x1 - x0, H = y1 - y0;
  const inside = (x, y) => { let n = false; rings.forEach(r => { for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; if ((a[1] > y) !== (b[1] > y) && x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])) n = !n; } }); return n; };
  const room = (x, y) => {               // to the nearest edge across and down, over a line's height
    let l = x - x0, r = x1 - x, u = y - y0, d = y1 - y;
    rings.forEach(q => { for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i];
      if ((a[1] > y) !== (b[1] > y)) { const e = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) - x; if (e < 0) l = Math.min(l, -e); else r = Math.min(r, e); }
      if ((a[0] > x) !== (b[0] > x)) { const e = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) - y; if (e < 0) u = Math.min(u, -e); else d = Math.min(d, e); } } });
    return { x, y, w: 2 * Math.min(l, r), h: 2 * Math.min(u, d) };
  };
  const score = a => Math.min(a.w, a.h * 3.2);
  const N = 28, all = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = x0 + W * (i + 0.5) / N, y = y0 + H * (j + 0.5) / N; if (inside(x, y)) all.push(room(x, y)); }
  if (!all.length) return [{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: W, h: H }];
  all.sort((a, b) => score(b) - score(a));
  let best = all[0];
  for (let s = 0.5 / N; s > 0.001; s /= 2) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const x = best.x + dx * s * W, y = best.y + dy * s * H; if (inside(x, y)) { const r = room(x, y); if (score(r) > score(best)) best = r; } }
  const out = [best];
  if (Math.max(W, H) > 0.02) for (const a of all) {
    if (out.length >= 14 || score(a) < score(best) * 0.22) break;
    if (out.every(b => Math.hypot(a.x - b.x, a.y - b.y) > Math.max(W, H) * 0.2)) out.push(a);
  }
  return out;
}
const coarse = arcs.map((_, i) => simplify(i, (1 / 8000) ** 2));

// ── Neighbours never share a tint ───────────────────────────────────────
const owners = new Map();
shapes.forEach((c, i) => c.arcs.flat(2).forEach(a => { const k = a < 0 ? ~a : a; if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(i); }));
const near = shapes.map(() => new Set());
owners.forEach(s => { const l = [...s]; l.forEach(a => l.forEach(b => { if (a !== b) near[a].add(b); })); });
const tint = shapes.map(() => -1);
[...shapes.keys()].sort((a, b) => near[b].size - near[a].size).forEach(i => { const used = new Set([...near[i]].map(j => tint[j])); let t = i % 4; for (let n = 0; n < 4 && used.has(t); n++) t = (t + 1) % 4; tint[i] = used.has(t) ? 4 : t; });

const r7 = n => Math.round(n * 1e7) / 1e7;
const countries = shapes.filter(c => c.id).map((c, i) => {
  // The box to show when flying to it: its main body and what lies near, so France isn't half the globe.
  const main = c.polys[0].box, reach = Math.max(0.6 * Math.hypot(main[2] - main[0], main[3] - main[1]), 0.004), box = main.slice();
  c.polys.slice(1).forEach(p => [-1, 0, 1].forEach(s => {
    const b = [p.box[0] + s, p.box[1], p.box[2] + s, p.box[3]];
    if (Math.max(b[0] - main[2], main[0] - b[2], 0) <= reach && Math.max(b[1] - main[3], main[1] - b[3], 0) <= reach * 0.6) { box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[2]); box[3] = Math.max(box[3], b[3]); }
  }));
  const out = { id: c.id, name: c.name, tint: tint[i], area: Number(c.polys.reduce((s, p) => s + p.area, 0).toPrecision(4)), box: box.map(r7), anchors: anchors(c.polys[0]).map(a => [a.x, a.y, a.w, a.h].map(r7)) };
  if (LABELS[c.id]) out.label = LABELS[c.id];
  return out;
});

// ── Lakes ───────────────────────────────────────────────────────────────
// Drawn over the land; the countries' own shapes run through them, so a lake is chosen as
// the country it is in.
const lakes = read('ne_10m_lakes').flatMap(f => polygonsOf(f)).map(p => p.map(r => { const pts = r.map(place); return { pts, weights: weigh(pts), area: ringArea(pts) }; })).filter(p => p[0].pts.length > 3 && p[0].pts[0][1] < G.BOTTOM).sort((a, b) => b[0].area - a[0].area);

// ── Seas and oceans ─────────────────────────────────────────────────────
// Names of the water, placed by hand: [name ('|': where it may break), the width of the
// water there in degrees, [lon, lat] tried in order, 1 for an ocean].
const WATERS = [
  ['North Atlantic|Ocean', 60, [[-42, 33], [-40, 45], [-48, 26]], 1], ['South Atlantic|Ocean', 50, [[-15, -27], [-14, -38], [-20, -18]], 1],
  ['Indian|Ocean', 50, [[80, -26], [76, -34], [88, -14]], 1], ['North Pacific|Ocean', 60, [[-148, 31], [-146, 40], [-150, 24], [175, 32]], 1],
  ['South Pacific|Ocean', 60, [[-118, -32], [-112, -20], [-125, -42]], 1], ['Arctic Ocean', 40, [[165, 79], [150, 80]], 1],
  ['Mediterranean Sea', 15, [[18.6, 34.7], [18.5, 35.6], [5.5, 39]]], ['Black Sea', 8, [[34.6, 43.4]]], ['Caspian|Sea', 4.2, [[50.7, 41.6], [51, 39.5]]],
  ['Red|Sea', 3.4, [[38, 20.4]]], ['Arabian|Sea', 14, [[64, 15], [62, 12]]], ['Bay of|Bengal', 9, [[88, 14.5], [88, 11]]], ['South|China Sea', 8, [[114, 13.5], [113.5, 17]]],
  ['Philippine|Sea', 12, [[133, 19], [132, 14]]], ['Coral|Sea', 9, [[154, -17]]], ['Tasman|Sea', 12, [[161, -38]]], ['Caribbean Sea', 14, [[-75, 14.8], [-73, 14]]],
  ['Gulf of|Mexico', 11, [[-91, 25]]], ['Hudson|Bay', 11, [[-86, 59.8]]], ['North|Sea', 6, [[3, 56.4], [3.4, 55]]], ['Norwegian|Sea', 14, [[2, 67.5]]],
  ['Barents|Sea', 15, [[41, 74]]], ['Bering|Sea', 13, [[-178, 58]]], ['Labrador|Sea', 10, [[-53, 58]]], ['Bay of|Biscay', 6, [[-5, 45.5]]], ['Tyrrhenian|Sea', 3.6, [[12.2, 40]]]
].map(([name, span, spots, ocean]) => ({ name, span, ocean: !!ocean, at: spots.map(c => place(c).map(r7)) }));

// ── Write ───────────────────────────────────────────────────────────────
mkdirSync(OUT, { recursive: true });
const write = (name, data) => { const s = JSON.stringify(data) + '\n'; writeFileSync(path.join(OUT, name), s); return s.length; };
console.log('countries.json', countries.length, 'countries', write('countries.json', { schema: 2, countries, waters: WATERS }), 'bytes');
for (const L of LEVELS) {
  const limit = L.px ? (L.px / L.k) ** 2 : 0, index = new Map(), out = [];
  let points = 0;
  const code = pts => { const flat = []; let px = 0, py = 0; pts.forEach(([x, y], j) => { const X = Math.round(x * L.q), Y = Math.round(y * L.q); if (j && X === px && Y === py) return; flat.push(X - px, Y - py); px = X; py = Y; }); return flat; };
  const use = a => {
    const i = a < 0 ? ~a : a;
    if (!index.has(i)) {
      const flat = code(simplify(i, limit));
      if (flat.length < 4) flat.push(0, 0);
      points += flat.length / 2;
      index.set(i, out.push(flat) - 1);
    }
    return a < 0 ? ~index.get(i) : index.get(i);
  };
  const list = shapes.map(c => ({ id: c.id, polygons: c.polys.filter((p, i) => i === 0 || p.area >= limit * 2).map(p => p.arcs.filter((r, i) => i === 0 || ringArea(ringOf(arcs, r)) >= limit).map(r => r.map(use))) }));
  const [least, at] = LAKES[L.name], water = lakes.filter(p => p[0].area * at * at >= least).map(p => p.filter((r, i) => i === 0 || r.area * at * at >= least / 4).map(r => code(lighter(r.pts, r.weights, limit))));
  console.log(L.name + '.json', out.length, 'arcs', points, 'points', water.length, 'lakes', write(L.name + '.json', { schema: 2, level: L.name, maxScale: Number.isFinite(L.k) ? L.k : null, grid: L.q, arcs: out, shapes: list, lakes: water }), 'bytes');
}
