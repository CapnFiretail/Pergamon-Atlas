// Chess Forge in the browser: the compact heading over the three-column
// workspace at six widths in both modes (three columns, then the board first);
// the original pieces drawn locally (nothing fetched from elsewhere); moving by
// mouse and keyboard; promotion (the choice, Cancel, Escape) without turning
// the board; two players with the board turning after each move; Atlas AI
// answering from its worker as White or Black, and its stale answers ignored
// after New game; the clocks (charged by elapsed time, White's first move
// free, a flag losing or drawing against a lone king); review (read-only,
// the game going on); checkmate, stalemate, a threefold claim, resignation;
// a move (yours, the other player's or Atlas's) cancelling a pending Resign
// or New game, so the next click asks again;
// settings applying at once before the first move and from New game after.
// Needs the local development server; nothing is signed in and nothing
// leaves the machine (other requests are refused and counted).
//
//   node tests/site/chess-forge.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/chess-forge/';
const browser = await chromium.launch();

async function page(width, height, mode, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height }, reducedMotion: 'reduce' }, opts || {}));
  await ctx.addInitScript(m => localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m })), mode);
  const outside = [];
  await ctx.route(u => !u.href.startsWith(SITE) && !/fonts\.(googleapis|gstatic)\.com/.test(u.host), r => { outside.push(r.request().url()); r.abort(); });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ads|adsbygoogle|googlesyndication|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(URL_);
  await p.waitForSelector('.page-heading-frame');
  await p.waitForTimeout(250);
  return { p, ctx, errors, outside };
}
const D = (p, f, a) => p.evaluate(f, a);
const idx = n => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);
const sq = n => `.cf-sq[data-sq="${idx(n)}"]`;
const move = async (p, a, b) => { await p.click(sq(a)); await p.click(sq(b)); };
const g = p => D(p, () => { const x = window.PergamonChess.debug.game(); return { mode: x.mode, human: x.human, level: x.level, time: x.time, moves: x.moves.map(m => m.san), over: x.over, result: x.result, reason: x.reason, started: x.started, clock: Object.assign({}, x.clock), turn: x.positions[x.positions.length - 1].turn }; });
const status = p => p.textContent('[data-status]');
const orientation = p => p.getAttribute('.cf-board', 'data-orientation');
const fast = p => D(p, () => { window.PergamonChess.debug.pace = 0.05; });
const setting = (p, name, value) => p.click(`label:has(input[name="cf-${name}"][value="${value}"])`);
const load = (p, fen) => D(p, f => window.PergamonChess.debug.load(f), fen);

// ── Layout ────────────────────────────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors, outside } = await page(w, h, m);
  const a = `${w}px ${m}`;
  const geo = await D(p, () => {
    const r = s => document.querySelector(s).getBoundingClientRect().toJSON();
    const title = document.querySelector('.page-heading-title');
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length,
      legacy: !!document.querySelector('.game-hero, .ch-arena, main style, #gameBoard, [onclick], img[src*="lichess"]'),
      page: r('.game-page'), left: r('.trio-left'), stage: r('.trio-stage'), right: r('.trio-right'), board: r('.cf-board'),
      squares: document.querySelectorAll('.cf-sq').length, sqBox: r('.cf-sq'), pieces: document.querySelectorAll('.cf-sq .cf-piece').length,
      sprite: !!document.getElementById('cf-wK'), imgs: [...document.images].filter(i => /piece/.test(i.src)).length
    };
  });
  ok(geo.mode === m, `${a}: theme mode applied`);
  ok(geo.overflow <= 0, `${a}: no sideways scrolling`);
  ok(geo.tag === 'H1' && geo.text === 'Chess Forge' && geo.headings === 1, `${a}: the compact heading is the one <h1>`);
  ok(!geo.legacy, `${a}: no legacy header, inline styles, handlers or hot-linked pieces`);
  ok(geo.squares === 64 && geo.pieces === 32 && geo.sprite && geo.imgs === 0, `${a}: 64 squares, 32 pieces from the local set`);
  ok(Math.abs(geo.board.width - geo.board.height) < 1 && geo.sqBox.width >= 34, `${a}: a square board (${geo.sqBox.width.toFixed(0)}px squares)`);
  if (geo.page.width > 1100) ok(geo.left.right < geo.stage.left && geo.stage.right < geo.right.left, `${a}: three columns`);
  else if (geo.page.width > 720) ok(geo.stage.right < geo.right.left && geo.left.top > geo.stage.bottom, `${a}: board and record side by side, settings under the board`);
  else ok(geo.stage.bottom < geo.left.top && geo.left.bottom < geo.right.top, `${a}: one column, the board first`);
  ok(outside.filter(u => !/googlesyndication|doubleclick|adtrafficquality|google\.|supabase\.co/.test(u)).length === 0, `${a}: no artwork or anything else fetched from elsewhere (only the site’s ads and content service) ${outside.join(' ')}`);
  ok(errors.length === 0, `${a}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/chess-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Against Atlas AI as White ─────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await fast(p);
  let s = await g(p);
  ok(s.mode === 'ai' && s.human === 'w' && s.level === 'medium' && s.time === 300, 'default: Atlas AI, you play White, Medium, 5 minutes');
  ok(await orientation(p) === 'white' && /Your move/.test(await status(p)), 'White at the bottom; your move');
  await p.click(sq('e2'));
  ok(await D(p, () => document.querySelectorAll('.cf-sq[data-target="move"]').length) === 2, 'choosing e2 shows its two moves');
  ok(/e2, white pawn, chosen/.test(await p.getAttribute(sq('e2'), 'aria-label')), 'the square says so');
  await p.click(sq('e5'));
  ok((await g(p)).moves.length === 0 && await D(p, () => window.PergamonChess.debug.selected()) === -1, 'an illegal square lets go');
  await D(p, () => { window.PergamonChess.debug.pace = 3; });          // Atlas waits at least 1.35 s
  await move(p, 'e2', 'e4');
  s = await g(p);
  ok(s.moves[0] === 'e4' && s.started, 'e4 played; the clocks start');
  ok(s.clock.w === 300000, 'White’s first move is free');
  // The board is aria-disabled now (Playwright would wait); a direct click must be ignored.
  await D(p, sel => document.querySelector(sel).click(), sq('d2'));
  ok(await D(p, () => window.PergamonChess.debug.selected()) === -1 && await p.getAttribute('.cf-board', 'aria-disabled') === 'true', 'no moving during Atlas’s turn');
  await fast(p);
  await p.waitForFunction(() => window.PergamonChess.debug.game().moves.length === 2, null, { timeout: 10000 });
  s = await g(p);
  ok(s.clock.b < 300000 && s.clock.b > 300000 - 5000, `Atlas’s thinking time was charged to Black (${(300000 - s.clock.b)} ms)`);
  ok(/Your move/.test(await status(p)) && await orientation(p) === 'white', 'Atlas answered; your move again, the board unturned');
  // Keyboard: move the focus and play d2–d4.
  await p.focus(sq('e2'));
  await p.keyboard.press('ArrowLeft');
  ok(await D(p, () => document.activeElement.dataset.sq) === String(idx('d2')), 'arrows move between squares');
  await p.keyboard.press('Enter');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Enter');
  ok((await g(p)).moves[2] === 'd4', 'Enter picks up and puts down: d4');
  await p.waitForFunction(() => window.PergamonChess.debug.game().moves.length === 4, null, { timeout: 10000 });
  // Review.
  await p.click('[data-nav="first"]');
  ok(await D(p, () => window.PergamonChess.debug.view()) === 0 && await D(p, () => document.querySelectorAll('.cf-sq .cf-piece').length) === 32, 'Start position shown');
  ok(await p.isVisible('[data-review]') && await p.getAttribute('.cf-board', 'aria-disabled') === 'true', 'reviewing: the board is read-only');
  await D(p, sel => document.querySelector(sel).click(), sq('e2'));
  ok(await D(p, () => window.PergamonChess.debug.selected()) === -1 && /reviewing/i.test(await status(p)), 'a move can’t be made while reviewing');
  await p.focus('[data-nav="next"]');
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  ok(await D(p, () => window.PergamonChess.debug.view()) === 2, 'arrow keys step through the history');
  await p.click('.cf-move[data-ply="1"]');
  ok(await D(p, () => window.PergamonChess.debug.view()) === 1, 'a move in the list shows its position');
  await p.click('[data-nav="last"]');
  ok(await D(p, () => window.PergamonChess.debug.view()) === null && !(await p.isVisible('[data-review]')), 'Latest move returns to the game');
  // Settings during a game: from the next.
  await setting(p, 'level', 'hard');
  ok(/next game/.test(await p.textContent('[data-note="settings"]')) && (await g(p)).level === 'medium', 'a change mid-game applies from the next game');
  // Resign asks first.
  await p.click('[data-action="resign"]');
  ok(!(await g(p)).over && await p.textContent('[data-action="resign"]') === 'Really resign?', 'Resign asks once more');
  await p.click('[data-action="resign"]');
  s = await g(p);
  ok(s.over && s.result === '0-1' && s.reason === 'resignation' && /You resign/.test(await status(p)), 'resigned: Black wins');
  ok(await p.textContent('[data-result]') === '0–1', 'the result shows in the history');
  await p.click('[data-action="new"]');
  s = await g(p);
  ok(s.moves.length === 0 && s.level === 'hard' && !s.over, 'New game uses the new level');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Atlas plays White; a stale answer is dropped ──────────────────────────
{
  const { p, ctx, errors } = await page(1100, 900, 'light');
  await setting(p, 'side', 'b');
  ok(await orientation(p) === 'black', 'playing Black: Black at the bottom');
  await p.waitForFunction(() => window.PergamonChess.debug.game().moves.length === 1, null, { timeout: 10000 });
  ok((await g(p)).moves.length === 1 && /Your move/.test(await status(p)), 'Atlas opened as White');
  ok((await g(p)).clock.w === 300000, 'Atlas’s first move was free too');
  // Move, then start a new game before Atlas answers.
  await D(p, () => { window.PergamonChess.debug.pace = 4; });           // Atlas waits at least 1.8 s
  const reply = await D(p, () => { const x = window.PergamonChess.debug.game(); return x.positions[1].board.includes('p'); });
  await move(p, 'e7', 'e5').catch(() => {});
  await move(p, 'd7', 'd6').catch(() => {});
  const before = (await g(p)).moves.length;
  await setting(p, 'mode', 'two');
  await p.click('[data-action="new"]'); await p.click('[data-action="new"]');
  await p.waitForTimeout(2500);
  const s = await g(p);
  ok(reply && before >= 2 && s.mode === 'two' && s.moves.length === 0, 'after New game, Atlas’s late answer is ignored');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Two players: the board turns; promotion ───────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await setting(p, 'mode', 'two');
  ok((await g(p)).mode === 'two' && await p.textContent('[data-name="bottom"]') === 'White', 'before the first move, two players applies at once');
  ok(!(await p.isVisible('[data-only="ai"]')), 'Atlas’s settings hide');
  await move(p, 'e2', 'e4');
  ok(await orientation(p) === 'black', 'after White’s move the board turns to Black');
  await move(p, 'e7', 'e5');
  ok(await orientation(p) === 'white', 'and back');
  await p.click('[data-action="flip"]');
  ok(await orientation(p) === 'black', 'Flip board turns it over from there');
  await p.click('[data-action="flip"]');
  // A promotion: White pawn on b7.
  await load(p, 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
  await move(p, 'b7', 'b8');
  ok(await p.isVisible('[data-promo]') && await orientation(p) === 'white', 'promotion asks first; the board doesn’t turn yet');
  ok(await D(p, () => document.activeElement.classList.contains('cf-promo-choice')), 'focus is on the choice');
  await p.keyboard.press('Escape');
  ok(!(await p.isVisible('[data-promo]')) && (await g(p)).moves.length === 0, 'Escape cancels: no move');
  await move(p, 'b7', 'a8');
  await p.click('.cf-promo-choice[aria-label="Knight"]');
  const s = await g(p);
  ok(s.moves[0] === 'bxa8=N' && await orientation(p) === 'black', 'capture-promotes to a knight; then the board turns');
  ok(await p.getAttribute(sq('a8'), 'aria-label') === 'a8, white knight', 'a8 holds a white knight');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── A move cancels a pending Resign or New game ───────────────────────────
// The second click must answer the question the first asked: once a move is
// made in between, the next click asks again instead of acting.
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  const label = a => p.textContent(`[data-action="${a}"]`);
  await setting(p, 'mode', 'two');
  await move(p, 'e2', 'e4');
  await p.click('[data-action="resign"]');
  ok(await label('resign') === 'Really resign?', 'two players: Black, on move, asks to resign');
  await move(p, 'e7', 'e5');
  ok(await label('resign') === 'Resign', 'a move takes the question back');
  await p.click('[data-action="resign"]');
  let s = await g(p);
  ok(!s.over && s.moves.length === 2 && await label('resign') === 'Really resign?', 'the next click asks again; nobody resigned');
  await move(p, 'g1', 'f3');
  await p.click('[data-action="new"]');
  ok(await label('new') === 'Abandon this game?', 'New game asks mid-game');
  await move(p, 'b8', 'c6');
  ok(await label('new') === 'New game' && await label('resign') === 'Resign', 'a move takes that back too');
  await p.click('[data-action="new"]');
  s = await g(p);
  ok(s.moves.length === 4 && !s.over && await label('new') === 'Abandon this game?', 'the next click asks again; the game is kept');
  // Against Atlas: its reply cancels too.
  await setting(p, 'mode', 'ai');
  await p.click('[data-action="new"]'); await p.click('[data-action="new"]');
  ok((await g(p)).mode === 'ai' && (await g(p)).moves.length === 0, 'a new game against Atlas');
  // Atlas waits at least 1.8 s, so the question is asked before it answers;
  // the answer must also come, and the label be read, inside the 4 s window,
  // or a question that simply ran out would pass for one taken back.
  await D(p, () => { window.PergamonChess.debug.pace = 4; });
  await move(p, 'd2', 'd4');
  let asked = Date.now();
  await p.click('[data-action="resign"]');
  ok(await label('resign') === 'Really resign?' && (await g(p)).moves.length === 1, 'asking to resign while Atlas thinks');
  await p.waitForFunction(() => window.PergamonChess.debug.game().moves.length === 2, null, { timeout: 10000 });
  let cleared = await label('resign') === 'Resign', took = Date.now() - asked;
  ok(cleared && took < 3900, `Atlas’s reply takes the question back (${took} ms after asking)`);
  await p.click('[data-action="resign"]');
  s = await g(p);
  ok(!s.over && s.moves.length === 2 && await label('resign') === 'Really resign?', 'the next click asks again; you have not resigned');
  await move(p, 'c2', 'c4');
  asked = Date.now();
  await p.click('[data-action="new"]');
  ok(await label('new') === 'Abandon this game?' && (await g(p)).moves.length === 3, 'asking for a new game while Atlas thinks');
  await p.waitForFunction(() => window.PergamonChess.debug.game().moves.length === 4, null, { timeout: 10000 });
  cleared = await label('new') === 'New game'; took = Date.now() - asked;
  ok(cleared && took < 3900, `Atlas’s reply takes back New game (${took} ms after asking)`);
  await p.click('[data-action="new"]');
  s = await g(p);
  ok(s.moves.length === 4 && !s.over && await label('new') === 'Abandon this game?', 'the next click asks again; the game is kept');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── The end: checkmate, stalemate, a claim ────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await setting(p, 'mode', 'two');
  for (const [a, b] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) await move(p, a, b);
  let s = await g(p);
  ok(s.over && s.result === '0-1' && s.reason === 'checkmate' && /Checkmate. Black wins/.test(await status(p)), 'fool’s mate: checkmate, Black wins');
  ok(s.moves[3] === 'Qh4#' && await D(p, () => !!document.querySelector('.cf-sq[data-check="true"]')), 'Qh4#; the king shows check');
  ok(await p.isDisabled('[data-action="resign"]'), 'no resigning after the end');
  await load(p, '7k/8/5QK1/8/8/8/8/8 w - - 0 1');
  await move(p, 'f6', 'f7');
  s = await g(p);
  ok(s.over && s.reason === 'stalemate' && /Draw: stalemate/.test(await status(p)), 'stalemate is a draw');
  // Threefold: knights out and back twice.
  await p.click('[data-action="new"]');
  ok(!(await p.isVisible('[data-action="claim"]')), 'no claim at the start');
  for (let k = 0; k < 2; k++) for (const [a, b] of [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']]) await move(p, a, b);
  ok(await p.isVisible('[data-action="claim"]') && /repetition/.test(await p.textContent('[data-action="claim"]')), 'the third repetition can be claimed');
  ok(!(await g(p)).over, 'but doesn’t end the game by itself');
  await p.click('[data-action="claim"]');
  s = await g(p);
  ok(s.over && s.result === '1/2-1/2' && /threefold/.test(s.reason) && await p.textContent('[data-result]') === '½–½', 'claimed: a draw');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Clocks: a flag; a lone king can’t win on time ─────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await setting(p, 'mode', 'two');
  await setting(p, 'time', '60');
  ok(await p.textContent('[data-clock="bottom"]') === '1:00', 'one minute each');
  await move(p, 'e2', 'e4');
  await p.waitForTimeout(1200);
  const left = await D(p, () => { const x = window.PergamonChess.debug.game(); return x.clock.b - (performance.now() - x.turnStart); });
  ok(left < 59000 && left > 57000, `Black’s clock runs from White’s move (${Math.round(left)} ms left)`);
  ok(await D(p, () => document.querySelector('[data-clock="bottom"]').dataset.running) === 'true', 'the running clock is marked');
  await p.click('[data-action="new"]');
  ok(await p.textContent('[data-action="new"]') === 'Abandon this game?', 'New game asks mid-game');
  await D(p, () => { window.PergamonChess.debug.game().clock.b = 300; });
  await p.waitForFunction(() => window.PergamonChess.debug.game().over, null, { timeout: 3000 });
  let s = await g(p);
  ok(s.result === '1-0' && s.reason === 'time' && /Black’s time is up. White wins/.test(await status(p)), 'Black’s flag falls: White wins on time');
  ok(await p.textContent('[data-action="new"]') === 'New game', 'the end takes back a pending New game');
  // White with a lone king: Black flags but White can't mate: a draw.
  await load(p, '4k3/4p3/8/8/8/8/8/4K3 w - - 0 1');
  await move(p, 'e1', 'd1');
  await D(p, () => { window.PergamonChess.debug.game().clock.b = 200; });
  await p.waitForFunction(() => window.PergamonChess.debug.game().over, null, { timeout: 3000 });
  s = await g(p);
  ok(s.result === '1/2-1/2' && /insufficient/.test(s.reason), 'a flag against a lone king: a draw');
  // The None time control shows no clock.
  await setting(p, 'time', '0');
  await p.click('[data-action="new"]');
  ok(await p.textContent('[data-clock="bottom"]') === '—', 'None: no clock');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Phone: the board first and usable ─────────────────────────────────────
{
  const { p, ctx, errors } = await page(360, 740, 'light', { hasTouch: true, isMobile: true });
  await fast(p);
  await p.tap(sq('g1')); await p.tap(sq('f3'));
  await p.waitForFunction(() => window.PergamonChess.debug.game().moves.length === 2, null, { timeout: 10000 });
  ok((await g(p)).moves[0] === 'Nf3', 'taps move a piece; Atlas answers');
  await D(p, () => window.PergamonChess.debug.load('r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1'));
  await p.tap(sq('b7')); await p.tap(sq('b8'));
  const box = await D(p, () => { const c = document.querySelector('.cf-promo-card').getBoundingClientRect(), b = document.querySelector('.cf-board').getBoundingClientRect(); return c.left >= b.left - 1 && c.right <= b.right + 1; });
  ok(box, 'the promotion choice fits the board');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
