// Tic-Tac-Toe in the browser: the compact heading, the split workspace at every
// width in both modes; board geometry steady through play, hover and the winning
// pulse; play: Two Players (starters alternate), Atlas AI as X or O (never beaten,
// X starts every round),
// the mark selector, scores, restarting, resetting, keyboard. Needs the local
// development server; nothing is signed in and nothing leaves the machine (other
// requests are refused).
//
//   node tests/site/tic-tac-toe.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/tic-tac-toe/';
const browser = await chromium.launch();

async function page(width, height, mode) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript(m => { localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m })); }, mode);
  await ctx.route(u => !u.href.startsWith(SITE) && !/fonts\.(googleapis|gstatic)\.com/.test(u.host), r => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(URL_);
  await p.waitForSelector('.page-heading-frame');
  await p.waitForTimeout(300);
  return { p, ctx, errors };
}
const status = p => p.textContent('.game-status');
const score = (p, m) => p.textContent(`.game-score[data-mark="${m}"] .game-score-value`).then(Number);
const marks = p => p.$$eval('.ttt-cell', cs => cs.map(c => (c.querySelector('.ttt-mark--x') ? 'X' : c.querySelector('.ttt-mark--o') ? 'O' : '')));
const click = (p, i) => p.click(`.ttt-cell >> nth=${i}`, { force: true });         // unplayable cells too: the game must refuse them
const mode = (p, m) => p.check(`input[name="ttt-mode"][value="${m}"]`, { force: true });

// ── Layout, every width and mode ──────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [820, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  const g = await p.evaluate(() => {
    const r = s => { const e = document.querySelector(s); return e && e.getBoundingClientRect(); };
    const title = document.querySelector('.page-heading-title');
    const cs = getComputedStyle(title);
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      heading: r('.page-heading'), emblem: r('.page-heading-emblem'), divider: r('.page-heading-divider'), title: r('.page-heading-title'),
      tag: title.tagName, text: title.textContent, size: parseFloat(cs.fontSize), family: cs.fontFamily, lines: Math.round(title.getBoundingClientRect().height / parseFloat(cs.lineHeight)),
      sub: !!document.querySelector('.page-heading-sub, .page-heading-count, .page-heading-rule'),
      stage: r('.game-stage'), side: r('.game-side'), board: r('.ttt-board'),
      surface: getComputedStyle(document.querySelector('.game-stage')).backgroundColor, cell: getComputedStyle(document.querySelector('.ttt-cell')).backgroundColor,
      headings: document.querySelectorAll('h1').length
    };
  });
  const at = `${w}px ${m}`;
  ok(g.mode === m, `${at}: theme mode applied`);
  ok(g.overflow <= 0, `${at}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Tic-Tac-Toe' && g.headings === 1, `${at}: the heading is the page’s one <h1>, named by the record`);
  ok(!g.sub, `${at}: no subtitle, rules or count`);
  ok(/Roboto Slab|Aptos Slab/.test(g.family), `${at}: the title is in the display font`);
  ok(g.lines === 1, `${at}: the title is one line`);
  ok(g.emblem.left < g.divider.left && g.divider.right <= g.title.left + 1, `${at}: emblem, divider, title, left to right`);
  ok(Math.abs((g.emblem.top + g.emblem.bottom) / 2 - (g.heading.top + g.heading.bottom) / 2) < 2 && Math.abs((g.title.top + g.title.bottom) / 2 - (g.heading.top + g.heading.bottom) / 2) < 4, `${at}: vertically centred`);
  if (w > 480) {
    ok(Math.abs(g.heading.height - 100) <= 4 && g.emblem.width === 56 && g.size === 36, `${at}: about 100px tall, 56px emblem, 36px title (${g.heading.height}, ${g.emblem.width}, ${g.size})`);
  } else ok(g.heading.height <= 90 && g.emblem.width === 44 && g.size >= 24, `${at}: narrow: ${g.heading.height}px tall, ${g.emblem.width}px emblem, ${g.size}px title`);
  ok(g.title.left - g.divider.right < 24, `${at}: the title starts right after the divider`);
  const stacked = g.side.top >= g.stage.bottom;
  if (w >= 1100) ok(!stacked && Math.abs(g.stage.width / (g.stage.width + g.side.width) - 0.7) < 0.02, `${at}: 70/30 side by side (${(g.stage.width / (g.stage.width + g.side.width)).toFixed(3)})`);
  else ok(stacked, `${at}: stacked, board first`);
  ok(Math.abs((g.board.left + g.board.right) / 2 - (g.stage.left + g.stage.right) / 2) < 1.5 && Math.abs((g.board.top + g.board.bottom) / 2 - (g.stage.top + g.stage.bottom) / 2) < 1.5, `${at}: board centred in its panel`);
  ok(Math.abs(g.board.width - g.board.height) < 1, `${at}: square board (${Math.round(g.board.width)}px)`);
  ok(errors.length === 0, `${at}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/ttt-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Board geometry: the same before, during and after play ────────────────
const geometry = p => p.evaluate(() => {
  const r = e => { const b = e.getBoundingClientRect(); return [b.left + scrollX, b.top + scrollY, b.width, b.height].map(v => Math.round(v * 10) / 10); };
  return { board: r(document.querySelector('.ttt-board')), cells: [...document.querySelectorAll('.ttt-cell')].map(r) };
});
const sameGeometry = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const regular = g => g.cells.every(c => Math.abs(c[2] - c[3]) < 0.2 && Math.abs(c[2] - g.cells[0][2]) < 0.2 && Math.abs(c[3] - g.cells[0][3]) < 0.2);
for (const [w, h] of [[1440, 1000], [390, 844]]) {
  // Motion on, so the marks' drawing and the winning pulse run while measured.
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.route(u => !u.href.startsWith(SITE) && !/fonts\.(googleapis|gstatic)\.com/.test(u.host), r => r.abort());
  const p = await ctx.newPage();
  await p.goto(URL_); await p.waitForSelector('.page-heading-frame'); await p.waitForTimeout(300);
  const before = await geometry(p);
  ok(regular(before), `${w}px: nine identical square cells (${before.cells[0][2]}px)`);
  let steady = true;
  for (const i of [0, 3, 4, 5]) {
    await p.hover(`.ttt-cell >> nth=${i}`);
    await click(p, i);
    for (const t of [0, 60, 150]) { await p.waitForTimeout(t); if (!sameGeometry(before, await geometry(p))) steady = false; }
  }
  ok(steady, `${w}px: cells and board unchanged by marks, their drawing and hover`);
  await click(p, 8);                                       // X wins: the pulse runs
  let still = true;
  for (let t = 0; t < 16; t++) { if (!sameGeometry(before, await geometry(p))) still = false; await p.waitForTimeout(100); }
  ok(still && (await p.$$('.ttt-cell.is-win')).length === 3, `${w}px: unchanged through the winning highlight and pulse`);
  await p.click('[data-action="restart"]');
  ok(sameGeometry(before, await geometry(p)), `${w}px: unchanged after restarting`);
  await ctx.close();
}

// ── Play ──────────────────────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  const picker = () => p.isVisible('.game-segmented--compact');
  const name = m => p.textContent(`.game-score[data-mark="${m}"] .game-score-name`);
  ok(await p.isChecked('input[value="local"]') && /Player X/.test(await status(p)) && await name('X') === 'Player X', 'starts with Two Players: X starts, players named');
  ok(await p.$$eval('input[name="ttt-mode"]', l => l.map(i => i.value).join()) === 'local,ai', 'two modes: Two Players and Atlas AI');
  ok(await p.$$eval('.game-segmented:not(.game-segmented--compact) .game-segment', l => l.map(e => e.textContent.trim()).join() + ' ' + Math.abs(l[0].offsetWidth - l[1].offsetWidth)) === 'Two Players,Atlas AI 0', 'the two options are equally wide');
  ok(!(await picker()), 'no mark selector in Two Players');
  ok(await p.$eval('.game-score[data-mark="X"]', e => e.hasAttribute('data-turn')), 'turn shown on X’s score');
  for (const i of [0, 3, 1, 4]) await click(p, i);
  await click(p, 4);
  ok((await marks(p)).join('') === 'XXOO', 'an occupied cell is refused');
  await click(p, 2);
  ok(/Player X wins/.test(await status(p)) && await score(p, 'X') === 1 && (await p.$$('.ttt-cell.is-win')).length === 3, 'X wins: status, score, winning line');
  await click(p, 8);
  ok(!(await marks(p))[8], 'no moves after the round ends');
  await p.click('[data-action="restart"]');
  ok(/Player O/.test(await status(p)) && (await marks(p)).every(v => !v), 'the next round: O starts');
  for (const i of [0, 1, 2, 4, 3, 5, 7, 6, 8]) await click(p, i);
  ok(/Draw/.test(await status(p)) && await score(p, 'draw') === 1, 'a draw is counted');
  await p.click('[data-action="restart"]');
  ok(/Player X/.test(await status(p)), 'starter alternates back to X');
  await click(p, 4);
  await p.click('[data-action="restart"]');
  ok(/Player X/.test(await status(p)) && (await marks(p)).every(v => !v), 'restarting an unfinished round keeps its starter');
  await p.click('[data-action="reset"]');
  ok(await score(p, 'X') === 0 && await score(p, 'draw') === 0 && await score(p, 'O') === 0, 'reset scores');

  // Keyboard: one tab stop, arrows, Enter and Space.
  await p.focus('.ttt-cell >> nth=4');
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowUp');
  ok(await p.evaluate(() => [...document.querySelectorAll('.ttt-cell')].indexOf(document.activeElement)) === 0, 'arrow keys move between cells');
  await p.keyboard.press('Enter');
  await p.keyboard.press('ArrowRight'); await p.keyboard.press(' ');
  ok((await marks(p)).slice(0, 2).join('') === 'XO', 'Enter and Space play');
  ok(await p.$$eval('.ttt-cell', cs => cs.filter(c => c.tabIndex === 0).length) === 1, 'the board is one tab stop');
  ok((await p.getAttribute('.ttt-cell >> nth=0', 'aria-label')) === 'Row 1, column 1, X', 'cells say what they hold');

  // Atlas AI, playing X (the default mark).
  await mode(p, 'ai');
  ok(await score(p, 'X') === 0 && (await marks(p)).every(v => !v) && await name('X') === 'You' && await name('O') === 'Atlas AI', 'Atlas AI: a new match, you are X');
  ok(await picker() && await p.isChecked('input[name="ttt-mark"][value="X"]'), 'the mark selector appears, X chosen');
  ok(/Your turn\. You are X/.test(await status(p)), 'you start as X');
  await click(p, 4);
  ok(/Atlas AI is thinking/.test(await status(p)), 'Atlas AI is thinking');
  await click(p, 0);
  ok((await marks(p)).filter(Boolean).length === 1, 'cells are locked while it thinks');
  await p.waitForFunction(() => document.querySelectorAll('.ttt-board .ttt-mark--o').length === 1);
  ok(/Your turn/.test(await status(p)), 'Atlas AI answers as O');

  // Choosing O: a new match, Atlas AI plays X and starts the first round.
  await click(p, 8);
  await p.check('input[name="ttt-mark"][value="O"]', { force: true });
  ok(await name('O') === 'You' && await name('X') === 'Atlas AI', 'choosing O: you are O, Atlas AI is X');
  ok(/Atlas AI starts this round/.test(await status(p)) && await p.$eval('.game-score[data-mark="X"]', e => e.hasAttribute('data-turn')), 'X starts the first round: Atlas AI, shown on its score');
  await p.waitForFunction(() => document.querySelectorAll('.ttt-board .ttt-mark--x').length === 1);
  ok(/Your turn\. You are O/.test(await status(p)) && (await marks(p)).filter(Boolean).join('') === 'X', 'then your turn as O');

  // Never beaten as either mark; scores add up; X starts every round, after wins,
  // losses, draws, restarts and resets alike.
  async function rounds(n, me) {
    const starts = [];
    for (let k = 0; k < n; k++) {
      let first = null;
      for (;;) {
        const s = await status(p), m = await marks(p);
        if (first === null && m.some(Boolean)) first = m.find(Boolean);
        if (/wins|Draw/.test(s)) break;
        if (/Your turn/.test(s)) { const free = m.map((v, i) => (v ? -1 : i)).filter(i => i >= 0); await click(p, free[(k * 7 + free.length * 3) % free.length]); }
        else await p.waitForTimeout(100);
      }
      starts.push(first);
      await p.click('[data-action="restart"]');
    }
    const mine = await score(p, me), its = await score(p, me === 'X' ? 'O' : 'X'), d = await score(p, 'draw');
    return { mine, its, d, starts: starts.join('') };
  }
  let r = await rounds(6, 'O');
  ok(r.mine === 0 && r.its + r.d === 6 && r.starts === 'XXXXXX', `Atlas AI as X: unbeaten in 6 rounds (${r.its} wins, ${r.d} draws), it starts every round (${r.starts})`);
  await p.click('[data-action="reset"]');
  ok(/Atlas AI starts this round/.test(await status(p)), 'after Reset scores, Atlas AI (X) starts again');
  await p.waitForFunction(() => document.querySelectorAll('.ttt-board .ttt-mark--x').length === 1);
  await click(p, (await marks(p)).findIndex(v => !v));
  await p.waitForFunction(() => document.querySelectorAll('.ttt-board .ttt-mark--x').length === 2);
  await p.click('[data-action="restart"]');
  ok(/Atlas AI starts this round/.test(await status(p)), 'restarting an unfinished round: Atlas AI (X) starts');
  await p.waitForFunction(() => document.querySelectorAll('.ttt-board .ttt-mark').length === 1);
  await p.check('input[name="ttt-mark"][value="X"]', { force: true });
  ok(await score(p, 'X') + await score(p, 'O') + await score(p, 'draw') === 0, 'changing mark resets the scores');
  r = await rounds(6, 'X');
  ok(r.mine === 0 && r.its + r.d === 6 && r.starts === 'XXXXXX', `Atlas AI as O: unbeaten in 6 rounds (${r.its} wins, ${r.d} draws), you start every round (${r.starts})`);
  ok(/Your turn\. You are X/.test(await status(p)), 'as X, you start the next round too');

  await mode(p, 'local');
  ok(!(await picker()) && await name('X') === 'Player X' && await score(p, 'O') === 0, 'back to Two Players: selector hidden, new match');
  ok(/Player X’s turn/.test(await status(p)), 'Two Players: X starts the new match');
  for (const i of [0, 3, 1, 4, 2]) await click(p, i);
  await p.click('[data-action="restart"]');
  ok(/Player O’s turn/.test(await status(p)), 'Two Players still alternates after switching back');
  ok(errors.length === 0, 'no script errors while playing');
  await ctx.close();
}

// ── The mark selector beside the Round label, every width ────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx } = await page(w, h, m);
  const top = () => p.$eval('.game-status', e => e.getBoundingClientRect().top + scrollY);   // in the page, wherever it is scrolled
  const before = await top();
  await mode(p, 'ai');
  const g = await p.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect();
    return { side: r('.game-side'), label: r('#ttt-round-label'), pick: r('.game-segmented--compact'), status: r('.game-status'), opts: [...document.querySelectorAll('.game-segmented--compact .game-segment')].map(e => e.getBoundingClientRect()) };
  });
  const at = `${w}px ${m}`;
  ok(Math.abs(g.pick.right - (g.side.right - (g.side.right - g.status.right))) < 1.5 && g.pick.left > g.label.right, `${at}: selector at the right of the Round row`);
  ok(Math.abs((g.pick.top + g.pick.bottom) / 2 - (g.label.top + g.label.bottom) / 2) < 2, `${at}: level with the Round label`);
  ok(g.pick.bottom <= g.status.top, `${at}: clear of the round status`);
  ok(Math.abs(await top() - before) < 0.5, `${at}: showing it doesn’t move the status`);
  ok(g.opts.every(o => o.width >= 32 && o.height >= 32), `${at}: options at least 32px`);
  if (shots && (w === 390 || w === 1440)) await p.screenshot({ path: `${shots}/ttt-ai-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
