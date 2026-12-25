#!/usr/bin/env node
// Builds the states of the United States for Meridian, in PergamonAtlas.V1/data/geography/us/
// (its README.md: format, source, licence), from Natural Earth's 1:10m states and provinces.
//
//   node tools/build-states.mjs <Natural Earth folder>
//
// The folder holds, of the version the README names, ne_10m_admin_1_states_provinces.geojson,
// ne_10m_admin_0_countries.geojson and ne_10m_lakes.geojson; keep it outside the repository.
//
// The states tile the country exactly: their outline is the one in ../countries, point for
// point. Alaska and Hawaii are moved into insets, drawn in open water south-west of
// California: their shapes are placed there on the map itself, so they move, are chosen and
// are named like any other. Where they really lie, the land stays, as places of its own
// (`shown`: the state it is chosen as), whose shapes are the ones in ../'s files.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLabels } from './build-labels.mjs';
import { boxOf, lakesOf, measured, polygonsOf, r7, reader, topologyOf, weigh, writeLevels, writer } from './geography.mjs';

const [source] = process.argv.slice(2);
if (!source) { console.error('Usage: node tools/build-states.mjs <Natural Earth folder>'); process.exit(1); }
const G = createRequire(import.meta.url)('../PergamonAtlas.V1/scripts/games/meridian/geo.js');
const WORLD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'PergamonAtlas.V1', 'data', 'geography'), OUT = path.join(WORLD, 'us');
const read = reader(source), write = writer(OUT);
const place = c => { const m = G.project(c[0], c[1]); return [m.x, m.y]; };

// ── The insets ──────────────────────────────────────────────────────────
// Where they lie depends on the view: one layout for each shape of it, `from` that width to
// its height. Each inset [x, y, width] on the map, all of it open sea: beside California, or
// where the view is tall, below Mexico. The shapes are made for the last, the largest; the map
// moves them (geo.js: arrange).
const LAYOUTS = [
  { from: 2.1, insets: { 'US-AK': [0.092, 0.372, 0.056], 'US-HI': [0.1102, 0.411, 0.0378] } },
  { from: 1.25, insets: { 'US-AK': [0.1255, 0.4045, 0.0428], 'US-HI': [0.1438, 0.4332, 0.0245] } },
  { from: 0, insets: { 'US-AK': [0.1535, 0.456, 0.0565], 'US-HI': [0.2155, 0.466, 0.0378] } }
];
// high: a frame's height to its width. Alaska in the projection
// its own maps use (Albers' conic, 55° and 65° N about 154° W), without Mercator's stretching;
// Hawaii as the map has it, at the scale of the other states or larger.
const RAD = Math.PI / 180;
function albers(lon, lat) {
  const s1 = Math.sin(55 * RAD), n = (s1 + Math.sin(65 * RAD)) / 2, c = Math.cos(55 * RAD) ** 2 + 2 * n * s1, rho = f => Math.sqrt(c - 2 * n * Math.sin(f * RAD)) / n;
  const t = n * ((lon > 0 ? lon - 360 : lon) + 154) * RAD, r = rho(lat);
  return [r * Math.sin(t), -(rho(50) - r * Math.cos(t))];
}
const INSETS = {
  'US-AK': { high: 0.6422, by: ([lon, lat]) => albers(lon, lat), real: 'x-alaska' },
  // Its main islands: the long chain of islets to the north-west would leave them no room.
  'US-HI': { high: 0.6949, by: place, real: 'x-hawaii', from: -161 }
};
const PAD = 0.06, frameOf = (id, l) => { const [x, y, w] = l.insets[id]; return [x, y, x + w, y + w * INSETS[id].high]; };

// ── Shapes ──────────────────────────────────────────────────────────────
// Canada and Mexico only to know where the states border on them.
const NEIGHBOURS = ['CA', 'MX'];
const topo = topologyOf([
  ...read('ne_10m_admin_1_states_provinces').filter(f => f.properties.adm0_a3 === 'USA').map(f => ({ name: f.properties.name, iso: f.properties.iso_3166_2, polygons: polygonsOf(f) })),
  ...read('ne_10m_admin_0_countries').filter(f => NEIGHBOURS.includes(f.properties.ISO_A2_EH)).map(f => ({ name: f.properties.NAME, iso: f.properties.ISO_A2_EH, polygons: polygonsOf(f) }))
]);
// D.C. by the name it is known by.
const NAMES = { 'US-DC': 'Washington, D.C.' };
// Along the country's outline, the points that count are those that count in ../'s files, so
// that the simplified levels follow the same line there too.
const outer = new Map(), key = c => Math.round(c[0] * 1e6) + ',' + Math.round(c[1] * 1e6);
{
  const all = topologyOf(read('ne_10m_admin_0_countries').filter(f => f.properties.NAME !== 'Antarctica').map(f => ({ name: f.properties.NAME, iso: f.properties.ADM0_A3, polygons: polygonsOf(f) })));
  new Set(all.objects.countries.geometries.find(g => g.iso === 'USA').arcs.flat(2).map(a => (a < 0 ? ~a : a))).forEach(i => { const w = weigh(all.arcs[i].map(place)); all.arcs[i].forEach((c, j) => outer.set(key(c), w[j])); });
}
const groups = topo.objects.countries.geometries, arcs = topo.arcs.map(a => a.map(place)), index = a => (a < 0 ? ~a : a);
const abroad = new Set(groups.filter(g => NEIGHBOURS.includes(g.iso)).flatMap(g => g.arcs.flat(2).map(index)));
const own = arcs.length;                 // after these, the insets' arcs
const land = new Set(), shapes = [], moves = {};
const lon = a => topo.arcs[index(a)][0][0];
groups.filter(g => !NEIGHBOURS.includes(g.iso)).forEach(g => {
  if (!/^US-[A-Z]{2}$/.test(g.iso)) throw new Error('No code for: ' + g.name);
  g.arcs.flat(2).forEach(a => { if (abroad.has(index(a))) land.add(index(a)); });
  const inset = INSETS[g.iso];
  if (!inset) { shapes.push({ id: g.iso, name: NAMES[g.iso] || g.name, arcs: g.arcs }); return; }
  const parts = inset.from ? g.arcs.filter(p => lon(p[0][0]) > inset.from) : g.arcs, used = [...new Set(parts.flat(2).map(index))];
  const f = frameOf(g.iso, LAYOUTS[LAYOUTS.length - 1]), a = [f[0], f[1]], b = [f[2], f[3]], box = boxOf(used.flatMap(i => topo.arcs[i].map(inset.by)));
  const W = b[0] - a[0], H = b[1] - a[1], scale = Math.min(W * (1 - 2 * PAD) / (box[2] - box[0]), H * (1 - 2 * PAD) / (box[3] - box[1]));
  const move = c => { const [x, y] = inset.by(c); return [(a[0] + b[0]) / 2 + (x - (box[0] + box[2]) / 2) * scale, (a[1] + b[1]) / 2 + (y - (box[1] + box[3]) / 2) * scale]; };
  const moved = new Map(used.map(i => { const at = arcs.push(topo.arcs[i].map(move)) - 1; if (abroad.has(i)) land.add(at); return [i, at]; }));
  shapes.push({ id: g.iso, name: g.name, inset: true, arcs: parts.map(p => p.map(r => r.map(i => (i < 0 ? ~moved.get(~i) : moved.get(i))))) });
  shapes.push({ id: inset.real, name: g.name, shown: g.iso, arcs: g.arcs });
  moves[g.iso] = move;
  console.log(g.iso, 'inset at', (scale / (inset.by === place ? 1 : 1 / (2 * Math.PI))).toFixed(2), 'of the scale at the equator');
});
measured(shapes, arcs);

// ── Tints: neighbours never share one, nor a state with the country beside it ─
const world = JSON.parse(readFileSync(path.join(WORLD, 'countries.json'), 'utf8')).countries, tintOf = id => world.find(c => c.id === id).tint;
const users = new Map(), use = (a, who) => { const k = index(a); if (!users.has(k)) users.set(k, new Set()); users.get(k).add(who); };
shapes.forEach(c => c.arcs.flat(2).forEach(a => use(a, c.id)));
groups.filter(g => NEIGHBOURS.includes(g.iso)).forEach(g => g.arcs.flat(2).forEach(a => use(a, g.iso)));
const near = new Map(shapes.map(c => [c.id, new Set()]));
users.forEach(s => s.forEach(a => s.forEach(b => { if (a !== b && near.has(a)) near.get(a).add(b); })));
const tint = new Map([...NEIGHBOURS.map(id => [id, tintOf(id)]), ['x-alaska', tintOf('US')], ['x-hawaii', tintOf('US')]]);
(function paint() {                      // the one with the fewest choices left first; back when there is none
  const left = c => [0, 1, 2, 3, 4].filter(t => ![...near.get(c.id)].some(n => tint.get(n) === t));
  const todo = shapes.filter(c => !tint.has(c.id)).map(c => [c, left(c)]).sort((a, b) => a[1].length - b[1].length || near.get(b[0].id).size - near.get(a[0].id).size);
  if (!todo.length) return true;
  const [c, choices] = todo[0], count = t => [...tint.values()].filter(v => v === t).length;
  for (const t of choices.sort((a, b) => count(a) - count(b))) { tint.set(c.id, t); if (paint()) return true; tint.delete(c.id); }
  return false;
})();

const states = shapes.map(c => {
  const box = boxOf(c.polys.flatMap(p => p.ring));
  return { id: c.id, name: c.name, tint: tint.get(c.id), area: Number(c.polys.reduce((s, p) => s + p.area, 0).toPrecision(4)), box: box.map(r7), ...(c.inset && { inset: true }), ...(c.shown && { shown: c.shown }) };
});
// home: what the view shows by itself: the states beside one another, and the insets.
const layouts = LAYOUTS.map(l => {
  const frames = Object.keys(INSETS).map(id => ({ id, box: frameOf(id, l).map(r7) }));
  return { from: l.from, home: boxOf([...states.filter(c => !c.shown && !c.inset).map(c => c.box), ...frames.map(f => f.box)].flatMap(b => [[b[0], b[1]], [b[2], b[3]]])).map(r7), frames };
});

// The lakes of what was moved; the others are in ../'s files.
const outline = new Map(Object.keys(INSETS).map(id => [id, polygonsOf(read('ne_10m_admin_1_states_provinces').find(f => f.properties.iso_3166_2 === id))]));
const lakes = lakesOf(read('ne_10m_lakes').flatMap(polygonsOf).flatMap(p => { const id = Object.keys(INSETS).find(id => outline.get(id).some(q => G.contains([Float64Array.from(q[0].flat())], ...p[0][0]))); return id ? [p.map(r => r.map(moves[id]))] : []; }));

mkdirSync(OUT, { recursive: true });
console.log('countries.json', states.length, 'places', write('countries.json', { schema: 1, part: 'US', layouts, countries: states }), 'bytes');
const inner = new Set([...users].filter(([, who]) => who.size > 1 && ![...who].some(id => NEIGHBOURS.includes(id))).map(([a]) => a));
const weights = arcs.map((a, i) => { const w = weigh(a); if (i < own && !inner.has(i)) topo.arcs[i].forEach((c, j) => { if (j && j < a.length - 1 && outer.has(key(c))) w[j] = outer.get(key(c)); }); return w; });
writeLevels(write, { shapes: shapes.filter(c => !c.shown), arcs, weights, lakes, land });
buildLabels('us/');
