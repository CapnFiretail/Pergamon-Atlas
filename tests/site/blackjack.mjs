// Blackjack in the browser: the compact heading and the split workspace at six
// widths in both modes (the table inside its panel, chips and controls as touch
// targets); betting (chips reserve money, Clear, unaffordable chips), rounds on
// fixed shoes (a natural paying 3:2 to the cent, dealer blackjack, split with a
// double, busts) with the balance, wager, last-round tiles and status agreeing;
// Double and Split explaining why they're unavailable; quick repeated clicks
// while cards are coming; repeating the last wager; running out and Reset to
// $200; the balance kept for the visit and nonsense in storage; keyboard focus;
// cards animating with motion on. Needs the local development server; nothing
// is signed in and nothing leaves the machine (other requests are refused).
//
//   node tests/site/blackjack.mjs [folder for pictures]
import { chromium, SITE } from './lib.mjs';

let bad = 0;
const shots = process.argv[2];
const ok = (c, what) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', what); };
const URL_ = SITE + '/games/blackjack/';
const browser = await chromium.launch();

async function page(width, height, mode, opts, session) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width, height }, reducedMotion: 'reduce' }, opts || {}));
  await ctx.addInitScript(([m, v]) => {
    localStorage.setItem('pa-appearance', JSON.stringify({ palette: 'obsidian', mode: m }));
    if (v !== null && !sessionStorage.getItem('seeded')) { sessionStorage.setItem('pa-blackjack', v); sessionStorage.setItem('seeded', '1'); }
  }, [mode, session === undefined ? null : session]);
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
const status = p => p.textContent('.game-status');
const tile = (p, k) => p.textContent(`[data-tile="${k}"] .game-score-value`);
// The next cards out of the shoe, in order: player, dealer, player, dealer (hole), then draws.
const rig = (p, list) => p.evaluate(list => {
  const s = window.PergamonBlackjack.debug.state();
  s.fixed = true; s.pos = 0;
  s.shoe = list.split(' ').map(t => ({ r: t.slice(0, -1), s: t.slice(-1) }));
}, list);
const settled = p => p.waitForFunction(() => !window.PergamonBlackjack.debug.busy(), null, { timeout: 5000 });
const chip = (p, d) => p.click(`[data-chip="${d * 100}"]`);
const act = async (p, a) => { await p.click(`[data-action="${a}"]`); await settled(p); };

// ── Layout, every width and mode ──────────────────────────────────────────
for (const [w, h] of [[1440, 1000], [1100, 900], [860, 1000], [768, 1000], [390, 844], [360, 740]]) for (const m of ['dark', 'light']) {
  const { p, ctx, errors } = await page(w, h, m);
  await rig(p, '8H 10S 8C 6D 3S KH 10D 9C');
  await chip(p, 10); await chip(p, 5);
  await act(p, 'deal');
  const g = await p.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect().toJSON();
    const title = document.querySelector('.page-heading-title');
    return {
      mode: document.documentElement.dataset.mode, overflow: document.documentElement.scrollWidth - innerWidth,
      tag: title.tagName, text: title.textContent, headings: document.querySelectorAll('h1').length,
      legacy: !!document.querySelector('.game-hero, .felt, main style, [onclick]'),
      stage: r('.game-stage'), side: r('.game-side'), table: r('.bj-table'), cards: [...document.querySelectorAll('.bj-card')].map(c => c.getBoundingClientRect().toJSON()),
      buttons: [...document.querySelectorAll('.game-side button:not([hidden])')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect().toJSON()),
      hit: r('[data-action="hit"]'), vh: innerHeight
    };
  });
  const at = `${w}px ${m}`;
  ok(g.mode === m, `${at}: theme mode applied`);
  ok(g.overflow <= 0, `${at}: no sideways scrolling`);
  ok(g.tag === 'H1' && g.text === 'Blackjack' && g.headings === 1, `${at}: the compact heading is the page’s one <h1>, named by the record`);
  ok(!g.legacy, `${at}: no legacy header, felt, inline styles or inline handlers`);
  const stacked = g.side.top >= g.stage.bottom;
  if (w >= 1100) ok(!stacked && Math.abs(g.stage.width / (g.stage.width + g.side.width) - 0.7) < 0.02, `${at}: 70/30 side by side`);
  else ok(stacked, `${at}: stacked, table first`);
  ok(g.table.left >= g.stage.left && g.table.right <= g.stage.right && g.table.bottom <= g.stage.bottom, `${at}: the table inside its panel`);
  ok(g.cards.length === 4 && g.cards.every(c => c.left >= g.table.left && c.right <= g.table.right && c.width >= 50), `${at}: four cards on the table, ${Math.round(g.cards[0].width)}px wide`);
  ok(g.buttons.every(b => b.height >= 44 && b.width >= 44), `${at}: side-panel controls are at least 44px`);
  if (w <= 860) ok(g.hit.bottom <= g.vh + 200, `${at}: Hit is close below the table (${Math.round(g.hit.bottom)}px)`);
  ok(errors.length === 0, `${at}: no script errors ${errors.join(' ')}`);
  if (shots) await p.screenshot({ path: `${shots}/bj-${w}-${m}.png`, fullPage: true });
  await ctx.close();
}

// ── Betting ───────────────────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  ok(await tile(p, 'balance') === '$200' && await tile(p, 'wager') === '$0' && await p.textContent('#bj-round-label') === 'Round 1', '$200 to start, round 1');
  ok(await p.isDisabled('[data-action="deal"]') && await p.isDisabled('[data-action="clear"]'), 'Deal and Clear wait for a bet');
  ok(!(await p.isVisible('[data-action="hit"]')), 'no move buttons between rounds');
  await chip(p, 100); await chip(p, 50); await chip(p, 25);
  ok(await tile(p, 'balance') === '$25' && await tile(p, 'wager') === '$175', 'chips move money from balance to wager');
  ok(await p.isDisabled('[data-chip="5000"]') && await p.isDisabled('[data-chip="10000"]') && !(await p.isDisabled('[data-chip="2500"]')), 'chips you can’t afford are disabled');
  ok(/Bet \$175/.test(await status(p)), 'the status names the bet');
  await p.click('[data-action="clear"]');
  ok(await tile(p, 'balance') === '$200' && await tile(p, 'wager') === '$0', 'Clear bet gives it back');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Rounds on fixed shoes ─────────────────────────────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark');
  // A natural on $5: 3:2 is $7.50.
  await rig(p, 'AH 9S KD 7C');
  await chip(p, 5); await act(p, 'deal');
  ok(/Blackjack! You win \$7\.50/.test(await status(p)), 'a natural pays 3:2 to the cent');
  ok(await tile(p, 'balance') === '$207.50' && await tile(p, 'last') === '+$7.50', 'balance and last round agree: $207.50');
  ok(await p.textContent('.bj-result') === 'Blackjack +$7.50', 'the hand’s badge agrees');
  ok(await p.$$eval('[data-hand="dealer"] .bj-card--back', b => b.length) === 0, 'the hole card is turned over');

  // Dealer blackjack, before you act.
  await rig(p, '9H AS 9C KD');
  await act(p, 'deal');                                   // Deal $5 again
  ok(/dealer has blackjack/i.test(await status(p)) && await tile(p, 'balance') === '$202.50', 'dealer blackjack: you lose $5 at once');
  ok(!(await p.isVisible('[data-action="hit"]')), 'no moves after it');

  // Split 8s, double the first, the dealer busts: +$45 on $15.
  await rig(p, '8H 10S 8C 6D 3S KH 10D 9C');
  await chip(p, 10); await chip(p, 5); await act(p, 'deal');
  ok(await p.$$eval('[data-hand="dealer"] .bj-card--back', b => b.length) === 1, 'the hole card is face down while you play');
  ok(await p.textContent('[data-total="dealer"]') === '10', 'the dealer’s total counts only the card showing');
  ok(/Your turn: 16/.test(await status(p)), 'your total in the status');
  await act(p, 'split');
  ok(await p.$$eval('.bj-hand', h => h.length) === 2 && await p.$eval('.bj-hand.is-active', h => h.textContent.includes('Hand 1')), 'two hands, the first marked as playing');
  ok(await tile(p, 'balance') === '$172.50' && await tile(p, 'wager') === '$30', 'the split took a second $15');
  ok(/Hand 1 of 2: 11/.test(await status(p)), 'the status says which hand');
  await act(p, 'double');
  ok(await tile(p, 'wager') === '$45', 'doubling the first hand: $45 on the table');
  ok(/Hand 2 of 2: 18/.test(await status(p)), 'then the second hand');
  await act(p, 'stand');
  ok(/you win \$45 across 2 hands/.test(await status(p)), 'the dealer busts: +$45 across both hands');
  ok(await tile(p, 'balance') === '$247.50' && await tile(p, 'last') === '+$45' && await tile(p, 'wager') === '$0', 'balance $247.50, last round +$45');
  ok(JSON.stringify(await p.$$eval('.bj-result', r => r.map(x => x.textContent))) === '["Win +$30","Win +$15"]', 'each hand settled on its own');

  // A bust.
  await rig(p, '10H 10S 6C 7D KS');
  await act(p, 'deal');
  await act(p, 'hit');
  ok(/Bust with 26\. You lose \$15/.test(await status(p)) && await tile(p, 'balance') === '$232.50', 'a bust loses the stake once');

  // Double and Split say why not.
  await rig(p, '10H 10S 6C 7D');
  await act(p, 'deal');
  ok(await p.isDisabled('[data-action="split"]') && /Split needs a pair/.test(await p.textContent('#bj-move-note')), 'Split, disabled, says why');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Rapid input while cards are coming (motion on) ────────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', { reducedMotion: 'no-preference' });
  await rig(p, '10H 10S 6C 7D 9S 9H 9C 9D');
  await chip(p, 25);
  await p.click('[data-action="deal"]');
  await p.waitForTimeout(80);
  ok(await p.$$eval('.bj-card', cs => cs.some(c => c.getAnimations().length)), 'cards slide in with motion on');
  ok(await p.evaluate(() => window.PergamonBlackjack.debug.busy()), 'cards are being dealt');
  ok(await p.isDisabled('[data-action="hit"]') && await p.isDisabled('[data-action="stand"]'), 'moves wait for the cards');
  await p.evaluate(() => { for (let i = 0; i < 5; i++) { document.querySelector('[data-action="hit"]').click(); document.querySelector('[data-action="deal"]').click(); } });
  ok(await p.evaluate(() => window.PergamonBlackjack.debug.state().round) === 1, 'repeated Deal clicks deal one round');
  await settled(p);
  ok(await p.$$eval('.bj-hand .bj-card', c => c.length) === 2, 'no hit was taken while dealing');
  await p.click('[data-action="stand"]');
  await p.evaluate(() => { for (let i = 0; i < 5; i++) { document.querySelector('[data-action="stand"]').click(); document.querySelector('[data-chip="500"]').click(); } });
  ok(/The dealer plays|Dealing/.test(await status(p)), 'the dealer plays card by card');
  await settled(p);
  const s = await p.evaluate(() => { const s = window.PergamonBlackjack.debug.state(); return { phase: s.phase, balance: s.balance, bet: s.bet }; });
  ok(s.phase === 'settled' && s.bet === 0, 'no chip was placed while the dealer played');
  ok(await tile(p, 'balance') === '$175' && /dealer wins, 17 to 16/i.test(await status(p)), 'settled once: 16 against 17 loses $25');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}

// ── Running out, Reset to $200, the visit’s balance ───────────────────────
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', {}, JSON.stringify({ balance: 500, lastBet: 500 }));
  ok(await tile(p, 'balance') === '$5', 'the visit’s balance is restored');
  ok(await p.textContent('[data-action="deal"]') === 'Deal $5 again', 'Deal offers the last wager');
  await rig(p, '10H 10S 6C 7D');
  await act(p, 'deal');
  ok(await p.isDisabled('[data-action="refill"]'), 'no reset during a round');
  ok(await p.isDisabled('[data-action="double"]') && /balance/.test(await p.textContent('#bj-move-note')), 'Double needs the balance, and says so');
  await act(p, 'stand');
  ok(await tile(p, 'balance') === '$0' && /out of chips: reset to \$200/i.test(await status(p)), 'lost the last $5; the status points to the reset');
  ok(await p.isDisabled('[data-action="deal"]') && await p.$$eval('[data-chip]', c => c.every(x => x.disabled)), 'nothing to bet with');
  ok(!(await p.isDisabled('[data-action="refill"]')), 'Reset to $200 is available');
  await p.click('[data-action="refill"]');
  ok(await tile(p, 'balance') === '$200' && /Choose your chips/.test(await status(p)), 'Reset to $200 refills');
  await p.reload(); await p.waitForTimeout(300);
  ok(await tile(p, 'balance') === '$200', 'and the visit remembers it');
  ok(errors.length === 0, `no script errors ${errors.join(' ')}`);
  await ctx.close();
}
{
  const { p, ctx, errors } = await page(1440, 1000, 'dark', {}, '{"balance":-50}');
  ok(await tile(p, 'balance') === '$200' && errors.length === 0, 'a nonsense balance in storage starts at $200, without errors');
  await ctx.close();
}

// ── Keyboard ──────────────────────────────────────────────────────────────
{
  const { p, ctx } = await page(1440, 1000, 'dark');
  await rig(p, '10H 10S 6C 7D');
  await p.focus('[data-chip="2500"]');
  await p.keyboard.press('Enter');
  ok(await tile(p, 'wager') === '$25', 'Enter on a chip adds it');
  await p.focus('[data-action="deal"]');
  await p.keyboard.press('Enter');
  await settled(p);
  ok(await p.evaluate(() => document.activeElement.dataset.action) === 'hit', 'focus moves to Hit when the cards are down');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  await settled(p);
  ok(await p.evaluate(() => window.PergamonBlackjack.debug.state().phase) === 'settled' && await p.evaluate(() => document.activeElement.dataset.action) === 'deal', 'Stand from the keyboard; focus returns to Deal');
  ok(await p.$eval('[data-chip="500"]', e => !!e.textContent.match(/Add \$5/)), 'chips have accessible names');
  await ctx.close();
}

await browser.close();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
