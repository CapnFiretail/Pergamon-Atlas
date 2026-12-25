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
// boundary once, so neighbours always meet. Where names stand is build-labels.mjs, run last.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLabels } from './build-labels.mjs';
import { lakesOf, measured, polygonsOf, r7, reader, topologyOf, weigh, writeLevels, writer } from './geography.mjs';

const [source, client] = process.argv.slice(2);
if (!source || !client) { console.error('Usage: node tools/build-geography.mjs <Natural Earth folder> <topojson-client folder>'); process.exit(1); }
const topojson = createRequire(import.meta.url)(path.resolve(client, 'dist/topojson-client.js'));
const G = createRequire(import.meta.url)('../PergamonAtlas.V1/scripts/games/meridian/geo.js');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'PergamonAtlas.V1', 'data', 'geography');
const read = reader(source), write = writer(OUT);

const topo = topologyOf(read('ne_10m_admin_0_countries').filter(f => f.properties.NAME !== 'Antarctica').map(f => ({ name: f.properties.NAME, iso: f.properties.ISO_A2_EH !== '-99' ? f.properties.ISO_A2_EH : f.properties.ISO_A2, polygons: polygonsOf(f) })));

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

const weights = arcs.map(weigh);
measured(shapes, arcs);

// ── Neighbours never share a tint ───────────────────────────────────────
const owners = new Map();
shapes.forEach((c, i) => c.arcs.flat(2).forEach(a => { const k = a < 0 ? ~a : a; if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(i); }));
const near = shapes.map(() => new Set());
owners.forEach(s => { const l = [...s]; l.forEach(a => l.forEach(b => { if (a !== b) near[a].add(b); })); });
const tint = shapes.map(() => -1);
[...shapes.keys()].sort((a, b) => near[b].size - near[a].size).forEach(i => { const used = new Set([...near[i]].map(j => tint[j])); let t = i % 4; for (let n = 0; n < 4 && used.has(t); n++) t = (t + 1) % 4; tint[i] = used.has(t) ? 4 : t; });

const countries = shapes.filter(c => c.id).map((c, i) => {
  // The box to show when flying to it: its main body and what lies near, so France isn't half the globe.
  const main = c.polys[0].box, reach = Math.max(0.6 * Math.hypot(main[2] - main[0], main[3] - main[1]), 0.004), box = main.slice();
  c.polys.slice(1).forEach(p => [-1, 0, 1].forEach(s => {
    const b = [p.box[0] + s, p.box[1], p.box[2] + s, p.box[3]];
    if (Math.max(b[0] - main[2], main[0] - b[2], 0) <= reach && Math.max(b[1] - main[3], main[1] - b[3], 0) <= reach * 0.6) { box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[2]); box[3] = Math.max(box[3], b[3]); }
  }));
  const out = { id: c.id, name: c.name, tint: tint[i], area: Number(c.polys.reduce((s, p) => s + p.area, 0).toPrecision(4)), box: box.map(r7) };
  if (LABELS[c.id]) out.label = LABELS[c.id];
  return out;
});

// ── Lakes ───────────────────────────────────────────────────────────────
// Drawn over the land; the countries' own shapes run through them, so a lake is chosen as
// the country it is in.
const lakes = lakesOf(read('ne_10m_lakes').flatMap(polygonsOf).map(p => p.map(r => r.map(place))).filter(p => p[0].length > 3 && p[0][0][1] < G.BOTTOM));

// ── Seas and oceans ─────────────────────────────────────────────────────
// Names of the water, placed by hand: [name ('|': where it may break), the width of the
// water there in degrees, [lon, lat] tried in order, 1 for an ocean].
const WATERS = [
  ['North Atlantic|Ocean', 60, [[-42, 33], [-40, 45], [-48, 26]], 1], ['South Atlantic|Ocean', 50, [[-15, -27], [-14, -38], [-20, -18]], 1],
  ['Indian|Ocean', 50, [[80, -26], [76, -34], [88, -14]], 1], ['North Pacific|Ocean', 60, [[-148, 31], [-146, 40], [-150, 24], [175, 32]], 1],
  ['South Pacific|Ocean', 60, [[-118, -32], [-112, -20], [-125, -42]], 1], ['Arctic Ocean', 40, [[165, 79], [150, 80]], 1],
  ['Mediterranean Sea', 15, [[18.6, 34.7], [18.5, 35.6], [5, 37.95]]], ['Black Sea', 8, [[34.6, 43.4]]], ['Caspian|Sea', 4.2, [[50.7, 41.6], [51, 39.5]]],
  ['Red|Sea', 3.4, [[38, 20.4]]], ['Arabian|Sea', 14, [[64, 15], [62, 12]]], ['Bay of|Bengal', 9, [[88, 14.5], [88, 11]]], ['South|China Sea', 8, [[114, 13.5], [113.5, 17]]],
  ['Philippine|Sea', 12, [[133, 19], [132, 14]]], ['Coral|Sea', 9, [[154, -17]]], ['Tasman|Sea', 12, [[161, -38]]], ['Caribbean Sea', 14, [[-75, 14.8], [-73, 14]]],
  ['Gulf of|Mexico', 11, [[-91, 25]]], ['Hudson|Bay', 11, [[-86, 59.8]]], ['North|Sea', 6, [[3, 56.4], [3.4, 55]]], ['Norwegian|Sea', 14, [[2, 67.5]]],
  ['Barents|Sea', 15, [[41, 74]]], ['Bering|Sea', 13, [[-178, 58]]], ['Labrador|Sea', 10, [[-53, 58]]], ['Bay of|Biscay', 6, [[-5, 45.5]]], ['Tyrrhenian|Sea', 3.6, [[12.2, 40]]]
].map(([name, span, spots, ocean]) => ({ name, span, ocean: !!ocean, at: spots.map(c => place(c).map(r7)) }));

// ── Write ───────────────────────────────────────────────────────────────
mkdirSync(OUT, { recursive: true });
console.log('countries.json', countries.length, 'countries', write('countries.json', { schema: 2, countries, waters: WATERS }), 'bytes');
writeLevels(write, { shapes, arcs, weights, lakes });
buildLabels();
