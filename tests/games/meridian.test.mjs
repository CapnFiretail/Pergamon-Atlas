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
