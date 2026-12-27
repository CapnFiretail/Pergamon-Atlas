// Ricochet in the browser, in five parts that don't depend on each other:
//   layout    six widths in both modes, and every palette: the arena's size, the
//             scoreboard, where the settings stand (beside the arena only when it
//             keeps its size), contrast
//   scores    the scoreboard at sixty sizes in both themes and game modes: names and scores
//             up to three digits whole and clear of each other and of the tanks
//   settings  the panel beside the arena and as a pop-out: what is folded away, Tank
//             Style and colours changed in a match without touching it, mode, sound, focus, pausing and going on,
//             the window made narrower; all three styles against the hit box
//   powers    the Power Ups view: each switched on and off, all at once, remembered, by
//             keyboard, as a pop-out; every power-up driven over and used by its key; no
//             development control left, nothing archived loaded
//   play      two players on one keyboard by real keys, ten at once; a kill, a self-hit and a draw,
//             scores, banners, the next arena; Restart Round, pausing, blur; Atlas AI
//             against real keys; 120 steps a second; reduced motion
// Needs the local development server; nothing leaves the machine.
//
//   node tests/site/ricochet.mjs [layout|scores|settings|powers|play] [folder for pictures]
//
// Without a name all five run.
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const args = process.argv.slice(2);
const part = ['layout', 'scores', 'settings', 'powers', 'play'].includes(args[0]) ? args.shift() : null;
const shots = args[0];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const browser = await chromium.launch();

// Power-ups are off but where a test asks for them.
const NONE = { off: ['scatter', 'burst', 'pierce', 'seeker', 'beam', 'shield', 'mirror', 'dial', 'overdrive', 'ghost', 'switch', 'mines', 'smoke', 'wrecker'] };
async function page(width, height, mode, opts, powers = NONE) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height } }, opts));
  await ctx.addInitScript(m => localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m })), mode);
  await ctx.addInitScript(v => { if (!localStorage.getItem('pa-ricochet-powers')) localStorage.setItem('pa-ricochet-powers', v); }, JSON.stringify(powers));
  await ctx.route(u => !u.href.startsWith(SITE) && !/fonts\.(googleapis|gstatic)\.com/.test(u.host), r => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|googlesyndication/.test(m.text())) errors.push(m.text()); });
  await p.goto(SITE + '/games/ricochet/');
  await p.waitForSelector('.page-heading-frame');
  await p.waitForTimeout(200);
  return { p, ctx, errors };
}
const D = (p, f, a) => p.evaluate(f, a);
const state = p => D(p, () => { const d = PergamonRicochet.debug, s = d.state(); return { page: d.phase(), phase: s.phase, mode: s.mode, round: s.round, score: s.score.slice(), tanks: s.tanks.map(t => ({ x: t.x, y: t.y, a: t.a, v: t.v, alive: t.alive })), shells: s.shells.map(b => b.owner), arena: JSON.stringify([s.arena.east, s.arena.south]) }; });
const until = (p, f, a, timeout = 8000) => p.waitForFunction(f, a, { timeout }).then(() => true, () => false);
const begun = p => until(p, () => PergamonRicochet.debug.phase() === 'playing');   // the band's highlight slides first
const live = p => until(p, () => PergamonRicochet.debug.state().phase === 'live');
const bar = p => D(p, () => [0, 1].map(i => document.querySelector(`[data-name="${i}"]`).textContent + ' ' + document.querySelector(`[data-stat="${i}"]`).textContent));
// An open field with the tanks put where the test wants them.
const place = (p, a, b) => D(p, ([a, b]) => {
  const s = PergamonRicochet.debug.state();
  s.arena.walls = s.arena.walls.slice(0, 4); s.arena.cells = s.arena.cells.map(c => c.map(() => s.arena.walls)); s.shells = [];
  Object.assign(s.tanks[0], { v: 0, w: 0 }, a); Object.assign(s.tanks[1], { v: 0, w: 0 }, b);
}, [a, b]);

if (!part || part === 'layout') {
  for (const [w, h] of [[1920, 1080], [1440, 900], [1100, 800], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
    const { p, ctx, errors } = await page(w, h, m);
    const g = await D(p, () => {
      const r = s => document.querySelector(s).getBoundingClientRect().toJSON();
      return { over: document.documentElement.scrollWidth - innerWidth, h1: [...document.querySelectorAll('h1')].map(e => e.textContent), ws: r('.arcade-workspace'), field: r('.arcade-field'), card: r('.arcade-card'), restart: r('[data-action="restart-round"]'), settings: r('[data-action="settings"]'), panel: r('.ricochet-settings'), where: document.querySelector('[data-game]').dataset.panel, reserve: Math.min((innerHeight - 356) * 1010 / 610, r('.arcade-workspace').width - 34),
        stats: [...document.querySelectorAll('.arcade-stat')].map(e => e.getBoundingClientRect().toJSON()), vh: innerHeight, px: document.querySelector('.ricochet-canvas').width, sidebars: document.querySelectorAll('.game-page aside').length };
    });
    const a = `${w}px ${m}`;
    ok(g.over <= 0 && g.h1.join() === 'Ricochet', `${a}: one heading, no sideways scrolling`);
    ok(Math.abs(g.field.width / g.field.height - 1010 / 610) < 0.02 && g.field.left >= g.ws.left && g.field.right <= g.ws.right, `${a}: the arena keeps its shape in the panel (${Math.round(g.field.width)} × ${Math.round(g.field.height)})`);
    const right = g.where === 'side' ? g.panel.right : g.field.right;
    ok(Math.abs((g.field.left + right) - (g.ws.left + g.ws.right)) < 2, `${a}: centred in the panel`);
    ok(Math.abs(g.field.width - Math.max(320, g.reserve)) < 3 || g.field.width >= g.ws.width - 34, `${a}: the arena as large as it is without the settings`);
    ok(g.where === (w >= 1440 ? 'side' : 'pop') && (g.where === 'side' ? g.panel.left >= g.field.right && g.panel.right <= g.ws.right && g.settings.width === 0 : g.panel.width === 0 && g.settings.width >= 44), `${a}: settings ${g.where === 'side' ? 'beside the arena, no button' : 'under their button'}`);
    ok(Math.abs(g.stats[0].width - g.stats[1].width) < 1 && g.stats[1].right - g.stats[0].left > g.field.width * (w >= 768 ? 0.7 : 0.6), `${a}: two equal score cards over most of the width (${Math.round(g.stats[0].width)}px each)`);
    ok(g.stats.every(s => s.bottom <= g.field.top && s.right <= g.restart.left) && g.stats[0].right <= g.stats[1].left && (g.where === 'side' || (g.restart.right <= g.settings.left && g.settings.right <= g.ws.right)), `${a}: scores, then Restart Round, then Settings, above it`);
    ok(g.restart.height >= 43 && (g.where === 'side' || g.settings.height >= 43), `${a}: buttons of 44px`);
    ok(g.card.top >= g.field.top - 1 && g.card.bottom <= g.field.bottom + 1, `${a}: the start card fits the arena`);
    if (w >= 1100) ok(g.field.bottom <= g.vh && g.field.width * g.field.height > g.vh * w * 0.25, `${a}: the whole arena in the window, its largest part`);
    ok(errors.length === 0 && g.px >= Math.floor(g.field.width) - 2, `${a}: sharp, no script errors ${errors.join(' ')}`);
    if (shots) await p.screenshot({ path: `${shots}/start-${w}-${m}.png` });
    await ctx.close();
  }
  // Every palette and mode: walls stand out from the floor, and both from no fixed colour.
  const looks = new Set();
  for (const palette of ['obsidian', 'sapphire', 'emerald', 'copper']) for (const m of ['dark', 'light']) {
    const { p, ctx } = await page(1100, 800, m);
    await D(p, v => { document.documentElement.dataset.palette = v; }, palette);   // guests can't choose one
    await p.waitForTimeout(60);
    const c = await D(p, () => {
      const cv = document.querySelector('.ricochet-canvas'), g = cv.getContext('2d'), k = cv.width / 1010;
      const at = (x, y) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
      const lum = c => { const [r, gr, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
      const floor = at(30, 30), wall = at(530, 2.8);
      const [x, y] = [lum(floor), lum(wall)].sort((a, b) => b - a);
      return { floor, wall, ratio: (x + 0.05) / (y + 0.05) };
    });
    looks.add(c.floor.join() + c.wall.join());
    ok(c.ratio > 3.5, `${palette} ${m}: walls against the floor ${c.ratio.toFixed(1)}:1`);
    await ctx.close();
  }
  ok(looks.size === 8, 'each palette and mode has its own arena');
}

if (!part || part === 'scores') {
  // ── The scoreboard at every size: names and numbers whole, nothing over anything ─────
  const sizes = [[1920, 1080], [1440, 900], [1440, 780], [1366, 768], [1536, 730], [1280, 720], [1366, 650], [1280, 600], [1024, 768], [1000, 700], [768, 1024], [390, 800], [360, 780]];
  for (let h = 580; h <= 1000; h += 20) sizes.push([1440, h]);
  for (let w = 340; w <= 1300; w += 40) sizes.push([w, 800]);
  const look = p => D(p, () => {
    const R = n => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); }, box = s => document.querySelector(s).getBoundingClientRect(), bad = [];
    const over = (a, b) => a.width && b.width && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 6 && b.top < a.bottom - 6;   // (a line's box is taller than its letters)
    let tank = 0;
    for (const i of [0, 1]) {
      const card = box(`.ricochet-stat[data-side="${i}"]`), num = document.querySelector(`[data-stat="${i}"]`), n = R(document.querySelector(`[data-name="${i}"]`)), t = box(`[data-portrait="${i}"]`), kept = num.textContent;
      tank = t.width;
      for (const score of ['0', '88', '188']) {
        num.textContent = score;
        const v = R(num), name = R(document.querySelector(`[data-name="${i}"]`)), tk = box(`[data-portrait="${i}"]`);
        if (over(name, v) || over(name, tk) || over(v, tk) || [name, v, tk].some(b => b.width && (b.left < card.left || b.right > card.right)) || !name.width) bad.push(`side ${i} at ${score}`);
      }
      num.textContent = kept;
      if (!n.width) bad.push('no name');
    }
    const r = box('.ricochet-restart'), s = box('.arcade-stats'), f = box('.arcade-field');
    if (r.left < s.right || r.right > f.right + 1 || r.width < 43 || document.documentElement.scrollWidth > innerWidth) bad.push('the buttons');
    return { bad, tank: Math.round(tank), wide: Math.round(s.width), size: getComputedStyle(document.querySelector('.ricochet-stat')).fontSize };
  });
  // The page's sidebar moves for a moment when the window changes a lot.
  const settled = p => D(p, async () => { const w = () => document.querySelector('.arcade-stats').getBoundingClientRect().width, wait = () => new Promise(r => setTimeout(r, 30)); for (let was = -1, same = 0, i = 0; same < 3 && i < 60; i++) { await wait(); const now = w(); same = now === was ? same + 1 : 0; was = now; } });
  for (const theme of ['dark', 'light']) for (const mode of ['ai', 'two']) {
    const { p, ctx, errors } = await page(1440, 900, theme);
    ok(await D(p, () => document.documentElement.dataset.mode) === theme, `${theme}, ${mode}`);
    await p.click(`.ricochet-settings label:has(input[value="${mode}"][name="ricochet-mode"])`);
    const bad = [], steps = new Map();
    for (const [w, h] of sizes) {
      await p.setViewportSize({ width: w, height: h }); await settled(p);
      const g = await look(p); steps.set(g.wide, g.tank);
      if (g.bad.length) bad.push(`${w}x${h} (${g.wide}): ${g.bad}`);
      if (g.wide > 650 && (g.tank !== 83 || g.size !== '52px')) bad.push(`${w}x${h}: not as approved`);
      if (shots && sizes.indexOf(sizes.find(x => x[0] === w && x[1] === h)) < 13) await p.locator('.arcade-bar').screenshot({ path: `${shots}/bar-${theme}-${mode}-${w}x${h}.png` });
    }
    const tanks = [...steps].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    ok(!bad.length, `${theme}, ${mode}: names and scores up to 188 clear at ${sizes.length} sizes ${bad.slice(0, 4).join('; ')}`);
    ok(tanks.every((t, i) => !i || t >= tanks[i - 1]) && [0, 45, 54, 83].every(t => tanks.includes(t)), `${theme}, ${mode}: the tanks shrink, then go (${[...new Set(tanks)]})`);
    ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
    await ctx.close();
  }
}

if (!part || part === 'play') {
  // ── Two players by real keys ────────────────────────────────────────────
  const { p, ctx, errors } = await page(1440, 900, 'dark');
  ok(await D(p, () => document.querySelector('[data-action="restart-round"]').disabled), 'before a match there is no round to restart');
  await p.click('[data-action="two"]'); await begun(p);
  let s = await state(p);
  ok(s.mode === 'two' && s.page === 'playing' && s.phase === 'ready' && await p.textContent('[data-banner]') === 'Round 1', 'Two Players: round 1, a count-in');
  await p.keyboard.down('w');
  await p.waitForTimeout(200);
  ok(JSON.stringify((await state(p)).tanks) === JSON.stringify(s.tanks), 'nobody moves in it');
  await live(p);
  await place(p, { x: 150, y: 150, a: 0 }, { x: 850, y: 450, a: Math.PI });
  await p.waitForTimeout(250);
  ok((await state(p)).tanks[0].x > 170, 'a key held through the count-in drives at Go');
  await p.keyboard.up('w');
  await place(p, { x: 150, y: 150, a: 0 }, { x: 850, y: 450, a: Math.PI });
  await D(p, () => { const m = PergamonRicochet.debug.state(); m.tanks.forEach(t => m.items.push({ id: 'mines', x: t.x, y: t.y, age: 1 })); });
  await until(p, () => PergamonRicochet.debug.state().tanks.every(t => t.special));
  for (const k of ['w', 'd', 'ArrowUp', 'ArrowLeft', 'q', 'm', 'e', 'n']) await p.keyboard.down(k);
  await p.waitForTimeout(300);
  s = await state(p);
  ok(s.tanks[0].v > 100 && s.tanks[1].v > 100 && s.tanks[0].a > 0.4 && Math.abs(s.tanks[1].a) < Math.PI - 0.4, 'eight keys at once: both drive and turn');
  ok(s.shells.includes(0) && s.shells.includes(1), 'and both have fired');
  let laid = await D(p, () => { const m = PergamonRicochet.debug.state(); return m.mines.map(q => q.owner).sort().join() + ' ' + m.tanks.map(t => t.special.ammo).join(); });
  ok(laid === '0,1 1,1' && s.shells.length === 2, 'and both have left a mine, one for a held key, besides the shot each fired');
  for (const k of ['w', 'd', 'ArrowUp', 'ArrowLeft', 'q', 'm', 'e', 'n']) await p.keyboard.up(k);
  await D(p, () => { const m = PergamonRicochet.debug.state(); m.mines = []; m.tanks.forEach(t => { t.special = null; }); });
  await place(p, { x: 150, y: 150, a: 0 }, { x: 850, y: 450, a: Math.PI });
  await p.keyboard.down('s'); await p.keyboard.down('ArrowDown'); await p.waitForTimeout(250);
  s = await state(p);
  ok(s.tanks[0].x < 140 && s.tanks[1].x > 860, 'S and ↓ reverse');
  await p.keyboard.up('s'); await p.keyboard.up('ArrowDown');
  await place(p, { x: 150, y: 150, a: 0 }, { x: 850, y: 450, a: Math.PI });
  await p.keyboard.down('q'); await p.waitForTimeout(900);
  ok((await state(p)).shells.length === 1, 'holding the fire key fires once');
  await p.keyboard.up('q');

  // ── A kill, the next round, the score kept ──────────────────────────────
  await place(p, { x: 300, y: 300, a: 0 }, { x: 600, y: 300, a: 0 });
  s = await state(p);
  await p.keyboard.press('q');
  ok(await until(p, () => PergamonRicochet.debug.state().phase === 'over'), 'a hit ends the round');
  ok((await bar(p)).join() === 'Player 1 1,Player 2 0' && await p.textContent('[data-banner]') === 'Player 1 scores', 'the point and the banner are Player 1’s');
  ok(/Player 1 scores. 1–0/.test(await p.textContent('[data-announce]')), 'and announced');
  ok(await until(p, () => PergamonRicochet.debug.state().round === 2, null, 3000), 'the next round starts by itself');
  let n = await state(p);
  ok(n.arena !== s.arena && n.score.join() === '1,0' && n.tanks.every(t => t.alive), 'in a new arena, the score kept');
  await live(p);
  await place(p, { x: 300, y: 300, a: Math.PI }, { x: 900, y: 80, a: 0 });
  await p.keyboard.press('q');
  ok(await until(p, () => PergamonRicochet.debug.state().phase === 'over') && (await bar(p)).join() === 'Player 1 1,Player 2 1', 'your own shell coming back gives the other the point');
  await until(p, () => PergamonRicochet.debug.state().round === 3 && PergamonRicochet.debug.state().phase === 'live');
  await place(p, { x: 300, y: 300, a: 0 }, { x: 600, y: 312, a: Math.PI });
  await D(p, () => { for (const k of ['q', 'm']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
  ok(await until(p, () => PergamonRicochet.debug.state().phase === 'over') && await p.textContent('[data-banner]') === 'Draw' && (await bar(p)).join() === 'Player 1 1,Player 2 1', 'both at once: a draw, no point');

  await until(p, () => PergamonRicochet.debug.state().round === 4 && PergamonRicochet.debug.state().phase === 'live');
  await place(p, { x: 350, y: 80, a: 0 }, { x: 560, y: 80, a: 0 });
  await p.keyboard.press('q');
  await until(p, () => PergamonRicochet.debug.state().phase === 'over');
  ok(await D(p, () => { const b = document.querySelector('[data-banner]').getBoundingClientRect(), f = document.querySelector('.arcade-field').getBoundingClientRect(); return b.top > (f.top + f.bottom) / 2 && b.bottom < f.bottom; }), 'the banner keeps off tanks at the top');

  // ── Restart Round, pausing, blur, Settings ──────────────────────────────
  await until(p, () => PergamonRicochet.debug.state().round === 5 && PergamonRicochet.debug.state().phase === 'live');
  s = await state(p);
  await p.keyboard.down('w');
  await p.click('[data-action="restart-round"]');
  n = await state(p);
  ok(n.arena !== s.arena && n.round === 5 && n.score.join() === '2,1' && n.page === 'playing', 'Restart Round: a new arena, the same round and score');
  await live(p); await p.waitForTimeout(200);
  ok((await state(p)).tanks[0].v > 50, 'a key still held goes on driving');
  await D(p, () => window.dispatchEvent(new Event('blur')));
  await p.waitForTimeout(300);
  ok((await state(p)).tanks[0].v === 0, 'leaving the window lets it go');
  await p.keyboard.up('w');
  await p.keyboard.press('p');
  const t0 = await D(p, () => PergamonRicochet.debug.ticks());
  await p.waitForTimeout(250);
  ok((await state(p)).page === 'paused' && await D(p, () => PergamonRicochet.debug.ticks()) === t0 && await p.isVisible('[data-action="play"]') && !(await p.isVisible('[data-action="two"]')), 'P pauses: nothing moves');
  if (shots) await p.screenshot({ path: `${shots}/paused.png` });
  ok(await D(p, () => { const r = q => document.querySelector(q).getBoundingClientRect(), f = r('.arcade-field'), c = r('.arcade-card'), t = document.querySelector('.arcade-card-title'); return Math.abs(c.width - f.width) < 2 && c.height < f.height * 0.6 && parseFloat(getComputedStyle(t).fontSize) > 50 && !/\d/.test(document.querySelector('.arcade-card').innerText); }), 'paused: a band across the arena, large, without the scores');
  await p.click('.arcade-field', { position: { x: 5, y: 5 } }); await p.keyboard.press(' ');
  ok((await state(p)).page === 'playing' && await p.isHidden('[data-overlay]'), 'Space plays on');
  await p.keyboard.press('p');
  await p.click('.arcade-card [data-action="restart"]'); await begun(p);
  ok((await state(p)).page === 'playing' && (await state(p)).round === 5, 'the band’s Restart Round too');
  await p.keyboard.press('p');
  await p.click('[data-action="restart-round"]');
  ok((await state(p)).page === 'playing' && (await state(p)).round === 5, 'Restart Round while paused plays on');
  const c0 = await D(p, () => [PergamonRicochet.debug.ticks(), performance.now()]);
  await p.waitForTimeout(1500);
  const c1 = await D(p, () => [PergamonRicochet.debug.ticks(), performance.now()]);
  const rate = (c1[0] - c0[0]) / (c1[1] - c0[1]) * 1000;
  ok(Math.abs(rate - 120) < 6, `120 steps a second (${rate.toFixed(1)})`);
  await p.click('.ricochet-settings label:has(input[value="ai"])');
  ok((await state(p)).mode === 'two' && (await state(p)).page === 'playing' && await p.isVisible('[data-action="change-mode"]'), 'choosing another mode asks first: the match goes on');
  await p.click('[data-action="change-mode"]');
  ok((await bar(p)).join() === 'Player 1 0,Atlas AI 0' && (await state(p)).mode === 'ai', 'Atlas AI: a new match at 0–0');

  // ── Atlas AI against somebody who drives and shoots with real keys ──────
  let moved = 0, frames = 0, prev = null, most = 0;
  const end = Date.now() + 26000;
  while (Date.now() < end) {
    const k = ['w', 'a', 'd', 'w'][frames++ % 4];
    await p.keyboard.down(k); await p.waitForTimeout(160); await p.keyboard.up(k);
    if (frames % 5 === 0) await p.keyboard.press('q');
    const q = await state(p);
    if (prev && prev.round === q.round) moved += Math.hypot(q.tanks[1].x - prev.tanks[1].x, q.tanks[1].y - prev.tanks[1].y);
    prev = q; most = Math.max(most, await D(p, () => PergamonRicochet.debug.effects()));
    if (shots && frames === 14) await p.screenshot({ path: `${shots}/atlas-ai.png` });
  }
  ok(prev.round >= 3 && prev.score[0] + prev.score[1] >= 2 && moved > 800, `Atlas AI plays rounds one after another (round ${prev.round}, ${prev.score.join('–')}, drove ${Math.round(moved)})`);
  ok((await bar(p)).join() === `Player 1 ${prev.score[0]},Atlas AI ${prev.score[1]}`, 'the bar agrees with the match');
  ok(most < 800, `effects stay within their caps (${most})`);
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();

  // ── Reduced motion; the theme changed in a match ────────────────────────
  const q = await page(1100, 800, 'light', { reducedMotion: 'reduce' });
  await q.p.click('[data-action="two"]');
  await live(q.p);
  await place(q.p, { x: 300, y: 300, a: 0 }, { x: 600, y: 300, a: 0 });
  await q.p.keyboard.press('q');
  await until(q.p, () => PergamonRicochet.debug.state().phase === 'over');
  ok(await D(q.p, () => PergamonRicochet.debug.effects()) < 12, 'reduced motion: no debris');
  await D(q.p, () => { document.documentElement.dataset.mode = 'dark'; });
  await q.p.waitForTimeout(80);
  ok(await D(q.p, () => { const cv = document.querySelector('.ricochet-canvas'), k = cv.width / 1010; return cv.getContext('2d').getImageData(30 * k, 580 * k, 1, 1).data[0]; }) < 80, 'the arena changes with the theme at once');
  ok(q.errors.length === 0, `no script errors ${q.errors.join(' ')}`);
  await q.ctx.close();
}

if (!part || part === 'settings') {
  const box = p => D(p, () => { const r = document.querySelector('.arcade-field').getBoundingClientRect(); return [r.width, r.height].map(Math.round).join(); });
  const focus = p => D(p, () => document.activeElement.className);
  // ── Beside the arena ────────────────────────────────────────────────────
  const { p, ctx, errors } = await page(1440, 900, 'dark');
  await p.click('.ricochet-settings label:has(input[value="two"])');
  ok((await bar(p)).join() === 'Player 1 0,Player 2 0' && await p.isHidden('[data-change]') && await D(p, () => document.querySelector('[data-action="two"]').classList.contains('is-chosen')), 'before a match a mode is simply chosen');
  await p.click('[data-action="two"]');
  await live(p);
  const arena0 = await state(p), size = await box(p);
  await D(p, () => { PergamonRicochet.debug.state().score[0] = 4; });
  await p.keyboard.down('ArrowUp');
  ok(await D(p, async () => { const uses = [...document.querySelectorAll('.game-icon use')].map(u => u.getAttribute('href')), d = new DOMParser().parseFromString(await (await fetch('/images/icons/controls.svg')).text(), 'image/svg+xml'); return uses.length >= 8 && uses.every(u => u.startsWith('/images/icons/controls.svg#') && d.getElementById(u.split('#')[1])); }), 'every icon used is in the shared set');
  // ── Folded away until asked for ─────────────────────────────────────────
  const open = f => D(p, f => { const b = document.querySelector(`[data-fold="${f}"]`), e = document.getElementById(b.getAttribute('aria-controls')); return !e.inert && b.getAttribute('aria-expanded') === 'true' && e.getBoundingClientRect().height > 40; }, f);
  ok(!(await open('help')) && !(await open('more')) && await p.isHidden('[data-view="powers"]'), 'the controls, the tanks’ looks and the power-ups start out of the way');
  ok(await D(p, () => { const r = s => document.querySelector(s).getBoundingClientRect(), q = r('.ricochet-settings'), [h, s, g] = ['[data-fold="help"]', '[data-action="sound"]', '[data-fold="more"]'].map(r); return h.right <= s.left && s.right <= g.left && g.left - s.right < 6 && q.right - g.right < 16 && g.top - q.top < 24 && Math.min(h.height, s.height, g.height) >= 44; }), '?, sound, then the gear in the corner');
  ok(await D(p, () => { const v = document.querySelector('[data-view="main"]'); return [...v.querySelectorAll('.game-label')].map(e => e.textContent).join() === 'Game Mode,Match Configuration,Creation Labs' && [...v.querySelectorAll('.ricochet-row')].map(e => e.firstElementChild.textContent + (e.classList.contains('is-soon') ? '*' : '')).join() === 'Power Ups,Arena*,Power-Up Lab*,Arena Lab*' && ![...v.querySelectorAll('.is-soon')].some(e => e.matches('button, a, [tabindex]')) && v.querySelector('#ricochet-more [data-colors]') !== null && document.querySelector('.ricochet-settings').scrollHeight <= document.querySelector('.ricochet-settings').clientHeight; }), 'the sections in their order, Coming Soon only said, nothing to scroll');
  await p.click('[data-fold="help"]'); await p.waitForTimeout(300);
  ok(await open('help') && /Special\s*E\s*N/.test(await p.innerText('#ricochet-help')) && /arcade-field/.test(await focus(p)), '? unfolds the controls of both players, the match keeping its keys');
  await p.click('[data-fold="more"]'); await p.waitForTimeout(300);
  ok(await open('more') && !(await open('help')), 'the gear unfolds in its place');
  await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowUp');
  const ids = ['simple', 'roundel', 'rally'], looks = new Set();
  const look = () => D(p, () => { const c = document.querySelector('[data-portrait="0"]'); return c.toDataURL(); });
  for (const id of [...ids.slice(1), ids[0]]) {
    await p.click(`.ricochet-settings label:has(input[value="${id}"])`);
    const s = await state(p);
    ok(await D(p, () => PergamonRicochet.debug.design()) === id && s.page === 'playing' && s.arena === arena0.arena && s.round === 1 && s.score[0] === 4 && /arcade-field/.test(await focus(p)), `${id}: chosen in the match, which goes on, keys and all`);
    looks.add(await look());
  }
  ok(looks.size === 3 && await D(p, () => [...document.querySelectorAll('input[name="ricochet-tank"]')].map(i => i.value).join()) === 'simple,roundel,rally', 'three tank styles, and only those');
  await p.keyboard.up('ArrowUp');
  await p.keyboard.down('w'); await p.waitForTimeout(150); await p.keyboard.up('w');
  ok(await D(p, () => PergamonRicochet.debug.state().tanks[0].x) !== arena0.tanks[0].x || await D(p, () => PergamonRicochet.debug.state().tanks[0].y) !== arena0.tanks[0].y, 'and the tank drives');
  await D(p, () => document.querySelector('input[value="simple"]').focus());
  await p.keyboard.press('ArrowDown');
  ok(await D(p, () => PergamonRicochet.debug.design()) === 'roundel' && await D(p, () => document.activeElement.value) === 'roundel', 'by keyboard the focus stays in the panel');
  await p.keyboard.press('Escape'); await p.waitForTimeout(260);
  ok(!(await open('more')) && await D(p, () => document.activeElement.dataset.fold) === 'more' && (await state(p)).page === 'playing', 'Escape folds it away again, focus on the gear');
  await p.click('[data-action="sound"]');
  ok(await D(p, () => localStorage.getItem('pa-ricochet-sound')) === 'off' && await D(p, () => document.querySelector('[data-action="sound"]').getAttribute('aria-pressed')) === 'false' && (await state(p)).page === 'playing', 'sound off, without pausing');
  // ── Colours: an opponent's never Player 1's ────────────────────────────────
  const colour = (side, id) => p.click(`[data-color-row="${side}"] label:has(input[value="${id}"])`);
  const worn = () => D(p, () => [0, 1].map(i => { const c = getComputedStyle(document.querySelector(`.ricochet-stat[data-side="${i}"]`)).getPropertyValue('--livery'); return Object.keys(PergamonRicochet.art.TANKS).find(k => PergamonRicochet.art.rgb(PergamonRicochet.art.TANKS[k].body) === c.trim()); }).join() + ' ' + [...document.querySelectorAll('[data-colors] input:checked')].map(i => i.value).join());
  await p.click('[data-fold="more"]'); await p.waitForTimeout(260);
  const face = await look();
  await colour(0, 'green');
  ok(await worn() === 'green,blue green,blue' && await look() !== face && (await state(p)).arena === arena0.arena && (await state(p)).page === 'playing', 'Player 1 green in the match: the score card with it');
  await colour(0, 'blue');
  ok(await worn() === 'blue,green blue,green', 'taking Player 2’s colour trades them');
  await colour(1, 'yellow');
  await p.click('.ricochet-settings label:has(input[value="ai"])'); await p.click('[data-action="change-mode"]');
  ok(await worn() === 'blue,green blue,green' && /Atlas AI/.test(await p.innerText('[data-color-row="1"]')), 'Atlas AI has its own, never Player 1’s');
  await colour(1, 'red');
  await p.click('.ricochet-settings label:has(input[value="two"])'); await p.click('[data-action="change-mode"]');
  ok(await worn() === 'blue,yellow blue,yellow', 'each keeps its colour through a change of mode');
  await p.click('.ricochet-settings label:has(input[value="ai"])');
  await p.click('.ricochet-settings label:has(input[value="two"][name="ricochet-mode"])');
  ok(await p.isHidden('[data-change]') && (await state(p)).mode === 'two', 'choosing the mode being played again takes the question back');
  ok(await box(p) === size, 'the arena never changed size');
  await p.reload(); await p.waitForTimeout(300);
  ok(await D(p, () => PergamonRicochet.debug.design()) === 'roundel', 'the design is remembered');
  ok(await worn() === 'blue,red blue,red', 'and the colours');

  await D(p, () => localStorage.setItem('pa-ricochet-tank', 'rally')); await p.reload(); await p.waitForTimeout(300);
  ok(await D(p, () => PergamonRicochet.debug.design() + document.querySelector('input[name="ricochet-tank"]:checked').value) === 'rallyrally', 'so is Rally');
  await D(p, () => localStorage.setItem('pa-ricochet-tank', 'bitshift')); await p.reload(); await p.waitForTimeout(300);
  ok(await D(p, () => PergamonRicochet.debug.design()) === 'simple', 'a style there is not: the first');

  // The defaults, what was kept before them, and the trade when both opponents are blue.
  const wear = async kept => { await D(p, k => k ? localStorage.setItem('pa-ricochet-colors', k) : localStorage.removeItem('pa-ricochet-colors'), kept && JSON.stringify(kept)); await p.reload(); await p.waitForTimeout(300); const r = []; for (const mode of ['two', 'ai']) { await p.click(`.ricochet-settings label:has(input[value="${mode}"][name="ricochet-mode"])`); r.push((await worn()).split(' ')[0]); } return r.join(' '); };
  ok(await wear(null) === 'red,blue red,blue', 'red and blue by default, in both modes');
  await p.click('[data-fold="more"]'); await p.waitForTimeout(260);
  await colour(1, 'red');
  const ai = await worn(); await p.click('.ricochet-settings label:has(input[value="two"][name="ricochet-mode"])');
  ok(ai === 'blue,red blue,red' && await worn() === 'blue,red blue,red', 'Atlas AI taking red trades, and Player 2 isn’t left in Player 1’s blue');
  ok(await wear({ one: 'red', two: 'blue', ai: 'yellow' }) === 'red,blue red,yellow' && await wear({ one: 'green', two: 'red', ai: 'blue' }) === 'green,red green,blue', 'colours kept from before are kept');
  ok(await wear({ one: 'red', two: 'red', ai: 'blue' }) === 'red,blue red,blue', 'two alike in one match: the defaults');

  // ── What is seen is what can be hit ─────────────────────────────────────
  const fit = await D(p, () => PergamonRicochet.art.DESIGNS.map(d => {
    const T = PergamonRicochet.rules.TANK, k = 4, c = document.createElement('canvas'); c.width = c.height = 80 * k;
    const g = c.getContext('2d'); g.scale(k, k); g.translate(40, 40);
    d.paint(g, PergamonRicochet.art.TANKS.red, { tread: 0, recoil: 0 });
    const px = g.getImageData(0, 0, 80 * k, 80 * k).data; let inside = 0, all = 0, out = 0, ahead = 0;
    for (let j = 0; j < 80 * k; j++) for (let i = 0; i < 80 * k; i++) {
      const x = (i + 0.5) / k - 40, y = (j + 0.5) / k - 40, on = px[(j * 80 * k + i) * 4 + 3] > 100;
      if (Math.abs(x) <= T.hl && Math.abs(y) <= T.hw) { all++; if (on) inside++; }
      else if (on && x > T.hl && Math.abs(y) < 7) ahead = Math.max(ahead, x); else if (on) out = Math.max(out, Math.abs(x) - T.hl, Math.abs(y) - T.hw);
    }
    return { id: d.id, cover: inside / all, out, ahead, muzzle: T.muzzle };
  }));
  for (const f of fit) ok(f.cover > 0.84 && f.out < 1.5 && Math.abs(f.ahead - f.muzzle) < 2, `${f.id}: fills ${Math.round(f.cover * 100)}% of the hit box, nothing beside it, its muzzle where shells start (${f.out.toFixed(1)}, ${f.ahead.toFixed(1)})`);
  // ── The band: before a match and paused ─────────────────────────────────
  const band = () => D(p, () => { const q = s => document.querySelector(s), f = q('.arcade-field').getBoundingClientRect(), c = q('.arcade-card').getBoundingClientRect(), t = q('.arcade-card-title'), r = document.createRange(); r.selectNodeContents(t); const w = r.getBoundingClientRect(), [a, b] = [0, 1].map(i => q(`[data-band-tank="${i}"]`).getBoundingClientRect()), shot = document.querySelectorAll('.ricochet-band-shot path'), cs = getComputedStyle(shot[0]); return { title: getComputedStyle(t).textTransform === 'uppercase' && t.textContent, full: Math.abs(c.width - f.width) < 6, clear: !a.width || [w, ...['.arcade-card-text', '[data-action="play"]', '.arcade-card-actions button:not([hidden]):last-of-type', '[data-action="two"]'].map(s => q(s) && q(s).getBoundingClientRect()), q('.ricochet-choice').getBoundingClientRect()].every(x => !x || !x.width || (a.right - 4 < x.left && x.right < b.left + 4)), blur: /blur/.test(getComputedStyle(q('.ricochet-canvas')).filter), rails: getComputedStyle(q('.arcade-card')).borderImageSource.includes('rgb(226, 72, 77)') && getComputedStyle(q('.arcade-card')).borderImageSource.includes('rgb(62, 132, 240)'), shots: shot.length, moves: cs.animationName === 'ricochet-shot' && cs.strokeDasharray !== 'none', buttons: [...document.querySelectorAll('.arcade-card-actions button')].filter(e => e.offsetWidth).map(e => e.textContent).join() }; });
  await wear(null);
  for (const [w, h] of [[1920, 1080], [1440, 900], [1536, 730], [1366, 650], [1280, 720], [1000, 800], [1000, 700], [768, 1024], [390, 800], [360, 780]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150);
    const b = await band();
    ok(b.title === 'Ricochet' && b.full && b.clear && b.blur && b.rails && b.shots === 1 && b.moves && b.buttons === 'Atlas AI,Two Players', `${w}x${h}: the start in the band, its shot without a line (${JSON.stringify(b)})`);
  }
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(150);
  // The two choices: the settings' control on buttons, with a highlight that slides.
  const choice = q => D(q, () => {
    const c = document.querySelector('.ricochet-choice'), o = document.querySelector('.ricochet-settings .game-segmented'), a = getComputedStyle(c), z = getComputedStyle(o), h = getComputedStyle(c, '::before'), on = getComputedStyle(c.querySelector('.is-chosen')), was = getComputedStyle(o.querySelector('.game-segment:has(input:checked)')), off = [...c.querySelectorAll('.game-segment:not(.is-chosen)')].find(e => e.offsetWidth), seen = [...c.children].filter(e => e.offsetWidth);
    return { same: ['borderColor', 'borderRadius', 'backgroundColor', 'padding'].every(k => a[k] === z[k]) && h.backgroundColor === was.backgroundColor && h.boxShadow === was.boxShadow && h.borderRadius === was.borderRadius && on.color === was.color && on.fontSize === was.fontSize && on.fontWeight === was.fontWeight && getComputedStyle(off).color === getComputedStyle(o.querySelector('.game-segment:not(:has(input:checked))')).color,
      on: c.querySelector('.is-chosen').textContent, at: Math.round(new DOMMatrix(h.transform).e / (seen[1].offsetLeft - seen[0].offsetLeft) * 100), width: Math.abs(parseFloat(h.width) - seen[0].offsetWidth) < 1, tall: seen.every(e => e.offsetHeight >= 44), text: document.querySelector('.arcade-card').innerText.trim().split(/\s*\n\s*/).join('|'), page: PergamonRicochet.debug.phase() };
  });
  // Every 20ms from a press until the band is gone.
  const slide = async (q, sel) => D(q, sel => new Promise(done => { const c = document.querySelector('.ricochet-choice'), at = [], t0 = performance.now(); document.querySelector(sel).click(); (function look() { if (PergamonRicochet.debug.phase() === 'playing' || performance.now() - t0 > 1500) return done({ ms: Math.round(performance.now() - t0), at }); at.push(Math.round(new DOMMatrix(getComputedStyle(c, '::before').transform).e)); setTimeout(look, 20); })(); }), sel);
  const slid = r => r.ms >= 220 && r.ms < 600 && new Set(r.at).size >= 4 && r.at.every((v, i) => !i || v >= r.at[i - 1]) && r.at[r.at.length - 1] > 100;
  for (const theme of ['dark', 'light']) {
    const q = await page(1440, 900, theme);
    await q.p.waitForTimeout(300);
    let c = await choice(q.p);
    ok(c.same && c.on === 'Atlas AI' && c.at === 0 && c.width && c.tall && c.text === 'RICOCHET|Atlas AI|Two Players', `${theme}: the start’s choices as Game Mode in the settings, no text ${JSON.stringify(c)}`);
    if (shots) await q.p.locator('.arcade-column').screenshot({ path: `${shots}/band-start-${theme}.png` });
    await q.p.click('.ricochet-settings label:has(input[value="two"][name="ricochet-mode"])'); await q.p.waitForTimeout(300);
    c = await choice(q.p);
    ok(c.on === 'Two Players' && c.at === 100 && c.page === 'ready', `${theme}: it follows the mode chosen in the settings`);
    await q.p.click('.ricochet-settings label:has(input[value="ai"][name="ricochet-mode"])'); await q.p.waitForTimeout(300);
    let r = await slide(q.p, '[data-action="two"]');
    ok(slid(r) && (await state(q.p)).mode === 'two', `${theme}: Two Players slides, then starts (${r.ms} ms: ${r.at})`);
    await q.p.keyboard.press('p'); await q.p.waitForTimeout(100);
    c = await choice(q.p);
    ok(c.same && c.on === 'Resume' && c.at === 0 && c.text === 'PAUSED|Resume|Restart Round', `${theme}: paused, the same control, no text ${JSON.stringify(c)}`);
    if (shots) await q.p.locator('.arcade-column').screenshot({ path: `${shots}/band-paused-${theme}.png` });
    const was = (await state(q.p)).arena;
    r = await slide(q.p, '.arcade-card [data-action="restart"]');
    ok(slid(r) && (await state(q.p)).arena !== was && (await state(q.p)).round === 1, `${theme}: Restart Round slides, then restarts (${r.ms} ms)`);
    await q.p.keyboard.press('p');
    r = await slide(q.p, '[data-action="play"]');
    ok(r.ms < 60, `${theme}: Resume, already chosen, at once (${r.ms} ms)`);
    // The keys: at once, also over a slide on its way; the buttons by Tab, Enter and Space.
    await q.p.keyboard.press('p');
    const over = (await state(q.p)).arena;
    await D(q.p, () => document.querySelector('.arcade-card [data-action="restart"]').click());
    await q.p.focus('.arcade-field'); await q.p.keyboard.press(' ');
    ok((await state(q.p)).page === 'playing', `${theme}: Space resumes at once`);
    await q.p.waitForTimeout(350);
    ok((await state(q.p)).arena === over, `${theme}: and the slide it overtook does nothing`);
    await q.p.keyboard.press('p'); await q.p.focus('[data-action="play"]'); await q.p.keyboard.press('Tab');
    ok(await D(q.p, () => document.activeElement.dataset.action === 'restart' && getComputedStyle(document.activeElement).outlineStyle === 'solid'), `${theme}: Tab reaches it, with its ring`);
    await q.p.keyboard.press('Enter'); await begun(q.p);
    ok((await state(q.p)).arena !== over && /arcade-field/.test(await focus(q.p)), `${theme}: Enter restarts, the keys back in the arena`);
    ok(q.errors.length === 0, `${theme}: no script errors ${q.errors.join(' ')}`);
    await q.ctx.close();
  }
  const away = await page(1000, 800, 'dark');
  await D(away.p, () => { document.querySelector('[data-action="two"]').click(); document.querySelector('[data-action="settings"]').click(); });
  await away.p.waitForTimeout(400);
  ok((await state(away.p)).page === 'ready' && await away.p.isVisible('.ricochet-settings') && (await choice(away.p)).on === 'Atlas AI', 'Settings opened on the way: nothing chosen');
  await away.p.keyboard.press('Escape');
  await D(away.p, () => { document.querySelector('[data-action="two"]').click(); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await away.p.waitForTimeout(400);
  ok((await state(away.p)).page === 'ready', 'the tab left on the way: nothing starts');
  await away.ctx.close();
  const calm = await page(1440, 900, 'dark', { reducedMotion: 'reduce' });
  ok((await slide(calm.p, '[data-action="two"]')).ms < 60 && (await state(calm.p)).mode === 'two', 'reduced motion: no slide, no wait');
  await calm.ctx.close();

  await p.click('[data-action="play"]'); await live(p);
  ok(await D(p, () => getComputedStyle(document.querySelector('.ricochet-canvas')).filter) === 'none', 'the match begins: the arena clear again');
  for (const [to, was] of [['two', 'ai'], ['ai', 'two']]) {
    await p.click(`.ricochet-settings label:has(input[value="${to}"][name="ricochet-mode"])`);
    ok((await state(p)).mode === was && (await p.innerText('[data-change]')).trim() === (to === 'two' ? 'Start Two Players' : 'Start Atlas AI'), `to ${to}: only the button`);
    await p.click('[data-action="change-mode"]');
    const s = await state(p); ok(s.mode === to && s.round === 1 && s.score.join() === '0,0', 'and it starts a new match');
  }
  await p.keyboard.press('p');
  const paused = await band();
  ok(paused.title === 'Paused' && paused.full && paused.clear && paused.blur && paused.rails && paused.shots === 1 && paused.moves && paused.buttons === 'Resume,Restart Round', 'paused: the same band');
  for (const [w, h] of [[1536, 730], [1366, 650], [1280, 720], [1000, 700], [768, 1024], [390, 800]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
    const b = await band();
    ok(b.title === 'Paused' && b.full && b.clear, `${w}x${h}: paused, clear of the tanks`);
  }
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(150);
  await p.reload(); await p.waitForTimeout(200);
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);

  // ── As a pop-out ────────────────────────────────────────────────────────
  await p.setViewportSize({ width: 1000, height: 800 }); await p.waitForTimeout(150);
  await p.click('[data-action="play"]'); await live(p);
  ok(await p.isHidden('.ricochet-settings') && await p.isVisible('[data-action="settings"]'), 'a narrower window: the panel gives way to its button');
  await p.click('[data-action="settings"]');
  ok(await p.isVisible('.ricochet-settings') && (await state(p)).page === 'paused' && await p.isHidden('[data-overlay]'), 'the button opens it, the match waits, the arena stays in view');
  if (shots) await p.screenshot({ path: `${shots}/settings-pop-1000.png` });
  await p.click('[data-fold="more"]'); await p.waitForTimeout(260);
  await p.click('.ricochet-settings label:has(input[value="simple"])');
  await p.keyboard.press('Escape'); await p.waitForTimeout(50);
  ok(await p.isVisible('.ricochet-settings') && (await state(p)).page === 'paused', 'Escape folds the gear’s part first');
  await p.keyboard.press('Escape'); await p.waitForTimeout(50);
  ok(await p.isHidden('.ricochet-settings') && (await state(p)).page === 'playing' && await D(p, () => PergamonRicochet.debug.design()) === 'simple', 'Escape closes it and the match goes on');
  // However the match goes on, never under the open settings.
  await p.click('[data-action="settings"]'); await p.click('.ricochet-row.is-soon >> nth=0'); await p.keyboard.press(' '); await p.waitForTimeout(80);
  ok((await state(p)).page === 'playing' && await p.isHidden('.ricochet-settings'), 'Space after a press on its text: on with it, and closed');
  await p.click('[data-action="settings"]'); await p.focus('[data-action="restart-round"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
  ok((await state(p)).page === 'playing' && await p.isHidden('.ricochet-settings'), 'Restart Round from under it too');
  await p.keyboard.press('p'); await p.click('[data-action="settings"]'); await p.keyboard.press('Escape'); await p.waitForTimeout(80);
  ok((await state(p)).page === 'paused' && /arcade-field/.test(await focus(p)), 'opened when paused, Escape leaves it paused');
  await p.keyboard.press(' ');
  ok((await state(p)).page === 'playing' && await p.isHidden('.ricochet-settings'), 'and Space resumes, as the band says');
  await p.click('[data-action="settings"]'); await p.click('[data-action="settings"]'); await p.waitForTimeout(50);
  ok((await state(p)).page === 'playing' && /arcade-field/.test(await focus(p)), 'so does its button');
  await p.click('[data-action="settings"]');
  await p.mouse.click(300, 170); await p.waitForTimeout(50);
  ok(await p.isHidden('.ricochet-settings') && (await state(p)).page === 'paused' && await p.isVisible('[data-overlay]'), 'a press elsewhere closes it and leaves the match paused');
  await p.click('[data-action="settings"]');
  await p.click('.ricochet-settings label:has(input[value="two"])'); await p.click('[data-action="change-mode"]'); await p.waitForTimeout(50);
  ok((await state(p)).mode === 'two' && (await state(p)).page === 'playing' && await p.isHidden('.ricochet-settings'), 'a new mode starts its match and closes it');
  await p.click('[data-action="settings"]');
  await p.setViewportSize({ width: 1500, height: 900 }); await p.waitForTimeout(200);
  ok(await p.isVisible('.ricochet-settings') && (await state(p)).page === 'paused' && await p.isVisible('[data-overlay]') && await p.isHidden('[data-action="settings"]'), 'made wider while open: beside the arena, the match paused with its card');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

if (!part || part === 'powers') {
  const { p, ctx, errors } = await page(1440, 900, 'dark', {}, { spawn: false, off: ['beam'] });   // as the Lab once kept it
  const ids = await D(p, () => PergamonRicochet.powers.ROSTER.map(q => q.id));
  const on = () => D(p, () => { const w = PergamonRicochet.debug.powers(); return Object.keys(w.on).filter(k => w.on[k]).join() + ' ' + w.spawn; });
  const row = () => p.textContent('[data-open="powers"] [data-powers-on]');
  const focus = () => D(p, () => { const a = document.activeElement; return a.value || a.dataset.open || a.className; });
  const flip = id => p.click(`.ricochet-power:has(input[value="${id}"])`);
  ok(await on() === ids.filter(k => k !== 'beam').join() + ' true' && await row() === '13 of 14 on', 'a choice from before is kept, and pickups always appear');
  // ── What isn't there any more ───────────────────────────────────────────
  ok(await D(p, () => !PergamonRicochet.debug.give && !PergamonRicochet.arenas && !PergamonRicochet.lab && !document.querySelector('[data-lab], [data-arena-box]') && ![...document.scripts].some(s => /arena|geometry|lab\.js/.test(s.src)) && !/\bTry\b|every round|New layout|Clear power/.test(document.querySelector('.ricochet-settings').textContent)), 'no Labs, no given power-ups, nothing of the archived arenas loaded');
  await p.click('[data-action="two"]'); await live(p);
  const s0 = await state(p);
  // ── The view, in a match ────────────────────────────────────────────────
  await p.click('[data-open="powers"]');
  ok(await p.isVisible('[data-view="powers"]') && await p.isHidden('[data-view="main"]') && /arcade-field/.test(await focus()) && (await state(p)).page === 'playing', 'Power Ups opens in the panel; the match keeps its keys');
  const list = await D(p, () => [...document.querySelectorAll('.ricochet-power')].map(l => { const i = l.querySelector('img'), r = l.getBoundingClientRect(); return [l.querySelector('input').value, i.complete && i.naturalWidth > 0, l.querySelector('.ricochet-power-name').textContent.length > 3, r.height >= 44 && r.height < 80]; }));
  ok(list.map(l => l[0]).sort().join() === ids.slice().sort().join() && list.every(l => l[1] && l[2] && l[3]), 'the fourteen, each with its picture, name, a short line and a switch');
  await flip('beam'); ok(await on() === ids.join() + ' true' && await p.textContent('[data-view="powers"] [data-powers-on]') === 'All on', 'one switched on');
  await flip('mines'); await flip('smoke');
  ok(!/mines|smoke/.test(await on()) && await p.textContent('[data-view="powers"] [data-powers-on]') === '12 of 14 on' && (await state(p)).arena === s0.arena && /arcade-field/.test(await focus()), 'two switched off in the match, which goes on');
  await p.click('.ricochet-powers-all button:nth-child(2)');
  ok(await on() === ' true' && await row() === 'Off', 'All off');
  await D(p, () => { const m = PergamonRicochet.debug.state(); m.drop = 0; m.tanks.forEach(t => { t.safe = 1e9; }); }); await p.waitForTimeout(400);
  ok(await D(p, () => PergamonRicochet.debug.state().items.length) === 0, 'then none appears');
  await flip('dial');
  await D(p, () => { PergamonRicochet.debug.state().drop = 0; });
  ok(await until(p, () => PergamonRicochet.debug.state().items.some(i => i.id === 'dial'), null, 3000), 'with one on, that one does');
  await p.click('.ricochet-powers-all button:nth-child(1)');
  ok(await on() === ids.join() + ' true', 'All on');
  await p.keyboard.press('p'); await flip('shield'); await p.keyboard.press(' ');
  ok((await state(p)).page === 'playing' && !/shield/.test(await on()), 'one switched off while paused beside the arena: Space still resumes');
  await flip('shield');
  // ── By keyboard ─────────────────────────────────────────────────────────
  await p.focus('input[value="ghost"]'); await p.keyboard.press('Space');
  ok(!/ghost/.test(await on()) && await focus() === 'ghost', 'Space switches one, the focus stays');
  await p.keyboard.press('Escape');
  ok(await p.isVisible('[data-view="main"]') && await focus() === 'powers' && await row() === '13 of 14 on', 'Escape goes back, to the row it came from');
  await p.keyboard.press('Enter');
  ok(await focus() === 'main', 'Enter opens it, on the way back');
  await p.keyboard.press('Enter');
  ok(await focus() === 'powers', 'which returns');
  // ── Every power-up picked up in a match by a tank, and used by its key ──
  await D(p, () => { for (const k in PergamonRicochet.debug.powers().on) PergamonRicochet.debug.powers().on[k] = false; });
  await p.click('.arcade-field');
  for (const id of ids) {
    await p.click('[data-action="restart-round"]'); await live(p);
    await place(p, { x: 155, y: 155, a: 0 }, { x: 855, y: 455, a: 0 });
    await D(p, id => { const m = PergamonRicochet.debug.state(); m.items = [{ id, x: 215, y: 155, age: 1 }]; }, id);
    await p.keyboard.down('w');
    const slot = await D(p, id => PergamonRicochet.powers.BY[id].slot, id);
    const got = await until(p, ([id, slot]) => { const t = PergamonRicochet.debug.state().tanks[0]; return t[slot] && t[slot].id === id; }, [id, slot], 2500);
    await p.keyboard.up('w');
    const said = await p.textContent('[data-callout="0"]'), name = await D(p, id => PergamonRicochet.powers.BY[id].name, id);
    if (slot !== 'effect') await p.keyboard.press(slot === 'weapon' ? 'q' : 'e');
    await p.waitForTimeout(60);
    const used = await D(p, ([id, slot]) => { const m = PergamonRicochet.debug.state(), t = m.tanks[0]; return slot === 'effect' || !t[slot] || t[slot].ammo < PergamonRicochet.powers.BY[id].ammo; }, [id, slot]);
    ok(got && used && said === name + (slot === 'special' ? ': press E' : ''), `${id}: driven over, named, ${slot === 'effect' ? 'at work' : slot === 'weapon' ? 'fired with Q' : 'used with E'}`);
  }
  await p.reload(); await p.waitForTimeout(300);
  ok(await row() === '13 of 14 on', 'the choice is remembered');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
  // ── As a pop-out, on a small screen ─────────────────────────────────────
  const q = await page(390, 844, 'light');
  await q.p.click('[data-action="play"]'); await live(q.p);
  await q.p.click('[data-action="settings"]'); await q.p.click('[data-open="powers"]');
  ok(await D(q.p, () => { const v = document.querySelector('.ricochet-settings'), r = v.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && v.scrollWidth <= v.clientWidth && v.scrollHeight > v.clientHeight && document.documentElement.scrollWidth <= innerWidth; }), 'as a pop-out it fits and scrolls');
  await q.p.click('.ricochet-power:has(input[value="wrecker"])');
  ok((await state(q.p)).page === 'paused', 'the match waits');
  await q.p.keyboard.press('Escape'); await q.p.keyboard.press('Escape'); await q.p.waitForTimeout(100);
  ok((await state(q.p)).page === 'playing' && await q.p.isHidden('.ricochet-settings'), 'Escape twice: back, then on with it');
  await q.p.click('[data-action="settings"]');
  ok(await q.p.isVisible('[data-view="main"]'), 'opened again it starts with everything');
  ok(q.errors.length === 0, `no script errors ${q.errors.join(' ')}`);
  await q.ctx.close();
}

await browser.close();
console.log(bad ? `${bad} FAILED` : 'all passed');
process.exit(bad ? 1 : 0);
