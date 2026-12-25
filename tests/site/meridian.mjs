// Meridian in a browser: the map by itself (input, choosing, labels), Country Quest,
// layout and themes.
// Needs the local development server and an installed Playwright (lib.mjs).
//
//   node tests/site/meridian.mjs [part …]     desktop, fly, named, touch, play, side, round, taps, look, states, quest (all by default)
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
  g = await game(p); await go(p, g.target); await p.focus('.mr-canvas'); await p.keyboard.down('Enter');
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
  // Label Style: at once, in the middle of a round, and kept.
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
    await p.click('[data-action="modes"]'); const on = await p.isVisible('[data-dialog="modes"]') && await p.locator('[data-dialog="modes"] .mr-mode').count() === 2; await close(); await p.waitForTimeout(80);
    ok(on && !await p.isVisible('[data-dialog="modes"]') && await state() === was, `Game Modes: the two; ${how} puts it away, and the round is as it was`);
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
  ok(await text(p, '[data-result="streak"]') === String(run) && await text(p, '[data-result="longest"]') === String(best), `the results have both streaks (${run}, ${best})`);
  ok(g.phase === 'done' && g.correct === right, `round complete: ${right} right`);
  ok(await p.evaluate(w => w.every(([id, s]) => m.state(id) === s), [...want]) && await p.evaluate(() => ['GL', 'EH', 'PR'].every(i => m.state(i) === null)), 'every result still on the map, and none on the territories');
  const shown = {}; for (const k of ['summary', 'correct', 'incorrect', 'accuracy', 'time']) shown[k] = await text(p, `[data-result="${k}"]`);
  ok(/^\s*Country Quest\s+Round complete/.test(await text(p, '[data-face="results"]')), 'the results name the mode');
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
    const r = await p.evaluate(() => { document.querySelector('[data-face="start"]').hidden = true; const f = document.querySelector('[data-face="results"]'); f.hidden = false; f.querySelector('[data-result="summary"]').textContent = 'You found 100 of 197 countries. The 97 you missed are red on the map.'; f.querySelectorAll('dd').forEach(d => { d.textContent = '1:02:09'; }); const a = f.getBoundingClientRect(), s = document.querySelector('.mr-stage').getBoundingClientRect(); return { fits: a.top >= s.top && a.bottom <= s.bottom, left: Math.round(s.bottom - a.bottom) }; });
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
  ok((await text(p, '[data-prompt]')) === 'Find Country' && await text(p, '[data-stat="question"]') === 'Question 1 of 197' && await text(p, '[data-word="scope"]') === 'World' && await text(p, '#mr-help [data-word]') === 'country' && /197 countries/.test(await text(p, '[data-word="intro"]')) && await p.evaluate(() => m.countries().length) === 244, 'back in Country Quest every word and place is the world’s');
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
    ok(/^\s*US States Quest\s+Round complete/.test(results) && (phone ? summary === 'You found every state.' : summary.startsWith(`You found ${right} of 50 states. The ${50 - right} you missed`)) && await text(q, '[data-result="accuracy"]') === Math.floor(right / 50 * 100) + '%' && await text(q, '[data-stat="complete"]') === '100%', 'the results: ' + summary);
    ok(await q.evaluate(w => w.every(([id, s]) => m.state(id) === s) && m.stats().labels.every(l => /^(US-|~)/.test(l.id)), [...want]), 'every answer on the map, and no land named but the country’s');
    ok(!q.errs.length, 'no errors ' + q.errs.slice(0, 1)); await q.context().close();
  }
}

await browser.close();
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
