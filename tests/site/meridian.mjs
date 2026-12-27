// Meridian in a browser: the map by itself (input, choosing, labels), Country Quest,
// layout and themes.
// Needs the local development server and an installed Playwright (lib.mjs).
//
//   node tests/site/meridian.mjs [part …]     desktop, fly, named, touch, play, side, round, taps, look, states, quest,
//                                             continents, continents-touch, continents-round, modes, end, motion, switch, start (all by default)
//
// Touch is Chromium's emulation of real touch events: not a physical device.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { chromium, SITE } from './lib.mjs';

const G = createRequire(import.meta.url)('../../PergamonAtlas.V1/scripts/games/meridian/geo.js');
const detail = G.decode(JSON.parse(readFileSync(new URL('../../PergamonAtlas.V1/data/geography/detail.json', import.meta.url), 'utf8')));

let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const parts = process.argv.slice(2), wants = p => !parts.length || parts.includes(p);
const browser = await chromium.launch();

// `game`: the page as it comes; otherwise the map by itself, without the start card.
async function open({ game = false, size = [1440, 900], motion = 'no-preference', touch = false, look, dpr = 1, block } = {}) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: motion, hasTouch: touch, isMobile: touch, deviceScaleFactor: dpr });
  await c.route(/supabase\.co|googlesyndication|fonts\.g/, r => r.abort());
  if (block) await c.route(block, r => r.abort());
  if (look) await c.addInitScript(l => { localStorage.setItem('pa-appearance', JSON.stringify(l)); localStorage.setItem('sb-aaaaaaaaaaaaaaaaaaaa-auth-token', '{}'); }, look);
  const p = await c.newPage();
  p.errs = []; p.outside = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(SITE) && !/supabase\.co|fonts\.g/.test(r.url())) p.outside.push(r.url()); });
  await p.goto(SITE + '/games/meridian/');
  if (!block) {
    await p.waitForFunction(() => document.querySelector('[data-notice]').hidden);
    await p.evaluate(() => { window.m = PergamonMeridian.map; window.picks = []; m.on('select', e => picks.push(e.country && e.country.id)); });
    if (!game) await p.evaluate(() => { document.querySelector('[data-card]').hidden = true; m.setChoosable(null); m.setLabels(true); });
    p.rect = await p.locator('.mr-canvas').boundingBox();
  }
  return p;
}
// Game Modes, with the continents unfolded.
const modes = async (p, how = 'click') => { await p.locator('[data-action="modes"]')[how](); if (await p.evaluate(() => document.querySelector('#mr-continents').inert)) await p.locator('[data-action="continents"]')[how](); };
const still = p => p.waitForFunction(() => !m.stats().moving);
const point = async (p, lon, lat) => { const s = await p.evaluate(([a, b]) => m.screen(a, b), [lon, lat]); return [Math.round(p.rect.x + s.x), Math.round(p.rect.y + s.y)]; };
const view = p => p.evaluate(() => m.view());
const picks = p => p.evaluate(() => picks.splice(0));
// Alaska, New Zealand, Greenland, Cape Horn and Chukotka, inside the canvas.
const wholeWorld = p => p.evaluate(() => { const c = document.querySelector('.mr-canvas'); return [[-168, 66], [178, -38], [-35, 83.4], [-67, -55.9], [-170.5, 66]].every(([a, b]) => { const s = m.screen(a, b); return s.x >= -1 && s.y >= -1 && s.x <= c.clientWidth + 1 && s.y <= c.clientHeight + 1; }); });
const go = async (p, id) => { await p.evaluate(i => m.flyTo(i), id); await still(p); };
const close = (a, b, e) => Math.abs(a - b) <= e;

if (wants('desktop')) {
  const p = await open();
  const start = await view(p);
  ok(start.atMin && await wholeWorld(p), 'starts at the whole world, all of it in view');
  await p.waitForTimeout(700);
  const f0 = await p.evaluate(() => m.stats().frames); await p.waitForTimeout(600);
  ok(await p.evaluate(() => m.stats().frames) === f0, 'nothing is drawn while the map is still');

  // Choosing.
  await p.mouse.click(...await point(p, -50, -10));
  ok((await picks(p)).join() === 'BR', 'a click chooses Brazil');
  await p.mouse.click(...await point(p, -30, 5));
  ok((await picks(p))[0] === null, 'and the sea, nothing');
  await p.mouse.move(...await point(p, 80, 22)); await still(p);
  ok(await p.evaluate(() => m.stats().hovered) === 'IN', 'hover: India');
  await p.mouse.move(p.rect.x + 40, p.rect.y - 40); await still(p);
  ok(await p.evaluate(() => m.stats().hovered) === null, 'and none once the mouse leaves');

  // Wheel.
  const at = await point(p, 12, 42), under = () => p.evaluate(() => m.screen(12, 42));
  // The very place under the (whole-pixel) pointer.
  const held = () => p.evaluate(([x, y]) => { const v = m.view(), r = document.querySelector('.mr-canvas').getBoundingClientRect(); return { x: v.x + (x - r.x - r.width / 2) / v.k, y: v.y + (y - r.y - r.height / 2) / v.k, k: v.k }; }, at), h0 = await held();
  await p.mouse.move(...at);
  for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, -120); await p.waitForTimeout(20); }
  await still(p);
  const h1 = await held(), slip = Math.hypot(h1.x - h0.x, h1.y - h0.y) * h1.k;
  ok(h1.k > start.k * 3 && slip < 0.6, `the wheel zooms about the pointer (×${(h1.k / start.k).toFixed(1)}, slipped ${slip.toFixed(2)}px)`);
  ok(!(await picks(p)).length, 'and chooses nothing');

  // Dragging.
  const a = await point(p, 12, 42), d0 = await under();
  await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0] + 60, a[1] + 30, { steps: 6 }); await p.mouse.move(a[0] + 120, a[1] + 50, { steps: 6 }); await p.waitForTimeout(120);
  const d1 = await under();
  ok(close(d1.x - d0.x, 120, 4.5) && close(d1.y - d0.y, 50, 4.5), 'the map follows the drag');
  await p.mouse.up(); await still(p);
  const d2 = await under();
  ok(close(d2.x, d1.x, 1), 'held still before letting go: no glide');
  ok(!(await picks(p)).length, 'a drag chooses nothing');
  await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0] + 2, a[1] + 1); await p.mouse.up();
  ok((await picks(p)).length === 1, 'a click with a 2px tremor still chooses');
  await p.mouse.move(700, 500); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(700 + i * 14, 500); await p.waitForTimeout(8); } await p.mouse.up();
  const g0 = await under(); await still(p); const g1 = await under();
  ok(g1.x - g0.x > 5 && g1.x - g0.x < 230, `a flick glides a little (${Math.round(g1.x - g0.x)}px)`);
  await picks(p);

  // Edges.
  for (let i = 0; i < 6; i++) { await p.mouse.move(600, 300); await p.mouse.down(); await p.mouse.move(600, 860, { steps: 4 }); await p.mouse.up(); }
  await still(p);
  const top = await p.evaluate(() => m.screen(0, 84).y);
  ok(close(top, 0, 1), 'the map stops at its northern edge');
  await p.evaluate(() => m.resetView()); await still(p);
  const home = await view(p);
  ok(close(home.x, start.x, 1e-6) && close(home.y, start.y, 1e-6) && close(home.k, start.k, 1e-3), 'reset returns to the first view');
  await p.mouse.move(700, 500); for (let i = 0; i < 4; i++) await p.mouse.wheel(0, 300); await still(p);
  ok((await view(p)).atMin && await p.getAttribute('[data-action="out"]', 'aria-disabled') === 'true', 'and can’t be zoomed out past the world');
  await p.click('[data-action="in"]'); await still(p);
  ok(close((await view(p)).k / start.k, 2, 0.02), 'the button zooms in');

  // Small places, by their dot from afar and by their land close up.
  await p.evaluate(() => m.resetView()); await still(p); await picks(p);
  for (const [id, lon, lat, by] of [['MT', 14.4, 35.9, 4], ['MU', 57.57, -20.28, 6], ['NR', 166.93, -0.53, 6]]) {
    if (!await p.evaluate(i => m.stats().dots.some(d => d.id === i), id)) { ok(false, id + ' has a dot'); continue; }
    const [x, y] = await point(p, lon, lat); await p.mouse.click(x + by, y); ok((await picks(p))[0] === id, `${id}: its dot, clicked ${by}px off`);
  }
  for (const [id, lon, lat] of [['VA', 12.4534, 41.9029], ['SM', 12.46, 43.94], ['MC', 7.42, 43.735], ['LS', 28.2, -29.5], ['LI', 9.55, 47.15], ['SG', 103.82, 1.36], ['TV', 179.2, -8.5], ['KN', -62.75, 17.33], ['FJ', 178, -17.8]]) {
    await go(p, id); await p.mouse.click(...await point(p, lon, lat)); ok((await picks(p))[0] === id, `${id}: chosen close up`);
  }
  // No dot for what a game doesn't ask for; its land is there, and chosen, as before.
  await p.evaluate(() => m.resetView()); await still(p);
  const marks = () => p.evaluate(() => m.stats().dots.map(d => d.id)), few = await marks(), world = await p.evaluate(() => PergamonMeridian.roster.world), other = i => !world.includes(i);
  await p.evaluate(() => m.setMarked(null)); await still(p); const all = await marks(); await p.evaluate(() => m.setMarked(PergamonMeridian.roster.world)); await still(p);
  ok(few.length > 20 && !few.some(other) && all.some(other) && few.length >= all.filter(i => !other(i)).length, `dots only for the countries of the game: ${few.length}, of ${all.length}`);
  for (const [id, lon, lat] of [['BM', -64.75, 32.3], ['SH', -5.7, -15.96]]) { await p.mouse.click(...await point(p, lon, lat)); ok((await picks(p))[0] === id && !(await marks()).includes(id), `${id}: without a dot, still chosen by its land`); }
  await go(p, 'VA'); await p.waitForFunction(() => m.stats().level === 'detail'); await p.mouse.click(...await point(p, 12.56, 41.9)); ok((await picks(p))[0] === 'IT', 'Rome beside the Vatican is Italy');

  // Labels.
  await p.evaluate(() => m.reset()); await still(p);
  const overlap = () => p.evaluate(() => { const l = m.stats().labels; return l.some((a, i) => l.some((b, j) => j > i && Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h)); });
  const count = () => p.evaluate(() => m.stats().labels.length);
  // Another country's dot under a name could be neither seen nor told apart.
  const hides = () => p.evaluate(() => { const s = m.stats(); return s.labels.flatMap(l => s.dots.filter(d => d.id !== l.id && Math.abs(d.x - l.x) < l.w / 2 + 2 && Math.abs(d.y - l.y) < l.h / 2 + 1).map(d => `${l.id} over ${d.id}`)); });
  const hidden = await hides();
  let clash = await overlap(); const n0 = await count(); let most = 0;
  for (const id of ['DE', 'CU', 'ID', 'FJ', 'CD', 'AE']) { await go(p, id); clash = clash || await overlap(); hidden.push(...await hides()); await p.evaluate(() => m.zoomBy(0.35)); await still(p); hidden.push(...await hides()); clash = clash || await overlap(); most = Math.max(most, await count()); }
  // Every name on land stands on its own country, and a sea's on water.
  const astray = [];
  for (const [id, by] of [['DM', 0.12], ['TZ', 0.35], ['DE', 0.3], ['VN', 0.3], ['LB', 0.2], ['GT', 0.4], ['NP', 0.3], ['TG', 0.4]]) {
    await go(p, id); await p.evaluate(f => m.zoomBy(f), by); await still(p);
    const [v, l, c] = await p.evaluate(() => [m.view(), m.stats().labels, [document.querySelector('.mr-canvas').clientWidth, document.querySelector('.mr-canvas').clientHeight]]);
    l.filter(n => !n.beside).forEach(n => { const on = G.pick(detail, v.x + (n.x - c[0] / 2) / v.k, v.y + (n.y - c[1] / 2) / v.k, { reach: 3 / v.k }); if (on !== (n.id[0] === '~' ? null : n.id)) astray.push(`${n.id} on ${on} (${id})`); });
    hidden.push(...await hides()); clash = clash || await overlap();
  }
  // Leader lines: from the country itself, through no name and across no other line; and few.
  const lines = [], wrong = [], sizes = new Set();
  for (const [id, by] of [['CZ', 0.18], ['XK', 0.22], ['DO', 0.16], ['MY', 0.4], ['QA', 0.12]]) {
    await go(p, id); await p.evaluate(f => m.zoomBy(f), by); await still(p);
    const [v, s, c] = await p.evaluate(() => [m.view(), m.stats(), [document.querySelector('.mr-canvas').clientWidth, document.querySelector('.mr-canvas').clientHeight]]), led = s.labels.filter(l => l.line);
    lines.push(led.length); s.labels.filter(l => l.id[0] !== '~').forEach(l => sizes.add(l.size));
    led.forEach(l => {
      const [x, y] = l.line, dot = s.dots.find(d => d.id === l.id);
      if (dot ? Math.hypot(dot.x - x, dot.y - y) > 6 : G.pick(detail, v.x + (x - c[0] / 2) / v.k, v.y + (y - c[1] / 2) / v.k, { reach: 3 / v.k }) !== l.id) wrong.push(`${l.id} starts elsewhere`);
      s.dots.forEach(q => { if (q.id !== l.id && G.cuts(l.line, q.x, q.y, 6, 6)) wrong.push(`${l.id} through the dot of ${q.id}`); });
      s.labels.forEach(q => { if (q !== l && (G.cuts(l.line, q.x, q.y, q.w, q.h) || (q.line && G.cross(l.line, q.line)))) wrong.push(`${l.id} meets ${q.id}`); });
    });
  }
  ok(!wrong.length && lines[0] > 0 && lines.every(n => n <= 24), `leader lines start at their countries and cross nothing: ${lines.join(', ')} in 5 regions ${wrong.join('; ')}`);
  // Off its land no name stands without one, in either style; the United Kingdom's too, in Modern.
  const loose = []; let led = 0;
  for (const style of ['modern', 'classic']) { await p.evaluate(s => m.setLettering(s), style); for (const [id, by] of [[null, 1], ['CZ', 0.13], ['DO', 0.16], ['WS', 0.05], ['DK', 0.15], ['QA', 0.1]]) {
    await p.evaluate(() => m.resetView()); await still(p); if (id) { await go(p, id); await p.evaluate(f => m.zoomBy(f), by); await still(p); }
    (await p.evaluate(() => m.stats().labels.filter(l => l.id[0] !== '~' && l.beside))).forEach(l => { led++; if (!l.line) loose.push(`${l.id} (${style}, ${id})`); });
    if (style === 'modern' && id === 'CZ' && !await p.evaluate(() => m.stats().labels.some(l => l.id === 'GB'))) loose.push('no GB');
  } }
  ok(led > 40 && !loose.length, `every name off its land has a line: ${led} in 12 views ` + loose.slice(0, 6).join(', '));
  // Nor one asked for by itself, as under the mouse on an answered country.
  await p.evaluate(() => { m.resetView(); m.setLabels('seas'); }); await go(p, 'DO'); await p.evaluate(() => m.zoomBy(0.16)); await still(p); const asked = [];
  for (const id of ['HT', 'JM', 'LC', 'BB', 'KN', 'SV', 'PA', 'BZ']) { await p.evaluate(i => { m.setState(i, 'correct', { flat: true }); m.setLabel(i, true); }, id); await still(p); const l = await p.evaluate(i => m.stats().labels.find(x => x.id === i) || null, id); if (!l || (l.beside && !l.line)) asked.push(id); await p.evaluate(i => { m.setState(i, null); m.setLabel(i, null); }, id); }
  ok(!asked.length, 'nor one under the mouse, always named ' + asked.join(' ')); await p.evaluate(() => m.setLabels(true));
  await p.evaluate(() => { m.setState('RU', 'correct'); m.setLabel('RU', true); m.setState('LI', 'incorrect'); m.setLabel('LI', true); }); await go(p, 'LI'); await p.evaluate(() => m.zoomBy(0.02)); await still(p);
  const big = await p.evaluate(() => m.stats().labels.filter(l => ['RU', 'LI'].includes(l.id)).map(l => l.size)); await p.evaluate(() => { m.clearStates(); m.setLabel('RU', null); m.setLabel('LI', null); });
  ok(sizes.size === 1 && big.length === 2 && big[0] === big[1] && big[0] > [...sizes][0], `every country’s name the same size (${[...sizes]}), new answers larger (${big})`);
  ok(!astray.length, 'names stand on their own land or sea, in 8 regions ' + astray.slice(0, 6).join(', '));
  ok(!clash, 'no two labels touch, in 21 views');
  // Answers are told by colour alone: the land where a symbol would be is one flat colour,
  // and a small country's marker is a disc of the same.
  await p.mouse.move(p.rect.x + 40, p.rect.y - 40); await go(p, 'BR'); await p.evaluate(() => { m.setLabels(false); m.setState('BR', 'correct', { flat: true }); m.setState('AR', 'incorrect', { flat: true }); m.setState('MT', 'incorrect', { flat: true }); m.setState('SM', 'correct', { flat: true }); }); await still(p); await p.waitForTimeout(200); await still(p);
  const shades = (x, y, r) => p.evaluate(([x, y, r]) => { const d = document.querySelector('.mr-canvas').getContext('2d').getImageData(Math.round(x - r), Math.round(y - r), 2 * r, 2 * r).data, set = new Map(); for (let i = 0; i < d.length; i += 4) { const k = [d[i], d[i + 1], d[i + 2]].join(); set.set(k, (set.get(k) || 0) + 1); } return [...set].sort((a, b) => b[1] - a[1]).map(q => q[0]); }, [x, y, r]);
  const mid = async (lon, lat) => { const q = await p.evaluate(([a, b]) => m.screen(a, b), [lon, lat]); return shades(q.x, q.y, 16); };
  const br = await mid(-52, -10), ar = await mid(-65.5, -35);
  ok(br.length === 1 && ar.length === 1 && br[0] === '61,187,120' && ar[0] === '232,88,74', `green and red without a symbol (${br.length}, ${ar.length} colours; ${br[0]}; ${ar[0]})`);
  await p.evaluate(() => { m.setState('BR', 'correct'); m.setState('AR', 'incorrect'); }); await still(p);
  ok((await mid(-52, -10)).length === 1 && (await mid(-65.5, -35)).length === 1, 'nor one while they are raised');
  await go(p, 'IT'); await p.evaluate(() => m.zoomBy(0.12)); await still(p);
  const discs = await p.evaluate(() => m.stats().dots.filter(d => ['MT', 'SM'].includes(d.id)));
  const tone = {}; for (const d of discs) tone[d.id] = (await shades(d.x, d.y, 1))[0];
  ok(tone.MT === '232,88,74' && (!tone.SM || tone.SM === '61,187,120'), 'small countries\' markers take the colour ' + JSON.stringify(tone));
  await p.evaluate(() => { m.setLabels(true); });
  await p.evaluate(() => m.clearStates());
  ok(!hidden.length, 'and none covers another country’s dot ' + hidden.slice(0, 4).join(', '));
  ok(n0 >= 15 && most > n0, `more names as there is room (${n0} at first, up to ${most})`);
  await go(p, 'AE');
  await p.evaluate(() => m.setLabels(false)); await p.waitForTimeout(60);
  const part = await p.evaluate(() => m.stats().moving); await still(p);
  ok(part && await count() === 0, 'labels fade out, all of them');
  await p.evaluate(() => m.setLabel('AE', true)); await still(p);
  ok(await p.evaluate(() => m.stats().labels.map(l => l.id).join()) === 'AE', 'one label by itself');
  await p.evaluate(() => { m.setLabel('AE', null); m.setLabels(true); m.setLabel('SA', false); }); await still(p);
  ok(await p.evaluate(() => { const l = m.stats().labels.map(x => x.id); return l.length > 3 && !l.includes('SA'); }), 'and all but one');

  // A name moves without a jump, and the countries come before the territories.
  await p.evaluate(() => { m.setLabels(true); m.reset(); }); await still(p); await go(p, 'CZ'); await p.evaluate(() => m.zoomBy(0.18)); await still(p);
  const seen = await p.evaluate(() => m.stats().labels.map(x => x.id));
  ok(['NL', 'BE', 'DK', 'PT'].every(i => seen.includes(i)) , 'Europe: the small and the narrow countries are named ' + seen.join(' '));
  await p.evaluate(() => m.zoomBy(0.6)); await still(p);
  ok(await p.evaluate(() => m.stats().labels.every(l => l.id[0] === '~' || PergamonMeridian.roster.world.includes(l.id))), 'and further out no territory');
  await go(p, 'GG'); ok(await p.evaluate(() => m.stats().labels.some(l => l.id === 'GG')), 'and those, close up');

  // Answered on a far part of the country: named there. Hawaii, then the Galápagos.
  for (const [id, lon, lat] of [['US', -155.5, 19.6], ['EC', -91.1, -0.75]]) {
  await p.evaluate(() => m.reset()); await still(p);
  for (let i = 0; i < 24; i++) { { const [x, y] = await point(p, lon, lat); await p.mouse.move(Math.max(x, Math.ceil(p.rect.x) + 3), y); await p.mouse.wheel(0, -240); } await p.waitForTimeout(30); } await still(p);
  // By the edge of the world it may have slipped out at the left: dragged back.
  for (let i = 0; i < 4 && (await point(p, lon, lat))[0] < p.rect.x + 40; i++) { await p.mouse.move(p.rect.x + 60, 700); await p.mouse.down(); await p.mouse.move(p.rect.x + 460, 700, { steps: 8 }); await p.waitForTimeout(120); await p.mouse.up(); await still(p); }
  { const [x, y] = await point(p, lon, lat); await picks(p); await p.mouse.click(x, y); ok((await picks(p))[0] === id, `${id}: chosen on a far island`); }
  await p.evaluate(i => { m.setState(i, 'correct'); m.setLabel(i, true); }, id); await still(p);
  ok(await p.evaluate(i => m.stats().labels.some(l => l.id === i), id), 'and named, the mainland far out of view');
  await p.evaluate(i => { m.setLabel(i, null); m.clearStates(); }, id);
  }
  await p.evaluate(() => m.setLabels(true));

  // Keyboard, resizing.
  await p.evaluate(() => m.reset()); await still(p); await picks(p);
  await p.evaluate(() => m.zoomBy(3)); await still(p); await p.focus('.mr-canvas'); const k0 = await view(p);
  await p.keyboard.press('ArrowRight'); await still(p); ok((await view(p)).x > k0.x, 'arrow keys move the map');
  await p.keyboard.press('+'); await still(p); ok((await view(p)).k > k0.k * 1.4, '+ zooms in');
  await go(p, 'MN'); await p.focus('.mr-canvas'); await p.keyboard.press('Enter'); ok((await picks(p))[0] === 'MN', 'Enter chooses the country in the middle');
  const r0 = await view(p); await p.setViewportSize({ width: 1100, height: 700 }); await p.waitForTimeout(150); const r1 = await view(p);
  ok(close(r0.x, r1.x, 1e-6) && close(r0.y, r1.y, 1e-6) && r1.k === r0.k, 'resizing keeps the place and the scale');
  await p.evaluate(() => m.resetView()); await still(p); await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(150);
  ok((await view(p)).atMin, 'and the whole world stays the whole world');
  ok(!p.errs.length && !p.outside.length, 'no errors, and nothing asked of other sites ' + p.errs.concat(p.outside).slice(0, 2).join(' '));
  await p.context().close();

  const q = await open({ motion: 'reduce' });
  await q.evaluate(() => m.flyTo('JP')); ok(await q.evaluate(() => m.view().zoom) > 3, 'reduced motion: straight there');
  await q.mouse.move(600, 500); await q.mouse.down(); await q.mouse.move(700, 500, { steps: 4 }); await q.mouse.up(); const s0 = await view(q); await q.waitForTimeout(150);
  ok((await view(q)).x === s0.x, 'and no glide'); await q.context().close();

  const e = await open({ block: /geography\/world\.json/ });
  await e.waitForSelector('[data-action="retry"]:not([hidden])'); ok(/couldn’t be loaded/.test(await e.textContent('[data-notice-text]')), 'a failed load says so');
  await e.context().unroute(/geography\/world\.json/); await e.click('[data-action="retry"]');
  await e.waitForFunction(() => document.querySelector('[data-notice]').hidden); ok(await e.locator('.mr-canvas').count() === 1, 'and trying again works'); await e.context().close();

  // Data that arrives but lacks a country of the round.
  const f = await open({ block: /geography\/world\.json/ }); await f.waitForSelector('[data-action="retry"]:not([hidden])'); await f.context().unroute(/geography\/world\.json/);
  await f.route(/geography\/countries\.json/, async r => { const d = await (await r.fetch()).json(); d.countries = d.countries.filter(x => x.id !== 'FR'); await r.fulfill({ json: d }); });
  await f.click('[data-action="retry"]'); await f.waitForFunction(() => !document.querySelector('[data-action="retry"]').hidden);
  ok(await f.isVisible('[data-action="retry"]') && !await f.isVisible('[data-face="start"]'), 'incomplete data: the same notice, its button in reach');
  await f.unroute(/geography\/countries\.json/); await f.click('[data-action="retry"]'); await f.waitForFunction(() => document.querySelector('[data-notice]').hidden); ok(await f.isVisible('[data-face="start"]'), 'and trying again works there too'); await f.context().close();

  // The names' fonts late, then only one of the two: no name shows early, and the game goes on without them.
  const l = await open({ block: /geography\/world\.json/ }); await l.waitForSelector('[data-action="retry"]:not([hidden])'); await l.context().unroute(/geography\/world\.json/);
  let late = 700; await l.route(/map-fonts/, async r => { await new Promise(f => setTimeout(f, late)); if (late || !/italic/.test(r.request().url())) await r.continue(); else await r.abort(); });
  await l.reload({ waitUntil: 'commit' });
  const early = await l.evaluate(async () => { const seen = new Set(); while (!window.PergamonMeridian?.map || !document.querySelector('[data-notice]')?.hidden) { window.PergamonMeridian?.map?.stats().labels.forEach(n => seen.add(n.id)); await new Promise(requestAnimationFrame); } for (let i = 0; i < 20; i++) { PergamonMeridian.map.stats().labels.forEach(n => seen.add(n.id)); await new Promise(requestAnimationFrame); } return [...seen].filter(i => i[0] !== '~'); });
  ok(!early.length && await l.evaluate(() => [...document.fonts].some(f => /alegreya/.test(f.family))), 'late fonts: no country named while they come ' + early.slice(0, 5));
  late = 0; await l.evaluate(() => PergamonMeridian.map.setLettering('modern'));
  ok(await l.evaluate(async () => { const m = PergamonMeridian.map; m.setState('LU', 'correct'); m.setLabel('LU', true); await new Promise(r => setTimeout(r, 400)); return m.stats().labels.some(n => n.id === 'LU') && ![...document.fonts].some(f => /source-serif/.test(f.family)); }), 'half a font: neither half is used, and an answer is named all the same'); await l.context().close();
}

// A name just asked for is always there, on every screen, with the whole world in view.
if (wants('fly')) {
  const p = await open();
  // Asked for while the map flies: as if it had arrived. The same at any moment of the flight.
  const there = async (first, wait, then) => { await go(p, 'NZ'); await p.evaluate(first); await p.waitForTimeout(wait); await then(); await still(p); return view(p); };
  const wheel = async () => { await p.mouse.move(760, 420); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -120); await p.waitForTimeout(25); } };
  const same = (a, b) => close(a.k / b.k, 1, 0.002) && Math.hypot(a.x - b.x, a.y - b.y) * b.k < 60;       // px: the edge stops a slow zoom a little sooner or later
  for (const [name, then] of [['the wheel', wheel], ['+', () => p.click('[data-action="in"]')], ['an arrow key', async () => { await p.focus('.mr-canvas'); await p.keyboard.press('+'); await p.keyboard.press('ArrowRight'); }], ['the globe again', () => p.click('[data-action="home"]')], ['a click', () => p.mouse.click(700, 500)]]) {
    const home = () => m.resetView(), want = await there(home, 2000, then), off = [];
    for (const wait of [0, 60, 200, 450, 800]) { const got = await there(home, wait, then); if (!same(got, want)) off.push(`${wait}ms: ×${got.zoom.toFixed(1)}, not ×${want.zoom.toFixed(1)}, ${Math.round(Math.hypot(got.x - want.x, got.y - want.y) * want.k)}px off`); }
    ok(!off.length, `${name} on the way back to the world: as after it ` + off.join('; '));
  }
  { await go(p, 'NZ'); await p.evaluate(() => m.resetView()); await p.waitForTimeout(150); await p.mouse.move(700, 500); await p.mouse.down(); await p.mouse.move(760, 520, { steps: 5 }); await p.waitForTimeout(100); const a = await view(p); await p.waitForTimeout(400); const b = await view(p); await p.mouse.up(); await still(p);
    ok(a.x === b.x && a.k === b.k && !(await view(p)).atMin, 'a drag takes the map over'); }
  { await go(p, 'NZ'); await p.evaluate(() => m.resetView()); await p.waitForTimeout(150); await p.mouse.move(700, 500); await p.mouse.down(); await p.evaluate(() => m.flyTo('BR')); await still(p); const a = await view(p); await p.mouse.up(); await still(p); const b = await view(p);
    ok(a.x === b.x && a.k === b.k, 'and a flight that another has replaced doesn’t go on'); }
  await go(p, 'NZ'); await p.evaluate(() => { picks.length = 0; m.resetView(); }); await p.waitForTimeout(150); await p.mouse.click(700, 500); await still(p);
  ok(!(await p.evaluate(() => picks)).length && !p.errs.length, 'and a click on the way chooses nothing ' + p.errs.slice(0, 1)); await p.context().close();
}

if (wants('named')) for (const [name, size, touch] of [['desktop', [1440, 900], false], ['phone', [390, 844], true], ['small phone', [320, 568], true]]) for (const style of ['classic', 'modern']) {
  const p = await open({ size, touch, motion: 'reduce' }); await p.evaluate(s => m.setLettering(s), style);
  const lost = await p.evaluate(async () => {
    const wait = () => new Promise(r => { const f = () => (m.stats().moving ? requestAnimationFrame(f) : r()); requestAnimationFrame(() => requestAnimationFrame(f)); }), ids = PergamonMeridian.roster.world, lost = [];
    m.setLabels('seas');
    for (const late of [false, true]) {
      ids.forEach(i => { m.setState(i, late ? 'correct' : null, { flat: true }); m.setLabel(i, late ? 'room' : null); }); await wait();
      for (const i of ids) if (m.inView(i)) { m.setState(i, 'correct'); m.setLabel(i, true); await wait(); if (!m.stats().labels.some(l => l.id === i)) lost.push(i); m.setState(i, late ? 'correct' : null, { flat: true }); m.setLabel(i, late ? 'room' : null); }
    }
    return lost;
  });
  ok(!lost.length, `${name}, ${style}: every answer is named as it is given, first and last in a round ${lost.join(' ')}`);
  await p.context().close();
}

if (wants('touch')) {
  const p = await open({ size: [390, 844], touch: true, dpr: 2 });
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const { x, y, width, height } = p.rect, cx = x + width / 2, cy = y + height / 2;
  await send('touchStart', [cx, cy]); await send('touchEnd');
  ok((await picks(p)).length === 1, 'a tap chooses');
  ok(await wholeWorld(p), 'the whole world is in view on a phone');
  await p.evaluate(() => m.zoomBy(3)); await still(p);
  const v0 = await view(p), y0 = await p.evaluate(() => scrollY);
  await send('touchStart', [cx, cy]); for (let i = 1; i <= 10; i++) await send('touchMove', [cx - i * 9, cy - i * 5]); await p.waitForTimeout(100); await send('touchEnd'); await still(p);
  ok((await view(p)).x > v0.x && !(await picks(p)).length, 'one finger pans, and chooses nothing');
  ok(await p.evaluate(() => scrollY) === y0, 'and the page doesn’t scroll under it');
  // A pinch about a point.
  const mid = [cx + 30, cy - 40], w0 = await p.evaluate(([a, b]) => { const s = m.view(); return { x: s.x, y: s.y, k: s.k, a, b }; }, [mid[0] - cx, mid[1] - cy]);
  const place = v => ({ x: v.x + (mid[0] - cx) / v.k, y: v.y + (mid[1] - cy) / v.k });
  await send('touchStart', [mid[0] - 30, mid[1]], [mid[0] + 30, mid[1]]);
  for (let i = 1; i <= 10; i++) await send('touchMove', [mid[0] - 30 - i * 6, mid[1]], [mid[0] + 30 + i * 6, mid[1]]);
  await p.waitForTimeout(80);
  const w1 = await view(p), A = place(w0), B = place(w1);
  ok(close(w1.k / w0.k, 3, 0.05), `two fingers three times as far apart: ×${(w1.k / w0.k).toFixed(2)}`);
  ok(Math.hypot(A.x - B.x, A.y - B.y) * w1.k < 1.5, 'about the place between them');
  await send('touchEnd', [mid[0] - 90, mid[1]]); await send('touchMove', [mid[0] - 60, mid[1]]); await send('touchEnd'); await still(p);
  ok(!(await picks(p)).length, 'lifting one finger, then the other, chooses nothing');
  await send('touchStart', [mid[0] - 30, mid[1]], [mid[0] + 30, mid[1]]); await send('touchEnd'); await still(p);
  ok(!(await picks(p)).length, 'nor does a two-finger tap');
  await go(p, 'MT'); await p.evaluate(() => m.zoomBy(0.02)); await still(p);
  const dot = await p.evaluate(() => m.stats().dots.find(d => d.id === 'MT'));
  await send('touchStart', [x + dot.x + 9, y + dot.y + 9]); await send('touchEnd');
  ok((await picks(p))[0] === 'MT', 'Malta’s dot, touched 13px off');
  ok(!p.errs.length, 'no errors ' + p.errs[0]); await p.context().close();
}

// ── Country Quest ────────────────────────────────────────────────────────
const anchors = new Map(JSON.parse(readFileSync(new URL('../../PergamonAtlas.V1/data/geography/countries.json', import.meta.url), 'utf8')).countries.map(c => [c.id, G.unproject(c.anchors[0][0], c.anchors[0][1])]));
const begin = async p => { await p.locator('[data-face="start"] [data-action="start"]').click(); await still(p); };
const game = p => p.evaluate(() => { const r = PergamonMeridian.game.round; return { target: r.target, phase: r.phase, number: r.number, done: r.results.size, correct: r.correct, incorrect: r.incorrect }; });
const asking = p => p.waitForFunction(() => PergamonMeridian.game.round.phase === 'asking');
const text = (p, s) => p.locator(s).textContent();
const spot = (p, id) => { const a = anchors.get(id); return point(p, a.lon, a.lat); };
// In view, and brought by the mouse to the very middle: a country's middle isn't always on it.
const under = async (p, id) => { await go(p, id); for (let i = 0; i < 3; i++) { const [x, y] = await spot(p, id), cx = p.rect.x + p.rect.width / 2, cy = p.rect.y + p.rect.height / 2; if (Math.hypot(x - cx, y - cy) < 1.5) return; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + cx) / 2, (y + cy) / 2); await p.mouse.move(cx, cy); await p.waitForTimeout(150); await p.mouse.up(); await still(p); } };
const press = async (p, id) => { await go(p, id); await p.mouse.click(...await spot(p, id)); };
// A big country that isn't the target and hasn't been asked: a wrong answer.
const other = p => p.evaluate(() => { const r = PergamonMeridian.game.round; return ['BR', 'AU', 'CN', 'DZ', 'US', 'KZ', 'AR', 'SA', 'CD', 'IN', 'MN'].find(i => i !== r.target && !r.results.has(i)); });

if (wants('play')) {
  const p = await open({ game: true });
  ok(await p.isVisible('[data-face="start"]') && await p.evaluate(() => PergamonMeridian.game.round === null && m.stats().labels.every(l => l.id[0] === '~')), 'before Start: the card, and no country named');
  await begin(p);
  let g = await game(p);
  ok(g.phase === 'asking' && g.done === 0 && await text(p, '[data-target]') === await p.evaluate(i => m.country(i).name, g.target) && await text(p, '[data-stat="question"]') === 'Question 1 of 197', 'Start: a target, question 1 of 197');
  ok(!await p.isVisible('[data-card]'), 'and the card is gone');

  // Not answers.
  await p.mouse.move(...await point(p, 80, 22)); await still(p);
  ok(await p.evaluate(() => m.stats().hovered === 'IN' && m.stats().labels.every(l => l.id[0] === '~')) && !(await p.evaluate(() => document.querySelector('.mr-workspace').textContent)).includes(g.target === 'IN' ? '\0' : 'India'), 'hovering highlights and names nothing');
  await p.mouse.move(...await point(p, -40, 74)); await still(p);
  ok(await p.evaluate(() => m.stats().hovered) === null, 'Greenland isn’t highlighted');
  await p.mouse.click(...await point(p, -40, 74));
  ok((await game(p)).done === 0 && /isn’t in this game/.test(await text(p, '[data-note]')), 'nor an answer, and says so');
  for (const id of ['PR', 'EH', 'HK', 'x-somaliland', 'GI']) await press(p, id);
  ok((await game(p)).done === 0, 'nor are Puerto Rico, Western Sahara, Hong Kong, Somaliland, Gibraltar');
  await p.evaluate(() => m.resetView()); await still(p);
  await p.mouse.click(...await point(p, -30, 5)); ok((await game(p)).done === 0, 'nor the sea');
  const from = await point(p, 100, 60);
  await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move(from[0] - 60, from[1] + 20, { steps: 5 }); await p.mouse.up(); await still(p);
  await p.mouse.wheel(0, -500); await still(p);
  ok((await game(p)).done === 0, 'nor a drag or the wheel');
  await p.evaluate(() => m.resetView()); await still(p);

  // Right.
  await press(p, g.target);
  let q = await game(p);
  ok(q.phase === 'feedback' && q.correct === 1 && await p.evaluate(i => m.state(i), g.target) === 'correct' && await text(p, '[data-prompt]') === 'Correct', 'the target: correct at once');
  await p.waitForTimeout(400);
  ok(await p.evaluate(i => m.stats().labels.some(l => l.id === i), g.target), 'and named');
  await p.mouse.click(...await point(p, 80, 22)); ok((await game(p)).done === 1, 'a press during feedback is nothing');
  await asking(p); const first = g.target; g = await game(p);
  ok(g.number === 2 && g.target !== first && await p.evaluate(i => m.state(i), first) === 'correct', 'the next by itself; the first stays green');

  // Wrong, with the target out of view.
  const wrong = await other(p); await go(p, wrong); await p.evaluate(() => m.zoomBy(3)); await still(p);
  const out = !await p.evaluate(i => m.inView(i), g.target);
  await p.mouse.click(...await spot(p, wrong));
  await p.waitForTimeout(200);
  ok(await p.evaluate(([w, t]) => m.state(w) === 'incorrect' && m.state(t) === null && !m.stats().labels.some(l => l.id === w), [wrong, g.target]), 'wrong: the one chosen flashes red, unnamed');
  await p.waitForFunction(t => m.state(t) === 'incorrect', g.target); await still(p);
  ok(await p.evaluate(([w, t]) => m.state(w) === null && m.inView(t) && m.stats().labels.some(l => l.id === t), [wrong, g.target]), `then the target turns red, named, in view${out ? ' (it was not)' : ''}`);
  await asking(p); const second = g.target; g = await game(p);
  ok(g.correct === 1 && g.incorrect === 1 && await text(p, '[data-stat="accuracy"]') === '50%' && await text(p, '[data-stat="question"]') === 'Question 3 of 197' && await text(p, '[data-stat="complete"]') === '1%' && await text(p, '[data-stat="streak"]') === '0' && await text(p, '[data-stat="longest"]') === '1', 'the counts: 1, 1, 50%, question 3, 1% complete, streak 0, longest 1');
  await press(p, first); ok((await game(p)).done === 2 && await p.evaluate(i => m.state(i), first) === 'correct' && /^Already answered/.test(await text(p, '[data-note]')), 'an answered country can’t be answered with, and keeps its colour');

  // Painted into the map, in every theme; still drawn at rest: nothing.
  await p.mouse.move(p.rect.x + 40, p.rect.y - 40); await still(p); await p.waitForTimeout(900);
  const f = await p.evaluate(() => m.stats().frames); await p.waitForTimeout(500);
  ok(await p.evaluate(() => m.stats().raised.length) === 0 && await p.evaluate(() => m.stats().frames) === f, 'answers become part of the map, which rests');
  await p.evaluate(() => { document.documentElement.dataset.mode = 'light'; }); await still(p);
  ok(await p.evaluate(([a, b]) => m.state(a) === 'correct' && m.state(b) === 'incorrect', [first, second]), 'and outlast a change of theme');
  await p.click('[data-action="settings"]'); await p.locator('label:has(input[value="political"])').click(); await still(p); await p.click('[data-action="settings"]'); ok((await game(p)).done === 2, 'or of appearance');

  // The keyboard; a key held down.
  g = await game(p); await under(p, g.target); await p.focus('.mr-canvas'); await p.keyboard.down('Enter');
  ok((await game(p)).correct === 2, 'Enter answers'); await asking(p); for (let i = 0; i < 5; i++) await p.keyboard.down('Enter'); ok((await game(p)).done === 3, 'held down, once only'); await p.keyboard.up('Enter');

  // Restart: asked first; in the middle of the feedback.
  await p.click('[data-action="restart"]'); ok(await p.isVisible('[data-dialog="restart"]') && (await game(p)).done === 3, 'Restart asks first');
  await p.click('[data-dialog="restart"] [data-action="close"]'); ok(!await p.isVisible('[data-dialog="restart"]') && (await game(p)).done === 3, 'Keep playing keeps it');
  const w2 = await other(p); await press(p, w2);
  await p.click('[data-action="restart"]'); await p.click('[data-dialog="restart"] [data-action="start"]');
  await p.waitForTimeout(2800);
  g = await game(p);
  ok(g.done === 0 && g.number === 1 && g.phase === 'asking' && await p.evaluate(() => m.countries().every(c => m.state(c.id || c) === null)), 'restarted in the middle of the feedback: a clean map, and nothing left over');
  ok(await text(p, '[data-stat="question"]') === 'Question 1 of 197' && await text(p, '[data-stat="accuracy"]') === '–' && /^0:0[2-4]$/.test(await text(p, '[data-stat="time"]')), 'counts and clock too');
  ok(await text(p, '[data-stat="streak"]') === '0' && await text(p, '[data-stat="longest"]') === '0', 'and both streaks');
  ok(!p.errs.length && !p.outside.length, 'no errors, and nothing asked of other sites ' + p.errs.slice(0, 1)); await p.context().close();
}

if (wants('side')) {
  const p = await open({ game: true }); await begin(p);
  const shown = async () => [await text(p, '[data-stat="streak"]'), await text(p, '[data-stat="longest"]')].join();
  const lit = () => p.evaluate(() => { const e = document.querySelector('[data-longest]'); return e.getAnimations().length > 0; });
  const right = async () => { const g = await game(p); await press(p, g.target); return g; }, wrong = async () => { await press(p, await other(p)); };
  // Streaks, and the bar.
  await p.evaluate(() => Object.assign(PergamonMeridian.game.pace, { right: 250, flash: 80, wrong: 250, moved: 0 }));
  await right(); ok(await shown() === '1,1' && await lit(), 'a right answer: streak 1, longest 1, in gold');
  await asking(p); await right(); await asking(p); ok(await shown() === '2,2', 'another: 2, 2');
  await p.waitForTimeout(1200); await wrong(); ok(await shown() === '0,2' && !await lit(), 'a wrong one: 0, the longest stays, no gold'); await asking(p);
  await right(); ok(await shown() === '1,2' && !await lit(), 'then 1, 2: no gold for less than the longest'); await asking(p);
  await right(); await asking(p); await right(); ok(await shown() === '3,3' && await lit(), 'and gold again at 3'); await asking(p); await p.waitForTimeout(350);
  const bar = await p.evaluate(() => { const b = document.querySelector('.mr-bar'), w = n => b.querySelector(`[data-part="${n}"]`).getBoundingClientRect().width / b.clientWidth * 197; return [w('correct'), w('incorrect'), w('left'), b.getAttribute('aria-valuetext')]; });
  ok(close(bar[0], 5, 0.2) && close(bar[1], 1, 0.2) && close(bar[2], 191, 0.3), 'the bar: 5 green, 1 red, 191 to go; ' + bar[3]);
  // Settings, folded into the card.
  const state = () => p.evaluate(() => { const r = PergamonMeridian.game.round; return JSON.stringify([r.target, r.number, [...r.results], r.streak, r.longest]); }), was = await state();
  const tops = () => p.evaluate(() => ['.mr-target', '.mr-streaks', '.mr-stage'].map(s => document.querySelector(s).getBoundingClientRect().top)), t0 = await tops(), settle = () => p.waitForTimeout(280);
  ok(!await p.isVisible('.mr-look input') || await p.evaluate(() => document.querySelector('#mr-settings').inert), 'folded away to begin with');
  ok(await p.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(); return Math.abs(b('.mr-target').top - b('.mr-gear').bottom - (b('.mr-bar').top - b('.mr-target').bottom)) < 1; }), 'and leaves no gap');
  await p.click('[data-action="settings"]'); await p.waitForTimeout(70); const t1 = await tops(); await settle(); const t2 = await tops();
  ok(t1[0] > t0[0] && t1[0] < t2[0] && t2[0] - t0[0] > 36 && close(t2[1] - t0[1], t2[0] - t0[0], 0.6) && t2[2] === t0[2], `the gear unfolds it, moving, and what follows goes down ${Math.round(t2[0] - t0[0])}px; the map stays`);
  ok(await p.evaluate(() => { const s = document.querySelector('.mr-look').getBoundingClientRect(), h = document.querySelector('.mr-scope').getBoundingClientRect(), g = document.querySelector('.mr-target').getBoundingClientRect(), c = document.querySelector('.mr-hud').getBoundingClientRect(); return s.top >= h.bottom && s.bottom <= g.top && s.left >= c.left && s.right <= c.right && document.querySelector('.mr-look input:checked').value === 'tonal' && [...document.querySelectorAll('.mr-look label')].every(l => l.scrollWidth <= l.clientWidth); }), 'under the top bar, inside the card, at Shaded');
  ok(await p.evaluate(() => [...document.querySelectorAll('.mr-look label')].map(l => l.querySelector('input').value + ':' + l.textContent.trim()).join()) === 'neutral:Classic,tonal:Shaded,political:Colorful,classic:Classic,modern:Modern', 'the map Classic, Shaded or Colorful; its labels Classic or Modern');
  // Label Style: at once, in the middle of a round, and kept. From the whole map, where there are names to compare.
  await p.evaluate(() => m.resetView()); await still(p);
  const size = () => p.evaluate(() => JSON.stringify([m.view(), document.querySelector('[data-game]').dataset.treatment, document.querySelectorAll('.mr-canvas').length])), before = await size(), names = () => p.evaluate(() => m.stats().labels.map(l => l.id + (l.h > 20 ? '/2:' : ':') + l.w.toFixed(1)).join()), n1 = await names();
  ok(await p.evaluate(() => document.querySelector('input[name="mr-labels"]:checked').value) === 'classic' && !await p.evaluate(() => localStorage.getItem('pergamon-meridian-labels')), 'labels are Classic to begin with');
  await p.locator('label:has(input[value="modern"])').click(); await p.waitForFunction(() => [...document.fonts].some(f => /source-serif/.test(f.family))); await p.waitForTimeout(400); const n2 = await names();
  ok(n1 !== n2 && await size() === before && await state() === was, 'Modern: the names change; the round, the view and the map stay');
  const again = await p.context().newPage(); await again.goto(p.url()); await again.waitForFunction(() => document.querySelector('[data-notice]').hidden);
  ok(await again.evaluate(() => document.querySelector('input[name="mr-labels"]:checked').value === 'modern' && [...document.fonts].some(f => /source-serif/.test(f.family)) && ![...document.fonts].some(f => /alegreya/.test(f.family))), 'and is remembered, fetching only its own font');
  await again.evaluate(() => localStorage.setItem('pergamon-meridian-labels', 'nonsense')); await again.reload(); await again.waitForFunction(() => document.querySelector('[data-notice]').hidden); ok(await again.evaluate(() => document.querySelector('input[name="mr-labels"]:checked').value) === 'classic', 'anything else kept there is Classic'); await again.close();
  await p.locator('label:has(input[value="classic"])').click(); await p.waitForTimeout(400); const n3 = await names(), w1 = new Map(n1.split(',').map(x => x.match(/^(.*?)([\d.]+)$/).slice(1))); ok(n3.split(',').every(x => { const [, id, w] = x.match(/^(.*?)([\d.]+)$/); return !w1.has(id) || w1.get(id) === w; }), `and Classic again, as wide as before (${n1} | ${n3})`);
  await p.locator('label:has(input[value="tonal"])').click(); await p.keyboard.press('ArrowRight'); ok(await p.evaluate(() => document.querySelector('[data-game]').dataset.treatment) === 'political', 'chosen by keyboard'); await p.locator('label:has(input[value="tonal"])').click();
  await p.click('.mr-scope'); await settle(); ok((await tops()).join() === t0.join() && await p.evaluate(() => document.querySelector('[data-action="settings"]').getAttribute('aria-expanded')) === 'false', 'the top bar folds it again, all back in place');
  await p.click('.mr-scope'); await settle(); ok((await tops()).join() === t2.join(), 'and unfolds it');
  await p.focus('.mr-look input:checked'); await p.keyboard.press('Escape'); await settle(); ok((await tops()).join() === t0.join() && await p.evaluate(() => document.activeElement.dataset.action) === 'settings', 'so does Escape');
  ok(await state() === was, 'the round is as it was');
  // Modes.
  for (const [how, close] of [['Close', () => p.click('[data-dialog="modes"] [data-action="close"]')], ['choosing the mode', () => p.click('[data-mode="countries"]')], ['Escape', () => p.keyboard.press('Escape')], ['a press beside it', () => p.mouse.click(300, 700)]]) {
    await p.click('[data-action="modes"]'); const on = await p.isVisible('[data-dialog="modes"]') && await p.locator('[data-dialog="modes"] [data-mode]').count() === 8; await close(); await p.waitForTimeout(80);
    ok(on && !await p.isVisible('[data-dialog="modes"]') && await state() === was, `Game Modes: all eight; ${how} puts it away, and the round is as it was`);
  }
  await right(); ok((await game(p)).done === 7, 'and goes on'); await p.context().close();
  const q = await open({ game: true, motion: 'reduce' }); await begin(q); await press(q, (await game(q)).target);
  ok(await q.evaluate(() => getComputedStyle(document.querySelector('[data-longest] svg')).animationName) === 'none' && !q.errs.length, 'reduced motion: the trophy stays still'); await q.context().close();
}

if (wants('taps')) {
  // After a wrong answer the target must be seen, whatever was in view and wherever it is.
  for (const size of [[1440, 900], [390, 844], [320, 640]]) {
    const p = await open({ game: true, size, motion: 'reduce' });
    const lost = await p.evaluate(async () => { const out = []; for (const [from, by] of [['BR', 1], ['US', 0.4], ['NZ', 1], ['JP', 1], ['FJ', 1], ['RU', 1], ['LU', 1], [null, 1]]) for (const t of PergamonMeridian.roster.world) { if (t === from) continue; if (from) { m.flyTo(from); m.zoomBy(by); } else m.resetView(); if (!m.inView(t)) m.flyTo([t, from || 'BR'], { out: true }); if (!m.inView(t)) out.push(`${t} from ${from}`); } return out; });
    ok(!lost.length, `${size.join('×')}: every target can be shown after a wrong answer, from 8 views ` + lost.length + ' lost ' + lost.slice(0, 6).join(', '));
    await p.context().close();
  }
}

if (wants('round')) {
  // All 197 with real clicks, a third of them wrong; the feedback hurried.
  const p = await open({ game: true, motion: 'reduce' });
  await p.evaluate(() => Object.assign(PergamonMeridian.game.pace, { flash: 30, right: 30, wrong: 60, moved: 0 }));
  await begin(p);
  const want = new Map(), slips = [];
  for (let i = 0; i < 197; i++) {
    const g = await game(p); if (want.has(g.target)) slips.push('again ' + g.target);
    const miss = i % 3 === 2 && await other(p);
    want.set(g.target, miss ? 'incorrect' : 'correct');
    await press(p, miss || g.target);
    const n = await game(p); if (n.done !== i + 1 || (n.correct === g.correct) !== !!miss) slips.push(`${g.target}${miss ? ' by ' + miss : ''}`);
    await p.waitForFunction(k => { const r = PergamonMeridian.game.round; return r.phase === 'done' || (r.phase === 'asking' && r.number > k); }, g.number);
  }
  const g = await game(p), right = [...want.values()].filter(v => v === 'correct').length;
  ok(!slips.length && want.size === 197, `all 197 asked for once and answered by a click, microstates too ${slips.slice(0, 8).join(', ')}`);
  let run = 0, best = 0; for (const v of want.values()) { run = v === 'correct' ? run + 1 : 0; best = Math.max(best, run); }
  ok(await text(p, '[data-stat="streak"]') === String(run) && await text(p, '[data-stat="longest"]') === String(best) && await text(p, '[data-result="longest"]') === String(best), `the results have the best streak, and both are beside the map (${run}, ${best})`);
  ok(g.phase === 'done' && g.correct === right, `round complete: ${right} right`);
  ok(await p.evaluate(w => w.every(([id, s]) => m.state(id) === s), [...want]) && await p.evaluate(() => ['GL', 'EH', 'PR'].every(i => m.state(i) === null)), 'every result still on the map, and none on the territories');
  const shown = {}; for (const k of ['summary', 'correct', 'incorrect', 'accuracy', 'time']) shown[k] = await text(p, `[data-result="${k}"]`);
  ok(/^\s*Quest complete\s+Country Quest\s+\d+ of 197 countries found/.test(await text(p, '[data-face="results"]')), 'the results name the mode');
  ok(await p.isVisible('[data-face="results"]') && shown.correct === String(right) && shown.incorrect === String(197 - right) && shown.accuracy === Math.floor(right / 197 * 100) + '%', 'the results: ' + JSON.stringify(shown));
  await p.waitForTimeout(1200); ok(await text(p, '[data-stat="time"]') === shown.time, 'the clock has stopped');
  await p.click('[data-action="look"]'); await p.mouse.click(...await point(p, 80, 22)); ok(!await p.isVisible('[data-card]') && (await game(p)).done === 197, 'View map: to look at, not to answer');
  await p.click('[data-action="restart"]'); await still(p);
  ok((await game(p)).done === 0 && await p.evaluate(() => m.countries().every(c => m.state(c.id || c) === null)), 'Restart begins another at once');
  ok(!p.errs.length, 'no errors ' + p.errs.slice(0, 1)); await p.context().close();
}

if (wants('taps')) {
  const p = await open({ game: true, size: [390, 844], touch: true, dpr: 2 });
  await p.locator('[data-face="start"] [data-action="start"]').tap(); await still(p);
  const cdp = await p.context().newCDPSession(p);
  const send = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const seen = () => p.evaluate(() => { const h = document.querySelector('.mr-hud').getBoundingClientRect(), s = document.querySelector('.mr-stage').getBoundingClientRect(); return h.top >= document.querySelector('header')?.getBoundingClientRect().bottom - 1 && h.bottom <= s.top + 1 && s.bottom <= innerHeight; });
  ok(await seen(), 'phone: target, counts and the whole map on one screen');
  const { x, y, width, height } = p.rect, cx = x + width / 2, cy = y + height / 2;
  await send('touchStart', [cx - 30, cy], [cx + 30, cy]); for (let i = 1; i <= 8; i++) await send('touchMove', [cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]); await send('touchEnd'); await still(p);
  await send('touchStart', [cx, cy]); for (let i = 1; i <= 8; i++) await send('touchMove', [cx - i * 9, cy - i * 4]); await send('touchEnd'); await still(p);
  await send('touchStart', [cx - 20, cy], [cx + 20, cy]); await send('touchEnd'); await still(p);
  ok((await view(p)).zoom > 1.5 && (await game(p)).done === 0, 'pinching, dragging and a two-finger tap answer nothing');
  const g = await game(p); await go(p, g.target);
  const [a, b] = await spot(p, g.target);
  await send('touchStart', [a, b]); await send('touchEnd'); await send('touchStart', [a, b]); await send('touchEnd');
  ok((await game(p)).done === 1 && (await game(p)).correct === 1, 'a double tap answers once');
  await asking(p); ok((await game(p)).done === 1 && await seen(), 'and the next is asked, all still on one screen');
  // A finger down before the next country is named, and lifted after.
  const h = await game(p); await go(p, h.target); await send('touchStart', ...[await spot(p, h.target)]); await send('touchEnd');
  const w = await other(p); await p.waitForTimeout(500); await send('touchStart', [cx, cy]); await asking(p); await send('touchEnd');
  ok((await game(p)).done === 2, 'a press begun before the next was named isn’t its answer ' + w);
  // Unfolded settings push the map down: a tap still finds what is under it.
  await asking(p); await p.locator('[data-action="settings"]').tap(); await p.waitForTimeout(300); p.rect = await p.locator('.mr-canvas').boundingBox();
  const u = await game(p); await go(p, u.target); await send('touchStart', ...[await spot(p, u.target)]); await send('touchEnd');
  ok((await game(p)).correct === u.correct + 1, 'with the settings unfolded, taps land where they should'); await p.locator('[data-action="settings"]').tap(); await p.waitForTimeout(300);
  await p.evaluate(() => scrollTo(0, 400)); await p.waitForTimeout(100);
  ok(await p.evaluate(() => { const r = document.querySelector('.mr-hud').getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight / 2; }), 'scrolled, the target and counts stay on the screen');
  ok(!p.errs.length, 'no errors ' + p.errs.slice(0, 1)); await p.context().close();
}

if (wants('look')) {
  for (const [w, h, unfolded] of [[1920, 1080], [1440, 900], [1024, 768], [768, 1024], [390, 844], [320, 640], [1440, 900, true], [1024, 768, true]]) {
    const p = await open({ size: [w, h], motion: 'reduce' }); if (unfolded) await p.click('[data-action="settings"]');
    const r = await p.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(), s = b('.mr-stage'), q = b('.mr-panel'), c = document.querySelector('.mr-canvas'); const u = b('.mr-hud'); const n = document.querySelector('.mr-panel'); [['time', '1:02:09'], ['complete', '100%'], ['correct', '100'], ['accuracy', '100%'], ['streak', '197'], ['longest', '197']].forEach(([k, v]) => { document.querySelector(`[data-stat="${k}"]`).textContent = v; }); return { whole: [...n.children, ...document.querySelectorAll('.mr-hud > *')].every(e => { const q = e.getBoundingClientRect(); return !q.width || q.bottom <= (innerWidth >= 1024 ? innerHeight : 1e9); }), far: n.getBoundingClientRect().bottom + scrollY, stats: [...document.querySelectorAll('.mr-hud .mr-stat, .mr-streak')].every(e => e.scrollWidth <= e.clientWidth + 1), hud: u.top >= 0 && u.bottom <= innerHeight && (u.bottom <= s.top + 1 || u.left >= s.right), over: document.documentElement.scrollWidth > innerWidth, share: s.width / (s.width + q.width), beside: q.left >= s.right, height: s.height, bottom: s.bottom, crisp: c.width === Math.round(c.clientWidth * devicePixelRatio), spill: [...document.querySelectorAll('.mr-panel *, .mr-hud *')].some(n => n.getBoundingClientRect().right > q.right + 1) }; });
    ok(!r.over && !r.spill && r.whole && r.stats && r.far <= h + 90 && r.crisp && r.bottom <= h && r.hud && (w >= 1024 ? r.beside && r.share > 0.76 && r.share < 0.87 : !r.beside && r.height > h * 0.42), `${w}×${h}: ${r.beside ? `beside, map ${Math.round(r.share * 100)}%` : `below, map ${Math.round(r.height)}px tall`}, in view, nothing spills${unfolded ? ', settings unfolded' : ''}`);
    await p.context().close();
  }
  // Every treatment, palette and mode: states told apart from every land and each other
  // (OKLab distance × 100), names readable on every fill, neighbours' lands apart from the sea.
  // The results, whole, with the largest figures.
  for (const [w, h] of [[1024, 768], [390, 844], [320, 640]]) {
    const p = await open({ size: [w, h], game: true, motion: 'reduce' });
    const r = await p.evaluate(() => { document.querySelector('[data-face="start"]').hidden = true; const f = document.querySelector('[data-face="results"]'); f.hidden = false; f.dataset.outcome = 'ended'; f.querySelector('[data-unanswered]').hidden = false; f.querySelector('[data-result="title"]').textContent = 'Quest ended early'; f.querySelector('[data-word="name"]').textContent = 'North America Quest'; f.querySelector('[data-result="summary"]').textContent = '196 of 197 countries answered'; Object.entries({ time: '1:02:09', accuracy: '100%', longest: '196', correct: '100', incorrect: '100', unanswered: '100' }).forEach(([k, v]) => { f.querySelector(`[data-result="${k}"]`).textContent = v; }); const a = f.getBoundingClientRect(), s = document.querySelector('.mr-stage').getBoundingClientRect(); return { fits: a.top >= s.top && a.bottom <= s.bottom && [...f.querySelectorAll('dd, dt, p, h2')].every(e => { const b = e.getBoundingClientRect(); return !b.width || b.left >= a.left && b.right <= a.right && e.scrollWidth <= e.clientWidth + 1; }), left: Math.round(s.bottom - a.bottom) }; });
    ok(r.fits, `${w}×${h}: the results fit over the map (${r.left}px spare)`); await p.context().close();
  }
  // Every name on one line on phones, and none cut off anywhere.
  for (const [w, h] of [[1440, 900], [1024, 768], [390, 844], [320, 640]]) {
    const p = await open({ size: [w, h], motion: 'reduce' });
    const cut = await p.evaluate(() => { const e = document.querySelector('[data-target]'), top = () => document.querySelector('.mr-stage').getBoundingClientRect().top + document.querySelector('.mr-bar').getBoundingClientRect().top, t = top(); return PergamonMeridian.roster.world.map(id => m.country(id).name).filter(n => { PergamonMeridian.game.headline('Find Country', n); return e.scrollWidth > e.clientWidth + 1 || top() !== t; }); });
    ok(!cut.length, `${w}×${h}: all 197 names fit, and nothing moves for them ` + cut.slice(0, 5).join(', '));
    await p.context().close();
  }
  const p = await open({ motion: 'reduce' });
  ok(await p.evaluate(() => document.querySelector('[data-game="meridian"]').dataset.treatment === 'tonal' && document.querySelector('input[name="mr-treatment"]:checked').value === 'tonal'), 'Shaded to begin with');
  const lands = {};
  for (const treatment of ['neutral', 'tonal', 'political']) {
    const before = await p.evaluate(() => m.stats().frames);
    await p.evaluate(() => { document.querySelector('#mr-settings').inert = false; }); await p.locator(`label:has(input[value="${treatment}"])`).click(); await p.waitForTimeout(80); await still(p);
    ok(treatment === 'neutral' || await p.evaluate(n => m.stats().frames > n, before), `${treatment}: drawn when chosen`);
    const worst = { label: 99, sea: 99, states: 99, pairs: 99 }; let where = '';
    for (const palette of ['obsidian', 'sapphire', 'emerald', 'copper']) for (const mode of ['dark', 'light']) {
      const r = await p.evaluate(([a, b]) => {
        const root = document.documentElement; root.dataset.palette = a; root.dataset.mode = b;
        const el = document.createElement('span'); document.querySelector('.mr-map').append(el);
        const g = document.createElement('canvas').getContext('2d'); g.canvas.width = g.canvas.height = 1;
        const c = n => { el.style.color = `var(--mr-${n})`; g.fillStyle = getComputedStyle(el).color; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); };
        const lum = ([x, y, z]) => 0.2126 * x + 0.7152 * y + 0.0722 * z, ratio = (x, y) => { const [i, j] = [lum(c(x)), lum(c(y))].sort((m, n) => n - m); return (i + 0.05) / (j + 0.05); };
        const lab = n => { const [r, q, b] = c(n), l = Math.cbrt(0.4122 * r + 0.5363 * q + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * q + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * q + 0.63 * b); return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]; };
        const far = (x, y) => 100 * Math.hypot(...lab(x).map((v, i) => v - lab(y)[i])), S = ['selected', 'correct', 'incorrect'], L = [0, 1, 2, 3, 4].map(i => 'land-' + i);
        const out = { label: Math.min(...L.concat(S).map(l => Math.max(ratio('label', l), ratio('ink', l)))), sea: Math.min(...L.map(l => far('ocean', l))), states: Math.min(...S.flatMap(s => L.map(l => far(s, l)))), pairs: Math.min(far(S[0], S[1]), far(S[0], S[2]), far(S[1], S[2])), lands: L.map(l => c(l).join()).join(' ') };
        el.remove(); return out;
      }, [palette, mode]);
      lands[`${treatment} ${palette} ${mode}`] = r.lands;
      Object.keys(worst).forEach(k => { if (r[k] < worst[k]) { worst[k] = r[k]; if (k === 'states') where = `${palette} ${mode}`; } });
    }
    ok(worst.label >= 4.5 && worst.sea >= 6 && worst.states >= 15 && worst.pairs >= 20, `${treatment}, 4 palettes × 2 modes: names ${worst.label.toFixed(1)}:1 at least, land from sea ${worst.sea.toFixed(0)}, answers from land ${worst.states.toFixed(0)} (${where}), from each other ${worst.pairs.toFixed(0)}`);
  }
  ok(['obsidian', 'sapphire', 'emerald', 'copper'].every(a => ['dark', 'light'].every(b => new Set(['neutral', 'tonal', 'political'].map(t => lands[`${t} ${a} ${b}`])).size === 3)), 'each treatment has its own land in every palette and mode');
  ok(!p.errs.length, 'no errors ' + p.errs.slice(0, 1));
  await p.context().close();
}

// The United States as its states. Where a state's name stands depends on the insets' layout.
const S = JSON.parse(readFileSync(new URL('../../PergamonAtlas.V1/data/geography/us/countries.json', import.meta.url), 'utf8')), REAL = S.countries.filter(c => c.id.startsWith('US-') && c.id !== 'US-DC');
const layout = p => p.evaluate(() => { const c = document.querySelector('.mr-canvas'); return c.clientWidth / c.clientHeight; }).then(r => S.layouts.find(l => r >= l.from));
const standing = (c, l) => { const i = l.frames.findIndex(f => f.id === c.id); return i < 0 ? c.anchors[0].slice(0, 2) : G.moved([S.layouts[S.layouts.length - 1].frames[i].box, l.frames[i].box], ...c.anchors[0]); };

// The way there and back, and the map itself.
if (wants('states')) {
  const HOME = S.layouts.find(l => l.from === 1.25).home;
  const press = async (p, to) => { await p.locator('[data-action="modes"]').click(); await p.locator(`[data-mode="${to}"]`).click(); };
  const there = async (p, part) => { await p.waitForFunction(x => (m.stats().part || null) === x && !m.stats().passing, part); await still(p); await p.waitForTimeout(300); await still(p); };
  const at = (p, x, y) => p.evaluate(([x, y]) => m.screen(x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI), [x, y]).then(s => [p.rect.x + s.x, p.rect.y + s.y]);
  const note = p => p.locator('[data-note]').textContent(), inside = p => view(p).then(v => v.x > HOME[0] && v.x < HOME[2] && v.y > HOME[1] && v.y < HOME[3]);

  const p = await open({ game: true }), asked = [];
  p.on('request', r => { if (/geography\/us\//.test(r.url())) asked.push(r.url()); });
  await p.waitForTimeout(500);
  ok(!asked.length && await p.locator('[data-word="scope"]').textContent() === 'World' && await p.locator('[data-mode="countries"]').getAttribute('aria-current') === 'true', 'opens as Country Quest, and nothing of the states is loaded');
  const world = await view(p);
  await press(p, 'states');
  await p.waitForFunction(() => m.stats().passing);
  await p.evaluate(h => { window.seen = []; const f = () => { const s = m.stats(), v = m.view(); seen.push([s.emerged, v.k, Math.hypot(v.x - h[0], v.y - h[1]) * v.k]); if (s.passing) requestAnimationFrame(f); }; f(); }, [(HOME[0] + HOME[2]) / 2, (HOME[1] + HOME[3]) / 2]);
  await p.mouse.move(p.rect.x + 300, p.rect.y + 300); await p.mouse.wheel(0, 900); await p.mouse.down(); await p.mouse.move(p.rect.x + 500, p.rect.y + 380); await p.mouse.up();
  await there(p, 'US');
  const seen = await p.evaluate(() => seen), usual = await view(p);
  ok(seen.length > 15 && seen[0][0] < 0.05 && seen.some(([e]) => e > 0.2 && e < 0.8) && seen.every((s, i) => !i || s[0] >= seen[i - 1][0] - 1e-6), 'the states appear on the way, never less than before');
  const done = seen.map(s => [Math.log(s[1] / world.k) / Math.log(usual.k / world.k), 1 - s[2] / (Math.hypot(world.x - usual.x, world.y - usual.y) * world.k)]);
  ok(done.every(([a, b]) => close(a, b, 0.02)) && seen.every((s, i) => !i || (s[1] >= seen[i - 1][1] && s[2] <= seen[i - 1][2] + 1e-6)), 'one movement: it nears and centres together, all the way ' + (done.find(([a, b]) => !close(a, b, 0.02)) || ''));
  ok(close(usual.x, (HOME[0] + HOME[2]) / 2, 1e-6) && close(usual.y, (HOME[1] + HOME[3]) / 2, 1e-6), 'nothing pressed on the way changes where it ends');
  ok(await p.isVisible('[data-face="start"]') && await p.evaluate(() => m.stats().painted === 'us/' && m.stats().labels.length > 0 && m.stats().labels.every(l => l.id[0] === '~')), 'then the states are the map, the seas named, and the start card is there');
  await p.evaluate(() => { document.querySelector('[data-card]').hidden = true; m.setLabels(true); }); await still(p);
  ok(await p.evaluate(() => { const l = m.stats().labels; return l.filter(l => /^US-/.test(l.id)).length > 30 && l.every(l => /^(US-|~)/.test(l.id)); }), 'named: the states and the seas, and no other land');

  // One place to choose each state, on its land or in its inset.
  const slips = [], lay = await layout(p);
  for (const c of REAL) { await p.evaluate(i => m.flyTo(i), c.id); await still(p); await p.mouse.click(...await at(p, ...standing(c, lay))); const got = await picks(p); if (got.join() !== c.id) slips.push(`${c.name}: ${got}`); }
  ok(REAL.length === 50 && !slips.length, 'each of the 50 states is chosen by a click ' + slips.join(', '));
  await p.evaluate(() => m.resetView()); await still(p);
  // The insets go with the map.
  const frame = lay.frames[0].box, a0 = [await at(p, frame[0], frame[1]), await at(p, frame[2], frame[3])], h0 = await at(p, ...standing(REAL.find(c => c.id === 'US-HI'), lay));
  ok(a0[1][0] - a0[0][0] > 220 && a0[0][0] > p.rect.x && a0[1][0] < h0[0] + 400, `Alaska’s frame ${Math.round(a0[1][0] - a0[0][0])} px wide, in view`);

  // Bounds.
  await p.evaluate(() => m.zoomBy(0.01)); await still(p);
  const least = await view(p);
  ok(least.atMin && least.k > world.k * 2 && close(least.k, usual.k * 0.8, 1), 'zooming out stops near the country');
  const bad_ = [];
  for (const z of [1, 4]) { await p.evaluate(z => { m.resetView(); }, z); await still(p); await p.evaluate(z => m.zoomBy(z), z); await still(p); for (const [dx, dy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { for (let i = 0; i < 5; i++) { await p.mouse.move(p.rect.x + 540 - dx * 300, p.rect.y + 300 - dy * 200); await p.mouse.down(); await p.mouse.move(p.rect.x + 540 + dx * 300, p.rect.y + 300 + dy * 200, { steps: 4 }); await p.mouse.up(); } await still(p); if (!await inside(p)) bad_.push([z, dx, dy].join()); } }
  await p.locator('.mr-canvas').focus(); for (let i = 0; i < 40; i++) await p.keyboard.press('Shift+ArrowLeft'); await still(p); if (!await inside(p)) bad_.push('keys');
  ok(!bad_.length, 'dragged or by arrow keys, the view keeps over the country ' + bad_.join(' '));
  await p.locator('[data-action="home"]').click(); await still(p);
  const again = await view(p); ok(close(again.k, usual.k, 0.01) && close(again.x, usual.x, 1e-6), 'the globe goes to the usual view of the country');
  for (const [w, h] of [[1100, 700], [700, 1000]]) {
    await p.setViewportSize({ width: w, height: h }); await still(p); await p.waitForTimeout(250); await still(p); p.rect = await p.locator('.mr-canvas').boundingBox();
    const l = await layout(p), v = await view(p); await p.locator('.mr-canvas').scrollIntoViewIfNeeded(); p.rect = await p.locator('.mr-canvas').boundingBox(); await picks(p); await p.mouse.click(...await at(p, ...standing(REAL.find(c => c.id === 'US-AK'), l)));
    ok(close(v.x, (l.home[0] + l.home[2]) / 2, 1e-6) && (await picks(p)).join() === 'US-AK', `another window (${w} × ${h}): the whole view, with the insets where that has room`);
  }
  await p.evaluate(() => scrollTo(0, 0)); await p.setViewportSize({ width: 1440, height: 900 }); await still(p);
  ok(!await p.evaluate(() => { const s = m.stats(), box = l => [l.x - l.w / 2, l.y - l.h / 2, l.x + l.w / 2, l.y + l.h / 2], L = s.labels.map(box); return L.some((a, i) => L.some((b, j) => j > i && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])) || s.labels.some(l => l.beside && !l.line); }), 'names: none touching, and a line for each off its land');

  p.rect = await p.locator('.mr-canvas').boundingBox(); await press(p, 'countries'); await there(p, null); const back = await view(p);
  ok(close(back.k, world.k, 1e-6) && close(back.x, world.x, 1e-6) && await p.evaluate(() => m.stats().painted === '' && !m.country('US-TX') && m.country('US').name === 'United States') && await p.locator('[data-face="start"]').isVisible(), 'back: the world, whole, and Country Quest’s card');

  // A round: without answers it is left at once, with answers only when that is confirmed.
  const begin = async () => { await p.locator('[data-face="start"] [data-action="start"]').click(); await p.waitForTimeout(700); await still(p); };
  await begin(); await press(p, 'states'); await there(p, 'US'); ok(await p.evaluate(() => PergamonMeridian.game.round === null), 'a round without answers is left at once');
  await press(p, 'countries'); await there(p, null); await begin();
  const t = await p.evaluate(() => PergamonMeridian.game.round.target); await p.evaluate(i => m.flyTo(i), t); await still(p); const c = JSON.parse(readFileSync(new URL('../../PergamonAtlas.V1/data/geography/countries.json', import.meta.url), 'utf8')).countries.find(c => c.id === t);
  await p.mouse.click(...await at(p, ...c.anchors[0])); await p.waitForFunction(() => PergamonMeridian.game.round.results.size === 1);
  await press(p, 'states'); const asks = await p.locator('[data-dialog="leave"]').isVisible(); await p.locator('[data-dialog="leave"] [data-action="close"]').click();
  ok(asks && await p.evaluate(() => !m.stats().part && PergamonMeridian.game.round.results.size === 1), 'one with an answer asks first, and goes on if kept');
  await press(p, 'states'); await p.locator('[data-action="leave"]').click(); await there(p, 'US'); await press(p, 'countries'); await there(p, null); await begin();
  ok(await p.evaluate(() => PergamonMeridian.game.round.results.size === 0 && !m.countries().some(c => m.state(c.id)) && m.stats().raised.length === 0) && await p.locator('[data-stat="question"]').textContent() === 'Question 1 of 197', 'or is cleared: the next one starts clean');
  ok(!p.errs.length && !p.outside.length, 'no errors ' + p.errs.concat(p.outside).slice(0, 2)); await p.context().close();

  // An answer given while the states are on their way isn't lost unasked; a new theme in the flight.
  const l = await open({ game: true }); let let_ = null; const held = new Promise(r => { let_ = r; }); await l.context().route('**/geography/us/world.json', async r => { await held; await r.continue(); });
  await l.locator('[data-face="start"] [data-action="start"]').click(); await l.waitForTimeout(700); await still(l); await press(l, 'states'); await l.waitForTimeout(500); const waits = await note(l);
  await l.mouse.click(...await at(l, ...[G.project(-50, -10)].map(q => [q.x, q.y])[0])); await l.waitForFunction(() => PergamonMeridian.game.round.results.size === 1); let_();
  await l.locator('[data-dialog="leave"]').waitFor({ state: 'visible' });
  ok(/Loading/.test(waits) && await l.evaluate(() => !m.stats().part && PergamonMeridian.game.round.results.size === 1), 'an answer given while the states load is asked about, not lost');
  await l.locator('[data-action="leave"]').click(); await l.waitForFunction(() => m.stats().emerged > 0.3 && m.stats().emerged < 0.95);
  const lit = () => l.evaluate(() => { const s = m.screen(-109, 41), c = document.querySelector('.mr-canvas'), g = document.createElement('canvas').getContext('2d'); g.canvas.width = 40; g.canvas.height = 40; g.drawImage(c, s.x - 20, s.y - 20, 40, 40, 0, 0, 40, 40); const d = g.getImageData(0, 0, 40, 40).data; return new Set(Array.from({ length: 1600 }, (_, i) => d[i * 4] >> 3)).size; });
  await l.evaluate(() => { document.documentElement.dataset.mode = 'light'; }); await l.waitForTimeout(60); const mid = await l.evaluate(() => m.stats().passing), many = await lit();
  ok(!mid || many > 3, 'a new theme in the flight leaves the states in view ' + many); await there(l, 'US');
  ok(await l.locator('.mr-bar').getAttribute('aria-valuemax') === '50' && await l.locator('.mr-bar').getAttribute('aria-label') === 'States answered' && !l.errs.length, 'the bar is told as the states’ ' + l.errs.slice(0, 1)); await l.context().close();

  // Turned round while the states load; a window's resize event in the flight that changes nothing.
  const u = await open({ game: true }); let free = null; const wait = new Promise(r => { free = r; }); await u.context().route('**/geography/us/region.json', async r => { await wait; await r.continue(); });
  const once_ = []; u.on('request', r => { if (/us\/countries/.test(r.url())) once_.push(1); });
  await press(u, 'states'); await u.waitForTimeout(400); await u.setViewportSize({ width: 700, height: 1000 }); await u.waitForTimeout(200); free(); await u.waitForFunction(() => m.stats().passing);
  await u.waitForTimeout(400); await u.evaluate(() => dispatchEvent(new Event('resize'))); const goes = await u.evaluate(() => m.stats().passing); await there(u, 'US'); u.rect = await u.locator('.mr-canvas').boundingBox();
  const turned = await layout(u), v = await view(u); await u.evaluate(() => { document.querySelector('[data-card]').hidden = true; }); await u.mouse.click(...await at(u, ...standing(REAL.find(c => c.id === 'US-AK'), turned)));
  ok(turned.from === 0 && close(v.x, (turned.home[0] + turned.home[2]) / 2, 1e-6) && (await picks(u)).join() === 'US-AK' && once_.length === 1, 'turned while they load: the insets are where this view has them'); ok(goes, 'a resize that changes nothing leaves the flight alone');
  await u.setViewportSize({ width: 1440, height: 900 }); await u.waitForTimeout(100); await still(u); await u.waitForFunction(() => m.stats().backed, null, { timeout: 8000 }); ok(!u.errs.length, 'turned again: what shows behind a fast move is made anew ' + u.errs.slice(0, 1)); await u.context().close();

  // Reduced motion; a phone; a map that can't be loaded.
  const q = await open({ game: true, motion: 'reduce' }); await press(q, 'states'); await q.waitForFunction(() => m.stats().part === 'US');
  ok(await q.evaluate(() => !m.stats().passing && m.stats().emerged === 1) && close((await view(q)).k, usual.k, 0.01), 'reduced motion: there at once'); await press(q, 'countries'); await there(q, null); ok(close((await view(q)).k, world.k, 0.01) && !q.errs.length, 'and back ' + q.errs.slice(0, 1)); await q.context().close();
  const f = await open({ game: true, size: [390, 844], touch: true, dpr: 2 });
  await press(f, 'states'); await there(f, 'US'); await f.locator('[data-face="start"] [data-action="start"]').tap(); await still(f); f.rect = await f.locator('.mr-canvas').boundingBox();
  const flat = await layout(f), whole = [];
  for (const c of REAL) { await f.evaluate(() => { PergamonMeridian.game.round.answer = () => ({ ignored: 'phase' }); }); await f.touchscreen.tap(...await at(f, ...standing(c, flat))); if ((await picks(f)).join() !== c.id) whole.push(c.id); }
  ok(!whole.length, 'a phone: every state can be tapped in the whole view ' + whole.join());
  await f.evaluate(() => m.flyTo('x-alaska')); await still(f);
  ok((await at(f, ...(() => { const q = G.project(-134.4, 58.3); return [q.x, q.y]; })()))[0] < f.rect.x && !f.errs.length, 'and where Alaska really is can’t be brought into view'); await f.context().close();
  for (const file of ['countries', 'world']) {
    const e = await open({ game: true }); await e.context().route(`**/geography/us/${file}.json`, r => r.abort());
    await e.locator('[data-face="start"] [data-action="start"]').click(); await e.waitForTimeout(600); const target = await e.evaluate(() => PergamonMeridian.game.round.target);
    await press(e, 'states'); await e.waitForFunction(() => /couldn’t be loaded/.test(document.querySelector('[data-note]').textContent));
    ok(await e.evaluate(t => !m.stats().part && PergamonMeridian.game.round.target === t && document.querySelector('[data-word="scope"]').textContent === 'World', target), `without us/${file}.json: it says so, and the round goes on`);
    await e.context().unroute(`**/geography/us/${file}.json`); await press(e, 'states'); await there(e, 'US'); ok(!e.errs.length, 'and a second try works ' + e.errs.slice(0, 1)); await e.context().close();
  }
}

// US States Quest: whole rounds.
if (wants('quest')) {
  const at = (p, [x, y]) => p.evaluate(([x, y]) => m.screen(x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI), [x, y]).then(s => [p.rect.x + s.x, p.rect.y + s.y]);
  const enter = async p => { await p.click('[data-action="modes"]'); await p.click('[data-mode="states"]'); await p.waitForFunction(() => m.stats().part === 'US' && !m.stats().passing); await still(p); await begin(p); p.rect = await p.locator('.mr-canvas').boundingBox(); p.lay = await layout(p); };
  const byId = new Map(S.countries.map(c => [c.id, c])), press = async (p, id) => { await go(p, id); await p.mouse.click(...await at(p, standing(byId.get(id), p.lay))); };

  const p = await open({ game: true });
  await p.click('[data-action="modes"]'); ok(/US States Quest/.test(await text(p, '[data-mode="states"]')) && !/preview|first look/i.test(await text(p, '[data-mode="states"]')), 'Game Modes describes it as a game'); await p.keyboard.press('Escape');
  await enter(p); let g = await game(p);
  ok(/^US-[A-Z]{2}$/.test(g.target) && await text(p, '[data-target]') === byId.get(g.target).name && await text(p, '[data-prompt]') === 'Find State' && await text(p, '[data-stat="question"]') === 'Question 1 of 50' && await text(p, '#mr-help [data-word]') === 'state' && await p.locator('.mr-workspace').getAttribute('aria-label') === 'US States Quest', 'Start: a state, question 1 of 50, and the words are the states’');
  await p.mouse.move(...await at(p, standing(byId.get('US-TX'), p.lay))); await still(p); await p.waitForTimeout(250);
  ok(await p.evaluate(() => m.stats().hovered === 'US-TX' && m.stats().labels.every(l => l.id[0] === '~')), 'a state under the mouse is lit and stays unnamed');
  const notes = []; for (const [lon, lat, says] of [[-102, 24, /^Mexico isn’t one of the 50 states/], [-100, 49.7, /^Canada isn’t/]]) { await p.mouse.click(...await point(p, lon, lat)); if (!says.test(await text(p, '[data-note]'))) notes.push(await text(p, '[data-note]')); }
  ok(await p.evaluate(() => m.stats().hovered) === null, 'the land about them isn’t lit');
  await go(p, 'US-DC'); await p.mouse.click(...await at(p, byId.get('US-DC').anchors[0])); if (!/^Washington, D\.C\. isn’t/.test(await text(p, '[data-note]'))) notes.push('DC');
  await go(p, 'x-alaska'); await p.mouse.click(...await point(p, -132.8, 55.6)); if (!/^Alaska is in its own frame/.test(await text(p, '[data-note]'))) notes.push('AK ' + await text(p, '[data-note]'));
  ok(!notes.length && (await game(p)).done === 0 && !(await p.evaluate(() => m.stats().dots.map(d => d.id))).some(i => !/^US-/.test(i) || i === 'US-DC'), 'Mexico, Canada, D.C. and Alaska’s true place are no answers, say so, and have no dots ' + notes);
  await press(p, g.target); ok((await game(p)).correct === 1 && await p.evaluate(i => m.state(i), g.target) === 'correct', 'right: green'); await p.waitForTimeout(350); ok(await p.evaluate(i => m.stats().labels.some(l => l.id === i), g.target), 'and named'); await asking(p);
  // Wrong: from Alaska's inset to one far away, out of view.
  g = await game(p); const w = await p.evaluate(t => ['US-AK', 'US-ME', 'US-HI'].find(i => i !== t && !m.state(i)), g.target); await go(p, w); await p.evaluate(() => m.zoomBy(2)); await still(p); await p.mouse.click(...await at(p, standing(byId.get(w), p.lay)));
  ok((await game(p)).incorrect === g.incorrect + 1, 'wrong: counted'); await p.waitForFunction(t => m.state(t) === 'incorrect', g.target); await still(p); ok(await p.evaluate(([w, t]) => m.state(w) !== 'incorrect' && m.inView(t) && m.stats().labels.some(l => l.id === t), [w, g.target]), 'wrong: the one asked for is shown, red and named, in view'); await asking(p);
  g = await game(p); await go(p, await p.evaluate(() => ['US-CO', 'US-WY', 'US-KS', 'US-NM'].find(i => !m.state(i)))); await p.focus('.mr-canvas'); await p.keyboard.press('Enter'); ok((await game(p)).done === g.done + 1, 'Enter answers at the middle'); await asking(p);
  await p.click('[data-action="modes"]'); await p.click('[data-mode="countries"]'); ok(await p.isVisible('[data-dialog="leave"]'), 'leaving the round asks first'); await p.click('[data-dialog="leave"] [data-action="close"]'); const had = await game(p);
  ok(had.done >= 2 && await p.evaluate(() => m.stats().part) === 'US', 'and it goes on if kept');
  await p.setViewportSize({ width: 700, height: 1000 }); await still(p); await p.waitForTimeout(250); ok((await game(p)).done === had.done && await p.evaluate(() => m.countries().filter(c => m.state(c.id)).length) === had.done, 'another window, the insets elsewhere: the answers stay'); await p.setViewportSize({ width: 1440, height: 900 }); await still(p);
  await p.click('[data-action="restart"]'); await p.click('[data-dialog="restart"] [data-action="start"]'); await still(p); ok((await game(p)).done === 0 && await p.evaluate(() => m.countries().every(c => !m.state(c.id))), 'Restart: clean');
  await p.click('[data-action="modes"]'); await p.click('[data-mode="countries"]'); await p.waitForFunction(() => !m.stats().part && !m.stats().passing); await still(p); await begin(p);
  ok((await text(p, '[data-prompt]')) === 'Find Country' && await text(p, '[data-stat="question"]') === 'Question 1 of 197' && await text(p, '[data-word="scope"]') === 'World' && await text(p, '#mr-help [data-word]') === 'country' && /197 countries/.test(await text(p, '[data-word="size"]')) && await p.evaluate(() => m.countries().length) === 244, 'back in Country Quest every word and place is the world’s');
  await p.evaluate(() => { m.setLabels(true); }); await still(p); ok(await p.evaluate(() => m.stats().labels.some(l => /^[A-Z]{2}$/.test(l.id))), 'and countries are named again');
  ok(!p.errs.length && !p.outside.length, 'no errors ' + p.errs.slice(0, 1)); await p.context().close();

  // A whole round with real clicks, a third of them wrong; another on a phone, by taps, all right.
  for (const phone of [false, true]) {
    const q = await open(phone ? { game: true, motion: 'reduce', size: [390, 844], touch: true, dpr: 2 } : { game: true, motion: 'reduce' }); await q.evaluate(() => Object.assign(PergamonMeridian.game.pace, { flash: 30, right: 30, wrong: 60, moved: 0 })); await enter(q);
    const want = new Map(), slips = [];
    for (let i = 0; i < 50; i++) {
      const g = await game(q); if (want.has(g.target)) slips.push('again ' + g.target);
      const miss = !phone && i % 3 === 2 && REAL.map(c => c.id).find(c => c !== g.target && !want.has(c)); want.set(g.target, miss ? 'incorrect' : 'correct');
      if (phone) { await q.evaluate(() => m.resetView()); await still(q); await q.touchscreen.tap(...await at(q, standing(byId.get(g.target), q.lay))); } else await press(q, miss || g.target);
      const n = await game(q); if (n.done !== i + 1 || (n.correct === g.correct) !== !!miss) { slips.push(g.target); if (n.done !== i + 1) break; }
      await q.waitForFunction(k => { const r = PergamonMeridian.game.round; return r.phase === 'done' || (r.phase === 'asking' && r.number > k); }, g.number);
    }
    const right = [...want.values()].filter(v => v === 'correct').length, summary = await text(q, '[data-result="summary"]'), results = await text(q, '[data-face="results"]');
    ok(!slips.length && want.size === 50 && REAL.every(c => want.has(c.id)), `${phone ? 'phone, in the whole view' : 'desktop'}: all 50 asked for once and answered ${slips}`);
    ok((phone ? /^\s*Perfect Quest\s+US States Quest/ : /^\s*Quest complete\s+US States Quest/).test(results) && summary === (phone ? 'Every state found' : `${right} of 50 states found`) && await text(q, '[data-result="accuracy"]') === Math.floor(right / 50 * 100) + '%' && await text(q, '[data-stat="complete"]') === '100%', 'the results: ' + summary);
    ok(await q.evaluate(w => w.every(([id, s]) => m.state(id) === s) && m.stats().labels.every(l => /^(US-|~)/.test(l.id)), [...want]), 'every answer on the map, and no land named but the country’s');
    ok(!q.errs.length, 'no errors ' + q.errs.slice(0, 1)); await q.context().close();
  }
}

// The six continents: the ways there, what is drawn, and whole rounds. Every press is at the
// place the data has for the country's name, so nothing depends on which one is asked for.
const REG = createRequire(import.meta.url)('../../PergamonAtlas.V1/scripts/games/meridian/regions.js'), NAMES = JSON.parse(readFileSync(new URL('../../PergamonAtlas.V1/data/geography/countries.json', import.meta.url), 'utf8')).countries;
const CONTINENTS = [['europe', 'Europe', 'europe'], ['asia', 'Asia', 'asia'], ['africa', 'Africa', 'africa'], ['north-america', 'North America', 'northAmerica'], ['south-america', 'South America', 'southAmerica'], ['oceania', 'Oceania', 'oceania']].map(([mode, name, key]) => ({ mode, name, r: REG[key] }));
const nearBy = { w: 1078, h: 634 };
const placeIn = async (p, r, id) => {
  const ratio = await p.evaluate(() => { const c = document.querySelector('.mr-canvas'); return c.clientWidth / c.clientHeight; }), l = r.layouts.find(l => ratio >= l.from), [x, y] = (r.places[id] || NAMES.find(c => c.id === id)).anchors[0], f = l.frames.find(f => x > f.of[0] && x < f.of[2] && y > f.of[1] && y < f.of[3]);
  return f ? G.moved([f.of, f.box], x, y) : [x, y];
};
const onScreen = (p, [x, y]) => p.evaluate(([x, y]) => m.screen(x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI), [x, y]).then(s => [p.rect.x + s.x, p.rect.y + s.y]);
const toMode = async (p, mode, part) => { await modes(p); await p.click(`[data-mode="${mode}"]`); await p.waitForFunction(x => (m.stats().part || null) === x && !m.stats().passing, part); await still(p); p.rect = await p.locator('.mr-canvas').boundingBox(); };

if (wants('continents')) {
  const p = await open({ game: true }), world = await view(p);
  ok(await p.locator('[data-mode].mr-mode').evaluateAll(l => l.map(b => b.dataset.mode).join()) === 'countries,states,europe,asia,africa,north-america,south-america,oceania', 'Game Modes: the world, the states, the six continents');
  for (const { mode, name, r } of CONTINENTS) {
    await modes(p); await p.click(`[data-mode="${mode}"]`); await p.waitForFunction(() => m.stats().passing);
    const seen = await p.evaluate(() => new Promise(done => { const out = [], f = () => { const s = m.stats(), v = m.view(); out.push([s.emerged, v.x, v.y, v.k]); if (s.passing) requestAnimationFrame(f); else done(out); }; f(); }));
    await still(p); p.rect = await p.locator('.mr-canvas').boundingBox();
    const v = await view(p), l = r.layouts.find(l => nearBy.w >= nearBy.h * l.from), mid = seen[Math.floor(seen.length / 2)], turn = (a, b) => Math.abs(a - b - Math.round(a - b));
    ok(seen.length > 15 && turn(v.x, (l.home[0] + l.home[2]) / 2) < 1e-6 && close(v.y, (l.home[1] + l.home[3]) / 2, 1e-6) && seen[seen.length - 1][0] === 1 && turn(mid[1], seen[0][1]) + Math.abs(mid[2] - seen[0][2]) > 1e-3 && turn(mid[1], v.x) + Math.abs(mid[2] - v.y) > 1e-3, `${name}: one flight there, to its whole view`);
    const ks = seen.map(s => s[3]); ok(mode === 'europe' ? [0.3, 0.5, 0.7].every(t => { const q = seen[Math.floor(seen.length * t)]; return q[3] > world.k * 1.05 && q[3] < v.k * 0.99 && turn(q[1], v.x) > 1e-4; }) : close(ks[0], v.k, v.k * 0.05) || new Set(ks.map(k => k.toFixed(0))).size > 5, `${name}: nearing and moving at once, or only moving where the scales are alike`);
    const words = await p.evaluate(() => ({ scope: document.querySelector('[data-word="scope"]').textContent, title: document.querySelector('[data-face="start"] h2').textContent, label: document.querySelector('.mr-canvas').getAttribute('aria-label'), count: document.querySelector('[data-stat="question"]').textContent, max: document.querySelector('.mr-bar').getAttribute('aria-valuemax'), current: [...document.querySelectorAll('[data-mode][aria-current="true"]')].map(b => b.dataset.mode).join(), says: document.querySelector('[data-mode][aria-current="true"] .mr-mode-text').textContent, card: !document.querySelector('[data-card]').hidden }));
    ok(words.scope === name && words.title === name + ' Quest' && words.label === 'Map of ' + name && words.count === r.ids.length + ' countries' && words.max === String(r.ids.length) && words.current === mode && words.says === words.count && words.card, `${name}: its words and its ${r.ids.length} countries`);
    // The whole view: every country drawn large enough to see, or marked, and chosen there.
    await p.evaluate(() => { document.querySelector('[data-card]').hidden = true; PergamonMeridian.game.round || 0; }); await picks(p);
    const slips = [], dots = await p.evaluate(() => m.stats().dots.map(d => d.id));
    for (const id of r.ids) { await p.mouse.click(...await onScreen(p, await placeIn(p, r, id))); const got = (await picks(p)).join(); if (got !== id) slips.push(id + ':' + got); }
    ok(!slips.length && dots.every(d => r.ids.includes(d)), `${name}: each country is chosen in the whole view, ${dots.length} by a dot ${slips.join(' ')}`);
    // The land about it: darker in every appearance, unnamed, unlit, no answer.
    await p.evaluate(() => m.setLabels(true)); await still(p); await p.waitForTimeout(250);
    ok(await p.evaluate(ids => { const l = m.stats().labels.filter(l => l.id[0] !== '~'); return l.length > 3 && l.every(l => ids.includes(l.id)); }, r.ids), `${name}: only its own countries are named`);
    await p.evaluate(() => m.setLabels('seas')); await still(p);
  }
  // Straight from the states to a continent and back, and home again.
  await toMode(p, 'states', 'US'); await toMode(p, 'north-america', 'northAmerica'); ok(await p.evaluate(() => !m.country('US-TX') && m.country('US') && m.stats().painted === 'northAmerica'), 'from the states straight to North America');
  await toMode(p, 'states', 'US'); ok(await p.evaluate(() => m.countries().filter(c => /^US-/.test(c.id)).length === 51 && m.stats().painted === 'us/'), 'and back to the states');
  await toMode(p, 'countries', null); const back = await view(p); ok(close(back.k, world.k, 1e-6) && close(back.x, world.x, 1e-6) && await p.evaluate(() => m.stats().painted === ''), 'and home to the world, as it was');
  ok(!p.errs.length && !p.outside.length, 'no errors ' + p.errs.concat(p.outside).slice(0, 2)); await p.context().close();

  // The darkening, in each appearance and mode of light: Poland against Türkiye, of one land colour or not.
  const q = await open({ game: true, motion: 'reduce' }), shade = (lon, lat) => q.evaluate(([a, b]) => { const s = m.screen(a, b), c = document.querySelector('.mr-canvas'), d = c.getContext('2d').getImageData(Math.round(s.x * devicePixelRatio), Math.round(s.y * devicePixelRatio), 1, 1).data; return [...d].slice(0, 3); }, [lon, lat]);
  await toMode(q, 'europe', 'europe'); await q.evaluate(() => { document.querySelector('[data-card]').hidden = true; });
  const inEurope = {}, looks = ['neutral', 'tonal', 'political'].flatMap(t => ['dark', 'light'].map(l => [t, l])), dress = async (t, l) => { await q.evaluate(([t, l]) => { document.querySelector('[data-game]').dataset.treatment = t; document.documentElement.dataset.mode = l; }, [t, l]); await q.waitForTimeout(60); await still(q); };
  for (const [t, l] of looks) { await dress(t, l); inEurope[t + l] = [await shade(19.5, 52), await shade(33, 39)]; }
  await toMode(q, 'asia', 'asia'); const wrongs = [], lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  for (const [t, l] of looks) { await dress(t, l); const [pl, tr] = [await shade(19.5, 52), await shade(33, 39)]; if (lum(inEurope[t + l][0]) - lum(pl) < 10 || lum(tr) - lum(inEurope[t + l][1]) < 10) wrongs.push(t + l); }
  ok(!wrongs.length, 'what isn’t of the continent is darker, in all three appearances, dark and light ' + wrongs.join()); ok(!q.errs.length, 'no errors ' + q.errs.slice(0, 1)); await q.context().close();

  // A finer file that can't be had, and a finest one that is slow: asked for once, not at every frame.
  const s = await open({ game: true }); let slow = 0; await s.context().route('**/geography/region.json', r => r.abort()); await s.context().route('**/geography/detail.json', async r => { slow++; await new Promise(f => setTimeout(f, 2500)); await r.continue().catch(() => {}); });
  await toMode(s, 'europe', 'europe'); await s.evaluate(() => m.flyTo('LU')); await s.waitForTimeout(1500); await s.evaluate(() => m.zoomBy(3)); await s.waitForFunction(() => m.stats().level === 'detail', null, { timeout: 15000 }); ok(slow === 1, 'close up in Europe without the middle file: the finest is fetched once ' + slow); await s.context().close();

  // The windows of small laptops: Game Modes stays in reach; the panel itself fits any screen.
  for (const [w, h] of [[1366, 650], [1366, 740], [1024, 768], [390, 844], [320, 568]]) {
    const n = await open({ game: true, size: [w, h], motion: 'reduce' }), button = await n.isVisible('.mr-modes') && await n.evaluate(() => document.querySelector('.mr-modes').getBoundingClientRect().bottom <= document.querySelector('.mr-workspace').getBoundingClientRect().bottom + 1);
    await modes(n); const d = await n.evaluate(() => { const d = document.querySelector('[data-dialog="modes"]'), r = d.getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, cut: [...d.querySelectorAll('.mr-mode, .mr-mode-name')].filter(e => e.scrollWidth > e.clientWidth + 1).length }; });
    await n.click('[data-mode="oceania"]'); await n.waitForFunction(() => m.stats().part === 'oceania'); ok(button && d.fits && !d.cut, `${w}×${h}: Game Modes in reach, all of it on the screen, nothing cut ${JSON.stringify(d)}`); await n.context().close();
  }
}

// A phone: the whole view, and what must be brought nearer there.
if (wants('continents-touch')) {
  const p = await open({ game: true, size: [390, 844], touch: true, dpr: 2, motion: 'reduce' }), cdp = await p.context().newCDPSession(p);
  for (const { mode, name, r } of CONTINENTS) {
    await modes(p, 'tap'); await p.locator(`[data-mode="${mode}"]`).tap(); await p.waitForFunction(x => m.stats().part === x, r.name); await still(p);
    ok(await p.evaluate(() => document.querySelector('.mr-hud').getBoundingClientRect().bottom <= document.querySelector('.mr-stage').getBoundingClientRect().top + 1), `${name}: the card leaves all of the map in view`);
    await p.evaluate(() => { document.querySelector('[data-card]').hidden = true; }); await p.locator('.mr-canvas').scrollIntoViewIfNeeded(); p.rect = await p.locator('.mr-canvas').boundingBox(); await picks(p);
    const hard = [], lost = [];
    for (const id of r.ids) { await p.touchscreen.tap(...await onScreen(p, await placeIn(p, r, id))); if ((await picks(p)).join() !== id) hard.push(id); }
    for (const id of hard) {          // with two fingers, about where it is
      await p.evaluate(() => m.resetView()); await still(p); const [x, y] = await onScreen(p, await placeIn(p, r, id)), touch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ x: x - d, y, id: 0 }, { x: x + d, y, id: 1 }] : [] });
      await touch('touchStart', 15); for (let i = 1; i <= 8; i++) await touch('touchMove', 15 + i * 8); await touch('touchEnd'); await still(p); await picks(p);
      await p.touchscreen.tap(...await onScreen(p, await placeIn(p, r, id))); if ((await picks(p)).join() !== id) lost.push(id);
    }
    ok(!lost.length && hard.length <= r.ids.length / 6, `${name} on a phone: ${r.ids.length - hard.length} of ${r.ids.length} by a tap in the whole view, the others closer: ${hard.join()} ${lost.length ? 'LOST ' + lost.join() : ''}`);
  }
  // Beside a dot, but on land that isn't of the continent: that land, not the dot's country.
  await modes(p, 'tap'); await p.locator('[data-mode="north-america"]').tap(); await p.waitForFunction(() => m.stats().part === 'northAmerica'); await still(p); await picks(p);
  await p.evaluate(() => { document.querySelector('[data-card]').hidden = true; }); p.rect = await p.locator('.mr-canvas').boundingBox(); const v = G.project(-61.744, 9.745); await p.touchscreen.tap(...await onScreen(p, [v.x, v.y])); const got = (await picks(p)).join(); ok(got === 'VE', 'Venezuela, a finger’s breadth from Trinidad’s dot, is Venezuela ' + got);
  ok(!p.errs.length, 'no errors ' + p.errs.slice(0, 1)); await p.context().close();
}

if (wants('continents-round')) {
  const p = await open({ game: true, motion: 'reduce' });
  await p.evaluate(() => Object.assign(PergamonMeridian.game.pace, { flash: 20, right: 20, wrong: 40, moved: 0 }));
  // Answers given on the world map to countries with a place of their own in a continent, entered for the first time.
  for (const [mode, part, id] of [['europe', 'europe', 'RU'], ['north-america', 'northAmerica', 'BB'], ['oceania', 'oceania', 'KI']]) {
    await toMode(p, 'countries', null); await p.click('[data-face="start"] [data-action="start"]'); await still(p);
    await p.evaluate(id => { m.setState(id, 'correct', { flat: true }); m.setLabel(id, true); }, id); await still(p); await toMode(p, mode, part);
    ok(await p.evaluate(id => m.state(id) === null && !m.stats().labels.some(l => l.id === id) && !m.stats().raised.length, id), `${id}: nothing of the last round in ${part}, before Start`);
  }
  await p.click('[data-action="settings"]'); await p.locator('label:has(input[value="modern"])').click(); await p.locator('label:has(input[value="political"])').click(); await p.click('[data-action="settings"]');
  for (const { mode, name, r } of CONTINENTS) {
    await toMode(p, mode, r.name); await p.click('[data-face="start"] [data-action="start"]'); await still(p); p.rect = await p.locator('.mr-canvas').boundingBox();
    const out = NAMES.find(c => c.id === (mode === 'asia' ? 'EG' : mode === 'south-america' ? 'PA' : mode === 'north-america' ? 'CO' : mode === 'oceania' ? 'ID' : mode === 'africa' ? 'SA' : 'TR')), [ox, oy] = await onScreen(p, out.anchors[0]);
    await p.mouse.move(ox, oy); await still(p); const unlit = await p.evaluate(() => m.stats().hovered) === null; await p.mouse.click(ox, oy);
    ok(unlit && (await game(p)).done === 0 && await text(p, '[data-note]') === `${out.name} isn’t part of ${name} Quest.`, `${name}: ${out.name} isn’t lit, and is no answer`);
    const want = new Map(), slips = [];
    for (let i = 0; i < r.ids.length; i++) {
      const g = await game(p); if (want.has(g.target) || !r.ids.includes(g.target)) slips.push('asked ' + g.target);
      const miss = i % 4 === 3 && r.ids.find(id => id !== g.target && !want.has(id)), id = miss || g.target; want.set(g.target, miss ? 'incorrect' : 'correct');
      await go(p, id); await p.mouse.click(...await onScreen(p, await placeIn(p, r, id)));
      const n = await game(p); if (n.done !== i + 1 || (n.correct === g.correct) !== !!miss) { slips.push(g.target + (miss ? ' by ' + miss : '')); break; }
      await p.waitForFunction(k => { const q = PergamonMeridian.game.round; return q.phase === 'done' || (q.phase === 'asking' && q.number > k); }, g.number);
    }
    const right = [...want.values()].filter(v => v === 'correct').length;
    ok(!slips.length && want.size === r.ids.length && (await game(p)).phase === 'done' && await p.evaluate(w => w.every(([id, s]) => m.state(id) === s), [...want]), `${name}: all ${r.ids.length} asked for once and answered by a click, the results on the map ${slips.join(', ')}`);
    ok(await p.isVisible('[data-face="results"]') && await text(p, '[data-face="results"] [data-word="name"]') === name + ' Quest' && await text(p, '[data-result="correct"]') === String(right) && await text(p, '[data-result="accuracy"]') === Math.floor(right / r.ids.length * 100 + 1e-9) + '%', `${name}: its results, ${right} right`);
    await p.waitForTimeout(250); const named = await p.evaluate(() => m.stats().labels.filter(l => l.id[0] !== '~').map(l => l.id)); ok(named.length >= Math.min(10, r.ids.length * 0.7) && named.every(id => r.ids.includes(id)), `${name}: ${named.length} named at the end, all its own`);
    await p.click('[data-face="results"] [data-action="start"]'); await still(p); ok((await game(p)).done === 0 && (await game(p)).number === 1 && await p.evaluate(() => !m.countries().some(c => m.state(c.id))), `${name}: Play again starts clean`);
  }
  // Leaving with answers asks first; the look and the lettering stay.
  const g = await game(p), r = REG.oceania; await go(p, g.target); await p.mouse.click(...await onScreen(p, await placeIn(p, r, g.target))); await asking(p);
  await modes(p); await p.click('[data-mode="africa"]'); const asks = await p.isVisible('[data-dialog="leave"]'); await p.click('[data-dialog="leave"] [data-action="close"]'); const kept = (await game(p)).done === 1 && await p.evaluate(() => m.stats().part === 'oceania');
  await modes(p); await p.click('[data-mode="africa"]'); await p.click('[data-action="leave"]'); await p.waitForFunction(() => m.stats().part === 'africa' && !m.stats().passing);
  ok(asks && kept && await p.evaluate(() => PergamonMeridian.game.round === null && document.querySelector('[data-game]').dataset.treatment === 'political' && document.querySelector('input[name="mr-labels"]:checked').value === 'modern' && !m.countries().some(c => m.state(c.id))), 'leaving a round with answers asks first; then it is cleared, and the settings stay');
  ok(!p.errs.length && !p.outside.length, 'no errors ' + p.errs.concat(p.outside).slice(0, 2)); await p.context().close();
}

if (wants('modes')) for (const [w, h, touch] of [[1440, 900, false], [1280, 640, false], [390, 844, true], [320, 568, true]]) {
  const p = await open({ game: true, size: [w, h], touch }), at = `${w}×${h}: `, press = s => p.locator(s)[touch ? 'tap' : 'click']();
  const see = () => p.evaluate(() => { const q = s => document.querySelector(s), d = q('[data-dialog="modes"]'), r = d.getBoundingClientRect(), b = q('[data-action="continents"]'), f = q('#mr-continents'); return { open: b.getAttribute('aria-expanded') === 'true', inert: f.inert, tall: Math.round(f.getBoundingClientRect().height), y: Math.round(b.getBoundingClientRect().top), within: b.hasAttribute('data-within'), inside: r.top >= 0 && r.bottom <= innerHeight, scrolls: d.scrollHeight - d.clientHeight, now: [...d.querySelectorAll('[aria-current="true"]')].map(e => e.dataset.mode).join() }; });
  await press('[data-action="modes"]'); await p.waitForTimeout(260); const shut = await see();
  ok(!shut.open && shut.inert && !shut.tall && !shut.scrolls && shut.now === 'countries' && !shut.within, at + 'opens folded: three choices, Country Quest the current one ' + JSON.stringify(shut));
  ok(await p.evaluate(() => [...document.querySelectorAll('[data-dialog="modes"] .mr-mode')].filter(e => !e.closest('[inert]')).map(e => e.querySelector('.mr-mode-name').textContent).join()) === 'Country Quest,US States Quest,Continental Quests', at + 'in that order');
  await press('[data-action="continents"]');
  const mid = await p.evaluate(async () => { const f = document.querySelector('#mr-continents'), all = []; for (let i = 0; i < 20; i++) { await new Promise(requestAnimationFrame); all.push(f.getBoundingClientRect().height); } return all; }); await p.waitForTimeout(260); const wide = await see();
  ok(mid.some(v => v > 1 && v < wide.tall - 1) && mid.every((v, i) => !i || v >= mid[i - 1] - 0.5), at + 'unfolds smoothly, growing all the way');
  ok(wide.open && !wide.inert && wide.inside && !wide.scrolls && wide.y === shut.y, at + 'all of it on the screen, nothing to scroll, and the button stays under the pointer ' + JSON.stringify(wide));
  // Pressed again and again: it ends as the last press says.
  for (let i = 0; i < 5; i++) await p.evaluate(() => document.querySelector('[data-action="continents"]').click()); await p.waitForTimeout(300); const quick = await see(); ok(!quick.open && quick.inert && !quick.tall, at + 'five quick presses: folded, as the last one says');
  await press('[data-action="continents"]'); await press('[data-mode="asia"]'); await p.waitForFunction(() => m.stats().part === 'asia' && !m.stats().passing); await still(p);
  await press('[data-action="modes"]'); await p.waitForTimeout(60); const back = await see(); ok(back.open && !back.inert && back.tall === wide.tall && back.within && back.now === 'asia', at + 'opened in Asia Quest: unfolded already, Asia the current one');
  await press('[data-action="continents"]'); await p.waitForTimeout(260); ok((await see()).within, at + 'folded, its button still says the current Quest is in it');
  await press('[data-mode="states"]'); await p.waitForFunction(() => m.stats().part === 'US' && !m.stats().passing); await still(p); await press('[data-action="modes"]'); await p.waitForTimeout(60); const us = await see(); ok(!us.open && !us.within && us.now === 'states', at + 'in US States Quest: folded again');
  ok(!p.errs.length, at + 'no errors'); await p.context().close();
}

if (wants('end')) {
  const phase = p => p.evaluate(() => PergamonMeridian.game.round.phase), disabled = (p, n) => p.locator(`[data-action="${n}"]`).first().isDisabled();
  const result = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-result]')].filter(e => !e.closest('[hidden]')).map(e => [e.dataset.result, e.textContent])));
  // A right answer, or a wrong one, by a click; and the question after it.
  const reply = async (p, right) => { const id = right ? await p.evaluate(() => PergamonMeridian.game.round.target) : await p.evaluate(() => { const r = PergamonMeridian.game.round, big = ['BR', 'AR', 'PE', 'CO', 'BO', 'VE', 'CL', 'CN', 'AU', 'US', 'DZ']; return big.find(i => i !== r.target && !r.results.has(i) && m.countries().some(c => c.id === i) && (m.stats().part === null || PergamonMeridian.regions.southAmerica.ids.includes(i))); }); await press(p, id); return id; };
  const next = p => p.waitForFunction(() => PergamonMeridian.game.round.phase !== 'feedback'), end = async p => { await p.click('[data-action="end"]'); await p.click('[data-action="finish"]'); };
  const marksOf = p => p.evaluate(() => { const r = PergamonMeridian.game.round; return m.countries().every(c => (m.state(c.id) || null) === (r.results.get(c.id) || null)); });
  const p = await open({ game: true });
  ok(await disabled(p, 'end') && await disabled(p, 'restart'), 'before Start there is nothing to end');
  await begin(p); ok(!await disabled(p, 'end'), 'in a round there is');
  // Before the first answer.
  await p.click('[data-action="end"]'); await still(p); let r = await result(p);
  ok(await phase(p) === 'done' && !await p.isVisible('[data-dialog="end"]') && await p.isVisible('[data-face="results"]') && r.title === 'Quest ended early' && r.summary === '0 of 197 countries answered' && !('accuracy' in r) && !('correct' in r), 'ended before the first answer: at once, the results say so ' + JSON.stringify(r));
  ok(await disabled(p, 'end') && !await disabled(p, 'restart') && await marksOf(p), 'nothing is marked; it can’t be ended twice, only begun again');
  // In the middle: two right, one wrong, one right.
  await p.click('[data-action="restart"]'); await still(p); ok(await phase(p) === 'asking' && (await game(p)).done === 0, 'Restart begins a new round');
  for (const right of [true, true, false, true]) { await reply(p, right); await next(p); await still(p); }
  const was = await game(p), asked = was.target; await p.click('[data-action="end"]'); ok(await p.isVisible('[data-dialog="end"]') && await phase(p) === 'asking', 'with answers it asks first');
  await p.click('[data-dialog="end"] [data-action="close"]'); ok((await game(p)).target === asked && await phase(p) === 'asking', 'Keep playing keeps it');
  await end(p); await still(p); r = await result(p);
  ok(r.title === 'Quest ended early' && r.correct === '3' && r.incorrect === '1' && r.unanswered === '193' && r.accuracy === '75%' && r.longest === '2' && r.summary === '4 of 197 countries answered', 'half way: the figures of what was answered ' + JSON.stringify(r));
  ok(await text(p, '[data-stat="question"]') === '4 of 197 answered' && await text(p, '[data-stat="correct"]') === '3' && await text(p, '[data-stat="complete"]') === '2%', 'and the same beside the map');
  ok(await marksOf(p), 'green and red stay; what wasn’t answered has no colour');
  const t = await text(p, '[data-stat="time"]'); await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(1300); ok(await text(p, '[data-stat="time"]') === t && await p.evaluate(() => { const r = PergamonMeridian.game.round; return r.elapsed(performance.now()) === r.elapsed(performance.now() + 9e6); }), 'the clock has stopped, also after coming back to the page');
  // Looking about.
  await p.click('[data-action="look"]'); await still(p); await p.waitForTimeout(250); ok(!await p.isVisible('[data-card]') && await p.evaluate(() => m.stats().labels.filter(l => l.id[0] !== '~').length > 10), 'the card away: the map, with its names');
  await press(p, asked); await p.mouse.wheel(0, -200); await still(p); ok((await game(p)).done === 4 && await marksOf(p) && await phase(p) === 'done', 'it can be moved about, and a click answers nothing');
  ok(await p.evaluate(i => m.stats().labels.some(l => l.id === i), asked), 'the one being asked for is named too');
  // In the middle of the red flash, before the right one is shown.
  await p.click('[data-action="restart"]'); await still(p); const flashed = await reply(p, false); await p.evaluate(() => { document.querySelector('[data-action="end"]').click(); document.querySelector('[data-action="finish"]').click(); }); await p.waitForTimeout(1200); await still(p);
  ok(await phase(p) === 'done' && await marksOf(p) && await p.evaluate(i => !m.state(i), flashed) && (await result(p)).incorrect === '1' && await p.isVisible('[data-face="results"]'), 'ended during a red flash: the one asked for is red, the one pressed plain, and no question follows');
  // Another mode from there: nothing to lose, so nothing asked; to the last answer but one.
  await toMode(p, 'south-america', 'southAmerica'); ok(await disabled(p, 'end') && await p.isVisible('[data-face="start"]') && await p.evaluate(() => m.countries().every(c => !m.state(c.id))), 'another mode: no question asked, a clean map, nothing to end');
  await begin(p); for (let i = 0; i < 11; i++) { await reply(p, true); await next(p); await still(p); }
  await end(p); await still(p); r = await result(p); ok(r.unanswered === '1' && r.correct === '11' && r.title === 'Quest ended early' && r.summary === '11 of 12 countries answered', 'South America, one short: 11 found, one unanswered ' + JSON.stringify(r));
  // The very last answer still showing: that is a whole round.
  await p.click('[data-face="results"] [data-action="start"]'); await still(p); for (let i = 0; i < 12; i++) { await reply(p, true); if (i < 11) { await next(p); await still(p); } } await p.evaluate(() => { document.querySelector('[data-action="end"]').click(); document.querySelector('[data-action="finish"]').click(); }); await still(p); r = await result(p);
  ok(r.title === 'Perfect Quest' && !('unanswered' in r) && r.accuracy === '100%' && r.longest === '12' && r.summary === 'Every country found' && await marksOf(p), 'ended as the last answer shows: a complete round, and no word of unanswered');
  ok(!p.errs.length, 'no errors ' + p.errs); await p.context().close();
  for (const [w, h] of [[390, 844], [320, 568]]) {
    const q = await open({ game: true, size: [w, h], touch: true }); await q.locator('[data-face="start"] [data-action="start"]').tap(); await still(q);
    const s = await q.evaluate(() => { const b = [...document.querySelectorAll('.mr-action, .mr-gear')].map(e => e.getBoundingClientRect()), h = document.querySelector('.mr-hud'), scope = document.querySelector('.mr-scope span').getBoundingClientRect(); return { size: b.every(r => r.width >= 36 && r.height >= 36), apart: b.every((r, i) => b.every((o, j) => i === j || r.right <= o.left + 0.5 || o.right <= r.left + 0.5)) && b.every(r => r.left >= scope.right), over: h.scrollWidth - h.clientWidth, name: document.querySelector('[data-action="end"]').textContent.trim() }; });
    await q.evaluate(() => { const h = document.querySelector('.mr-stage').getBoundingClientRect(); window.scrollBy({ top: h.top - 160, behavior: 'instant' }); }); const over = await q.evaluate(() => document.querySelector('.mr-hud').getBoundingClientRect().bottom - document.querySelector('.mr-stage').getBoundingClientRect().top); await q.locator('[data-action="end"]').tap(); await still(q);
    ok(over > 40 && await q.evaluate(() => document.querySelector('.mr-hud').getBoundingClientRect().bottom <= document.querySelector('[data-face="results"]').getBoundingClientRect().top), `${w}×${h}: ended with the page scrolled (${Math.round(over)}px of the map covered): the results are clear of the card above`);
    const fits = await q.evaluate(() => { const f = document.querySelector('[data-face="results"]'), a = f.getBoundingClientRect(), b = document.querySelector('.mr-stage').getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom && [...f.querySelectorAll('.mr-stat-name')].every(e => e.scrollWidth <= e.clientWidth + 1); });
    ok(s.size && s.apart && !s.over && s.name === 'End Quest' && fits, `${w}×${h}: End Quest beside Restart, and the results fit ${JSON.stringify(s)}`); await q.context().close();
  }
}

if (wants('motion')) {
  const p = await open({ game: true }); await p.click('[data-face="start"] [data-action="start"]'); await still(p);
  // The speed of what is seen, by frame, about the moment a flight is given another end.
  const speeds = (first, second, after) => p.evaluate(async ([a, b, after]) => {
    const act = ([n, v]) => m[n](v), W = document.querySelector('.mr-canvas').clientWidth, all = []; let was = null, at = -1; act(a); const t0 = performance.now();
    while (m.stats().moving || performance.now() - t0 < 200) { const t = await new Promise(requestAnimationFrame), v = m.view(); if (was) { let dx = v.x - was.v.x; dx -= Math.round(dx); all.push((Math.hypot(dx, v.y - was.v.y) * v.k + Math.abs(Math.log(v.k / was.v.k)) * W / 2) / Math.max(1, t - was.t)); } was = { t, v }; if (at < 0 && performance.now() - t0 > after) { at = all.length; act(b); } }
    return { before: all[at - 1], next: all.slice(at, at + 3), last: all.at(-1) };
  }, [first, second, after]);
  for (const [name, a, b, ms] of [['a neighbour', ['flyTo', 'FR'], ['flyTo', 'PL'], 350], ['a zoom on the way', ['flyTo', 'AU'], ['zoomBy', 2], 300]]) {
    await p.evaluate(() => m.resetView()); await still(p); const s = await speeds(a, b, ms); ok(s.before > 0.5 && s.next.every(v => v > s.before * 0.35), `a flight sent on to ${name} keeps its speed ${JSON.stringify(s)}`);
  }
  // Sent on just as another country comes under a mouse that is at rest.
  await p.evaluate(() => m.resetView()); await still(p); await p.mouse.move(p.rect.x + p.rect.width / 2, p.rect.y + p.rect.height / 2); await still(p);
  const met = await p.evaluate(async () => {
    m.flyTo('ZA'); const t0 = performance.now(); let was = m.stats().hovered, v = m.view(), t = t0;
    const speed = async () => { const n = await new Promise(requestAnimationFrame), w = m.view(), s = (Math.hypot(w.x - v.x, w.y - v.y) * w.k + Math.abs(Math.log(w.k / v.k)) * document.querySelector('.mr-canvas').clientWidth / 2) / Math.max(1, n - t); v = w; t = n; return s; };
    while (m.stats().moving || performance.now() - t0 < 200) { const step = await speed(), h = m.stats().hovered; if (h !== was && step > 0.5) { m.flyTo('BW'); return { step, next: await speed() }; } was = h; } return null; });
  ok(met && met.next > met.step * 0.35, 'also as another country comes under a resting mouse ' + JSON.stringify(met)); await p.mouse.move(5, 5);
  // Every order in turn, at its moment: the biggest change of speed from one frame to the next (px per ms), and how long the map goes on after the last.
  await p.evaluate(() => {
    window.press = (key, shiftKey) => document.querySelector('.mr-canvas').dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
    window.wheel = (deltaY, x = 640) => { const e = document.querySelector('.mr-canvas'), r = e.getBoundingClientRect(); e.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: r.x + x, clientY: r.y + 300, bubbles: true, cancelable: true })); };
    window.felt = async (from, orders, end = 'FJ') => {
      if (from) m.flyTo(from); else m.resetView(); await new Promise(r => setTimeout(r, 60)); while (m.stats().moving) await new Promise(requestAnimationFrame);
      const W = document.querySelector('.mr-canvas').clientWidth, todo = [...orders], first = m.view(); let t = await new Promise(requestAnimationFrame), v = first, u = [0, 0, 0], jolt = 0, peak = 0, since = 0; const t0 = performance.now();
      while (todo.length || m.stats().moving || performance.now() - since < 60) { while (todo.length && performance.now() - t0 >= todo[0][0]) { todo.shift()[1](); since = performance.now(); } const n = await new Promise(requestAnimationFrame), w = m.view(), dt = Math.max(1, n - t); let dx = w.x - v.x; dx -= Math.round(dx); const q = [dx * w.k / dt, (w.y - v.y) * w.k / dt, Math.log(w.k / v.k) * W / 2 / dt]; jolt = Math.max(jolt, Math.hypot(...q.map((a, i) => a - u[i]))); peak = Math.max(peak, Math.hypot(...q)); u = q; v = w; t = n; }
      return { jolt: +jolt.toFixed(2), peak: +peak.toFixed(2), after: Math.round(performance.now() - since), dx: (v.x - first.x) * v.k, zoom: v.k / first.k, sees: m.inView(end) };
    };
  });
  const cases = [
    ['a zoom button', () => felt(null, [[0, () => m.zoomBy(2)]]), 1.6, 800, r => close(r.zoom, 2, 0.01)],
    ['three quick presses of it', () => felt(null, [[0, () => m.zoomBy(2)], [90, () => m.zoomBy(2)], [180, () => m.zoomBy(2)]]), 1.8, 600, r => close(r.zoom, 8, 0.05)],
    ['in, and out again at once', () => felt(null, [[0, () => m.zoomBy(4)], [110, () => m.zoomBy(0.25)]]), 3, 600, r => close(r.zoom, 1, 0.01)],
    ['the wheel', () => felt(null, [0, 25, 50, 75].map(t => [t, () => wheel(-120)])), 2.6, 600, r => r.zoom > 2.5],
    ['the wheel, the mouse elsewhere', () => felt(null, [[0, () => wheel(-240, 200)], [90, () => wheel(-120, 1000)]]), 2.4, 600, r => r.zoom > 1.8],
    ['an arrow key', () => felt('FR', [[0, () => press('ArrowRight')]]), 0.5, 700, r => close(r.dx, 48, 0.6)],
    ['one held down', () => felt('FR', [0, 200, 233, 266, 300, 333].map(t => [t, () => press('ArrowRight')])), 0.6, 700, r => close(r.dx, 288, 1)],
    ['right, then left', () => felt('FR', [[0, () => press('ArrowRight', true)], [90, () => press('ArrowLeft', true)]]), 1.4, 700, r => close(r.dx, 0, 1)],
    ['a flight turned back', () => felt(null, [[0, () => m.flyTo('AU')], [350, () => m.resetView()]]), 2.6, 1100, r => close(r.zoom, 1, 0.001)],
    ['a flight to an answer at the map’s edge', () => felt(null, [[0, () => m.flyTo('FJ')]]), 2.4, 1450, r => r.peak > 2 && r.zoom > 5 && r.sees],
    ['one sent on, and on', () => felt(null, [[0, () => m.flyTo('FR')], [250, () => m.flyTo('JP')], [500, () => m.flyTo('BR')], [700, () => m.zoomBy(0.5)]], 'BR'), 2.8, 1100, r => r.peak > 1 && r.zoom > 1.2 && r.sees]
  ];
  for (const [name, run, jolt, after, right] of cases) { let r = await p.evaluate(run); for (let i = 0; i < 2 && !(r.jolt < jolt && r.after < after); i++) r = await p.evaluate(run);      // a late frame isn't the camera's
    ok(r.jolt < jolt && r.after < after && right(r), `${name}: no jolt, soon at rest, where it should be ${JSON.stringify(r)}`); }
  // Held against the edge, and back: no wait for what was asked beyond it.
  const edge = await p.evaluate(async () => { m.flyTo('NZ'); await new Promise(r => setTimeout(r, 60)); while (m.stats().moving) await new Promise(requestAnimationFrame); for (let i = 0; i < 40; i++) { press('ArrowDown', true); await new Promise(requestAnimationFrame); } const a = m.view().y; press('ArrowUp', true); await new Promise(r => setTimeout(r, 120)); return (a - m.view().y) * m.view().k; });
  ok(edge > 60, `keys held against the edge: the way back is answered at once (${Math.round(edge)}px in 120 ms)`);
  // Enter straight after an arrow key means what the key brought to the middle.
  const meant = await p.evaluate(async () => { const all = []; m.on('select', e => all.push(e.lon)); m.flyTo('DZ'); await new Promise(r => setTimeout(r, 60)); while (m.stats().moving) await new Promise(requestAnimationFrame); const x = m.view(); press('ArrowRight', true); press('Enter'); while (m.stats().moving) await new Promise(requestAnimationFrame); return { px: ((all[0] + 180) / 360 - x.x) * x.k, rest: (m.view().x - x.x) * x.k }; });
  ok(close(meant.px, 160, 1) && close(meant.rest, 160, 1), 'an arrow key and Enter at once: the place the key leads to ' + JSON.stringify(meant));
  // At rest as soon as what was asked for is done: a press then counts. In the page, by the frames' own clock, and again if none came in time.
  const counted = (act, from, to) => p.evaluate(async ([act, from, to]) => {
    const acts = { arrow: () => press('ArrowRight'), wheel: () => wheel(-120) }, e = document.querySelector('.mr-canvas'), r = e.getBoundingClientRect(); let heard = null; const off = m.on('select', () => { heard = true; });
    for (let n = 0; n < 6; n++) {
      m.flyTo('DZ'); await new Promise(f => setTimeout(f, 60)); while (m.stats().moving) await new Promise(requestAnimationFrame);
      acts[act](); const t0 = await new Promise(requestAnimationFrame); let t = t0; while (t - t0 < from) t = await new Promise(requestAnimationFrame); if (t - t0 > to) continue;
      heard = false; ['pointerdown', 'pointerup'].forEach(k => e.dispatchEvent(new PointerEvent(k, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }))); break;
    }
    off(); return heard;
  }, [act, from, to]);
  for (const [act, from, to] of [['arrow', 262, 300], ['wheel', 202, 240]]) { const heard = await counted(act, from, to); ok(heard === true, `${act}: a press as soon as its move is done counts ${heard}`); await asking(p); await still(p); }
  // At its limit the map is at rest: a click counts. On a flight Enter, like a click, does not.
  await asking(p); await p.evaluate(() => m.resetView()); await still(p); await picks(p); await p.evaluate(() => m.zoomBy(0.5)); await p.mouse.click(...await point(p, -50, -10)); ok((await picks(p))[0] === 'BR', 'zoomed out against the limit, a click still chooses'); await asking(p);
  await p.evaluate(() => { m.flyTo('AU'); }); await p.waitForTimeout(150); await p.evaluate(() => { press('ArrowRight'); press('Enter'); }); const none = await picks(p); await still(p); await p.evaluate(() => press('Enter')); ok(!none.length && (await picks(p)).length === 1, 'Enter on the way chooses nothing, and once there it does'); await asking(p); await still(p);
  // The map in hand: at once, whatever it was doing, and it stays with the pointer.
  await p.evaluate(() => { m.resetView(); }); await still(p); await p.evaluate(() => m.flyTo('BR')); await p.waitForTimeout(200); await p.mouse.move(500, 500); await p.mouse.down(); await p.mouse.move(510, 500, { steps: 2 }); await p.waitForTimeout(60); const h0 = await view(p); await p.mouse.move(610, 540, { steps: 4 }); await p.waitForTimeout(50); const h1 = await view(p); ok(close((h0.x - h1.x) * h1.k, 100, 2) && close((h0.y - h1.y) * h1.k, 40, 2) && h0.k === h1.k, 'taken in hand during a flight: it follows the pointer, and nothing else'); await p.waitForTimeout(120); await p.mouse.up(); await still(p);
  // A wrong answer out of view: the map goes there without a jolt, and the next question waits for it.
  let shown = null;                       // one from which the country asked for is out of view
  for (const a of ['BR', 'AU', 'CD', 'CA']) { await p.evaluate(i => m.flyTo(i), a); await still(p); if (await p.evaluate(i => { const r = PergamonMeridian.game.round; return i !== r.target && !r.results.has(i) && !m.inView(r.target); }, a)) { shown = { a, t: (await game(p)).target }; break; } }
  await p.mouse.click(p.rect.x + p.rect.width / 2, p.rect.y + p.rect.height / 2);
  const seen = shown && await p.evaluate(async ({ a, t }) => { const g = PergamonMeridian.game.round; if (g.results.get(t) !== 'incorrect') return a + ' was not the answer given'; let flew = false; while (g.phase === 'feedback') { await new Promise(requestAnimationFrame); if (g.phase !== 'feedback') break; flew = flew || m.stats().moving; if (flew && m.inView(t) && !m.stats().moving) { const at = m.view(); while (g.phase === 'feedback') await new Promise(requestAnimationFrame); return at.k > 0; } } return 'not there in time'; }, shown);
  ok(seen === true, 'a wrong answer: the one asked for, out of view, is there and at rest before the next question ' + JSON.stringify([shown, seen]));
  await p.evaluate(() => { m.resetView(); }); await still(p);
  await p.evaluate(() => { m.resetView(); m.flyTo('BR'); m.zoomBy(2); m.flyTo('JP'); m.zoomBy(0.5); m.flyTo('ZA'); m.resetView(); }); await still(p); ok(await p.evaluate(() => m.view().atMin), 'seven orders at once: it ends where the last one says');
  await p.context().close();
  const t = await open({ game: true }), took = {}; for (const to of ['europe', 'asia', 'south-america', 'states', 'countries']) took[to] = await t.evaluate(async to => { document.querySelector(`[data-mode="${to}"]`).click(); while (!m.stats().passing) await new Promise(requestAnimationFrame); const a = performance.now(); while (m.stats().passing) await new Promise(requestAnimationFrame); return Math.round(performance.now() - a); }, to);
  ok(Object.values(took).every(v => v > 820 && v < 2200) && took['south-america'] > took.asia + 100, 'from Quest to Quest: longer the farther it is ' + JSON.stringify(took)); await t.context().close();
  const q = await open({ game: true, motion: 'reduce' }); const still0 = await q.evaluate(() => ['.mr-cover', '.mr-fold', '.mr-chevron'].map(s => { const c = getComputedStyle(document.querySelector(s)); return c.animationName + ' ' + (c.transitionProperty === 'none' || c.transitionDuration === '0s'); }).join());
  ok(still0 === 'none true,none true,none true', 'reduced motion: cards, folds and arrows don’t move ' + still0); await q.context().close();
}

// From Quest to Quest: the land changes its colour evenly, frame by frame, as the map moves,
// and another Quest can be chosen on the way. No step of brightness between two frames may be
// larger than STEP; painted into the map in stages, as it once was, it took steps of 24 to 52.
if (wants('switch')) {
  const STEP = 14, SPOTS = [[3, 28], [67, 48], [105, 35], [-55, -10], [2.5, 46.5], [135, -25], [102, 62]];      // inland, away from any line
  const choose = (p, to) => p.evaluate(to => document.querySelector(`[data-mode="${to}"]`).click(), to);
  const watch = p => p.evaluate(spots => {
    const c = document.querySelector('.mr-canvas'), g = c.getContext('2d'); window.rows = []; window.watching = true;
    const f = () => { if (!watching) return; const s = m.stats(); rows.push({ e: s.emerged, layers: s.layers, passing: s.passing, card: !document.querySelector('[data-card]').hidden, v: spots.map(([a, b]) => { const q = m.screen(a, b); return q.x < 3 || q.y < 3 || q.x > c.width - 3 || q.y > c.height - 3 ? null : [...g.getImageData(q.x | 0, q.y | 0, 1, 1).data].slice(0, 3); }) }); requestAnimationFrame(f); };
    f();
  }, SPOTS);
  const seen = async (p, to) => { await p.waitForFunction(to => document.querySelector(`[data-mode="${to}"]`).getAttribute('aria-current') === 'true' && !m.stats().passing && !document.querySelector('[data-card]').hidden, to, { timeout: 15000 }); await still(p); return p.evaluate(() => { watching = false; return rows; }); };
  const jump = rows => { let most = [0]; rows.forEach((r, i) => r.v.forEach((c, j) => { const b = i && rows[i - 1].v[j]; if (c && b) { const d = Math.max(...c.map((x, n) => Math.abs(x - b[n]))); if (d > most[0]) most = [d, SPOTS[j].join(), i]; } })); return most; };
  const shades = (rows, j) => new Set(rows.filter(r => r.v[j]).map(r => r.v[j].join())).size;
  const at = p => p.evaluate(() => [m.stats().part, document.querySelector('[data-face="start"] h2').textContent, document.querySelector('[data-word="scope"]').textContent, document.querySelector('[data-mode][aria-current="true"]').dataset.mode].join());

  const p = await open({ game: true }); await p.waitForTimeout(600);
  for (const [to, is, moves] of [['europe', 'europe,Europe Quest,Europe,europe', 0], ['asia', 'asia,Asia Quest,Asia,asia', 1], ['africa', 'africa,Africa Quest,Africa,africa', 0], ['countries', ',Country Quest,World,countries', 4], ['states', 'US,US States Quest,United States,states', 1], ['countries', ',Country Quest,World,countries', 0]]) {
    if (moves === 1 && to === 'states') SPOTS[1] = [-104, 57];      // Canada: beyond the States, in view all the way
    await watch(p); await choose(p, to); const rows = await seen(p, to), j = jump(rows);
    ok(await at(p) === is && j[0] <= STEP && shades(rows, moves) > 6, `to ${to}: the land changes evenly, in ${shades(rows, moves)} shades, never more than ${j[0]} at once ${j.slice(1).join(' ')}`);
    ok(rows.every((r, i) => r.card === !r.passing || i < 3 || i > rows.length - 6) && rows[rows.length - 1].layers === 1, `to ${to}: the card when it is there, and one picture again ${JSON.stringify([rows.length, rows.map((r, i) => (r.card === !r.passing ? null : i)).filter(i => i !== null), rows[rows.length - 1].layers])}`);
  }
  // Answered countries give up their colours with the map that is left.
  await p.click('[data-action="start"]:visible'); await still(p);
  await p.evaluate(() => { const g = PergamonMeridian.game, r = g.round; ['FR', 'DZ', 'KZ', 'BR'].forEach((id, i) => { r.results.set(id, i % 2 ? 'incorrect' : 'correct'); m.setState(id, i % 2 ? 'incorrect' : 'correct', { flat: true }); }); }); await p.waitForTimeout(700); await still(p);
  await watch(p); await choose(p, 'africa'); await p.click('[data-action="leave"]'); let rows = await seen(p, 'africa'), j = jump(rows);
  ok(j[0] <= STEP + 6 && shades(rows, 4) > 8 && await p.evaluate(() => !m.countries().some(c => m.state(c.id))), `leaving answers: green and red fade too, ${shades(rows, 4)} shades, never more than ${j[0]} at once ${j.slice(1).join(' ')}`);
  // Chosen on the way: the last one counts, its card comes once, nothing jumps.
  for (const [list, gap, is] of [[['europe', 'asia'], 450, 'asia,Asia Quest,Asia,asia'], [['countries', 'asia'], 400, 'asia,Asia Quest,Asia,asia'], [['states', 'south-america', 'oceania', 'countries', 'europe'], 280, 'europe,Europe Quest,Europe,europe'], [['asia', 'africa', 'north-america', 'states', 'africa'], 40, 'africa,Africa Quest,Africa,africa']]) {
    await watch(p); for (const to of list) { await choose(p, to); await p.waitForTimeout(gap); } rows = await seen(p, list[list.length - 1]); j = jump(rows);
    const cards = rows.filter((r, i) => r.card && i && !rows[i - 1].card).length;
    ok(await at(p) === is && cards === 1 && j[0] <= STEP + 6 && Math.max(...rows.map(r => r.layers)) <= 3, `${list.join(', ')}, ${gap} ms apart: the last one, its card once, never more than ${j[0]} at once ${j.slice(1).join(' ')}`);
  }
  await p.click('[data-action="start"]:visible'); await still(p); ok(await p.evaluate(() => PergamonMeridian.game.round.total === 54 && m.stats().dots.length > 0), 'and its round is the Quest’s own');
  ok(!p.errs.length, 'no errors ' + p.errs.slice(0, 1)); await p.context().close();
  // One that is slow to load gives way to another, and says nothing afterwards.
  const l = await open({ game: true }); let free; const held = new Promise(r => { free = r; }); await l.context().route('**/geography/us/world.json', async r => { await held; await r.continue(); });
  await choose(l, 'states'); await l.waitForTimeout(500); const says = await l.locator('[data-note]').textContent(); await choose(l, 'europe'); await l.waitForFunction(() => m.stats().part === 'europe' && !m.stats().passing); free(); await l.waitForTimeout(700); await still(l);
  ok(/Loading/.test(says) && await at(l) === 'europe,Europe Quest,Europe,europe' && await l.locator('[data-note]').textContent() === '', 'another chosen while one loads: that one, and the first is forgotten'); await l.context().close();
  // Reduced motion: at once, and nothing in between.
  const q = await open({ game: true, motion: 'reduce' }); await watch(q); await choose(q, 'europe'); const quick = await seen(q, 'europe'); ok(quick.every(r => r.layers === 1 && (r.e === 0 || r.e === 1)) && await at(q) === 'europe,Europe Quest,Europe,europe', 'reduced motion: the other map at once'); await q.context().close();
  // A slow device: the picture isn't there on arrival (its painting is held up here). The round is begun and
  // answered, the map dragged and zoomed, another Quest pointed at, the theme changed: the answer shows all the
  // while, and in the end all is painted, once.
  for (const theme of [false, true]) {
    const s = await open({ game: true }), cdp = await s.context().newCDPSession(s); await s.waitForTimeout(500); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 14 });
    const late = await s.evaluate(async () => { document.querySelector('[data-mode="africa"]').click(); while (!m.stats().passing) await new Promise(requestAnimationFrame); while (m.stats().passing) await new Promise(requestAnimationFrame); const s = m.stats(); document.querySelector('.mr-begin').click(); ['DZ', 'EG', 'ZA'].forEach(id => m.setState(id, 'correct', { flat: true })); return [s.layers, s.sharp]; });
    await s.evaluate(() => { window.greens = []; const c = document.querySelector('.mr-canvas'), f = () => { const v = m.stats(), q = m.screen(3, 28), d = c.getContext('2d').getImageData(q.x | 0, q.y | 0, 1, 1).data; greens.push([v.layers, d[1] - d[0], v.sharp]); if (greens.length < 400) requestAnimationFrame(f); }; f(); });
    await s.evaluate(() => { document.querySelector('[data-mode="asia"]').dispatchEvent(new PointerEvent('pointerenter')); }); if (theme) await s.evaluate(() => { document.documentElement.dataset.mode = 'light'; });
    await s.mouse.move(500, 500); await s.mouse.down(); await s.mouse.move(560, 530, { steps: 3 }); await s.mouse.up(); await s.evaluate(() => m.zoomBy(1.3)); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await s.waitForTimeout(700); await still(s);
    const r = await s.evaluate(() => { const v = m.stats(), g = greens.map(x => x[1]), first = g.findIndex(x => x > 35); return { rest: [v.layers, v.raised.filter(id => id !== v.hovered).length, v.painted].join(), lost: first < 0 ? 'never green' : g.slice(first).some(x => x < 25), during: greens.filter(x => x[0] > 1 && x[1] > 35).length }; });
    // A new theme is the whole map's, also behind it on the next flight: the same water and land as on a page that opens in it.
    if (theme) {
      const seas = async p => p.evaluate(async () => { const c = document.querySelector('.mr-canvas'), g = c.getContext('2d'), out = [], at = (a, b) => { const q = m.screen(a, b); return q.x < 3 || q.y < 3 || q.x > c.width - 3 || q.y > c.height - 3 ? null : [...g.getImageData(q.x | 0, q.y | 0, 1, 1).data].slice(0, 3); }; out.push(at(-5, -20), at(20, 5)); document.querySelector('[data-mode="south-america"]').click(); while (!m.stats().passing) await new Promise(requestAnimationFrame); while (m.stats().passing) { const w = at(-18, -28); if (w) out.push(w); await new Promise(requestAnimationFrame); } return out; });
      const got = await seas(s), light = await open({ game: true, look: { palette: 'obsidian', mode: 'light' } }); await light.evaluate(() => { document.querySelector('[data-mode="africa"]').click(); }); await light.waitForFunction(() => m.stats().part === 'africa' && !m.stats().passing); await still(light); const want = await seas(light); await light.context().close();
      const near = (a, b) => a && b && a.every((v, i) => Math.abs(v - b[i]) < 14); ok(near(got[0], want[0]) && near(got[1], want[1]) && got.length > 8 && got.slice(2).every(w => w[2] > 120), 'a new theme while it is painted: its own water and land, there and on the next flight ' + JSON.stringify([got.slice(0, 2), want.slice(0, 2), got.slice(2).sort((a, b) => a[2] - b[2])[0]])); 
    }
    ok(late[0] === 2 && !late[1] && r.rest === '1,0,africa' && r.lost === false && (theme || r.during > 3) && !s.errs.length, `not painted on arrival${theme ? ', and a new theme' : ''}: begun, answered, dragged and zoomed, the answer stays and it comes to rest painted ${JSON.stringify([late, r])} ${s.errs.slice(0, 1)}`); await s.context().close();
  }
  // One loads after it was agreed to leave; another is chosen, and asks: the first no longer ends the round.
  const r = await open({ game: true }); let go_; const hold = new Promise(f => { go_ = f; }); await r.context().route('**/geography/us/world.json', async x => { await hold; await x.continue(); });
  await r.click('.mr-begin'); await r.evaluate(() => { PergamonMeridian.game.round.results.set('FR', 'correct'); }); await choose(r, 'states'); await r.click('[data-action="leave"]'); await r.waitForTimeout(400); await choose(r, 'europe'); go_(); await r.waitForTimeout(900);
  const kept = await r.evaluate(() => !m.stats().part && PergamonMeridian.game.round.results.size === 1 && document.querySelector('[data-dialog="leave"]').open); await r.click('[data-action="leave"]'); await r.waitForFunction(() => m.stats().part === 'europe' && !m.stats().passing); ok(kept, 'a question open: what was still loading waits for nothing and ends nothing'); await r.context().close();
  // Reduced motion asked for in a flight; the way there by real pointing, with answers on the map.
  const h = await open({ game: true }); await h.waitForTimeout(600); await h.click('.mr-begin'); await still(h); await h.evaluate(() => { PergamonMeridian.game.round.results.set('BR', 'incorrect'); ['BR', 'AR', 'FR'].forEach(id => m.setState(id, 'incorrect', { flat: true })); }); await h.waitForTimeout(900);
  await modes(h); await h.hover('[data-mode="south-america"]'); await h.waitForTimeout(700); await watch(h); await h.click('[data-mode="south-america"]'); await h.click('[data-action="leave"]'); rows = await seen(h, 'south-america'); j = jump(rows); const red = rows.slice(-1)[0].v[3];
  ok(j[0] <= STEP + 6 && red[0] < red[2] + 30, `pointed at with answers on the map: they fade, and none comes along, never more than ${j[0]} at once`);
  await choose(h, 'asia'); await h.waitForFunction(() => m.stats().passing); await h.waitForTimeout(150); await h.emulateMedia({ reducedMotion: 'reduce' }); await h.waitForTimeout(120); ok(await h.evaluate(() => !m.stats().passing && m.stats().layers === 1 && m.stats().part === 'asia'), 'reduced motion asked for on the way: there at once'); await h.context().close();
}

// The start card: the same for every Quest, in both modes, on every screen.
if (wants('start')) {
  const QUESTS = [['countries', 'Country Quest', '197 countries', ''], ['states', 'US States Quest', '50 states', 'Alaska and Hawaii are in their own frames.'], ['europe', 'Europe Quest', '45 countries', ''], ['asia', 'Asia Quest', '49 countries', ''], ['africa', 'Africa Quest', '54 countries', ''], ['north-america', 'North America Quest', '23 countries', 'The eastern Caribbean is also shown larger, in a frame.'], ['south-america', 'South America Quest', '12 countries', ''], ['oceania', 'Oceania Quest', '14 countries', '']];
  const card = p => p.evaluate(() => { const q = s => document.querySelector(s), box = s => q(s).getBoundingClientRect(), c = box('.mr-card--start'), s = box('.mr-stage'), b = box('.mr-begin'), cover = q('.mr-cover'), paths = [...document.querySelectorAll('.mr-globe path')].map(e => e.getAttribute('d') || '');
    return { name: q('.mr-title-name').textContent, size: q('.mr-title-size').textContent, begin: q('.mr-begin').textContent, extra: q('[data-word="extra"]').hidden ? '' : q('[data-word="extra"]').textContent, folded: !q('[data-how]').open, fits: c.left >= s.left && c.right <= s.right && c.top >= s.top && c.bottom <= s.bottom && cover.scrollHeight <= cover.clientHeight, line: box('.mr-title-name').height < 45, reach: b.height >= 44 && b.width >= 120, globe: box('.mr-globe').width, lit: paths[2].length, paths: paths.join('').length, bad: /NaN|Infinity/.test(paths.join('')), quest: paths[2].slice(0, 400) }; });
  for (const [size, mode, touch] of [[[1440, 900], 'dark'], [[1280, 640], 'light'], [[390, 844], 'light', true], [[360, 640], 'dark', true]]) {
    const p = await open({ game: true, size, touch, look: { palette: 'obsidian', mode } }), wrong = [], globes = new Set();
    for (const [to, name, count, extra] of QUESTS) {
      await p.evaluate(to => document.querySelector(`[data-mode="${to}"]`).click(), to); await p.waitForFunction(n => !document.querySelector('[data-card]').hidden && document.querySelector('.mr-title-name').textContent === n, name); await p.waitForTimeout(150); const early = await card(p); await p.waitForTimeout(1200); const c = await card(p); globes.add(c.quest);
      if (c.name !== name || c.size !== count || c.begin !== 'Begin Quest' || c.extra !== extra || !c.folded || !c.fits || !c.line || !c.reach || c.globe < 47 || !c.lit || c.bad || early.bad) wrong.push(JSON.stringify([to, c]).slice(0, 420));
      const words = await p.locator('[data-face="start"]').innerText(); if (words.split(/\s+/).length > 12) wrong.push(to + ' says too much: ' + words);
    }
    ok(!wrong.length && globes.size === 8, `${size.join(' × ')}, ${mode}: name, number, Begin Quest and a globe of its own for all eight ${wrong.slice(0, 2).join(' | ')}`);
    // How to play: folded, opened by a press; the button stays in reach, and it is folded again next time.
    await p.locator('.mr-how summary').scrollIntoViewIfNeeded(); await p.locator('.mr-how summary')[touch ? 'tap' : 'click'](); await p.waitForTimeout(350);
    const told = await p.locator('.mr-how').innerText(); await p.locator('.mr-begin').scrollIntoViewIfNeeded(); ok(/Your first choice counts/.test(told) && /that country/.test(told) && await p.locator('.mr-begin').isVisible(), `${size.join(' × ')}: how to play, when asked for`);
    await p.evaluate(() => scrollTo(0, 0)); await p.locator('.mr-begin')[touch ? 'tap' : 'click'](); await p.waitForFunction(() => PergamonMeridian.game.round); await p.waitForTimeout(400); ok(await p.locator('.mr-cover').isHidden() && !p.errs.length, 'Begin Quest begins it ' + p.errs.slice(0, 1)); await p.context().close();
  }
  // By the keyboard; a new mode of light; the globe turns to it, then stays a moment, and not at all with reduced motion.
  const p = await open({ game: true }); const lit = () => p.evaluate(() => getComputedStyle(document.querySelector('.mr-globe-sea')).fill), dark = await lit(); await p.waitForFunction(() => document.querySelector('[data-globe]').hasAttribute('data-rest'));
  const turned = await p.evaluate(async () => { const d = () => document.querySelector('.mr-globe-land').getAttribute('d'), a = d(); await new Promise(r => setTimeout(r, 400)); const rests = a === d(); document.querySelector('[data-mode="oceania"]').click(); while (document.querySelector('.mr-title-name').textContent !== 'Oceania Quest') await new Promise(requestAnimationFrame); const s = new Set(); for (let i = 0; i < 40; i++) { s.add(d()); await new Promise(requestAnimationFrame); } return [rests, s.size]; });
  ok(turned[0] && turned[1] > 15, 'the globe turns to the Quest, and rests there ' + turned.join());
  await p.evaluate(() => { document.documentElement.dataset.mode = 'light'; }); ok(await lit() !== dark, 'and takes on a new mode of light');
  await p.locator('.mr-begin').focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); const open_ = await p.evaluate(() => document.querySelector('[data-how]').open); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter'); ok(open_ && await p.evaluate(() => PergamonMeridian.game.round.phase === 'asking'), 'both by the keyboard'); await p.context().close();
  // Where Oceania's globe belongs: as it is drawn at once with reduced motion.
  let oceania = null; const belongs = async () => { if (!oceania) { const r = await open({ game: true, motion: 'reduce' }); await r.evaluate(() => document.querySelector('[data-mode="oceania"]').click()); await r.waitForFunction(() => document.querySelector('.mr-title-name').textContent === 'Oceania Quest' && !document.querySelector('[data-card]').hidden); oceania = await r.evaluate(() => document.querySelector('.mr-globe-land').getAttribute('d')); await r.context().close(); } return oceania; };
  // The instructions opened while it turns, where they take its place: folded again, it is where it belongs.
  const w = await open({ game: true, size: [1280, 640] }); await w.waitForTimeout(1300); const pose = () => w.evaluate(() => document.querySelector('.mr-globe-land').getAttribute('d'));
  await w.evaluate(() => document.querySelector('[data-mode="oceania"]').click()); await w.waitForFunction(() => document.querySelector('.mr-title-name').textContent === 'Oceania Quest'); await w.waitForTimeout(150); await w.click('.mr-how summary'); await w.waitForTimeout(200); const gone = await w.evaluate(() => !document.querySelector('.mr-globe').getClientRects().length); const there = await pose(); await w.click('.mr-how summary'); await w.waitForTimeout(100); ok(gone && await pose() === there && there === await belongs(), 'opened while it turns: the globe is where it belongs afterwards'); await w.context().close();
  const e = await open({ game: true }); await e.waitForTimeout(1300); await e.evaluate(() => document.querySelector('[data-mode="oceania"]').click()); await e.waitForFunction(() => document.querySelector('.mr-title-name').textContent === 'Oceania Quest'); await e.waitForTimeout(120); const turning = () => e.evaluate(() => document.querySelector('.mr-globe-land').getAttribute('d')), mid = await turning(); await e.emulateMedia({ reducedMotion: 'reduce' }); await e.waitForTimeout(80); const end = await turning(); await e.waitForTimeout(300); ok(mid !== end && end === await belongs() && await turning() === end, 'reduced motion asked for while it turns: there at once'); await e.context().close();
  const q = await open({ game: true, motion: 'reduce' }); const same = await q.evaluate(async () => { const d = () => document.querySelector('.mr-globe-land').getAttribute('d'), a = d(); await new Promise(r => setTimeout(r, 300)); return a.length > 100 && a === d(); }); ok(same, 'reduced motion: the globe is there at once'); await q.context().close();
}

// The results: the ring and the globe say what was answered, in the order asked; a whole round, a
// perfect one and one ended early are told apart; all eight Quests, four screens, both modes.
if (wants('results')) {
  const QUESTS = ['countries', 'states', 'europe', 'asia', 'africa', 'north-america', 'south-america', 'oceania'];
  const quest = async (p, to) => { await p.evaluate(to => document.querySelector(`[data-mode="${to}"]`).click(), to); await p.waitForFunction(to => !document.querySelector('[data-face="start"]').hidden && !document.querySelector('[data-card]').hidden && document.querySelector(`[data-mode="${to}"]`).getAttribute('aria-current') === 'true', to); };
  // A round by the game's own rules, told right or wrong by `plan`, then ended by its buttons.
  const play = (p, plan) => p.evaluate(plan => {
    const face = document.querySelector('[data-face]:not([hidden])'); face.querySelector('[data-action="start"]').click(); const r = PergamonMeridian.game.round, ids = PergamonMeridian.map.countries().map(c => c.id); let t = performance.now();
    const n = plan === 'perfect' || plan === 'complete' ? r.total : 7, wrong = i => plan !== 'perfect' && (i === 0 || i === 5), asked = [];
    for (let i = 0; i < n; i++) { if (i) r.advance(); asked.push([r.target, wrong(i) ? 'incorrect' : 'correct']); t += 4000; if (!wrong(i)) r.answer(r.target, t); else ids.some(id => id !== r.target && !r.results.has(id) && !r.answer(id, t).ignored); } r.pause(t);
    document.querySelector('[data-action="end"]').click(); document.querySelector('[data-action="finish"]').click(); return { asked, total: r.total };
  }, plan);
  const see = p => p.evaluate(() => { const q = s => document.querySelector(s), f = q('[data-face="results"]'), a = f.getBoundingClientRect(), s = q('.mr-stage').getBoundingClientRect(), c = q('.mr-cover'), kinds = k => [...document.querySelectorAll(`.mr-mark[data-kind="${k}"]`)], shown = e => !!e.getClientRects().length;
    // Where an arc begins and ends, clockwise from the top, as drawn.
    const ends = e => { const n = e.getTotalLength(), at = t => { const q = e.getPointAtLength(n * t); return (Math.atan2(q.x, -q.y) * 180 / Math.PI + 360) % 360; }; return [at(0.001), at(0.999)]; };
    return { outcome: f.dataset.outcome, title: q('[data-result="title"]').textContent, name: q('#mr-results-of').textContent, marks: [...document.querySelectorAll('.mr-mark')].map(e => e.dataset.kind).filter(k => k !== 'ray' && k !== 'streak'), streak: kinds('streak').map(e => ends(e)), turned: [...document.querySelectorAll('.mr-mark')].filter(e => !/ray|streak/.test(e.dataset.kind)).every((e, i, all) => { const [a, b] = ends(e), step = 360 / all.length; return a > i * step && b < (i + 1) * step && b - a > step * 0.6; }), rays: kinds('ray').length, gold: getComputedStyle(q('.mr-outcome')).color === getComputedStyle(q('.mr-figure--streak dd')).color, right: q('.mr-globe-right').getAttribute('d').length, wrong: q('.mr-globe-wrong').getAttribute('d').length, bad: /NaN|Infinity/.test(q('.mr-record').innerHTML), legend: shown(q('[data-legend]')), accuracy: q('[data-result="accuracy"]').textContent, time: q('[data-result="time"]').textContent, longest: q('[data-result="longest"]').textContent,
      fits: a.left >= s.left && a.right <= s.right && a.top >= s.top && a.bottom <= s.bottom && c.scrollHeight <= c.clientHeight, cut: [...f.querySelectorAll('dd, dt, p, h2')].filter(e => shown(e) && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent), reach: [...f.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 40), globe: q('.mr-record').getBoundingClientRect().width, focus: document.activeElement === f }; });
  for (const [size, mode, touch] of [[[1440, 900], 'dark'], [[1280, 640], 'light'], [[390, 844], 'light', true], [[320, 568], 'dark', true]]) {
    const p = await open({ game: true, size, touch, look: { palette: 'obsidian', mode } }), wrong = [];
    for (const to of QUESTS) { await quest(p, to); for (const plan of ['ended', 'complete', 'perfect']) {
      const { asked, total } = await play(p, plan); await p.waitForTimeout(120); const v = await see(p), want = [...asked.map(a => a[1]), ...Array(total - asked.length).fill('unanswered')], whole = plan !== 'ended', best = plan === 'perfect' ? total : plan === 'ended' ? 4 : Math.max(4, total - 6), from = plan === 'perfect' ? 0 : plan === 'ended' || total - 6 <= 4 ? 1 : 6;
      const right = v.marks.join() === want.join() && v.outcome === plan && v.title === { ended: 'Quest ended early', complete: 'Quest complete', perfect: 'Perfect Quest' }[plan] && v.longest === String(best) && v.turned && v.streak.length === 1 && Math.abs(v.streak[0][0] - from / total * 360) < 2.5 && Math.abs(v.streak[0][1] - (from + best) / total * 360) < 2.5 && (v.rays > 0) === whole && v.gold === whole && v.legend === (plan !== 'perfect') && (plan === 'perfect' ? !v.wrong && v.right > 50 : true) && !v.bad;
      if (!right || !v.fits || v.cut.length || !v.reach || v.globe < 60 || !v.focus) wrong.push(JSON.stringify([to, plan, Object.assign(v, { marks: v.marks.length })]));
    } }
    ok(!wrong.length && !p.errs.length, `${size.join(' × ')}, ${mode}: ended early, complete and perfect, all eight Quests: the ring in the order asked, the streak where it was, all in view ${wrong.length} ${wrong.slice(0, 2).join(' | ')} ${p.errs.slice(0, 1)}`); await p.context().close();
  }
  // The globe's colours, place by place: right, wrong and never answered; Alaska and Hawaii, which the map shows in frames, where they really are.
  const p = await open({ game: true });
  const colours = (to, given, places) => p.evaluate(async ([to, given, places]) => {
    document.querySelector('.mr-begin').click(); Object.entries(given).forEach(([id, r]) => PergamonMeridian.game.round.results.set(id, r)); document.querySelector('[data-action="end"]').click(); document.querySelector('[data-action="finish"]').click(); while (!document.querySelector('[data-globe-record]').hasAttribute('data-rest')) await new Promise(requestAnimationFrame);
    const [LON, LAT, near] = to, R = Math.PI / 180, svg = document.querySelector('.mr-record .mr-globe svg'), q = svg.createSVGPoint(), is = (n, a) => { const l = (a[0] - LON) * R, b = a[1] * R, c = LAT * R; q.x = 100 * near * Math.cos(b) * Math.sin(l); q.y = -100 * near * (Math.sin(b) * Math.cos(c) - Math.cos(b) * Math.sin(c) * Math.cos(l)); return svg.querySelector('.mr-globe-' + n).isPointInFill(q); };
    return places.map(a => ['right', 'wrong', 'quest', 'land'].filter(n => is(n, a)).join('+')).join();
  }, [to, given, places]);
  const world = await colours([18, 16, 1], { DZ: 'correct', TD: 'incorrect' }, [[3, 28], [18.5, 15], [30, 27], [-20, 0]]); ok(world === 'right+quest,wrong+quest,quest,', 'Algeria right, Chad wrong, Egypt not answered, the sea ' + world);
  await quest(p, 'states'); const states = await colours([-112, 48, 1.35], { 'US-AK': 'correct', 'US-HI': 'incorrect', 'US-CO': 'incorrect' }, [[-153, 65], [-155.5, 19.6], [-105.5, 39], [-98.3, 38.5], [-106, 56]]); ok(states === 'right+quest,wrong+quest,wrong+quest,quest,land', 'Alaska right, Hawaii and Colorado wrong, Kansas not answered, Canada no part of it ' + states);
  // Alaska's border isn't where the map's frame has it, in the Pacific at about 110° west, 13° north.
  const stray = await p.evaluate(() => (document.querySelector('.mr-record .mr-globe-borders').getAttribute('d').match(/-?[\d.]+ -?[\d.]+/g) || []).filter(v => { const [x, y] = v.split(' ').map(Number); return Math.hypot(x - 4.6, y - 77.4) < 18; }).length); ok(stray === 0, 'the states: no border in the open sea ' + stray);
  // Put away, or left for another Quest, while it all still moves: the globe comes to rest unseen.
  const rests = () => p.evaluate(async () => { const g = document.querySelector('[data-globe-record]'), d = () => g.querySelector('.mr-globe-land').getAttribute('d'); await new Promise(r => setTimeout(r, 450)); const a = d(); await new Promise(r => setTimeout(r, 250)); return g.hasAttribute('data-rest') && a === d(); });
  await quest(p, 'asia'); await play(p, 'complete'); await p.waitForTimeout(100); await p.click('[data-action="look"]'); ok(await rests() && await p.isHidden('[data-card]'), 'View map while it moves: the globe rests');
  await p.click('[data-action="restart"]'); await still(p); await p.evaluate(() => { document.querySelector('[data-action="end"]').click(); }); await p.waitForTimeout(100); await quest(p, 'oceania'); ok(await rests() && await p.isHidden('[data-face="results"]') && await text(p, '#mr-quest') === 'Oceania Quest', 'another Quest while it moves: its own card, and nothing left over');
  await quest(p, 'states'); await play(p, 'perfect'); await p.waitForTimeout(1500);
  // View map: all of it to look about, nothing to answer; then again from the start.
  await p.click('[data-action="look"]'); await still(p); const v0 = await view(p); await p.mouse.move(600, 450); await p.mouse.wheel(0, -600); await still(p); await p.mouse.down(); await p.mouse.move(680, 500, { steps: 4 }); await p.mouse.up(); await still(p); const v1 = await view(p); ok(v1.k > v0.k * 1.2 && (await game(p)).phase === 'done' && (await game(p)).done === 50, 'View map: moved and zoomed at will, the round as it was');
  await p.click('[data-action="restart"]'); await still(p); ok((await game(p)).done === 0 && await p.isHidden('[data-card]'), 'and Restart begins another'); ok(!p.errs.length, 'no errors ' + p.errs.slice(0, 1)); await p.context().close();
  // Played again at once, while the first card still moves; a new theme on it.
  const a = await open({ game: true }); await quest(a, 'oceania'); await play(a, 'complete'); await a.waitForTimeout(200); await play(a, 'ended'); await a.evaluate(() => { document.documentElement.dataset.mode = 'light'; }); await a.waitForTimeout(1800); const w = await see(a); ok(w.outcome === 'ended' && !w.rays && w.marks.length === 14 && w.wrong > 0, 'one round straight after another: only the last is shown'); await a.context().close();
  const q = await open({ game: true, motion: 'reduce' }); await quest(q, 'africa'); await play(q, 'perfect'); const calm = await q.evaluate(async () => { const d = () => document.querySelector('.mr-globe-right').getAttribute('d'), x = d(); await new Promise(r => setTimeout(r, 300)); return [x === d() && x.length > 100, [...document.querySelectorAll('.mr-mark')].every(e => getComputedStyle(e).animationName === 'none'), getComputedStyle(document.querySelector('.mr-record'), '::before').animationName]; }); ok(calm.join() === 'true,true,none', 'reduced motion: all there at once ' + calm);
  await q.context().close();
}

// The cards' globes turned by hand: any way, running on, then slowly by themselves; what is lit and
// coloured stays with its land; nothing about them moves, and neither do the page and the map.
if (wants('globe')) {
  const START = '[data-globe]', RECORD = '[data-globe-record]', EUROPE = [17, 53, 1.9];
  const quest = async (p, to) => { await p.evaluate(to => document.querySelector(`[data-mode="${to}"]`).click(), to); await p.waitForFunction(to => !document.querySelector('[data-face="start"]').hidden && !document.querySelector('[data-card]').hidden && document.querySelector(`[data-mode="${to}"]`).getAttribute('aria-current') === 'true', to); };
  const end = (p, given) => p.evaluate(given => { document.querySelector('.mr-begin').click(); const r = PergamonMeridian.game.round; Object.entries(given).forEach(([id, v]) => r.results.set(id, v)); document.querySelector('[data-action="end"]').click(); document.querySelector('[data-action="finish"]').click(); }, given);
  const rest = (p, h) => p.waitForFunction(h => document.querySelector(h).hasAttribute('data-rest'), h);
  const land = (p, h) => p.evaluate(h => document.querySelector(h + ' .mr-globe-land').getAttribute('d'), h);
  const about = (p, h) => p.evaluate(h => { const g = document.querySelector(h); return [...g.querySelectorAll('.mr-globe-rim, .mr-globe-sea, .mr-globe-shade, .mr-globe-ticks')].map(e => e.outerHTML).join('') + (h === '[data-globe-record]' ? document.querySelector('[data-ring]').innerHTML : ''); }, h);
  const middle = async (p, h) => { const b = await p.locator(h + ' .mr-globe-grip').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b.width / 2]; };
  // Dragged from the middle by part of the radius, held still, then let go: no run-on.
  const drag = async (p, h, x, y, { fling = false } = {}) => { const [X, Y, r] = await middle(p, h); await p.mouse.move(X, Y); await p.mouse.down(); await p.mouse.move(X + x * r, Y + y * r, { steps: 6 }); if (!fling) await p.waitForTimeout(350); await p.mouse.up(); };
  // What is drawn at a point of the globe, in parts of its radius, y upwards.
  const drawn = (p, h, points) => p.evaluate(([h, points]) => { const svg = document.querySelector(h + ' svg'), q = svg.createSVGPoint(); return points.map(([x, y]) => { q.x = 100 * x; q.y = -100 * y; return ['right', 'wrong', 'quest', 'land'].find(n => { const e = svg.querySelector('.mr-globe-' + n); return e && e.isPointInFill(q); }) || 'sea'; }).join(); }, [h, points]);
  const calm = async p => JSON.stringify([await view(p), await p.evaluate(() => [scrollX, scrollY, document.querySelector('.mr-cover').scrollTop])]);

  // Where places come to be, by the arithmetic of a globe: seen from over (18, 16), dragged by an
  // angle to the side (about the upright) and down (about the level).
  const turnedTo = (place, from, side, down, near = 1) => { const R = Math.PI / 180, l = (place[0] - from[0]) * R, b = place[1] * R, c = from[1] * R; let x = Math.cos(b) * Math.sin(l), y = Math.sin(b) * Math.cos(c) - Math.cos(b) * Math.sin(c) * Math.cos(l), z = Math.sin(b) * Math.sin(c) + Math.cos(b) * Math.cos(c) * Math.cos(l); if (side) [x, z] = [x * Math.cos(side) + z * Math.sin(side), z * Math.cos(side) - x * Math.sin(side)]; if (down) [y, z] = [y * Math.cos(down) - z * Math.sin(down), z * Math.cos(down) + y * Math.sin(down)]; return z > 0.05 ? [x * near, y * near] : null; };
  const q = await open({ game: true, motion: 'reduce' }), a = Math.asin(0.5), at = [18, 16], given = { DZ: 'correct', TD: 'incorrect', US: 'correct', BR: 'incorrect' };
  const spots = { DZ: [3, 28], TD: [18.5, 15], EG: [30, 27], BR: [-52, -10], sea: [-25, 0], GL: [-42, 72] };
  const look = async (h, side, down) => { const e = Object.entries(spots).map(([k, v]) => [k, turnedTo(v, at, side, down)]).filter(v => v[1]); return [e.map(v => v[0]).join(), await drawn(q, h, e.map(v => v[1]))]; };
  const dress = await about(q, START); await drag(q, START, 0.5, 0); const s1 = await look(START, a, 0); await quest(q, 'europe'); await quest(q, 'countries'); await drag(q, START, 0, 0.5); const s2 = await look(START, 0, a);
  ok(s1.join(' ') === 'DZ,TD,EG,BR,sea,GL quest,quest,quest,quest,sea,land' && s2.join(' ') === 'DZ,TD,EG,BR,sea,GL quest,quest,quest,quest,sea,land', 'start: dragged to the side and down, every place where a globe has it ' + [s1, s2].join(' | '));
  ok(await about(q, START) === dress, 'its edge, marks and shading stay');
  ok(await q.evaluate(() => { const s = n => getComputedStyle(document.querySelector('[data-globe] .mr-globe-' + n)), t = document.querySelectorAll('.mr-globe-ticks'), [on, off] = t[0].getAttribute('stroke-dasharray').split(' ').map(Number); return s('land').fill !== s('quest').fill && t.length === 1 && t[0].getAttribute('pathLength') / (on + off) === 50; }), '50 marks, on the start card alone');
  await quest(q, 'europe'); const near = EUROPE[2], EU = { FR: [2.5, 47], PL: [19.5, 52], TR: [33, 39], DZ: [3, 32], sea: [-12, 50] };
  await drag(q, START, 0.5, 0); const eu = Object.values(EU).map(v => turnedTo(v, EUROPE, Math.asin(0.5 / near), 0, near)), r0 = await drawn(q, START, eu); ok(r0 === 'quest,quest,land,land,sea', 'nearer, too: Europe dragged to the side, every place where a globe has it ' + r0);
  await quest(q, 'countries'); await end(q, given); const ring = await about(q, RECORD); await drag(q, RECORD, 0.5, 0); const r1 = await look(RECORD, a, 0);
  ok(r1.join(' ') === 'DZ,TD,EG,BR,sea,GL right,wrong,quest,wrong,sea,land' && await about(q, RECORD) === ring, 'results: each answer’s colour stays with its country, and the ring stays ' + r1.join(' '));
  const now = await land(q, RECORD); await q.waitForTimeout(2600); ok(await land(q, RECORD) === now, 'reduced motion: turned by hand, and nothing by itself');
  await drag(q, RECORD, -0.6, 0.3, { fling: true }); await q.waitForTimeout(60); const let_ = await land(q, RECORD); await q.waitForTimeout(300); ok(let_ !== now && await land(q, RECORD) === let_, 'nor does it run on'); ok(!q.errs.length, 'no errors ' + q.errs.slice(0, 1)); await q.context().close();

  // As it opens all land is gold; once a Quest is chosen, only its own places are, on every way there.
  const PLACES = { FR: [2.5, 47, 'europe'], PL: [19.5, 52, 'europe'], UA: [31, 49, 'europe'], CN: [103, 35, 'asia'], IN: [78, 22, 'asia'], TR: [33, 39, 'asia'], DZ: [3, 28, 'africa'], TD: [18.5, 15, 'africa'], ZA: [23, -30, 'africa'], EG: [30, 27, 'africa'], EH: [-9.8, 26.6], CA: [-106, 56, 'north-america'], MX: [-102, 24, 'north-america'], US: [-98.3, 38.5, 'north-america'], AK: [-153, 65, 'north-america'], GL: [-42, 72], NI: [-85, 13, 'north-america'], BR: [-52, -10, 'south-america'], AR: [-65, -35, 'south-america'], AU: [134, -25, 'oceania'], NZ: [170.5, -44, 'oceania'], NC: [165.5, -21.4], PG: [143.5, -6, 'oceania'], ID: [113.5, -1, 'asia'] };
  const VIEWS = { countries: [18, 16, 1], states: [-112, 48, 1.35], 'europe': [17, 53, 1.9], 'asia': [88, 30, 1.15], 'africa': [17, 2, 1.25], 'north-america': [-94, 43, 1.2], 'south-america': [-61, -21, 1.25], 'oceania': [152, -20, 1.2] };
  for (const mode of ['dark', 'light']) {
    const o = await open({ game: true, motion: 'reduce', look: { palette: 'obsidian', mode } }), wrong = [];
    const golds = to => o.evaluate(([places]) => { const svg = document.querySelector('[data-globe] svg'), q = svg.createSVGPoint(), fill = n => getComputedStyle(svg.querySelector('.mr-globe-' + n)).fill, gold = fill('quest'); return places.map(([x, y]) => { q.x = 100 * x; q.y = -100 * y; const n = ['quest', 'land'].find(n => svg.querySelector('.mr-globe-' + n).isPointInFill(q)); return !n ? 'sea' : fill(n) === gold ? 'gold' : 'plain'; }); }, [seen(to).map(k => turnedTo(PLACES[k], VIEWS[to], 0, 0, VIEWS[to][2]))]);
    const seen = to => Object.keys(PLACES).filter(k => { const t = turnedTo(PLACES[k], VIEWS[to], 0, 0, VIEWS[to][2]); return t && Math.hypot(...t) < 0.97; });
    const own = (to, k) => (to === 'countries' ? !!PLACES[k][2] : to === 'states' ? k === 'US' || k === 'AK' : PLACES[k][2] === to), check = async (to, how) => { const got = await golds(to), want = seen(to).map(k => (own(to, k) ? 'gold' : 'plain')); if (got.join() !== want.join() || !want.includes('gold') || !want.includes('plain')) wrong.push(`${how} ${to}: ${seen(to).map((k, i) => k + ' ' + got[i])}`); };
    const opening = await golds('countries'); ok(opening.length > 6 && opening.every(g => g === 'gold'), `${mode}: as it opens, all land is gold ${opening}`);
    if (mode === 'light') { let go_; const hold = new Promise(f => { go_ = f; }); await o.context().route('**/geography/us/world.json', async x => { await hold; await x.continue(); }); await o.evaluate(() => { document.querySelector('[data-mode="states"]').click(); }); await o.waitForTimeout(100); await o.evaluate(() => { document.querySelector('[data-mode="countries"]').click(); }); await check('countries', 'chosen while another loads'); go_(); await o.waitForTimeout(300); }
    await o.evaluate(() => document.querySelector('[data-mode="countries"]').click()); await check('countries', 'chosen where it is');
    for (const to of ['states', 'europe', 'asia', 'africa', 'north-america', 'south-america', 'oceania', 'countries']) { await quest(o, to); await check(to, 'to'); }
    await quest(o, 'africa'); await end(o, { DZ: 'correct' }); await o.click('[data-face="results"] [data-action="start"]'); await quest(o, 'europe').catch(() => 0); if (await o.isVisible('[data-action="leave"]')) await o.click('[data-action="leave"]'); await quest(o, 'africa'); await check('africa', 'played again, left and back to');
    ok(!wrong.length && !o.errs.length, `${mode}: every Quest’s own places are gold and no others, also from one to another and after playing ${wrong.slice(0, 2).join(' | ')}`); await o.context().close();
  }

  // With motion: the pointer's shape, the run-on, and round by itself.
  const p = await open({ game: true });
  for (const h of [START, RECORD]) {
    const name = h === START ? 'start' : 'results'; if (h === RECORD) await end(p, given); await rest(p, h); await still(p); const was = await calm(p), dress = await about(p, h), shape = () => p.evaluate(h => getComputedStyle(document.querySelector(h + ' .mr-globe-grip')).cursor, h), open_ = await shape(), [X, Y, r] = await middle(p, h);
    await p.mouse.move(X, Y); await p.mouse.down(); const held = await shape(); await p.mouse.move(X + 0.3 * r, Y, { steps: 3 }); await p.waitForTimeout(2300); const a0 = await land(p, h); await p.waitForTimeout(300); const kept = a0 === await land(p, h); await p.mouse.up(); ok(open_ === 'grab' && held === 'grabbing' && await shape() === 'grab' && kept, `${name}: grab, grabbing while held, and held still it stays ${[open_, held, kept]}`);
    await drag(p, h, 0.6, 0.1, { fling: true }); const changes = await p.evaluate(async h => { const e = document.querySelector(h + ' .mr-globe-land'), d = () => e.getAttribute('d'), wait = ms => new Promise(r => setTimeout(r, ms)), out = []; for (let i = 0; i < 2; i++) { const a = d(); await wait(120); out.push(a !== d()); } await wait(1300); const a = d(); await wait(250); out.push(a === d()); await wait(1900); const b = d(); await wait(400); out.push(b !== d()); return out; }, h);
    ok(changes.join() === 'true,true,true,true', `${name}: let go it runs on, comes to rest, and after a while goes round by itself ${changes}`);
    ok(await calm(p) === was && await about(p, h) === dress && await p.isVisible('[data-card]') && (h === START ? !(await p.evaluate(() => PergamonMeridian.game.round)) : (await game(p)).phase === 'done'), `${name}: the map, the page and what is about the globe stay, and no button is pressed`);
  }
  // Let go over a button: it isn't pressed. Beside the globe nothing is held.
  await p.click('[data-face="results"] [data-action="start"]'); await quest(p, 'asia'); if (await p.isVisible('[data-dialog="leave"]')) await p.click('[data-dialog="leave"] .is-primary'); await rest(p, START); const [X, Y, r] = await middle(p, START), b = await p.locator('.mr-begin').boundingBox();
  await p.mouse.move(X, Y); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); const kept = await p.isVisible('.mr-begin'); await p.mouse.move(X + r * 0.8, Y - r * 0.8); ok(kept && await p.evaluate(([x, y]) => !document.elementFromPoint(x, y).closest('.mr-globe-grip'), [X + r * 0.8, Y - r * 0.8]), 'let go over Begin Quest: not begun; only the sphere is held');
  // Turned away, then another Quest: it turns there from where it is. Begun: nothing is drawn any more.
  await drag(p, START, 0.7, 0.7); await quest(p, 'oceania'); await rest(p, START); const w = await open({ game: true, motion: 'reduce' }); await quest(w, 'oceania'); ok(await land(p, START) === await land(w, START), 'another Quest after it was turned: where that belongs, north up'); await w.context().close();
  await p.click('.mr-begin'); await p.waitForTimeout(400); const count = await p.evaluate(async () => { let n = 0; const o = new MutationObserver(m => { n += m.length; }); document.querySelectorAll('.mr-globe').forEach(g => o.observe(g, { subtree: true, attributes: true, attributeFilter: ['d'] })); await new Promise(r => setTimeout(r, 2600)); o.disconnect(); return n; }); ok(count === 0 && !p.errs.length, 'put away, nothing is drawn ' + count + p.errs.slice(0, 1)); await p.context().close();

  // Taken hold of on the way to another Quest: a tap lets it go on; turned, it is the hand's, but still as large as it should be.
  for (const [name, dx] of [['a tap', 0], ['a drag', 0.5]]) {
    const o = await open({ game: true }); await quest(o, 'europe'); await rest(o, START); const span = () => o.evaluate(() => document.querySelector('[data-globe] .mr-globe-lines').getAttribute('d')), [X, Y, r] = await middle(o, START);
    await o.evaluate(() => document.querySelector('[data-mode="countries"]').click()); await o.waitForFunction(() => document.querySelector('.mr-title-name').textContent === 'Country Quest' && !document.querySelector('[data-globe]').hasAttribute('data-rest') && !document.querySelector('[data-card]').hidden); await o.waitForTimeout(150);
    await o.mouse.move(X, Y); await o.mouse.down(); if (dx) await o.mouse.move(X + dx * r, Y, { steps: 5 }); else await o.mouse.move(X + 2, Y + 1); const early = await o.evaluate(() => document.querySelector('[data-globe]').hasAttribute('data-rest')); await o.waitForTimeout(150); await o.mouse.up(); await o.waitForTimeout(1500);
    // The whole globe: its grid reaches as far as its edge, and no farther.
    const far = Math.max(...(await span()).split(/[ML]/).filter(Boolean).map(v => Math.hypot(...v.split(' ').map(Number)))), at = await drawn(o, START, [turnedTo([18.5, 15], [18, 16], 0, 0)]);
    ok(far > 97 && far < 101 && early === !!dx && (dx || at === 'quest') && !o.errs.length, `${name} while it turns to a Quest: the globe is as large as it should be ${[far.toFixed(1), early, at]}`); await o.context().close();
  }

  // Held at its side until the turn is over, then moved a little: it goes on from there, without a jump.
  const k = await open({ game: true }); await quest(k, 'europe'); await rest(k, START); const [kx, ky, kr] = await middle(k, START); await k.evaluate(() => document.querySelector('[data-mode="countries"]').click()); await k.waitForFunction(() => document.querySelector('.mr-title-name').textContent === 'Country Quest' && !document.querySelector('[data-globe]').hasAttribute('data-rest') && !document.querySelector('[data-card]').hidden);
  await k.mouse.move(kx + 0.5 * kr, ky); await k.mouse.down(); await rest(k, START); await k.waitForTimeout(100); await k.mouse.move(kx + 0.5 * kr + 1, ky); await k.mouse.move(kx + 0.5 * kr + 2, ky); await k.waitForTimeout(100); const EDGE = [[-13.5, 14.5], [-21, 14.5]].map(v => turnedTo(v, [18, 16], 0, 0)), side = await drawn(k, START, EDGE); await k.mouse.up(); ok(side === 'quest,sea', 'held through a turn and moved a little: no jump ' + side); await k.context().close();

  // By touch: the sphere turns and the page stays; beside it the page scrolls as ever.
  const t = await open({ game: true, size: [390, 640], touch: true }); await rest(t, START); const c = await t.context().newCDPSession(t), send = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
  const swipe = async (x, y, dy) => { await send('touchStart', [[x, y]]); for (let i = 1; i <= 8; i++) { await send('touchMove', [[x, y + dy * i / 8]]); await t.waitForTimeout(16); } await send('touchEnd', []); await t.waitForTimeout(400); };
  const [tx, ty, tr] = await middle(t, START), y0 = await t.evaluate(() => scrollY), before = await land(t, START); await swipe(tx, ty + tr * 0.4, -tr * 0.9); const y1 = await t.evaluate(() => scrollY), after = await land(t, START); const title = await t.locator('.mr-title-name').first().boundingBox(); await swipe(title.x + title.width / 2, title.y + title.height / 2, -120); const y2 = await t.evaluate(() => scrollY + document.querySelector('.mr-cover').scrollTop);
  ok(before !== after && y1 === y0 && y2 > y1, 'by touch: a swipe on the sphere turns it, one beside it scrolls the page ' + [y0, y1, y2]); ok(!t.errs.length && !(await t.evaluate(() => PergamonMeridian.game.round)), 'and begins nothing'); await t.context().close();
}

await browser.close();
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
