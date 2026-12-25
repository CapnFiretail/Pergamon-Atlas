#!/usr/bin/env node
// Works out where Meridian's country names stand, from the shapes already in
// PergamonAtlas.V1/data/geography/, and writes them into its countries.json (`anchors`).
// build-geography.mjs and build-states.mjs run it last; by itself it needs no source files:
//
//   node tools/build-labels.mjs [us/]
//
// An anchor [x, y, w, h] is a box in the proportions of the country's own name, on one line
// or two, with a little air, as large as fits inside the country about that point: a name
// drawn within it can cross neither border nor coast. The first is the best place: roomy, and
// near the middle of the land, which is where the eye looks for a name. The next is the best
// for two lines; the rest are for when only part of a big country is in view.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const G = createRequire(import.meta.url)('../PergamonAtlas.V1/scripts/games/meridian/geo.js');
const FOLDER = new URL('../PergamonAtlas.V1/data/geography/', import.meta.url);

// The lettering's widths (Manrope 600, in hundredths of its size). The map measures for
// itself; here they only give a name its proportions.
const WIDTHS = { 20: ' ', 25: 'Iilí’', 30: '.j', 35: 'f', 40: '-rt', 45: '()', 50: 'FJk', 55: 'Lacsvxyzãç', 65: '&ABKPRSVZÅ', 70: 'DGHNU', 75: 'COQ', 80: 'w', 85: 'M', 90: 'm', 95: 'W' };
const widthOf = new Map(Object.entries(WIDTHS).flatMap(([w, s]) => [...s].map(ch => [ch, w / 100])));
const wide = t => [...t].reduce((s, ch) => s + (widthOf.get(ch) || 0.6) + 0.02, 0);
const AIR = [0.5, 0.25], LINE = 1.15;    // of the size: across and down
const boxFor = lines => [Math.max(...lines.map(wide)) + AIR[0], lines.length * LINE + AIR[1]];
function twoLines(text) {
  let best = null;
  for (let i = text.indexOf(' '); i > 0; i = text.indexOf(' ', i + 1)) { const lines = [text.slice(0, i), text.slice(i + 1)], w = Math.max(...lines.map(wide)); if (!best || w < best.w) best = { w, lines }; }
  return best && best.lines;
}

const ROOMY = 0.045;                     // a lettering size (of the world's width) past which more room is worth little
const PULL = 0.65;                       // how strongly a name is drawn to the middle
// States lie side by side and are read together, and their names need little of their room:
// they are drawn harder to the middle, once there is enough. The roomiest place stays the next
// best, for when the middle is too tight.
const WEIGHTS = { 'us/': { roomy: 0.003, pull: 3 } };
const GRID = 34, MOST = 12;

function areaAndMiddle(r) {
  let s = 0, x = 0, y = 0;
  const ox = r[0], oy = r[1];
  for (let i = 2; i < r.length; i += 2) { const ax = r[i - 2] - ox, ay = r[i - 1] - oy, bx = r[i] - ox, by = r[i + 1] - oy, c = ax * by - bx * ay; s += c; x += (ax + bx) * c; y += (ay + by) * c; }
  return s ? { area: Math.abs(s) / 2, x: ox + x / (3 * s), y: oy + y / (3 * s) } : { area: 0, x: ox, y: oy };
}
// The largest size at which a box W × H (times the size) about x, y touches no line.
function sizeAt(rings, x, y, W, H, cap = Infinity) {
  let m = cap / 2;
  for (const r of rings) for (let i = 2; i < r.length; i += 2) {
    const ax = (r[i - 2] - x) / W, ay = (r[i - 1] - y) / H, bx = (r[i] - x) / W, by = (r[i + 1] - y) / H;
    if ((ax > m && bx > m) || (ax < -m && bx < -m) || (ay > m && by > m) || (ay < -m && by < -m)) continue;
    const dx = bx - ax, dy = by - ay, at = t => { if (t >= 0 && t <= 1) m = Math.min(m, Math.max(Math.abs(ax + dx * t), Math.abs(ay + dy * t))); };
    at(0); at(1); at(-ax / dx); at(-ay / dy); at((ay - ax) / (dx - dy)); at(-(ax + ay) / (dx + dy));
  }
  return 2 * m;
}

// folder: '' for the world, or a part of it with files of its own ('us/').
export function buildLabels(folder = '') {
  const usual = { roomy: ROOMY, pull: PULL }, own = WEIGHTS[folder];
  const read = name => JSON.parse(readFileSync(new URL(folder + name + '.json', FOLDER), 'utf8'));
  const file = read('countries'), level = G.decode(read('region'));
  const shapes = new Map(level.shapes.filter(s => s.id).map(s => [s.id, s]));
  const r7 = n => Math.round(n * 1e7) / 1e7;
  file.countries.forEach(c => {
    if (!shapes.has(c.id)) return;        // land shown elsewhere: never named
    const polys = shapes.get(c.id).polygons.map(p => ({ box: p.box, rings: p.rings(), ...areaAndMiddle(p.rings()[0]) })).sort((a, b) => b.area - a.area);
    const text = c.label || c.name, two = twoLines(text), forms = [boxFor([text]), ...(two ? [boxFor(two)] : [])];
    const main = polys[0], out = [];
    polys.filter((p, i) => !i || (i < 4 && p.area > main.area * 0.3)).forEach((p, nth) => {
      const [x0, y0, x1, y1] = p.box, W = x1 - x0, H = y1 - y0, reach = Math.sqrt(p.area) || 1e-9;
      const water = level.lakes.filter(l => l.box[0] < x1 && l.box[2] > x0 && l.box[1] < y1 && l.box[3] > y0 && Math.max(l.box[2] - l.box[0], l.box[3] - l.box[1]) > reach * 0.12).flatMap(l => l.rings);
      const judge = (x, y, [w, h], { roomy, pull }) => {
        if (!G.contains(p.rings, x, y)) return null;
        const size = sizeAt(p.rings, x, y, w, h), dry = water.length ? sizeAt(water, x, y, w, h, size) : size, off = Math.hypot(x - p.x, y - p.y) / reach;
        const use = 0.4 * size + 0.6 * dry;
        return { x, y, w: size * w, h: size * h, score: use / (1 + use / roomy) / (1 + pull * off * off) };
      };
      const search = by => forms.map(f => {
        const all = [];
        for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) { const a = judge(x0 + W * (i + 0.5) / GRID, y0 + H * (j + 0.5) / GRID, f, by); if (a) all.push(a); }
        if (!all.length) return null;
        all.sort((a, b) => b.score - a.score);
        let best = all[0];
        for (let s = 0.5 / GRID; s > 0.0005; s /= 2) for (let again = true; again;) { again = false; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const a = judge(best.x + dx * s * W, best.y + dy * s * H, f, by); if (a && a.score > best.score * 1.0001) { best = a; again = true; } } }
        return { best, all };
      });
      const found = search(own || usual);
      if (!found[0]) { if (!nth) out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: W, h: H }); return; }
      found.forEach(f => f && out.push(f.best));
      if (own) search(usual).forEach(f => { if (f && out.every(b => Math.hypot(f.best.x - b.x, f.best.y - b.y) > reach * 0.05)) out.push(f.best); });
      if (Math.max(W, H) > 0.02) for (const a of found[0].all.sort((a, b) => b.w - a.w)) {
        if (out.length >= MOST || a.w < found[0].best.w * 0.3) break;
        if (out.every(b => Math.hypot(a.x - b.x, a.y - b.y) > Math.max(W, H) * 0.2)) out.push(a);
      }
    });
    c.anchors = out.map(a => [a.x, a.y, a.w, a.h].map(r7));
  });
  const s = JSON.stringify(file) + '\n';
  writeFileSync(new URL(folder + 'countries.json', FOLDER), s);
  console.log('countries.json', file.countries.reduce((n, c) => n + (c.anchors || []).length, 0), 'places for names', s.length, 'bytes');
}
if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) buildLabels(process.argv[2]);
