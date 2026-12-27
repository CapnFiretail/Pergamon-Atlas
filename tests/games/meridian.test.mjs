// Meridian: the map's mathematics (scripts/games/meridian/geo.js) and its data
// (data/geography/), at every level of detail; the countries asked for (roster.js) and
// Country Quest's rules (locate.js). No dependencies:
//   node --test tests/games/meridian.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const G = createRequire(import.meta.url)('../../PergamonAtlas.V1/scripts/games/meridian/geo.js');
const data = n => JSON.parse(readFileSync(new URL(`../../PergamonAtlas.V1/data/geography/${n}.json`, import.meta.url), 'utf8'));
const countries = data('countries').countries;
const LEVELS = ['world', 'region', 'detail'].map(n => G.decode(data(n)));
const [world, region, detail] = LEVELS;
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what || ''} ${a} ≈ ${b}`);
const size = { w: 1000, h: 640 };
const at = (level, lon, lat, o) => { const p = G.project(lon, lat); return G.pick(level, p.x, p.y, o); };

test('Mercator: known points, there and back', () => {
  assert.deepEqual(G.project(0, 0), { x: 0.5, y: 0.5 });
  near(G.project(0, 85.0511287798).y, 0, 1e-9);
  near(G.project(0, 45).y, 0.5 - 0.8813735870195429 / (2 * Math.PI), 1e-12, '45° N');
  for (const [lon, lat] of [[-179.5, -59], [12.45, 41.9], [103.8, 1.35], [179.9, 83.5]]) { const p = G.project(lon, lat), q = G.unproject(p.x, p.y); near(q.lon, lon, 1e-9); near(q.lat, lat, 1e-9); }
  near(G.unproject(1.25, 0.5).lon, -90, 1e-9, 'a point past the edge');
});

test('zooming keeps the place under the pointer', () => {
  let c = { x: 0.5, y: 0.4, k: 4000 };
  for (const p of [{ x: 0, y: 0 }, { x: 730, y: 210 }, { x: 999, y: 639 }]) for (const k of [2500, 9000, 120000]) {
    const before = G.toWorld(c, size, p), after = G.toWorld(G.zoomAt(c, size, k, p), size, p);
    near(after.x * k, before.x * k, 1e-6); near(after.y * k, before.y * k, 1e-6);
  }
});

test('the camera stays on the map, at any size', () => {
  const span = G.BOTTOM - G.TOP;
  for (const s of [size, { w: 358, h: 530 }, { w: 2400, h: 500 }, { w: 300, h: 900 }]) for (const c of [{ x: 0.5, y: -3, k: 1 }, { x: 7.2, y: 9, k: 1 }, { x: 0.1, y: 0.5, k: 1e9 }, { x: 0, y: 0, k: 9000 }, { x: 0.9, y: 0.1, k: 700 }]) {
    const n = G.clamp(c, s), half = s.h / 2 / n.k;
    assert.ok(n.k <= G.MAX_K && n.k >= G.minScale(s));
    if (2 * half < span) assert.ok(n.y - half >= G.TOP - 1e-9 && n.y + half <= G.BOTTOM + 1e-9, 'nothing beyond the top or bottom');
    else near(n.y, (G.TOP + G.BOTTOM) / 2, 1e-9, 'shorter than the view: in its middle');
  }
});

test('zoomed out, the whole world is in view, with no country cut at its sides', () => {
  for (const s of [size, { w: 358, h: 530 }, { w: 2400, h: 500 }, { w: 300, h: 900 }]) {
    const c = G.clamp({ x: 0.2, y: 0.9, k: 0 }, s);
    assert.ok(c.k <= s.w + 1e-9 && (G.BOTTOM - G.TOP) * c.k <= s.h + 1e-9, 'all of it');
    near(G.nearestX(c.x, G.CENTER), G.CENTER, 1e-9, 'about its middle');
  }
  // Only islands of the Aleutians lie on the line where the two sides meet.
  const edge = G.CENTER - 0.5;
  detail.shapes.forEach(s => s.polygons.forEach(p => { const across = [-1, 0, 1].some(n => p.box[0] + n < edge && p.box[2] + n > edge); if (across) assert.ok(s.id === 'US' && p.box[2] - p.box[0] < 0.01, `${s.id} crosses the edge`); }));
});

test('flights start and end where they should, and take the short way round', () => {
  const a = { x: 0.98, y: 0.4, k: 3000 }, b = { x: 0.03, y: 0.5, k: 9000 }, f = G.flight(a, b, size);
  const s = f.at(0), e = f.at(1), m = f.at(0.5);
  near(s.x, a.x, 1e-9); near(s.k, a.k, 1e-6); near(e.x, 1.03, 1e-9); near(e.k, b.k, 1e-6);
  assert.ok(m.x > 0.98 && m.x < 1.03);
  assert.ok(G.flight({ x: 0.1, y: 0.4, k: 9000 }, { x: 0.5, y: 0.4, k: 9000 }, size).at(0.5).k < 9000, 'zooms out over a distance');
  const z = G.flight(a, { x: a.x, y: a.y, k: 6000 }, size); near(z.at(0.5).k, Math.sqrt(3000 * 6000), 1e-6, 'zoom alone');
  assert.equal(G.flight(a, a, size).length, 0);
});

test('labels: highest priority first, none touching', () => {
  const box = (x, y, priority) => ({ x, y, w: 40, h: 10, priority });
  const a = box(0, 0, 1), b = box(30, 0, 5), c = box(100, 0, 0), d = box(30, 12, 2);
  assert.deepEqual([...G.place([a, b, c, d])], [b, d, c]);
  assert.deepEqual([...G.place([a, b, c, d], 3)], [b, c], 'with room between');
});

// Some of the smallest atolls are rings with no land in the middle: near is enough.
test('every country: a unique id, a name, a shape at every level, a label on its land', () => {
  assert.equal(countries.length, 244);
  assert.equal(new Set(countries.map(c => c.id)).size, 244);
  assert.equal(new Set(countries.map(c => c.name)).size, 244);
  countries.forEach(c => assert.ok(/^([A-Z]{2}|x-[a-z-]+)$/.test(c.id) && c.name.trim() && c.anchors.length, c.id));
  LEVELS.forEach(L => assert.deepEqual(L.shapes.filter(s => s.id).map(s => s.id).sort(), countries.map(c => c.id).sort(), L.name));
  countries.forEach(c => { const [x, y] = c.anchors[0]; assert.equal(G.pick(detail, x, y, { reach: 0.0004 }), c.id, `${c.name}'s label`); });
});

// The boxes names are drawn in (tools/build-labels.mjs): the whole box, not only its middle.
test('names have room on their own land: no box leaves its country', () => {
  const region = LEVELS.find(L => L.name === 'region'), out = [];
  countries.filter(c => c.area > 3e-6).forEach(c => c.anchors.forEach(([x, y, w, h]) => { for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) if (G.pick(region, x + i / 8 * w * 0.98, y + j / 4 * h * 0.98) !== c.id) { out.push(c.id); return; } }));
  assert.deepEqual([...new Set(out)], []);
});

test('shapes are closed and whole: none jumps across the map', () => {
  LEVELS.forEach(L => L.shapes.forEach(s => s.polygons.forEach(p => p.rings().forEach(r => {
    assert.ok(r[0] === r[r.length - 2] && r[1] === r[r.length - 1], `${L.name} ${s.id} closed`);
    for (let i = 2; i < r.length; i += 2) assert.ok(Math.abs(r[i] - r[i - 2]) < 0.2, `${L.name} ${s.id} jumps`);
  }))));
});

const PLACES = [
  ['Paris', 2.35, 48.85, 'FR'], ['Cayenne (French Guiana)', -53, 4, 'FR'], ['Anchorage', -149.5, 61.3, 'US'], ['Brasília', -47.9, -15.8, 'BR'],
  ['Kaliningrad (exclave)', 20.8, 54.6, 'RU'], ['Chukotka, past 180°', -175, 66.5, 'RU'], ['Chukotka, before 180°', 175, 66, 'RU'], ['Fiji, east of 180°', -179.97, -16.85, 'FJ'],
  ['Lesotho (enclave)', 28.2, -29.5, 'LS'], ['Baikonur, leased', 63.3, 45.9, 'KZ'], ['Guantánamo, leased', -75.12, 19.98, 'CU'], ['Pristina', 21.16, 42.66, 'XK'],
  ['mid-Atlantic', -30, 0, null], ['the Caspian Sea', 51, 41.5, null]
];
test('who is where, at every level', () => { LEVELS.forEach(L => PLACES.forEach(([n, lon, lat, id]) => assert.equal(at(L, lon, lat), id, `${n} at ${L.name}`))); });
test('microstates, small islands and enclaves, close up', () => {
  [['Vatican City', 12.4534, 41.9029, 'VA'], ['San Marino', 12.46, 43.94, 'SM'], ['Monaco', 7.42, 43.74, 'MC'], ['Liechtenstein', 9.55, 47.15, 'LI'], ['Andorra', 1.55, 42.55, 'AD'], ['Malta', 14.45, 35.88, 'MT'], ['Singapore', 103.82, 1.36, 'SG'], ['Nauru', 166.93, -0.53, 'NR'], ['Bahrain', 50.55, 26.05, 'BH']]
    .forEach(([n, lon, lat, id]) => assert.equal(at(detail, lon, lat), id, n));
  assert.equal(at(detail, 12.47, 41.9029), 'IT', 'Rome, outside the Vatican');
});

test('a dot within reach wins, then the country under the pointer, then one near by', () => {
  const v = G.project(12.4534, 41.9029), dots = [{ id: 'VA', x: v.x, y: v.y, r: 0.002 }];
  assert.equal(G.pick(world, v.x + 0.0015, v.y, { dots }), 'VA');
  assert.equal(G.pick(world, v.x, v.y - 0.003, { dots }), 'IT');
  const m = G.project(14.7, 35.9);
  assert.equal(G.pick(detail, m.x, m.y), null, 'in the sea off Malta');
  assert.equal(G.pick(detail, m.x, m.y, { reach: 0.0008 }), 'MT');
  const d = G.project(-179.9, 0);
  assert.equal(G.pick(world, 1 + d.x, 0.3, { dots: [{ id: 'KI', x: d.x, y: 0.3, r: 0.001 }] }), 'KI', 'on another copy of the world');
});

test('the levels: simplified within a pixel where each is used, and small enough to send', () => {
  const box = (L, id) => L.shapes.find(s => s.id === id).polygons[0].box;
  ['IT', 'JP', 'NZ', 'CH', 'BR'].forEach(id => box(world, id).forEach((v, i) => near(v * world.maxScale, box(detail, id)[i] * world.maxScale, 2.5, `${id} box`)));
  assert.ok(JSON.stringify(data('world')).length < 600e3);
  assert.ok(world.arcs.reduce((n, a) => n + a.points.length / 2, 0) < 90000);
});

test('lakes: at every level, on land, where they should be', () => {
  LEVELS.forEach(L => {
    const wet = (lon, lat) => { const p = G.project(lon, lat); return L.lakes.some(l => p.x > l.box[0] && p.x < l.box[2] && p.y > l.box[1] && p.y < l.box[3] && G.contains(l.rings, p.x, p.y)); };
    [['Superior', -87.5, 47.7], ['Victoria', 33, -1], ['Baikal', 108.2, 53.5], ['Ladoga', 31.5, 60.8], ['Tanganyika', 29.6, -6]].forEach(([n, lon, lat]) => assert.ok(wet(lon, lat), `${n} at ${L.name}`));
    [['Chicago', -88.5, 41.8], ['Nairobi', 36.8, -1.3], ['Irkutsk', 104.2, 52.3]].forEach(([n, lon, lat]) => assert.ok(!wet(lon, lat), `${n} at ${L.name}`));
    L.lakes.forEach(l => l.rings.forEach(r => assert.ok(r.length >= 8 && r[0] === r[r.length - 2] && r[1] === r[r.length - 1], 'closed')));
  });
  assert.equal(at(world, 33, -2), 'TZ', 'a lake is chosen as the country it is in');
});

test('seas: each name stands on open water', () => {
  data('countries').waters.forEach(w => assert.ok(w.name && w.span > 0 && w.at.length && w.at.every(([x, y]) => G.pick(detail, x, y) === null), w.name));
});

test('picking agrees with asking every polygon', () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) {
    const x = rnd(), y = G.TOP + rnd() * (G.BOTTOM - G.TOP); let id = null;
    for (let j = world.shapes.length - 1; j >= 0 && id === null; j--) for (const p of world.shapes[j].polygons) if ([-1, 0, 1].some(n => G.contains(p.rings(), x + n, y))) { id = world.shapes[j].id || 'unclaimed'; break; }
    assert.equal(G.pick(world, x, y), id === 'unclaimed' ? null : id);
  }
});

// ── The game ──────────────────────────────────────────────────────────────
const need = f => createRequire(import.meta.url)(`../../PergamonAtlas.V1/scripts/games/meridian/${f}.js`);
const roster = need('roster'), Locate = need('locate');
const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };   // mulberry32

test('the roster: 193 members, 2 observers, Kosovo and Taiwan, all on the map', () => {
  const ids = new Set(countries.map(c => c.id));
  assert.equal(new Set(roster.un).size, 193);
  assert.deepEqual(roster.world.slice(193), ['VA', 'PS', 'XK', 'TW']);
  assert.equal(new Set(roster.world).size, 197);
  assert.deepEqual(roster.world.filter(id => !ids.has(id)), []);
  const out = countries.filter(c => !roster.world.includes(c.id)).map(c => c.id);
  assert.equal(countries.length, 244); assert.equal(out.length, 47);
  for (const id of ['GL', 'PR', 'HK', 'MO', 'EH', 'GI', 'FK', 'x-somaliland', 'x-north-cyprus']) assert.ok(out.includes(id), id);
});

test('a round asks for every country once, in an order of its own', () => {
  const orders = [1, 2, 3].map(n => {
    const r = Locate.createRound(roster.world, { random: seeded(n) }), seen = [];
    while (r.phase !== 'done') { assert.equal(r.number, seen.length + 1); seen.push(r.target); r.answer(r.target, 0); r.advance(); }
    assert.equal(new Set(seen).size, 197); assert.deepEqual([...seen].sort(), [...roster.world].sort());
    return seen.join();
  });
  assert.equal(new Set(orders).size, 3);
  const first = new Map(), random = seeded(9);          // no country is favoured
  for (let i = 0; i < 4000; i++) { const t = Locate.createRound(['A', 'B', 'C', 'D'], { random }).target; first.set(t, (first.get(t) || 0) + 1); }
  first.forEach(n => near(n, 1000, 150));
});

test('answers: one each, only for a country of the game not yet asked', () => {
  const r = Locate.createRound(['A', 'B', 'C'], { random: () => 0.999 });     // in the order given
  assert.equal(r.accuracy, null);
  assert.deepEqual(r.answer('GL', 1), { ignored: 'ineligible' });
  assert.deepEqual(r.answer(null, 1), { ignored: 'ineligible' });
  assert.equal(r.results.size, 0); assert.equal(r.phase, 'asking');
  r.advance(); assert.equal(r.target, 'A', 'no skipping');
  assert.deepEqual(r.answer('B', 1), { target: 'A', chosen: 'B', correct: false });
  assert.deepEqual(r.answer('A', 1), { ignored: 'phase' });
  r.advance();
  assert.deepEqual(r.answer('A', 1), { ignored: 'answered' });
  assert.deepEqual(r.answer('B', 1), { target: 'B', chosen: 'B', correct: true }, 'chosen wrongly before, still to be asked');
  assert.deepEqual([r.correct, r.incorrect, r.accuracy], [1, 1, 0.5]);
  r.advance(); r.answer('C', 1); r.advance();
  assert.equal(r.phase, 'done'); assert.deepEqual(r.answer('C', 1), { ignored: 'phase' });
  assert.deepEqual([...r.results], [['A', 'incorrect'], ['B', 'correct'], ['C', 'correct']]);
});

test('streaks: right answers in a row, and the most in the round', () => {
  const r = Locate.createRound('ABCDEFG'.split(''), { random: () => 0.999 }), seen = [];
  assert.deepEqual([r.streak, r.longest], [0, 0]);
  for (const right of [1, 1, 0, 1, 1, 1, 0]) { r.answer('GL', 0); r.answer(right ? r.target : r.target === 'C' ? 'D' : 'nowhere', 0); if (r.phase === 'asking') r.answer('G', 0); seen.push([r.streak, r.longest]); r.advance(); }
  assert.deepEqual(seen.slice(0, 6), [[1, 1], [2, 2], [0, 2], [1, 2], [2, 2], [3, 3]]);
  const next = Locate.createRound(['A'], {}); assert.deepEqual([next.streak, next.longest], [0, 0], 'a new round starts anew');
});

test('leader lines: whether they cross, and whether one enters a box', () => {
  assert.ok(G.cross([0, 0, 10, 10], [0, 10, 10, 0]));
  assert.ok(!G.cross([0, 0, 10, 10], [20, 0, 30, 10]) && !G.cross([0, 0, 4, 4], [0, 10, 10, 0]));
  assert.ok(G.cross([0, 0, 10, 0], [5, 0, 15, 0]) && !G.cross([0, 0, 4, 0], [5, 0, 15, 0]));
  assert.ok(G.cuts([0, 0, 20, 0], 10, 0, 4, 4) && G.cuts([10, 0, 11, 0], 10, 0, 8, 8));
  assert.ok(!G.cuts([0, 0, 20, 0], 10, 5, 4, 4) && !G.cuts([0, 0, 5, 0], 10, 0, 4, 4) && !G.cuts([0, 0, 20, 20], 16, 4, 6, 6));
});

// ── The United States drawn as its states (data/geography/us/) ──────────
const us = data('us/countries'), kept = us.countries.filter(c => c.shown), STATES = us.countries.filter(c => c.id.startsWith('US-') && c.id !== 'US-DC');
const HOME = us.layouts[0].home, MADE = us.layouts[us.layouts.length - 1].frames, movesTo = l => new Map(MADE.map((f, i) => [f.id, [f.box, l.frames[i].box]]));
const inStates = LEVELS.map((L, i) => G.compose(L, G.decode(data('us/' + ['world', 'region', 'detail'][i])), us.part, kept));

test('the states: 50, each once at every level, with room for a name; D.C. and the true Alaska and Hawaii are none of them', () => {
  assert.deepEqual(STATES.map(c => c.id).sort(), [...roster.states].sort());
  assert.equal(new Set(roster.states).size, 50);
  assert.deepEqual(us.countries.filter(c => !STATES.includes(c)).map(c => c.id).sort(), ['US-DC', 'x-alaska', 'x-hawaii']);
  inStates.forEach(L => {
    assert.equal(new Set(L.shapes.filter(s => s.id).map(s => s.id)).size, L.shapes.filter(s => s.id).length, 'no id twice');
    assert.ok(!L.shapes.some(s => s.id === 'US'), 'the country itself gives way');
    STATES.forEach(c => assert.equal(G.pick(L, c.anchors[0][0], c.anchors[0][1]), c.id, c.name));
  });
});

test('the states fill the country exactly, and change nothing around it', () => {
  const box = [0.15, 0.34, 0.316, 0.434];
  inStates.slice(1).forEach((L, i) => { for (let x = box[0]; x < box[2]; x += 0.0011) for (let y = box[1]; y < box[3]; y += 0.0011) {
    if (MADE.some(f => x > f.box[0] && x < f.box[2] && y > f.box[1] && y < f.box[3])) continue;
    const whole = G.pick(LEVELS[i + 1], x, y), id = G.pick(L, x, y);
    if (whole === 'US') assert.match(id || '', /^US-/); else assert.equal(id, whole);
  } });
  for (const [n, lon, lat, id] of [['Denver', -105, 39.7, 'US-CO'], ['Upper Michigan', -87.4, 46.5, 'US-MI'], ['Long Island', -73, 40.85, 'US-NY'], ['Capitol', -77.009, 38.89, 'US-DC'], ['Eastern Shore', -75.8, 37.5, 'US-VA'], ['Toronto', -79.6, 43.8, 'CA'], ['Juárez', -106.45, 31.6, 'MX'], ['Fairbanks', -147.7, 64.8, 'x-alaska'], ['Honolulu', -157.95, 21.45, 'x-hawaii'], ['Puerto Rico', -66.4, 18.2, 'PR']]) assert.equal(at(inStates[2], lon, lat), id, n);
});

// Simplified, small islands and spits that a state's border divides may lose a point or go.
test('the states’ outline is the country’s, point for point; simplified, nearly so', () => {
  LEVELS.forEach((L, i) => {
    const whole = L.shapes.find(s => s.id === 'US'), D = G.decode(data('us/' + ['world', 'region', 'detail'][i])), key = (p, j) => p[j].toFixed(9) + ',' + p[j + 1].toFixed(9);
    const ends = new Set(), mine = new Set(), theirs = new Set(), south = p => p[1] > 0.336 && !(p[0] < 0.1);
    D.arcs.forEach(a => { ends.add(key(a.points, 0)); ends.add(key(a.points, a.points.length - 2)); for (let j = 0; j < a.points.length; j += 2) theirs.add(key(a.points, j)); });
    whole.coast.concat(whole.border).forEach(a => { const p = L.arcs[a].points; if (south(L.arcs[a].box)) for (let j = 0; j < p.length; j += 2) mine.add(key(p, j)); });
    assert.ok(mine.size > 1000); const lost = [...mine].filter(k => !theirs.has(k)).length;
    assert.ok(lost <= [10, 4, 0][i], `${lost} of ${mine.size} points of the country’s aren’t the states’`);
    const users = new Map(); D.shapes.forEach(s => s.coast.concat(s.border).forEach(a => users.set(a, (users.get(a) || 0) + 1)));
    const extra = []; D.shapes.filter(s => !/AK|HI/.test(s.id)).forEach(s => s.coast.concat(s.border).forEach(a => { if (users.get(a) === 1) for (let p = D.arcs[a].points, j = 0; j < p.length; j += 2) if (!mine.has(key(p, j)) && !ends.has(key(p, j))) extra.push(key(p, j)); }));
    assert.ok(extra.length < 12, `${extra.length} others`);
  });
});

test('a state’s name stands in the middle of it, or as near as its shape allows, wholly on its land', () => {
  let sum = 0;
  STATES.forEach(c => {
    const s = inStates[1].shapes.find(s => s.id === c.id), size = r => { let a = 0, x = 0, y = 0; const ox = r[0], oy = r[1]; for (let i = 2; i < r.length; i += 2) { const p = r[i - 2] - ox, q = r[i - 1] - oy, u = r[i] - ox, v = r[i + 1] - oy, d = p * v - u * q; a += d; x += (p + u) * d; y += (q + v) * d; } return [Math.abs(a) / 2, ox + x / 3 / a, oy + y / 3 / a]; };
    const [area, x, y] = s.polygons.map(p => size(p.rings()[0])).sort((a, b) => b[0] - a[0])[0], [ax, ay, w, h] = c.anchors[0], off = Math.hypot(ax - x, ay - y) / Math.sqrt(area);
    assert.ok(off < 0.35, `${c.name} ${off.toFixed(2)}`); sum += off;
    for (const i of [-0.48, 0, 0.48]) for (const j of [-0.48, 0, 0.48]) assert.equal(G.pick(inStates[1], ax + i * w, ay + j * h), c.id, c.name);
  });
  assert.ok(sum / 50 < 0.1, `on average ${(sum / 50).toFixed(3)} of its size away`);
});

test('composed: every index is of the composed level', () => {
  inStates.forEach(L => L.shapes.filter(s => STATES.some(c => c.id === s.id)).forEach(s => {
    const own = new Set(s.polygons.flatMap(p => p.arcs.flat().map(a => (a < 0 ? ~a : a)))), listed = new Set(s.coast.concat(s.border));
    assert.deepEqual([...own].sort(), [...listed].sort(), s.id);
    s.polygons.forEach(p => { const b = p.box; p.arcs[0].forEach(a => { const c = L.arcs[a < 0 ? ~a : a].box; assert.ok(c[0] >= b[0] && c[1] >= b[1] && c[2] <= b[2] && c[3] <= b[3], s.id); }); });
  }));
});

test('the insets, in every layout: over open water at every level, apart, in view, and their states wholly inside and chosen there', () => {
  assert.deepEqual(us.layouts.map(l => l.from), [2.1, 1.25, 0]);
  us.layouts.forEach(l => {
    const levels = LEVELS.map((L, i) => G.compose(L, G.arrange(G.decode(data('us/' + ['world', 'region', 'detail'][i])), movesTo(l)), us.part, kept)), [p, q] = l.frames.map(f => f.box);
    assert.ok(p[2] < q[0] || q[2] < p[0] || p[3] < q[1] || q[3] < p[1], 'apart');
    l.frames.forEach(({ id, box: b }, n) => {
      assert.ok(b[0] >= l.home[0] && b[1] >= l.home[1] && b[2] <= l.home[2] && b[3] <= l.home[3]);
      LEVELS.forEach(L => { for (let i = 0; i <= 90; i++) for (let j = 0; j <= 60; j++) assert.equal(G.pick(L, b[0] + (b[2] - b[0]) * i / 90, b[1] + (b[3] - b[1]) * j / 60), null, id); });
      const m = [MADE[n].box, b], [x, y] = G.moved(m, ...us.countries.find(c => c.id === id).anchors[0]);
      levels.forEach(L => { L.shapes.find(s => s.id === id).polygons.forEach(p => assert.ok(p.box[0] > b[0] && p.box[1] > b[1] && p.box[2] < b[2] && p.box[3] < b[3], id)); assert.equal(G.pick(L, x, y), id); });
    });
    levels.forEach((L, i) => assert.equal(L.shapes.find(s => s.id === 'US-TX').polygons[0].box.join(), inStates[i].shapes.find(s => s.id === 'US-TX').polygons[0].box.join(), 'the others stay'));
  });
});

test('approach: scale and place change together, steadily, the same way there and back', () => {
  for (const s of [size, { w: 358, h: 470 }]) {
    const world = G.clamp({ x: G.CENTER, y: 0.4, k: 0 }, s), l = us.layouts.find(l => s.w >= s.h * l.from), home = G.fitBox(l.home, s, 12), there = G.approach(world, home, s), back = G.approach(home, world, s);
    let last = [Infinity, 0];
    for (let i = 0; i <= 20; i++) {
      const c = there.at(i / 20), d = back.at(1 - i / 20), off = Math.hypot(home.x - c.x, home.y - c.y) * c.k;
      assert.ok(off < last[0] && c.k > last[1]); last = [off, c.k];
      near(off, Math.hypot(home.x - world.x, home.y - world.y) * world.k * (1 - i / 20), 1e-6, 'as far to the middle as to the scale');
      near(c.x, d.x, 1e-9); near(c.y, d.y, 1e-9); near(c.k, d.k, 1e-6);
    }
    // From close up the way out never swings past; from the far side of the world it is a flight.
    const maine = { x: 0.31, y: 0.35, k: 90000 }, out = G.approach(maine, world, s); for (let i = 1; i <= 20; i++) assert.ok(out.at(i / 20).x >= out.at((i - 1) / 20).x - 1e-12);
    assert.ok(Math.min(...[0.3, 0.5, 0.7].map(t => G.approach({ x: 0.9, y: 0.6, k: 40000 }, home, s).at(t).k)) < home.k);
  }
});

test('neighbouring states never share a tint, nor a state and the country beside it', () => {
  const L = inStates[2], tint = new Map([...countries, ...us.countries].map(c => [c.id, c.tint])), users = new Map();
  G.decode(data('us/detail')).shapes.forEach(s => s.border.forEach(a => users.set(a, [...(users.get(a) || []), s.id])));
  let pairs = 0;
  users.forEach(ids => { if (ids.length === 2) { pairs++; assert.notEqual(tint.get(ids[0]), tint.get(ids[1]), ids.join()); } });
  assert.ok(pairs > 100 && L.border.length > pairs);
  ['WA', 'ID', 'MT', 'ND', 'MN', 'MI', 'NY', 'VT', 'NH', 'ME'].forEach(s => assert.notEqual(tint.get('US-' + s), tint.get('CA'), s));
  ['CA', 'AZ', 'NM', 'TX'].forEach(s => assert.notEqual(tint.get('US-' + s), tint.get('MX'), s));
});

test('bounds: the camera keeps to its part of the world, at any size and scale', () => {
  for (const s of [size, { w: 358, h: 470 }, { w: 700, h: 280 }]) {
    const l = us.layouts.find(l => s.w >= s.h * l.from), HOME = l.home, moves = movesTo(l), spot = c => { const [x, y] = c.anchors[0]; return moves.has(c.id) ? G.moved(moves.get(c.id), x, y) : [x, y]; }, home = G.fitBox(HOME, s, 12), b = { ...s, bounds: { box: HOME, k: home.k * 0.8 } }, mid = { x: (HOME[0] + HOME[2]) / 2, y: (HOME[1] + HOME[3]) / 2 };
    const kept = G.clamp(home, b); near(kept.x, home.x, 1e-9); near(kept.y, home.y, 1e-9); near(kept.k, home.k, 1e-6, 'the whole view is allowed');
    near(G.clamp({ x: 0.9, y: 0.9, k: 1 }, b).k, home.k * 0.8, 1e-6);
    for (const k of [home.k * 0.8, home.k, home.k * 3, 60000]) for (const [x, y] of [[-3, -3], [0.9, 0.9], [mid.x, 5], [0.02, 0.4]]) {
      const c = G.clamp({ x, y, k }, b), X = c.x - Math.round(c.x - mid.x);
      assert.ok(X > HOME[0] && X < HOME[2] && c.y > HOME[1] && c.y < HOME[3], 'its middle is always over the country');
    }
    // Any state can be brought well into the view.
    STATES.forEach(st => { const [x, y] = spot(st), c = G.clamp({ x, y, k: home.k * 4 }, b), p = G.toScreen(c, s, { x, y }); assert.ok(p.x > s.w * 0.15 && p.x < s.w * 0.85 && p.y > s.h * 0.15 && p.y < s.h * 0.85, st.name); });
  }
});

// ── The continents (scripts/games/meridian/regions.js) ──────────────────
const regions = need('regions'), REGIONS = Object.values(regions);
const placed = (r, id, l) => {          // where a country's name, and a press for it, stand in that layout
  const c = r.places[id] || countries.find(c => c.id === id), [x, y] = c.anchors[0], f = l.frames.find(f => x > f.of[0] && x < f.of[2] && y > f.of[1] && y < f.of[3]);
  return f ? G.moved([f.of, f.box], x, y) : [G.nearestX(x, (l.home[0] + l.home[2]) / 2), y];
};

test('the continents: every country of the roster in one, and only one', () => {
  assert.deepEqual(REGIONS.map(r => [r.name, r.ids.length]), [['europe', 45], ['asia', 49], ['africa', 54], ['northAmerica', 23], ['southAmerica', 12], ['oceania', 14]]);
  const all = REGIONS.flatMap(r => r.ids);
  assert.equal(new Set(all).size, all.length); assert.deepEqual([...all].sort(), [...roster.world].sort());
  for (const [id, name] of [['RU', 'europe'], ['XK', 'europe'], ['VA', 'europe'], ['TR', 'asia'], ['CY', 'asia'], ['GE', 'asia'], ['AM', 'asia'], ['AZ', 'asia'], ['KZ', 'asia'], ['TW', 'asia'], ['PS', 'asia'], ['ID', 'asia'], ['TL', 'asia'], ['EG', 'africa'], ['PA', 'northAmerica'], ['TT', 'northAmerica'], ['CO', 'southAmerica'], ['PG', 'oceania']]) assert.ok(regions[name].ids.includes(id), `${id} in ${name}`);
});

test('each continent’s whole view has every one of its countries, in every layout', () => {
  REGIONS.forEach(r => r.layouts.forEach((l, n) => {
    assert.equal(r.layouts[r.layouts.length - 1].from, 0, 'one for any shape of view');
    if (n) assert.ok(l.from < r.layouts[n - 1].from);
    r.ids.forEach(id => { const [x, y] = placed(r, id, l); assert.ok(x > l.home[0] && x < l.home[2] && y > l.home[1] && y < l.home[3], `${id} in ${r.name}`); });
    for (const s of [{ w: 1078, h: 634 }, { w: 1500, h: 850 }, { w: 1040, h: 420 }, { w: 356, h: 467 }, { w: 640, h: 700 }]) {
      const c = G.fitBox(l.home, { ...s, bounds: { box: l.home, k: 0 } }, 12);
      near(c.x, (l.home[0] + l.home[2]) / 2, 1e-9, 'in its middle'); near(c.y, (l.home[1] + l.home[3]) / 2, 1e-9);
      assert.ok(c.k * (l.home[2] - l.home[0]) <= s.w && c.k * (l.home[3] - l.home[1]) <= s.h, 'all of it');
    }
  }));
  Object.entries(regions.europe.places).concat(Object.entries(regions.oceania.places)).forEach(([id, p]) => assert.equal(G.pick(detail, ...p.anchors[0].slice(0, 2), { reach: 0.0004 }), id));
});

test('an inset shows its islands a second time, larger, and changes nothing else', () => {
  const r = regions.northAmerica;
  r.layouts.forEach(l => l.frames.forEach(f => {
    const { of, box: b } = f, inside = p => p[0] >= of[0] && p[1] >= of[1] && p[2] <= of[2] && p[3] <= of[3];
    assert.ok(b[0] > l.home[0] && b[1] > l.home[1] && b[2] < l.home[2] && b[3] < l.home[3], 'in view');
    near((b[2] - b[0]) / (b[3] - b[1]), (of[2] - of[0]) / (of[3] - of[1]), 1e-9, 'not stretched');
    LEVELS.forEach((L, n) => {
      const E = G.enlarge(L, n === 2 ? L : region, l.frames), mine = ['AG', 'BB', 'DM', 'GD', 'KN', 'LC', 'VC'];
      for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const id = G.pick(L, b[0] + (b[2] - b[0]) * i / 60, b[1] + (b[3] - b[1]) * j / 60); assert.ok(!id || !r.ids.includes(id), `over ${id}`); }
      mine.forEach(id => { const c = countries.find(c => c.id === id); assert.equal(G.pick(E, ...placed(r, id, l), { reach: 0.0003 }), id, `${id} in the frame`); assert.equal(G.pick(E, ...c.anchors[0].slice(0, 2), { reach: 0.0004 }), id, `${id} where it is`); });
      assert.deepEqual(r.ids.filter(id => inside(L.shapes.find(s => s.id === id).polygons[0].box)).sort(), mine);
      E.shapes.forEach((s, i) => { const was = L.shapes[i], own = new Set(s.polygons.flatMap(p => p.arcs.flat().map(a => (a < 0 ? ~a : a)))); assert.equal(s.id, was.id); if (r.ids.includes(s.id)) assert.ok(was.polygons.every((p, j) => s.polygons[j] === p), s.id); if (s !== was) assert.deepEqual([...own].sort(), [...new Set(s.coast.concat(s.border))].sort(), s.id); });
    });
  }));
});

test('from any continent to any other: one flight, never out to where the world would show twice', () => {
  for (const s of [{ w: 1078, h: 634 }, { w: 356, h: 467 }]) {
    const homes = REGIONS.map(r => { const l = r.layouts.find(l => s.w >= s.h * l.from); return G.fitBox(l.home, { ...s, bounds: { box: l.home, k: 0 } }, 12); });
    homes.forEach((a, i) => homes.forEach((b, j) => { if (i === j) return; const f = G.approach(a, b, s); for (let t = 0; t <= 20; t++) { const c = f.at(t / 20); assert.ok(Number.isFinite(c.x + c.y + c.k) && c.k > s.w * 0.99, `${REGIONS[i].name} to ${REGIONS[j].name}: ${(c.k / s.w).toFixed(2)}`); } near(G.nearestX(f.at(1).x, b.x), b.x, 1e-9); near(f.at(1).k, b.k, 1e-6); }));
  }
});

test('the clock: stops with the last answer, and while paused', () => {
  const r = Locate.createRound(['A', 'B'], { now: 1000, random: () => 0.999 });
  assert.equal(r.elapsed(3000), 2000);
  r.pause(3000); r.pause(4000); assert.equal(r.elapsed(9000), 2000);
  r.resume(9000); r.resume(9500); assert.equal(r.elapsed(10000), 3000);
  r.answer('A', 10000); r.advance(); r.answer('B', 11000);
  assert.equal(r.elapsed(99000), 4000); r.resume(99000); assert.equal(r.elapsed(100000), 4000);
  assert.deepEqual([0, 59999, 60000, 3729000].map(Locate.formatTime), ['0:00', '0:59', '1:00', '1:02:09']);
  assert.deepEqual([null, 0, 196 / 197, 0.29, 1].map(Locate.formatAccuracy), ['–', '0%', '99%', '29%', '100%']);
});

test('ending a round early: its answers stay, the rest are unanswered, and nothing more counts', () => {
  const round = () => Locate.createRound(['A', 'B', 'C', 'D'], { now: 0, random: () => 0.999 }), other = r => ['A', 'B', 'C', 'D'].find(i => i !== r.target && !r.results.has(i));
  const none = round(); none.end(2000);
  assert.deepEqual([none.phase, none.results.size, none.unanswered, none.accuracy, none.streak, none.elapsed(9000)], ['done', 0, 4, null, 0, 2000]);
  const r = round(); r.answer(r.target, 1000); r.advance(); r.answer(r.target, 2000); r.advance(); const kept = [...r.results], next = r.target;
  r.end(5000); r.resume(6000); r.advance();
  assert.deepEqual([r.phase, r.correct, r.incorrect, r.unanswered, r.accuracy, r.streak, r.longest, r.elapsed(9000)], ['done', 2, 0, 2, 1, 2, 2, 5000]);
  assert.deepEqual(r.answer(next, 7000), { ignored: 'phase' }); assert.deepEqual([...r.results], kept);
  // In the middle of a feedback, and while paused.
  const f = round(); f.answer(other(f), 1000); f.pause(1500); f.end(4000); f.advance();
  assert.deepEqual([f.phase, f.incorrect, f.unanswered, f.elapsed(9000)], ['done', 1, 3, 1500]);
  const all = round(); while (all.phase !== 'done') { all.answer(all.target, 1000); all.advance(); }
  assert.equal(all.unanswered, 0);
});

test('the spring: from where and how fast it is, to rest in its time, never past it', () => {
  for (const [x, v] of [[1, 0], [1, -0.004], [-40, 0.2], [300, 1], [5, -0.2]]) {
    const s = G.spring(x, v, 300), d = 1e-4;
    near(s.left(0), x, 1e-12); near((s.left(d) - s.left(0)) / d, v, Math.abs(v) * 1e-3 + 1e-6, 'goes on from its speed'); near(s.speed(0), v, 1e-12);
    assert.equal(s.left(s.ms), 0); assert.equal(s.left(1e6), 0); assert.ok(s.ms <= 300 && s.ms >= 100);
    for (let t = 0; t < 300; t += 5) { assert.ok(s.left(t) * x >= 0, 'never past it'); near((s.left(t + d) - s.left(t)) / d, s.speed(t), 1e-3 * (1 + Math.abs(s.speed(t)))); }
  }
  // Sent the other way it turns once; with nowhere to go, it goes a little way and comes back.
  const back = G.spring(0, 2, 260); let most = 0; for (let t = 0; t <= 260; t++) most = Math.max(most, back.left(t)); assert.ok(most > 40 && most < 60);
  // Nearly there and fast: past it by a few px rather than stopping dead.
  for (const v of [-0.923, -4]) { const s = G.spring(2, v, 260); let past = 0; for (let t = 0; t <= 260; t++) past = Math.min(past, s.left(t)); near((s.left(1e-4) - 2) / 1e-4, v, 0.01); assert.ok(-past < Math.abs(v) * 260 / 3 * 0.11, `${-past}px`); assert.equal(s.left(260), 0); }
});

test('flights keep to the edges without breaking loose from them, and are as long as they look', () => {
  for (const s of [size, { w: 356, h: 467 }]) {
    const home = G.clamp({ x: G.CENTER, y: 0.4, k: G.minScale(s) }, s);
    countries.forEach(c => {
      const to = G.fitBox(c.box, s, Math.min(s.w, s.h) * 0.18, 60000), raw = G.flight(home, to, s), path = G.rounded(raw, s), way = G.spring(1, 0, 700);
      [[0, home], [1, to]].forEach(([t, w]) => { const e = G.shift(path.at(t), w, s); assert.ok(Math.hypot(...e) < 1, c.id + ' begins and ends where it should'); });
      let was = path.at(0), v = [0, 0, 0];
      for (let t = 16; t <= 704; t += 16) { const n = path.at(1 - way.left(t)), u = G.shift(was, n, s).map(d => d / 16); assert.ok(Math.hypot(...u.map((d, i) => d - v[i])) < 2.2, `${c.id} at ${t}: no jolt`); assert.ok(Math.hypot(...G.shift(n, G.clamp(n, s), s).slice(0, 2)) < s.w * 0.1, c.id + ' near the edges'); was = n; v = u; }
    });
    // Between two places of a continent, not out beyond its smallest scale but by a hair.
    const b = { ...s, bounds: { box: [0.4, 0.3, 0.6, 0.5], k: 0.95 * s.w / 0.2 } }, k = s.w / 0.2 * 1.02, p = G.rounded(G.flight({ x: 0.45, y: 0.36, k }, { x: 0.55, y: 0.44, k }, b), b);
    assert.ok(G.flight({ x: 0.45, y: 0.36, k }, { x: 0.55, y: 0.44, k }, b).at(0.5).k < b.bounds.k * 0.99); for (let i = 0; i <= 50; i++) assert.ok(p.at(i / 50).k > b.bounds.k * 0.985);
    const far = (a, b) => G.span(G.flight(a, b, s), s), at = (x, y, k) => ({ x, y, k });
    near(far(at(0.5, 0.4, 9000), at(0.5, 0.4, 9000)), 0, 1e-9); near(far(at(0.5, 0.4, 9000), at(0.5 + s.w / 90000, 0.4, 9000)), 0.1, 0.01);
    assert.ok(far(at(0.5, 0.4, 9000), at(0.9, 0.4, 9000)) > far(at(0.5, 0.4, 9000), at(0.6, 0.4, 9000)));
  }
});
