// Battleship in the browser: the compact heading over the dual-board
// workspace at six widths in both modes (boards side by side, or one at a time
// with the switch; the harbour during setup); placing by mouse with a preview,
// by touch taps and by keyboard (arrows, Enter, R, Escape), with invalid
// placements refused and named; moving and turning a placed ship; Start
// battle enabled only for a full fleet; the battle (another shot after a hit,
// the turn passing on a miss, no shot out of turn or twice, Atlas's moves
// paced and stale ones dropped after New game); the switch following the turn
// on a phone; the end (the enemy fleet shown, the wins) and New game asking
// before abandoning a battle. Needs the local development server; nothing is
// signed in and nothing leaves the machine.
//
//   node tests/site/battleship.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/battleship/';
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
  await p.waitForTimeout(200);
  return { p, ctx, errors };
}
const D = (p, f, a) => p.evaluate(f, a);
const st = p => D(p, () => { const s = window.PergamonBattleship.debug.state(); return { phase: s.phase, placements: s.placements.map(x => Object.assign({}, x)), last: s.last, winner: s.winner, version: s.version, enemyShots: s.enemy ? s.enemy.shots.filter(Boolean).length : 0, playerShots: s.player ? s.player.shots.filter(Boolean).length : 0 }; });
const cell = l => (l.charCodeAt(0) - 65) * 10 + Number(l.slice(1)) - 1;
const sq = (kind, l) => `[data-grid="${kind}"] .bs-cell[data-cell="${cell(l)}"]`;
const status = p => p.textContent('[data-status]');
const fast = p => D(p, () => { window.PergamonBattleship.debug.pace = 0.02; });
// Rig the enemy fleet: every ship across, rows A, C, E, G, I from column 1.
const rigEnemy = p => D(p, () => {
  const s = window.PergamonBattleship.debug.state();
  s.enemyPlacements = [['carrier', 0], ['battleship', 2], ['cruiser', 4], ['submarine', 6], ['destroyer', 8]].map(([id, row]) => ({ id, row, col: 0, across: true }));
});
const visible = (p, sel) => p.isVisible(sel);
// A click Playwright would refuse (the square is aria-disabled): the page must ignore it.
const press = (p, sel) => D(p, sel => document.querySelector(sel).click(), sel);

// ── Layout ────────────────────────────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  const a = `${w}px ${m}`;
  const g = await D(p, () => {
    const r = s => document.querySelector(s).getBoundingClientRect().toJSON();
    const title = document.querySelector('.page-heading-title');
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length,
      legacy: !!document.querySelector('.game-hero, .panel, main style, #playerGrid, [onclick]'),
      work: r('.dual-workspace'), fleet: r('[data-grid="fleet"]'), harbour: r('[data-board="harbour"]'),
      cells: document.querySelectorAll('[data-grid="fleet"] .bs-cell').length, cell: r('[data-grid="fleet"] .bs-cell'),
      dock: [...document.querySelectorAll('.bs-dock-ship')].map(b => b.getBoundingClientRect().height)
    };
  });
  ok(g.mode === m, `${a}: theme mode applied`);
  ok(g.overflow <= 0, `${a}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Battleship' && g.headings === 1, `${a}: the compact heading is the one <h1>`);
  ok(!g.legacy, `${a}: no legacy header, panel, inline styles or handlers`);
  ok(g.cells === 100 && Math.abs(g.cell.width - g.cell.height) < 1 && g.cell.width >= 24, `${a}: a 10×10 board of square cells (${g.cell.width.toFixed(0)}px)`);
  ok(g.dock.length === 5 && g.dock.every(hh => hh >= 44), `${a}: five ships in the harbour, 44px targets`);
  ok(await visible(p, '[data-board="fleet"]') && await visible(p, '[data-board="harbour"]') && !(await visible(p, '[data-board="enemy"]')) && !(await visible(p, '.dual-switch')), `${a}: setup shows your fleet and the harbour, no switch`);
  const wide = await D(p, () => document.querySelector('.game-page').getBoundingClientRect().width > 760);
  if (wide) ok(Math.abs(g.fleet.top - g.harbour.top) < 40 && g.harbour.left > g.fleet.right, `${a}: board and harbour side by side`);
  else ok(g.harbour.top > g.fleet.bottom, `${a}: board above the harbour`);
  // Battle layout.
  await p.click('[data-action="random"]');
  await p.click('[data-action="start"]');
  if (wide) ok(await visible(p, '[data-board="fleet"]') && await visible(p, '[data-board="enemy"]') && !(await visible(p, '.dual-switch')), `${a}: battle shows both boards side by side`);
  else ok(!(await visible(p, '[data-board="fleet"]')) && await visible(p, '[data-board="enemy"]') && await visible(p, '.dual-switch'), `${a}: battle shows Enemy waters first, with the switch`);
  ok(await D(p, () => document.documentElement.scrollWidth - innerWidth) <= 0, `${a}: no sideways scrolling in battle`);
  ok(errors.length === 0, `${a}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/battleship-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Placing with the mouse ────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  ok(/Place your fleet: 0 of 5/.test(await status(p)), 'setup asks for the fleet');
  ok(await p.isDisabled('[data-action="start"]'), 'Start battle is unavailable');
  await p.click('.bs-dock-ship[data-ship="carrier"]');
  ok(await p.getAttribute('.bs-dock-ship[data-ship="carrier"]', 'aria-pressed') === 'true', 'choosing a ship presses it');
  await p.hover(sq('fleet', 'B2'));
  ok(await D(p, () => [...document.querySelectorAll('[data-grid="fleet"] [data-preview="ok"]')].map(b => +b.dataset.cell).join()) === '11,12,13,14,15', 'hovering previews the ship in gold');
  await p.hover(sq('fleet', 'B8'));
  ok(await D(p, () => document.querySelectorAll('[data-grid="fleet"] [data-preview="bad"]').length) === 3, 'where it runs off the board the preview is red');
  await p.click(sq('fleet', 'B8'));
  ok(/run off the board/.test(await status(p)) && (await st(p)).placements.length === 0, 'an invalid square is refused, and why is said');
  await p.click(sq('fleet', 'B2'));
  let s = await st(p);
  ok(s.placements.length === 1 && s.placements[0].id === 'carrier' && s.placements[0].row === 1 && s.placements[0].col === 1, 'placed at B2');
  ok(await p.getAttribute('.bs-dock-ship[data-ship="battleship"]', 'aria-pressed') === 'true', 'the next ship is chosen');
  await p.click('label:has(input[value="down"])');
  await p.click(sq('fleet', 'A4'));
  ok(/overlap your Carrier/.test(await status(p)), 'overlapping is refused and named');
  await p.click(sq('fleet', 'C2'));
  s = await st(p);
  ok(s.placements.find(x => x.id === 'battleship').across === false, 'placed down, touching the carrier');
  // Move the carrier; turn it in place.
  await p.click(sq('fleet', 'B3'));
  ok(await D(p, () => window.PergamonBattleship.debug.selected()) === 'carrier', 'choosing a placed ship picks it up');
  await p.click(sq('fleet', 'J4'));
  s = await st(p);
  ok(s.placements.find(x => x.id === 'carrier').row === 9 && s.placements.find(x => x.id === 'carrier').col === 3, 'and moves it');
  await p.click(sq('fleet', 'J5'));
  await p.click(sq('fleet', 'J5'));
  ok(/can’t go there|can’t turn there|run off/.test(await status(p)) || (await st(p)).placements.find(x => x.id === 'carrier').across === true, 'turning off the board is refused');
  await p.click(sq('fleet', 'F8'));                        // picks nothing? F8 is empty: places the chosen ship
  await p.click('[data-action="clear"]');
  ok((await st(p)).placements.length === 0, 'Clear empties the board');
  await p.click('[data-action="random"]');
  ok((await st(p)).placements.length === 5 && !(await p.isDisabled('[data-action="start"]')), 'Random fleet: all five, Start battle available');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Placing by keyboard ───────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await p.click('.bs-dock-ship[data-ship="destroyer"]');
  await p.focus(sq('fleet', 'A1'));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown');
  ok(await D(p, () => document.activeElement.dataset.cell) === '11', 'arrows move between squares');
  ok(await D(p, () => document.querySelectorAll('[data-grid="fleet"] [data-preview="ok"]').length) === 2, 'the preview follows the keyboard');
  await p.keyboard.press('r');
  ok(await D(p, () => [...document.querySelectorAll('[data-grid="fleet"] [data-preview="ok"]')].map(b => +b.dataset.cell).join()) === '11,21', 'R turns it');
  await p.keyboard.press('Enter');
  const s = await st(p);
  ok(s.placements.length === 1 && s.placements[0].across === false && s.placements[0].row === 1, 'Enter places it');
  await p.keyboard.press('End');
  ok(await D(p, () => document.activeElement.dataset.cell) === '19', 'End goes to the row’s end');
  await p.keyboard.press('Escape');
  ok(await D(p, () => window.PergamonBattleship.debug.selected()) === null, 'Escape puts the chosen ship down');
  ok(await D(p, () => document.activeElement.getAttribute('aria-label')) === 'B10, water', 'squares are named');
  ok(await D(p, () => document.querySelector('[data-grid="fleet"] [data-cell="11"]').getAttribute('aria-label')) === 'B2, Destroyer', 'a ship’s square names it');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Touch: taps place ─────────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(390, 844, 'light', { hasTouch: true, isMobile: true });
  await p.tap('.bs-dock-ship[data-ship="cruiser"]');
  await p.tap(sq('fleet', 'E5'));
  const s = await st(p);
  ok(s.placements.length === 1 && s.placements[0].id === 'cruiser' && s.placements[0].row === 4 && s.placements[0].col === 4, 'tap a ship, tap a square: placed');
  await p.tap(sq('fleet', 'E6'));
  await p.tap(sq('fleet', 'E6'));
  ok((await st(p)).placements.find(x => x.id === 'cruiser').across === false, 'tap it twice: turned where it lies');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── The battle ────────────────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await fast(p);
  await rigEnemy(p);
  await p.click('[data-action="random"]');
  await p.click('[data-action="start"]');
  ok((await st(p)).phase === 'player' && /Your shot/.test(await status(p)), 'the battle begins with your shot');
  ok(await D(p, () => document.activeElement.closest('[data-grid]')?.dataset.grid) === 'enemy', 'focus goes to Enemy waters');
  await p.click(sq('enemy', 'A1'));
  ok(/Hit at A1! Fire again/.test(await status(p)), 'a hit: fire again');
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'player');
  await press(p, sq('enemy', 'A1'));
  ok((await st(p)).enemyShots === 1, 'the same square twice does nothing');
  ok(await p.getAttribute(sq('enemy', 'A1'), 'aria-label') === 'A1, hit' && await p.getAttribute(sq('enemy', 'A1'), 'aria-disabled') === 'true', 'the square says hit and is spent');
  await p.click(sq('enemy', 'I1'));
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'player');
  await p.click(sq('enemy', 'I2'));
  ok(/You sank Atlas’s Destroyer/.test(await status(p)), 'sinking names the ship');
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'player');
  ok(await D(p, () => document.querySelector('[data-roster="enemy"] li:last-child').dataset.sunk) === 'true', 'the enemy roster strikes it out');
  await p.click(sq('enemy', 'B1'));
  ok(/Miss at B1/.test(await status(p)), 'a miss');
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'ai' || window.PergamonBattleship.debug.state().last.by === 'ai');
  const before = (await st(p)).enemyShots;
  await press(p, sq('enemy', 'B5'));
  ok((await st(p)).enemyShots === before, 'no shot during Atlas’s turn');
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'player', null, { timeout: 15000 });
  ok((await st(p)).playerShots >= 1 && /Your shot/.test(await status(p)), 'Atlas fired (again after any hit), then your shot');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Winning, the reveal, New game, stale moves ────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  await fast(p);
  await rigEnemy(p);
  await p.click('[data-action="random"]');
  await p.click('[data-action="start"]');
  const targets = [['A', 5], ['C', 4], ['E', 3], ['G', 3], ['I', 2]].flatMap(([r, n]) => Array.from({ length: n }, (_, i) => r + (i + 1)));
  for (const t of targets.slice(0, -1)) {
    await p.click(sq('enemy', t));
    await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'player');
  }
  // New game mid-battle asks first.
  await p.click('[data-action="new"]');
  ok(await p.textContent('[data-action="new"]') === 'Abandon this battle?' && (await st(p)).phase === 'player', 'New game during a battle asks first');
  await p.waitForTimeout(4300);
  ok(await p.textContent('[data-action="new"]') === 'New game', 'the question lapses');
  await p.click(sq('enemy', 'I2'));
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'over');
  ok(/Victory! You sank Atlas’s fleet in 17 shots/.test(await status(p)), 'victory, with the shot count');
  ok(await p.textContent('[data-wins="player"]') === '1', 'your wins count');
  ok(await D(p, () => document.activeElement.dataset.action) === 'new', 'focus on New game');
  ok(await D(p, () => [...document.querySelectorAll('[data-grid="enemy"] .bs-cell')].every(b => b.getAttribute('aria-disabled') === 'true')), 'nothing more can be fired');
  await p.click('[data-action="new"]');
  let s = await st(p);
  ok(s.phase === 'setup' && s.placements.length === 5, 'New game: setup again, your last fleet kept as a start');
  // Atlas wins; the reveal.
  await D(p, () => { window.PergamonBattleship.debug.pace = 0.02; });
  await p.click('[data-action="start"]');
  await D(p, () => { const s = window.PergamonBattleship.debug.state(); s.player.ships.slice(1).forEach(x => { x.sunk = true; x.hits = x.size; x.cells.forEach(c => { s.player.shots[c] = 'hit'; }); }); s.player.ships[0].cells.slice(1).forEach(c => { s.player.shots[c] = 'hit'; }); s.player.ships[0].hits = 4; });
  // Keep missing until Atlas finds the last square.
  for (let k = 0; k < 120 && (await st(p)).phase !== 'over'; k++) {
    await D(p, () => {
      const s = window.PergamonBattleship.debug.state();
      if (s.phase !== 'player') return;
      const c = s.enemy.at.findIndex((i, c) => i < 0 && !s.enemy.shots[c]);
      document.querySelector(`[data-grid="enemy"] .bs-cell[data-cell="${c}"]`).click();
    });
    await p.waitForTimeout(60);
  }
  ok(/Defeat: Atlas sank your fleet/.test(await status(p)) && await p.textContent('[data-wins="ai"]') === '1', 'defeat; Atlas’s wins count');
  ok(await D(p, () => document.querySelectorAll('[data-grid="enemy"] [data-revealed="true"]').length) === 17, 'the enemy fleet is shown');
  // A stale Atlas move after New game.
  await p.click('[data-action="new"]');
  await p.click('[data-action="start"]');
  await D(p, () => { window.PergamonBattleship.debug.pace = 1; });
  const water = await D(p, () => window.PergamonBattleship.debug.state().enemy.at.findIndex(i => i < 0));
  await D(p, c => document.querySelector(`[data-grid="enemy"] .bs-cell[data-cell="${c}"]`).click(), water);
  await p.click('[data-action="new"]'); await p.click('[data-action="new"]');
  await p.waitForTimeout(1600);
  s = await st(p);
  ok(s.phase === 'setup' && s.playerShots === 0, 'abandoning mid-turn: Atlas’s pending move stands down');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Phone: the switch follows the turn ────────────────────────────────────
{
  const { p, ctx, errors } = await page(390, 844, 'dark');
  await D(p, () => { window.PergamonBattleship.debug.pace = 0.4; });
  await rigEnemy(p);
  await p.click('[data-action="random"]');
  await p.click('[data-action="start"]');
  ok(await visible(p, '[data-board="enemy"]') && !(await visible(p, '[data-board="fleet"]')), 'Enemy waters first');
  await p.click('label:has(input[value="fleet"])');
  ok(await visible(p, '[data-board="fleet"]') && !(await visible(p, '[data-board="enemy"]')), 'the switch shows your fleet');
  await p.click('label:has(input[value="enemy"])');
  await p.click(sq('enemy', 'B1'));
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'ai', null, { timeout: 5000 });
  ok(await visible(p, '[data-board="fleet"]') && await p.isChecked('input[value="fleet"]'), 'during Atlas’s turn your fleet shows');
  await p.waitForFunction(() => window.PergamonBattleship.debug.state().phase === 'player', null, { timeout: 20000 });
  ok(await visible(p, '[data-board="enemy"]') && await p.isChecked('input[value="enemy"]'), 'your turn: Enemy waters again');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
