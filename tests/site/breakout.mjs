// Breakout in the browser: the compact heading over the arcade workspace at six
// widths in both modes (a 4:3 field that fits, the bar's four numbers, the
// cards); the ball resting on the paddle and following it; the pointer placing
// the paddle exactly at any size; launching once by click, tap or Space, never
// by a drag; keys after the mouse; 120 physics steps a second and one loop
// through restarts and pauses; pausing (P, Escape, the button, a hidden tab)
// with nothing moving; a lost life, a cleared level and the next arrangement,
// game over and the best score (and nonsense in storage); keys scoped to the
// game. Needs the local development server; nothing is signed in and nothing
// leaves the machine (other requests are refused).
//
//   node tests/site/breakout.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/breakout/';
const browser = await chromium.launch();

async function page(width, height, mode, opts, best) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height }, reducedMotion: 'reduce' }, opts || {}));
  await ctx.addInitScript(([m, b]) => {
    localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m }));
    if (b !== null) localStorage.setItem('pa-breakout-best', b);
  }, [mode, best === undefined ? null : best]);
  await ctx.route(u => !u.href.startsWith(SITE) && !/fonts\.(googleapis|gstatic)\.com/.test(u.host), r => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ads|adsbygoogle|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(URL_);
  await p.waitForSelector('.page-heading-frame');
  await p.waitForTimeout(250);
  return { p, ctx, errors };
}
const D = (p, f, a) => p.evaluate(f, a);
const phase = p => D(p, () => window.PergamonBreakout.debug.phase());
const state = p => D(p, () => { const s = window.PergamonBreakout.debug.state(); return { ball: Object.assign({}, s.ball), paddle: Object.assign({}, s.paddle), lives: s.lives, level: s.level, score: s.score, bricks: s.bricks.filter(b => b.alive).length }; });
const ticks = p => D(p, () => window.PergamonBreakout.debug.ticks());
const card = p => D(p, () => { const o = document.querySelector('[data-overlay]'); return o.hidden ? null : o.querySelector('[data-overlay-title]').textContent; });
const stat = (p, k) => p.textContent(`[data-stat="${k}"]`);
// Where on the screen a field x (in game units) is.
const screenX = (p, x) => D(p, x => { const r = document.querySelector('.breakout-canvas').getBoundingClientRect(); return r.left + (x / 640) * r.width; }, x);
const fieldBox = p => D(p, () => document.querySelector('.breakout-canvas').getBoundingClientRect().toJSON());

// ── Layout, every width and mode ──────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  const g = await D(p, () => {
    const r = s => document.querySelector(s).getBoundingClientRect().toJSON();
    const title = document.querySelector('.page-heading-title');
    const c = document.querySelector('.breakout-canvas');
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length,
      legacy: !!document.querySelector('.game-hero, .panel, main style, #bkCanvas, [onclick]'),
      shell: r('.arcade-workspace'), column: r('.arcade-column'), field: r('.arcade-field'), card: r('.arcade-card'),
      stats: [...document.querySelectorAll('.arcade-stat')].map(e => e.getBoundingClientRect().toJSON()), tool: r('[data-action="pause"]'),
      canvas: c.width, label: c.getAttribute('aria-label'), vh: innerHeight
    };
  });
  const at = `${w}px ${m}`;
  ok(g.mode === m, `${at}: theme mode applied`);
  ok(g.overflow <= 0, `${at}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Breakout' && g.headings === 1, `${at}: the compact heading is the page’s one <h1>, named by the record`);
  ok(!g.legacy, `${at}: no legacy header, panel, inline styles or handlers`);
  ok(Math.abs(g.field.width / g.field.height - 4 / 3) < 0.02, `${at}: a 4:3 field (${Math.round(g.field.width)}×${Math.round(g.field.height)})`);
  ok(g.field.left >= g.shell.left && g.field.right <= g.shell.right, `${at}: the field inside the shell`);
  ok(g.stats.length === 4 && g.stats.every(s => s.right <= g.tool.left && s.left >= g.column.left), `${at}: score, best, level and lives fit beside the pause button`);
  ok(g.tool.width >= 44 && g.tool.height >= 44, `${at}: the pause button is 44px`);
  ok(g.card.left >= g.field.left && g.card.right <= g.field.right && g.card.bottom <= g.field.bottom, `${at}: the start card fits the field`);
  if (w >= 1100) ok(g.field.bottom <= g.vh, `${at}: the whole field fits the window`);
  ok(g.canvas >= Math.round(g.field.width) - 2, `${at}: the canvas is drawn at the field’s size`);
  ok(/Breakout playing field/.test(g.label), `${at}: the field is described`);
  ok(errors.length === 0, `${at}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/bo-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Pointer, launching, keys ──────────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [390, 844]]) {
  const { p, ctx, errors } = await page(w, h, 'dark');
  const at = `${w}px`;
  ok(await card(p) === 'Breakout' && await phase(p) === 'ready', `${at}: the start card`);
  await p.click('[data-action="play"]');
  ok(await phase(p) === 'playing' && await card(p) === null && await p.isVisible('.breakout-cue'), `${at}: playing, the ball resting, the launch cue showing`);
  const box = await fieldBox(p);
  for (const x of [100, 320, 555]) {
    await p.mouse.move(await screenX(p, x), box.y + box.height * 0.6);
    await p.waitForTimeout(60);
    const s = await state(p);
    ok(Math.abs(s.paddle.x + s.paddle.w / 2 - x) < 1.5 && Math.abs(s.ball.x - x) < 1.5, `${at}: the pointer at ${x} puts the paddle (and resting ball) there (${(s.paddle.x + s.paddle.w / 2).toFixed(1)})`);
  }
  await p.mouse.move(await screenX(p, 5), box.y + box.height * 0.6);
  await p.waitForTimeout(60);
  ok((await state(p)).paddle.x === 0, `${at}: at the edge the paddle stops at the wall`);
  // A drag doesn't launch; a click does, once.
  await p.mouse.move(await screenX(p, 300), box.y + box.height * 0.6);
  await p.mouse.down(); await p.mouse.move(await screenX(p, 360), box.y + box.height * 0.6, { steps: 4 }); await p.mouse.up();
  await p.waitForTimeout(60);
  ok((await state(p)).ball.stuck, `${at}: dragging doesn’t launch`);
  await p.mouse.click(await screenX(p, 360), box.y + box.height * 0.6);
  await p.waitForTimeout(80);
  const launched = await state(p);
  ok(!launched.ball.stuck && launched.ball.vy < 0, `${at}: a click launches`);
  ok(!(await p.isVisible('.breakout-cue')), `${at}: the cue goes`);
  // Keys after the mouse.
  const x0 = (await state(p)).paddle.x;
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(250); await p.keyboard.up('ArrowLeft');
  ok((await state(p)).paddle.x < x0 - 40, `${at}: ← moves the paddle after mouse use`);
  const y0 = await D(p, () => scrollY);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp');
  ok(await D(p, () => scrollY) === y0, `${at}: arrows don’t scroll during a game`);
  ok(errors.length === 0, `${at}: no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Touch: drag moves, tap launches once ──────────────────────────────────
{
  const { p, ctx, errors } = await page(390, 844, 'light', { hasTouch: true, isMobile: true });
  ok(await p.isVisible('.arcade-hint .arcade-hint-touch') && !(await p.isVisible('.arcade-hint .arcade-hint-keys')), 'touch devices get the touch hint');
  await p.tap('[data-action="play"]');
  ok(await p.isVisible('.breakout-cue .arcade-hint-touch'), 'the cue says tap to launch');
  ok(await p.$eval('.arcade-field', f => getComputedStyle(f).touchAction) === 'none', 'while playing, the field keeps drags for the paddle');
  const touch = (type, x, y) => D(p, ([type, x, y]) => {
    const f = document.querySelector('.arcade-field');
    f.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: true }));
  }, [type, x, y]);
  const box = await fieldBox(p);
  const y = box.y + box.height * 0.7;
  await touch('pointerdown', await screenX(p, 200), y);
  await touch('pointermove', await screenX(p, 260), y);
  await touch('pointermove', await screenX(p, 450), y);
  await touch('pointerup', await screenX(p, 450), y);
  await p.waitForTimeout(60);
  let s = await state(p);
  ok(Math.abs(s.paddle.x + s.paddle.w / 2 - 450) < 2, `a drag moves the paddle under the finger (${(s.paddle.x + s.paddle.w / 2).toFixed(1)})`);
  ok(s.ball.stuck, 'a drag doesn’t launch');
  await touch('pointermove', await screenX(p, 100), y);
  await p.waitForTimeout(40);
  ok(Math.abs((await state(p)).paddle.x + 44 - 450) < 2, 'a finger that isn’t down doesn’t move it');
  await touch('pointerdown', await screenX(p, 450), y);
  await touch('pointerup', await screenX(p, 452), y);
  await p.waitForTimeout(60);
  s = await state(p);
  ok(!s.ball.stuck, 'a tap launches');
  const v = Math.hypot(s.ball.vx, s.ball.vy);
  ok(Math.abs(v - 300) < 1, 'launched once, at the level’s speed');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Timing, the loop, pausing ─────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await p.click('[data-action="play"]');
  let t0 = await ticks(p); await p.waitForTimeout(1000);
  let n = (await ticks(p)) - t0;
  ok(Math.abs(n - 120) <= 8, `120 physics steps a second (${n})`);
  for (let k = 0; k < 4; k++) { await p.keyboard.press('p'); await p.click('[data-action="restart"]'); }
  for (let k = 0; k < 5; k++) { await p.keyboard.press('p'); await p.keyboard.press('p'); }
  t0 = await ticks(p); await p.waitForTimeout(1000);
  n = (await ticks(p)) - t0;
  ok(Math.abs(n - 120) <= 8 && await D(p, () => window.PergamonBreakout.debug.clock().pending()) === 1, `one loop after restarts and pauses (${n} steps a second)`);
  await p.keyboard.press('Space');
  await p.waitForTimeout(200);
  await p.keyboard.press('p');
  ok(await phase(p) === 'paused' && await card(p) === 'Paused', 'P pauses: the paused card');
  const frozen = (await state(p)).ball;
  await p.waitForTimeout(500);
  const still = (await state(p)).ball;
  ok(frozen.x === still.x && frozen.y === still.y, 'nothing moves while paused');
  await p.keyboard.press('p');
  ok(await phase(p) === 'playing', 'P resumes');
  await p.keyboard.press('Escape');
  ok(await phase(p) === 'paused', 'Escape pauses');
  await p.click('[data-action="pause"]');
  ok(await phase(p) === 'playing', 'the bar’s button resumes');
  const hide = h => D(p, h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true);
  ok(await phase(p) === 'paused', 'hiding the tab pauses');
  t0 = await ticks(p); await p.waitForTimeout(600); await hide(false);
  ok(await ticks(p) === t0, 'nothing ran while hidden');
  await p.click('[data-action="play"]');
  t0 = await ticks(p); await p.waitForTimeout(500);
  ok((await ticks(p)) - t0 <= 68, 'no catching up afterwards');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Lives, levels, game over, best ────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', {}, '120');
  ok(await stat(p, 'best') === '120', 'the stored best (pa-breakout-best) is shown');
  await p.click('[data-action="play"]');
  await D(p, () => { const s = window.PergamonBreakout.debug.state(); Object.assign(s.ball, { stuck: false, x: 600, y: 470, vx: 0, vy: 300 }); });
  await p.waitForFunction(() => window.PergamonBreakout.debug.state().lives === 2, null, { timeout: 3000 });
  let s = await state(p);
  ok(s.ball.stuck && Math.abs(s.paddle.x + s.paddle.w / 2 - 320) < 0.5 && s.bricks === 72 && await stat(p, 'lives') === '2', 'a lost ball: two lives, the ball back on the centred paddle, the bricks as they were');
  ok(/2 lives left/.test(await p.textContent('[data-announce]')), 'announced');
  // Clear the level.
  await D(p, () => {
    const s = window.PergamonBreakout.debug.state();
    s.bricks.forEach((k, i) => { k.alive = i === 0; });
    s.score = 400;
    const k = s.bricks[0];
    Object.assign(s.ball, { stuck: false, x: k.x + k.w / 2, y: k.y + k.h + 30, vx: 0, vy: -300 });
  });
  await p.waitForFunction(() => window.PergamonBreakout.debug.phase() === 'level', null, { timeout: 3000 });
  ok(await card(p) === 'Level 1 cleared' && /pyramid/.test(await p.textContent('[data-overlay-text]')), 'a cleared level: its card names the next arrangement');
  ok(await p.evaluate(() => document.activeElement.dataset.action) === 'play' && /Start level 2/.test(await p.textContent('[data-action="play"]')), 'focus on Start level 2');
  await p.keyboard.press('Enter');
  s = await state(p);
  ok(await phase(p) === 'playing' && s.level === 2 && s.bricks < 72 && s.ball.stuck && s.lives === 2 && await stat(p, 'level') === '2', 'level 2: a new arrangement, lives kept, the ball resting');
  // Game over with a new best.
  await D(p, () => { const s = window.PergamonBreakout.debug.state(); s.lives = 1; Object.assign(s.ball, { stuck: false, x: 600, y: 470, vx: 0, vy: 300 }); });
  await p.waitForFunction(() => window.PergamonBreakout.debug.phase() === 'over', null, { timeout: 3000 });
  ok(await card(p) === 'Game over' && /new best/i.test(await p.textContent('[data-overlay-text]')), 'game over: the card, a new best');
  ok(await D(p, () => localStorage.getItem('pa-breakout-best')) === '460' && await stat(p, 'best') === '460', 'the best is stored and shown');
  ok(await p.isDisabled('[data-action="pause"]'), 'pause is unavailable after the game');
  await p.keyboard.press('Enter');
  ok(await phase(p) === 'playing' && (await state(p)).score === 0 && (await state(p)).level === 1, 'Play again: a new game');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', {}, 'lots');
  ok(await stat(p, 'best') === '0' && errors.length === 0, 'an unreadable best reads as 0, without errors');
  await ctx.close();
}

// ── Keys belong to the page between games ─────────────────────────────────
{
  const { p, ctx } = await page(390, 520, 'dark');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(250);
  ok(await D(p, () => scrollY) > 0, 'before a game, arrows scroll the page');
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
