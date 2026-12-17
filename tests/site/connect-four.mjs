// Connect Four in the browser: the compact heading and the split workspace at
// six widths in both modes (other palettes too); the board's columns as touch
// targets; play: Two Players (starters alternate, restarts keep an unfinished
// round's starter), gravity, full columns, wins, draws' dimming, scores,
// resetting, the landing preview, keyboard (arrows, Home/End, Enter, 1–7);
// Atlas AI as gold or silver (gold starts; Atlas AI opens as silver), the
// difficulty selector, its time per move, and that a pending Atlas AI move never
// lands after a restart, a mode, colour or difficulty change; falling discs with
// motion on, and play during them. Needs the local development server; nothing
// is signed in and nothing leaves the machine (other requests are refused).
//
//   node tests/site/connect-four.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/connect-four/';
const browser = await chromium.launch();

async function page(width, height, mode, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height }, reducedMotion: 'reduce' }, opts || {}));
  await ctx.addInitScript(m => { localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m })); }, mode);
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
const status = p => p.textContent('.game-status');
const round = p => p.textContent('#c4-round-label');
const score = (p, k) => p.textContent(`.game-score[data-side="${k}"] .game-score-value`).then(Number);
// The board as 6 strings of 7, top row first: G, S or '.'.
const board = p => p.$$eval('.c4-slot', ss => {
  const v = ss.map(s => (s.querySelector('.c4-disc--gold:not(.c4-disc--ghost)') ? 'G' : s.querySelector('.c4-disc--silver:not(.c4-disc--ghost)') ? 'S' : '.'));
  return [0, 1, 2, 3, 4, 5].map(r => v.slice(r * 7, r * 7 + 7).join(''));
});
const discs = p => board(p).then(b => b.join('').replace(/\./g, '').length);
const drop = (p, c) => p.click(`.c4-column >> nth=${c}`, { force: true });
const mode = (p, m) => p.check(`input[name="c4-mode"][value="${m}"]`, { force: true });
const colour = (p, c) => p.check(`input[name="c4-colour"][value="${c}"]`, { force: true });
const level = (p, l) => p.check(`input[name="c4-level"][value="${l}"]`, { force: true });

// ── Layout, every width and mode ──────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  const g = await p.evaluate(() => {
    const r = s => { const e = document.querySelector(s); return e && e.getBoundingClientRect().toJSON(); };
    const title = document.querySelector('.page-heading-title');
    const cols = [...document.querySelectorAll('.c4-column')].map(c => c.getBoundingClientRect().toJSON());
    const slots = [...document.querySelectorAll('.c4-slot')].map(c => c.getBoundingClientRect().toJSON());
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length, legacy: !!document.querySelector('.game-hero, .panel, main style'),
      stage: r('.game-stage'), side: r('.game-side'), board: r('.c4-board'), cols, slots,
      surface: getComputedStyle(document.querySelector('.game-stage')).backgroundColor, body: getComputedStyle(document.body).backgroundColor
    };
  });
  const at = `${w}px ${m}`;
  ok(g.mode === m, `${at}: theme mode applied`);
  ok(g.overflow <= 0, `${at}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Connect Four' && g.headings === 1, `${at}: the compact heading is the page’s one <h1>, named by the record`);
  ok(!g.legacy, `${at}: no legacy header, panel or inline styles`);
  const stacked = g.side.top >= g.stage.bottom;
  if (w >= 1100) ok(!stacked && Math.abs(g.stage.width / (g.stage.width + g.side.width) - 0.7) < 0.02, `${at}: 70/30 side by side`);
  else ok(stacked, `${at}: stacked, board first`);
  ok(Math.abs((g.board.left + g.board.right) / 2 - (g.stage.left + g.stage.right) / 2) < 1.5, `${at}: board centred in its panel`);
  ok(g.board.left >= g.stage.left && g.board.right <= g.stage.right && g.board.bottom <= g.stage.bottom, `${at}: board inside its panel, not clipped`);
  ok(g.slots.every(s => Math.abs(s.width - s.height) < 0.5 && Math.abs(s.width - g.slots[0].width) < 0.5), `${at}: 42 equal round slots (${Math.round(g.slots[0].width)}px)`);
  ok(g.cols.length === 7 && g.cols.every((c, i) => c.left <= g.slots[i].left + 0.5 && c.right >= g.slots[i].right - 0.5 && c.top <= g.slots[i].top + 0.5 && c.bottom >= g.slots[35 + i].bottom - 0.5), `${at}: each column’s button covers its whole column`);
  ok(g.cols.every(c => c.width >= 24 && c.height >= 44), `${at}: column targets ${Math.round(g.cols[0].width)}×${Math.round(g.cols[0].height)}px`);
  ok(errors.length === 0, `${at}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/c4-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// Other palettes: the board follows them; the discs keep their colours.
{
  const { p, ctx } = await page(1100, 900, 'light');
  const look = () => p.evaluate(() => ({ slab: getComputedStyle(document.querySelector('.c4-board')).backgroundColor, accent: getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim() }));
  await drop(p, 3); await drop(p, 3);
  const discColours = () => p.evaluate(() => ['.c4-disc--gold', '.c4-disc--silver'].map(s => getComputedStyle(document.querySelector(s + ':not(.c4-disc--ghost)')).backgroundImage));
  const base = [await look(), await discColours()];
  for (const pal of ['sapphire', 'emerald', 'copper']) {
    await p.evaluate(x => { document.documentElement.dataset.palette = x; }, pal);
    const [l, d] = [await look(), await discColours()];
    ok(l.accent !== base[0].accent && JSON.stringify(d) === JSON.stringify(base[1]), `${pal}: theme changes, gold and silver stay`);
    if (shots) await p.screenshot({ path: `${shots}/c4-1100-light-${pal}.png` });
  }
  await ctx.close();
}

// ── Play: Two Players ─────────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  ok(await p.isChecked('input[name="c4-mode"][value="local"]') && /Gold’s turn/.test(await status(p)) && await round(p) === 'Round 1', 'Two Players by default: round 1, gold starts');
  ok(!(await p.isVisible('.game-segmented--compact')) && !(await p.isVisible('[data-only="ai"]')), 'no colour or difficulty selectors in Two Players');
  ok(await p.$eval('.game-score[data-side="G"]', e => e.hasAttribute('data-turn')), 'the turn shows on gold’s score');
  await drop(p, 3);
  ok((await board(p))[5] === '...G...', 'a disc falls to the bottom row');
  await drop(p, 3);
  ok((await board(p))[4] === '...S...' && /Gold’s turn/.test(await status(p)), 'the next lands on top; turns alternate');
  // The landing preview under the pointer.
  await p.hover('.c4-column >> nth=0');
  ok(await p.$eval('.c4-slot:nth-child(36) .c4-disc--ghost', e => e.classList.contains('c4-disc--gold')).catch(() => false), 'hovering a column previews gold’s landing slot');
  for (let k = 0; k < 4; k++) await drop(p, 3);
  ok((await board(p)).every(r => r[3] !== '.'), 'column 4 filled');
  await drop(p, 3);
  ok(/Column 4 is full/.test(await status(p)) && (await discs(p)) === 6, 'a full column says so and takes nothing');
  ok(await p.$eval('.c4-column:nth-of-type(4)', e => e.getAttribute('aria-label')).catch(() => '') !== '' && await p.$$eval('.c4-column', cs => cs[3].getAttribute('aria-disabled')) === 'true', 'the full column is marked unavailable');
  await p.waitForTimeout(1700);
  // Gold wins vertically in column 1.
  for (const c of [0, 1, 0, 1, 0, 1, 0]) await drop(p, c);
  ok(/Gold wins the round/.test(await status(p)) && await score(p, 'G') === 1, 'gold wins: status and score');
  ok(await p.$$eval('.c4-slot.is-win', s => s.length) === 4 && await p.$eval('.c4-board', b => b.dataset.result) === 'win', 'the winning four are marked; the rest dimmed');
  const before = await discs(p);
  await drop(p, 5);
  ok(await discs(p) === before, 'no moves after the round ends');
  await p.click('[data-action="restart"]');
  ok(await round(p) === 'Round 2' && /Silver’s turn/.test(await status(p)) && await discs(p) === 0, 'round 2: silver starts');
  await drop(p, 2);
  await p.click('[data-action="restart"]');
  ok(await round(p) === 'Round 2' && /Silver’s turn/.test(await status(p)) && await discs(p) === 0, 'restarting an unfinished round keeps its number and starter');
  for (const c of [0, 1, 0, 1, 0, 1, 0]) await drop(p, c);   // silver wins
  ok(await score(p, 'S') === 1, 'silver’s win is counted');
  await p.click('[data-action="restart"]');
  ok(await round(p) === 'Round 3' && /Gold’s turn/.test(await status(p)), 'round 3: gold starts again');
  await p.click('[data-action="reset"]');
  ok(await score(p, 'G') === 0 && await score(p, 'S') === 0 && await round(p) === 'Round 1' && /Gold’s turn/.test(await status(p)), 'reset scores: a new match');

  // Keyboard: one tab stop; arrows, Home, End, Enter; 1–7 drop directly.
  await p.focus('.c4-column >> nth=3');
  ok(await p.$$eval('.c4-column', cs => cs.filter(c => c.tabIndex === 0).length) === 1, 'one tab stop for the board');
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  ok(await p.evaluate(() => [...document.querySelectorAll('.c4-column')].indexOf(document.activeElement)) === 1, 'arrow keys move between columns');
  ok(await p.$eval('.c4-slot:nth-child(37) .c4-disc--ghost', () => true).catch(() => false), 'focusing a column previews the landing slot');
  await p.keyboard.press('Enter');
  ok((await board(p))[5][1] === 'G', 'Enter drops');
  await p.keyboard.press('End'); await p.keyboard.press('Space');
  ok((await board(p))[5][6] === 'S', 'End, then Space drops');
  await p.keyboard.press('Home');
  ok(await p.evaluate(() => [...document.querySelectorAll('.c4-column')].indexOf(document.activeElement)) === 0, 'Home goes to column 1');
  await p.keyboard.press('5');
  ok((await board(p))[5][4] === 'G' && await p.evaluate(() => [...document.querySelectorAll('.c4-column')].indexOf(document.activeElement)) === 4, 'the 5 key drops in column 5 and focuses it');
  await p.focus('[data-action="reset"]');
  await p.keyboard.press('3');
  ok((await board(p))[5][2] === '.', 'number keys do nothing when the board doesn’t have focus');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Atlas AI ──────────────────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await mode(p, 'ai');
  ok(await p.isVisible('.game-segmented--compact') && await p.isVisible('[data-only="ai"]'), 'Atlas AI: colour and difficulty selectors appear');
  ok(await p.$$eval('input[name="c4-level"]', l => l.map(i => i.value + (i.checked ? '*' : '')).join()) === 'easy,medium*,hard', 'three difficulties, medium chosen');
  ok(await p.textContent('.game-score[data-side="G"] .game-score-name') === 'You' && await p.textContent('.game-score[data-side="S"] .game-score-name') === 'Atlas AI', 'scores name you and Atlas AI');
  ok(/Your turn\. You are gold/.test(await status(p)), 'as gold you start');
  await drop(p, 3);
  ok(/Atlas AI is thinking/.test(await status(p)), 'Atlas AI thinks');
  await drop(p, 4);
  ok(await discs(p) === 1, 'your columns are locked while it thinks');
  await p.waitForFunction(() => document.querySelectorAll('.c4-disc--silver:not(.c4-disc--ghost)').length === 1, null, { timeout: 3000 });
  ok(/Your turn/.test(await status(p)), 'Atlas AI answers; your turn again');

  // As silver, Atlas AI (gold) opens.
  await colour(p, 'S');
  ok(await discs(p) === 0 && /Atlas AI starts this round/.test(await status(p)), 'as silver: a new match, Atlas AI starts');
  await p.waitForFunction(() => document.querySelectorAll('.c4-disc--gold:not(.c4-disc--ghost)').length === 1, null, { timeout: 3000 });
  ok(/Your turn\. You are silver/.test(await status(p)), 'Atlas AI opened with gold');

  // Stale moves: change things while Atlas AI is about to move.
  for (const [what, act] of [
    ['restart', () => p.click('[data-action="restart"]')],
    ['reset', () => p.click('[data-action="reset"]')],
    ['difficulty', () => level(p, 'easy')],
    ['two players', () => mode(p, 'local')]
  ]) {
    if (what === 'two players') { await mode(p, 'ai'); await colour(p, 'G'); await colour(p, 'S'); }
    await p.click('[data-action="restart"]');                 // a fresh round: Atlas AI about to open
    await p.waitForTimeout(100);
    await act();
    await p.waitForTimeout(1200);
    const n = await discs(p);
    ok(what === 'two players' ? n === 0 : n === 1, `${what} while Atlas AI was about to move: no stale disc (${n} on the board)`);
  }

  // Hard: its time per move in the page.
  await mode(p, 'ai'); await colour(p, 'G'); await level(p, 'hard');
  let slowest = 0;
  for (const c of [3, 3, 2, 4, 1]) {
    if (!/Your turn/.test(await status(p))) break;
    const before = await discs(p);
    const t = Date.now();
    await drop(p, c);
    await p.waitForFunction(n => document.querySelectorAll('.c4-slot .c4-disc:not(.c4-disc--ghost)').length >= n + 2 || /wins|Draw/.test(document.querySelector('.game-status').textContent), before, { timeout: 5000 });
    slowest = Math.max(slowest, Date.now() - t);
  }
  ok(slowest < 1500, `hard answers within 1.5s, its 0.35s pause included (slowest ${slowest}ms)`);
  ok(/hard|many moves/i.test(await p.textContent('[data-note="level"]')), 'the difficulty note explains the level');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Motion: falling discs, and play during them ───────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', { reducedMotion: 'no-preference' });
  await drop(p, 0);
  const moving = await p.$eval('.c4-slot:nth-child(36) .c4-disc', d => d.getAnimations().length > 0);
  ok(moving, 'a disc animates as it falls');
  await drop(p, 1);                                           // silver answers before gold's disc has landed
  ok((await board(p))[5] === 'GS.....', 'the next player can drop while a disc is still falling');
  for (const c of [0, 1, 0, 1]) await drop(p, c);
  await drop(p, 0);                                           // gold's fourth: a win
  ok(/Gold wins/.test(await status(p)), 'the win is announced at once');
  await p.waitForTimeout(900);
  ok(await p.$$eval('.c4-slot.is-win', s => s.length) === 4, 'and shown once the last disc has landed');
  await p.click('[data-action="restart"]');
  ok(await discs(p) === 0 && await p.$$eval('.c4-slot .c4-disc', d => d.filter(x => !x.classList.contains('c4-disc--ghost')).length) === 0, 'restart clears falling discs too');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
