// Pong in the browser: the compact heading over the arcade workspace at six
// widths in both modes (an 8:5 court that fits narrow screens, the bar, the
// cards); Atlas AI by default at Medium; Settings (opponent and level, applied
// from the next match during one); both paddles by keys at once in Two players
// and the arrows not scrolling during a match; pointer and two-finger touch
// control by halves; a click or tap on the court never starting or pausing
// anything; 120 steps a second and one loop; pausing; a won match and nothing
// scoring after it; keys between matches left to the page. Needs the local
// development server; nothing is signed in and nothing leaves the machine.
//
//   node tests/site/pong.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/pong/';
const browser = await chromium.launch();

async function page(width, height, mode, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height }, reducedMotion: 'reduce' }, opts || {}));
  await ctx.addInitScript(m => localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m })), mode);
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
const phase = p => D(p, () => window.PergamonPong.debug.phase());
const state = p => D(p, () => { const s = window.PergamonPong.debug.state(); return { mode: s.mode, level: s.level, left: s.left.y, right: s.right.y, score: Object.assign({}, s.score), wait: s.wait, over: s.over, ball: Object.assign({}, s.ball) }; });
const ticks = p => D(p, () => window.PergamonPong.debug.ticks());
const card = p => D(p, () => { const o = document.querySelector('[data-overlay]'); return o.hidden ? null : o.querySelector('[data-overlay-title]').textContent; });
const court = p => D(p, () => document.querySelector('.pong-canvas').getBoundingClientRect().toJSON());
const at = (box, x, y) => ({ x: box.x + (x / 800) * box.width, y: box.y + (y / 500) * box.height });
// Keep the ball out of the way (waiting to serve) so paddles can be measured.
const holdServe = p => D(p, () => { window.PergamonPong.debug.state().wait = 1e9; });

// ── Layout ────────────────────────────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  const g = await D(p, () => {
    const r = s => document.querySelector(s).getBoundingClientRect().toJSON();
    const title = document.querySelector('.page-heading-title');
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length,
      legacy: !!document.querySelector('.game-hero, .panel, main style, #pongCanvas, [onclick], .diff-btn'),
      shell: r('.arcade-workspace'), field: r('.arcade-field'), card: r('.arcade-card'), tools: r('.arcade-tools'),
      stats: [...document.querySelectorAll('.arcade-stat')].map(e => e.getBoundingClientRect().toJSON()),
      labels: [...document.querySelectorAll('.arcade-stat dt')].map(e => e.textContent), vh: innerHeight,
      canvas: document.querySelector('.pong-canvas').width
    };
  });
  const a = `${w}px ${m}`;
  ok(g.mode === m, `${a}: theme mode applied`);
  ok(g.overflow <= 0, `${a}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Pong' && g.headings === 1, `${a}: the compact heading is the one <h1>`);
  ok(!g.legacy, `${a}: no legacy header, panel, inline styles or handlers`);
  ok(Math.abs(g.field.width / g.field.height - 1.6) < 0.02 && g.field.left >= g.shell.left && g.field.right <= g.shell.right, `${a}: an 8:5 court inside the shell (${Math.round(g.field.width)}px)`);
  ok(g.stats.every(s => s.right <= g.tools.left) && g.stats.every(s => s.height < 70), `${a}: both scores fit beside the tools, one line each`);
  ok(g.labels.join('|') === 'You|Atlas · Medium', `${a}: Atlas AI at Medium by default`);
  ok(g.card.left >= g.field.left && g.card.right <= g.field.right && g.card.top >= g.field.top && g.card.bottom <= g.field.bottom, `${a}: the start card fits the court`);
  if (w >= 1100) ok(g.field.bottom <= g.vh, `${a}: the whole court fits the window`);
  ok(g.canvas >= Math.round(g.field.width) - 2, `${a}: the canvas is drawn at the court’s size`);
  ok(errors.length === 0, `${a}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/pong-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Atlas AI: keys, mouse, a click doesn't start or pause ─────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  const box = await court(p);
  await p.mouse.click(box.x + 20, box.y + 20);
  ok(await phase(p) === 'ready', 'a click on the court (outside the card) doesn’t start a match');
  await p.click('[data-action="play"]');
  ok(await phase(p) === 'playing' && await card(p) === null, 'Start begins the match');
  await holdServe(p);
  let s0 = await state(p);
  await p.keyboard.down('w'); await p.waitForTimeout(200); await p.keyboard.up('w');
  let s1 = await state(p);
  ok(s1.left < s0.left - 40, 'W moves the gold paddle up');
  await p.keyboard.down('ArrowDown'); await p.waitForTimeout(200); await p.keyboard.up('ArrowDown');
  ok((await state(p)).left > s1.left + 40, 'with Atlas AI, ↓ moves the gold paddle too');
  const y0 = await D(p, () => scrollY);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp');
  ok(await D(p, () => scrollY) === y0, 'arrows don’t scroll the page during a match');
  const pt = at(box, 300, 120);
  await p.mouse.move(pt.x, pt.y); await p.waitForTimeout(60);
  ok(Math.abs((await state(p)).left + 42 - 120) < 2, 'the mouse over the court places the gold paddle');
  await p.mouse.click(pt.x, pt.y);
  ok(await phase(p) === 'playing', 'clicking during a match doesn’t pause it');
  await p.keyboard.down('s'); await p.waitForTimeout(150); await p.keyboard.up('s');
  ok((await state(p)).left > 120 - 42 + 20, 'keys still work after the mouse');
  // Hold a key, lose window focus: it is let go.
  await p.keyboard.down('w');
  await D(p, () => window.dispatchEvent(new Event('blur')));
  const yb = (await state(p)).left;
  await p.waitForTimeout(150);
  ok((await state(p)).left === yb, 'leaving the window lets held keys go');
  await p.keyboard.up('w');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Two players, Settings ─────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await p.click('[data-action="settings"]');
  ok(await p.isVisible('#pong-settings') && await p.isVisible('[data-section="level"]'), 'Settings: opponent and Atlas AI level');
  await p.click('label:has(input[value="hard"])');
  ok(await p.textContent('[data-name="right"]') === 'Atlas · Hard', 'between matches a new level shows at once');
  await p.click('label:has(input[value="two"])');
  ok(!(await p.isVisible('[data-section="level"]')), 'Two players hides the level');
  ok(await p.textContent('[data-name="left"]') === 'Player 1' && await p.textContent('[data-name="right"]') === 'Player 2', 'the bar names the players');
  ok(/Player 1: W and S/.test(await p.textContent('[data-hint="keys"]')), 'the instructions change');
  await p.keyboard.press('Escape');
  ok(!(await p.isVisible('#pong-settings')), 'Escape closes Settings');
  await p.click('[data-action="play"]');
  ok((await state(p)).mode === 'two', 'the match is two-player');
  await holdServe(p);
  const s0 = await state(p);
  await p.keyboard.down('w'); await p.keyboard.down('ArrowDown');
  await p.waitForTimeout(220);
  await p.keyboard.up('w'); await p.keyboard.up('ArrowDown');
  const s1 = await state(p);
  ok(s1.left < s0.left - 40 && s1.right > s0.right + 40, 'both paddles move at once (W and ↓)');
  // Settings during a match: pauses, applies from the next.
  await p.click('[data-action="settings"]');
  ok(await phase(p) === 'paused', 'opening Settings pauses');
  await p.click('label:has(input[value="ai"])');
  ok(/next match/.test(await p.textContent('[data-note="settings"]')), 'a change during a match: from the next one');
  ok((await state(p)).mode === 'two' && await p.textContent('[data-name="right"]') === 'Player 2', 'the match keeps its opponent');
  await p.keyboard.press('Escape');
  await p.click('[data-action="restart"]');
  ok((await state(p)).mode === 'ai' && (await state(p)).level === 'hard' && await p.textContent('[data-name="right"]') === 'Atlas · Hard', 'the next match uses it');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Touch: halves, two fingers, tap doesn't start ─────────────────────────
{
  const { p, ctx, errors } = await page(390, 844, 'light', { hasTouch: true, isMobile: true });
  ok(await p.isVisible('.arcade-hint .arcade-hint-touch'), 'touch devices get the touch hint');
  const box = await court(p);
  await p.touchscreen.tap(box.x + 10, box.y + 10);
  ok(await phase(p) === 'ready', 'a tap on the court doesn’t start a match');
  await p.click('[data-action="settings"]');
  await p.click('label:has(input[value="two"])');
  await p.click('[data-action="settings"]');
  await p.tap('[data-action="play"]');
  await holdServe(p);
  ok(await p.$eval('.arcade-field', f => getComputedStyle(f).touchAction) === 'none', 'during a match the court keeps drags');
  const ev = (type, id, x, y) => D(p, ([type, id, x, y]) => document.querySelector('.arcade-field').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })), [type, id, x, y]);
  const L = at(box, 150, 100), Rt = at(box, 650, 400);
  await ev('pointerdown', 1, L.x, L.y);
  await ev('pointerdown', 2, Rt.x, Rt.y);
  const L2 = at(box, 150, 300), R2 = at(box, 650, 150);
  await ev('pointermove', 1, L2.x, L2.y);
  await ev('pointermove', 2, R2.x, R2.y);
  await p.waitForTimeout(60);
  let s = await state(p);
  ok(Math.abs(s.left + 42 - 300) < 3 && Math.abs(s.right + 42 - 150) < 3, `two fingers, one per half, move both paddles (${(s.left + 42).toFixed(0)}, ${(s.right + 42).toFixed(0)})`);
  // A finger that started on the left keeps the left paddle even crossing the line.
  const L3 = at(box, 600, 200);
  await ev('pointermove', 1, L3.x, L3.y);
  await p.waitForTimeout(40);
  s = await state(p);
  ok(Math.abs(s.left + 42 - 200) < 3 && Math.abs(s.right + 42 - 150) < 3, 'a finger keeps its paddle across the centre line');
  await ev('pointerup', 1, L3.x, L3.y); await ev('pointerup', 2, R2.x, R2.y);
  ok(await phase(p) === 'playing', 'touches never pause');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Timing, pausing, the end of a match ───────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await p.click('[data-action="play"]');
  let t0 = await ticks(p); await p.waitForTimeout(1000);
  let n = (await ticks(p)) - t0;
  ok(Math.abs(n - 120) <= 8, `120 steps a second (${n})`);
  for (let k = 0; k < 4; k++) { await p.keyboard.press('p'); await p.click('[data-action="restart"]'); }
  for (let k = 0; k < 4; k++) { await p.keyboard.press('Space'); await p.keyboard.press('Space'); }
  t0 = await ticks(p); await p.waitForTimeout(1000);
  n = (await ticks(p)) - t0;
  ok(Math.abs(n - 120) <= 8 && await D(p, () => window.PergamonPong.debug.clock().pending()) === 1, `one loop after restarts and pauses (${n})`);
  await p.keyboard.press('p');
  ok(await phase(p) === 'paused' && await card(p) === 'Paused', 'P pauses: the paused card');
  const b0 = (await state(p)).ball; await p.waitForTimeout(400); const b1 = (await state(p)).ball;
  ok(b0.x === b1.x && b0.y === b1.y, 'nothing moves while paused');
  await p.click('[data-action="pause"]');
  ok(await phase(p) === 'playing', 'the bar’s button resumes');
  await p.keyboard.press('Escape');
  ok(await phase(p) === 'paused', 'Escape pauses');
  await p.keyboard.press('Space');
  ok(await phase(p) === 'playing', 'Space resumes');
  const hide = h => D(p, h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true);
  ok(await phase(p) === 'paused', 'hiding the tab pauses');
  await hide(false);
  await p.keyboard.press('p');
  // Win it: 6–3, then one more point for player 1.
  await D(p, () => { const s = window.PergamonPong.debug.state(); s.score.left = 6; s.score.right = 3; s.wait = 0; s.right.y = 0; Object.assign(s.ball, { x: 760, y: 480, vx: 600, vy: 0 }); s.ai.next = 1e9; s.ai.aimY = 0; });
  await p.waitForFunction(() => window.PergamonPong.debug.phase() === 'over', null, { timeout: 3000 });
  ok(await card(p) === 'You win!' && /7–3/.test(await p.textContent('[data-overlay-text]')), 'the match is won at 7: the result card');
  ok(await p.textContent('[data-stat="left"]') === '7' && await p.textContent('[data-stat="right"]') === '3', 'the bar shows 7–3');
  ok(/You win! 7–3/.test(await p.textContent('[data-announce]')), 'announced');
  ok(await p.isDisabled('[data-action="pause"]') && await p.evaluate(() => document.activeElement.dataset.action) === 'play', 'pause unavailable; focus on Play again');
  const t1 = await ticks(p); await p.waitForTimeout(300);
  ok(await ticks(p) === t1 && (await state(p)).score.left === 7, 'nothing runs or scores after the match');
  await p.keyboard.press('Enter');
  const s = await state(p);
  ok(await phase(p) === 'playing' && s.score.left === 0 && s.score.right === 0, 'Play again: 0–0');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Between matches, the page keeps its keys ──────────────────────────────
{
  const { p, ctx } = await page(390, 520, 'dark');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(250);
  ok(await D(p, () => scrollY) > 0, 'before a match, arrows scroll the page');
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
