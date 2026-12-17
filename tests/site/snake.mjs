// Snake in the browser: the compact heading over the arcade workspace at six
// widths in both modes (no side panel; a landscape field that fits; the bar,
// cards and hint); the states (start, playing, paused, game over) and their
// cards; measured speed for each preset and exactly one loop through restarts,
// pauses and speed changes; keyboard steering, pausing and its scope (the page
// scrolls normally when the game isn't using the keys); swipes; pausing when
// the tab is hidden, with no catching up; the personal best kept under 'sn-hi',
// including nonsense in storage. Needs the local development server; nothing is
// signed in and nothing leaves the machine (other requests are refused).
//
//   node tests/site/snake.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/snake/';
const browser = await chromium.launch();

async function page(width, height, mode, opts, best) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height }, reducedMotion: 'reduce' }, opts || {}));
  await ctx.addInitScript(([m, b]) => {
    localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m }));
    if (b !== null) localStorage.setItem('sn-hi', b);
  }, [mode, best === undefined ? null : best]);
  await ctx.route(u => !u.href.startsWith(SITE) && !/fonts\.(googleapis|gstatic)\.com/.test(u.host), r => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ads|adsbygoogle|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(URL_);
  await p.waitForSelector('.page-heading-frame');
  await p.waitForTimeout(300);
  return { p, ctx, errors };
}
const phase = p => p.evaluate(() => window.PergamonSnake.debug.phase());
const state = p => p.evaluate(() => { const s = window.PergamonSnake.debug.state(); return { head: s.snake[0], dir: s.dir, steps: s.steps, score: s.score, over: s.over, length: s.snake.length }; });
const card = p => p.evaluate(() => { const o = document.querySelector('[data-overlay]'); return o.hidden ? null : o.querySelector('[data-overlay-title]').textContent; });
const steps = p => state(p).then(s => s.steps);
async function stepsIn(p, ms) { const a = await steps(p); await p.waitForTimeout(ms); return (await steps(p)) - a; }

// ── Layout, every width and mode ──────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  const g = await p.evaluate(() => {
    const r = s => { const e = document.querySelector(s); return e && e.getBoundingClientRect().toJSON(); };
    const title = document.querySelector('.page-heading-title');
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length,
      legacy: !!document.querySelector('.game-hero, .sn-panel, main style, #sn-canvas'), side: !!document.querySelector('.game-side'),
      shell: r('.arcade-workspace'), column: r('.arcade-column'), bar: r('.arcade-bar'), field: r('.arcade-field'), hint: r('.arcade-hint'), card: r('.arcade-card'),
      canvas: [document.querySelector('.snake-canvas').width, document.querySelector('.snake-canvas').height],
      tools: [...document.querySelectorAll('.arcade-tool')].map(b => b.getBoundingClientRect().toJSON()),
      label: document.querySelector('.snake-canvas').getAttribute('aria-label'), role: document.querySelector('.snake-canvas').getAttribute('role'),
      shellBg: getComputedStyle(document.querySelector('.arcade-workspace')).backgroundColor, fieldBg: getComputedStyle(document.querySelector('.arcade-field')).backgroundColor,
      vh: innerHeight
    };
  });
  const at = `${w}px ${m}`;
  ok(g.mode === m, `${at}: theme mode applied`);
  ok(g.overflow <= 0, `${at}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Snake' && g.headings === 1, `${at}: the compact heading is the page’s one <h1>, named by the record`);
  ok(!g.legacy && !g.side, `${at}: no legacy header, panel, inline styles or side panel`);
  ok(Math.abs(g.field.width / g.field.height - 1.6) < 0.02, `${at}: a landscape field, 8:5 (${Math.round(g.field.width)}×${Math.round(g.field.height)})`);
  ok(g.field.left >= g.shell.left && g.field.right <= g.shell.right, `${at}: the field inside the shell, not clipped`);
  ok(Math.abs((g.column.left + g.column.right) / 2 - (g.shell.left + g.shell.right) / 2) < 1.5, `${at}: the game centred in its shell`);
  ok(g.bar.bottom <= g.field.top && g.hint.top >= g.field.bottom, `${at}: bar above, hint below the field`);
  ok(g.tools.every(t => t.width >= 44 && t.height >= 44), `${at}: pause and settings are 44px targets`);
  ok(g.card && g.card.left >= g.field.left && g.card.right <= g.field.right && g.card.top >= g.field.top && g.card.bottom <= g.field.bottom, `${at}: the start card fits inside the field`);
  if (w >= 1100) ok(g.field.bottom <= g.vh && g.field.width >= 600, `${at}: the whole field fits the window (${Math.round(g.field.bottom)} of ${g.vh}px)`);
  else ok(g.field.width >= 280, `${at}: the field stays usable (${Math.round(g.field.width)}px wide)`);
  ok(g.canvas[0] >= Math.round(g.field.width) - 2, `${at}: the canvas is drawn at the field’s size`);
  ok(g.role === 'img' && /24 squares wide and 15 tall/.test(g.label), `${at}: the field is described`);
  ok(g.shellBg !== g.fieldBg, `${at}: the shell follows the theme; the field keeps its own colours`);
  ok(errors.length === 0, `${at}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/snake-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Speeds and the loop ───────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  ok(await phase(p) === 'ready' && await card(p) === 'Snake', 'ready: the start card');
  ok(await p.isDisabled('[data-action="pause"]'), 'pause is unavailable before a game');
  // One second each: a new game has 15 squares before the wall, more than
  // even Fast covers in that time.
  for (const [speed, ms] of [['slow', 180], ['medium', 125], ['fast', 85]]) {
    await p.click('[data-action="settings"]');
    await p.check(`input[name="snake-speed"][value="${speed}"]`, { force: true });
    await p.keyboard.press('Escape');
    if (await phase(p) === 'paused') await p.click('[data-action="restart"]'); else await p.click('[data-action="play"]');
    ok(await p.evaluate(() => window.PergamonSnake.debug.speed()) === speed, `${speed}: the new game runs at it`);
    await p.waitForTimeout(100);
    const n = await stepsIn(p, 1000);
    const want = 1000 / ms;
    ok(Math.abs(n - want) <= 1.5, `${speed}: ${n} steps in 1s (expected about ${want.toFixed(1)})`);
    await p.keyboard.press('Space');                        // pause, then restart from the card
    await p.click('[data-action="restart"]');
    await p.waitForTimeout(100);
    const again = await stepsIn(p, 1000);
    ok(Math.abs(again - want) <= 1.5, `${speed}: after a restart, still one loop (${again} steps)`);
    await p.keyboard.press('Space');
  }
  // Rapid pauses and restarts never leave a second loop.
  await p.click('[data-action="restart"]');
  for (let k = 0; k < 6; k++) { await p.keyboard.press('Space'); await p.keyboard.press('Space'); }
  for (let k = 0; k < 4; k++) { await p.keyboard.press('Space'); await p.click('[data-action="restart"]'); }
  await p.waitForTimeout(100);
  const n = await stepsIn(p, 1000);
  ok(Math.abs(n - 1000 / 85) <= 1.5 && await p.evaluate(() => window.PergamonSnake.debug.clock().pending()) === 1, `rapid pauses and restarts: one loop (${n} steps in 1s at fast)`);
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Play: steering, pausing, settings, game over, best ────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', {}, '30');
  ok(await p.textContent('[data-stat="best"]') === '30', 'the stored best (sn-hi) is shown');
  await p.click('[data-action="play"]');
  ok(await phase(p) === 'playing' && await card(p) === null, 'Start: playing, no card');
  ok(await p.evaluate(() => document.activeElement === document.querySelector('.arcade-field')), 'focus moves to the field');
  ok(/Game started/.test(await p.textContent('[data-announce]')), 'starting is announced');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(400);
  ok((await state(p)).dir === 'left', 'two quick turns both count (up, then left)');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(300);
  ok((await state(p)).dir === 'left' && !(await state(p)).over, 'reversing is ignored');
  await p.keyboard.press('s');
  await p.waitForTimeout(300);
  ok((await state(p)).dir === 'down', 'W A S D steer too');
  const y0 = await p.evaluate(() => scrollY);
  for (let k = 0; k < 5; k++) await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('Space'); await p.keyboard.press('Space');
  ok(await p.evaluate(() => scrollY) === y0, 'while playing, arrows and Space don’t scroll the page');

  await p.keyboard.press('Space');
  ok(await phase(p) === 'paused' && await card(p) === 'Paused' && /Paused/.test(await p.textContent('[data-announce]')), 'Space pauses: the paused card');
  const frozen = await steps(p);
  await p.waitForTimeout(600);
  ok(await steps(p) === frozen, 'nothing moves while paused');
  ok(await p.getAttribute('[data-action="pause"]', 'aria-label') === 'Resume', 'the bar’s button offers Resume');
  await p.keyboard.press('p');
  ok(await phase(p) === 'playing', 'P resumes');
  await p.keyboard.press('Escape');
  ok(await phase(p) === 'paused', 'Escape pauses');
  await p.click('[data-action="pause"]');
  ok(await phase(p) === 'playing', 'the bar’s button resumes');

  // Settings during play: pauses; a new speed waits for the next game.
  await p.click('[data-action="settings"]');
  ok(await phase(p) === 'paused' && await p.isVisible('#snake-settings') && await p.getAttribute('[data-action="settings"]', 'aria-expanded') === 'true', 'opening Settings pauses the game');
  await p.check('input[name="snake-speed"][value="fast"]', { force: true });
  ok(/Fast starts with your next game/.test(await p.textContent('[data-note="speed"]')) && await p.evaluate(() => window.PergamonSnake.debug.speed()) === 'medium', 'a new speed waits for the next game, and says so');
  await p.keyboard.press('Escape');
  ok(!(await p.isVisible('#snake-settings')) && await p.evaluate(() => document.activeElement.dataset.action) === 'settings', 'Escape closes Settings and returns focus');
  await p.click('[data-action="restart"]');
  ok(await p.evaluate(() => window.PergamonSnake.debug.speed()) === 'fast' && /same for the whole game/.test(await p.textContent('[data-note="speed"]')), 'Restart uses the new speed at once');

  // Run into the wall: game over, a new best stored. Food is put straight
  // ahead until the score passes the stored best.
  for (let k = 0; k < 40; k++) {
    const sc = await p.evaluate(() => { const s = window.PergamonSnake.debug.state(); if (s.score < 40 && !s.over && s.snake[0].x < 22) s.food = { x: s.snake[0].x + 1, y: s.snake[0].y }; return s.score; });
    if (sc >= 40) break;
    await p.waitForTimeout(60);
  }
  await p.waitForFunction(() => window.PergamonSnake.debug.phase() === 'over', null, { timeout: 8000 });
  const final = await state(p);
  ok(final.over === 'wall' && await card(p) === 'Game over' && /hit the wall/.test(await p.textContent('[data-overlay-text]')), 'hitting the wall ends the game: the game-over card');
  ok(await p.evaluate(() => document.activeElement.dataset.action) === 'play' && await p.textContent('[data-action="play"]') === 'Play again', 'focus goes to Play again');
  ok(final.score > 30 && await p.evaluate(() => localStorage.getItem('sn-hi')) === String(final.score) && await p.textContent('[data-stat="best"]') === String(final.score) && /new best/i.test(await p.textContent('[data-overlay-text]')), `a new best (${final.score}) is stored under sn-hi and shown`);
  ok(/Game over/.test(await p.textContent('[data-announce]')), 'the end is announced');
  ok(await p.isDisabled('[data-action="pause"]'), 'pause is unavailable after the game');
  await p.keyboard.press('Enter');
  ok(await phase(p) === 'playing' && (await state(p)).score === 0 && await p.textContent('[data-stat="score"]') === '0', 'Play again: a new game, score back to 0');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Keyboard scope: the rest of the page keeps its keys ───────────────────
{
  const { p, ctx } = await page(390, 520, 'dark');
  ok(await p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 100), 'the page is taller than the window here');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => scrollY) > 0, 'before a game, arrows scroll the page as usual');
  await p.evaluate(() => scrollTo(0, 0));
  await p.click('[data-action="play"]');
  const other = p.locator('.pa-header button:visible').first();
  await other.focus();
  ok(await p.evaluate(() => !!document.activeElement.closest('.pa-header')), 'focus is on a header control');
  const dir = (await state(p)).dir;
  await p.keyboard.press('ArrowUp');
  await p.waitForTimeout(300);
  ok((await state(p)).dir === dir, 'during a game, keys on the site’s other controls are left alone');
  await ctx.close();
}

// ── Touch: swipes steer; the page scrolls when not playing ────────────────
{
  const { p, ctx, errors } = await page(390, 844, 'light', { hasTouch: true, isMobile: true });
  ok(await p.isVisible('.arcade-hint-touch') && !(await p.isVisible('.arcade-hint-keys')), 'touch devices get the swipe hint');
  ok(await p.$eval('.arcade-field', f => getComputedStyle(f).touchAction) !== 'none', 'before a game the field lets the page scroll');
  await p.tap('[data-action="play"]');
  ok(await p.$eval('.arcade-field', f => getComputedStyle(f).touchAction) === 'none', 'while playing, the field keeps swipes for steering');
  const swipe = (dx, dy) => p.evaluate(([dx, dy]) => {
    const f = document.querySelector('.arcade-field'), r = f.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2, o = { pointerId: 7, pointerType: 'touch', bubbles: true, isPrimary: true };
    f.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: x, clientY: y }, o)));
    f.dispatchEvent(new PointerEvent('pointermove', Object.assign({ clientX: x + dx / 2, clientY: y + dy / 2 }, o)));
    f.dispatchEvent(new PointerEvent('pointermove', Object.assign({ clientX: x + dx, clientY: y + dy }, o)));
    f.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: x + dx, clientY: y + dy }, o)));
  }, [dx, dy]);
  await swipe(0, -60); await p.waitForTimeout(300);
  ok((await state(p)).dir === 'up', 'a swipe up steers up');
  await swipe(-60, 4); await p.waitForTimeout(300);
  ok((await state(p)).dir === 'left', 'a swipe left steers left');
  await swipe(3, 5); await p.waitForTimeout(300);
  ok((await state(p)).dir === 'left', 'a small touch is not a swipe');
  if (shots) await p.screenshot({ path: `${shots}/snake-390-touch-playing.png` });
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Hidden tab: pauses, and nothing is made up on return ──────────────────
{
  const { p, ctx } = await page(1440, 1000, 'dark');
  await p.click('[data-action="play"]');
  await p.waitForTimeout(300);
  const hide = hidden => p.evaluate(h => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  ok(await phase(p) === 'paused' && await card(p) === 'Paused', 'hiding the tab pauses the game');
  const at = await steps(p);
  await p.waitForTimeout(1500);
  await hide(false);
  await p.waitForTimeout(400);
  ok(await phase(p) === 'paused' && await steps(p) === at, 'returning leaves it paused; nothing moved meanwhile');
  await p.click('[data-action="play"]');
  const after = await stepsIn(p, 500);
  ok(after <= 5, `resuming carries on at the normal pace, no catch-up (${after} steps in 0.5s)`);
  await ctx.close();
}

// ── Nonsense in storage ───────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', {}, 'not a number');
  ok(await p.textContent('[data-stat="best"]') === '0' && errors.length === 0, 'an unreadable best reads as 0, without errors');
  await ctx.close();
}

// ── Pictures of each state, both modes ────────────────────────────────────
if (shots) for (const [w, h, m] of [[1440, 1000, 'dark'], [1440, 1000, 'light'], [390, 844, 'dark'], [390, 844, 'light']]) {
  const { p, ctx } = await page(w, h, m, {}, '120');
  await p.click('[data-action="play"]');
  for (let k = 0; k < 4; k++) { await p.evaluate(() => { const s = window.PergamonSnake.debug.state(); s.food = { x: s.snake[0].x + 1, y: s.snake[0].y }; }); await p.waitForTimeout(140); }
  await p.keyboard.press('ArrowUp'); await p.waitForTimeout(260);
  await p.screenshot({ path: `${shots}/snake-${w}-${m}-playing.png` });
  await p.keyboard.press('Space');
  await p.screenshot({ path: `${shots}/snake-${w}-${m}-paused.png` });
  await p.click('[data-action="pause"]');
  await p.waitForFunction(() => window.PergamonSnake.debug.phase() === 'over', null, { timeout: 8000 });
  await p.screenshot({ path: `${shots}/snake-${w}-${m}-over.png` });
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
