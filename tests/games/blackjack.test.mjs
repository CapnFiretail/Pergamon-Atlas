// Blackjack rules (PergamonAtlas.V1/scripts/games/blackjack/rules.js), played
// with fixed shoes. Cards are dealt player, dealer, player, dealer (the hole
// card), then in order. Money is in cents; every test checks that the table's
// total (balance + bet + stakes in play) changes only by the round's net.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('../../PergamonAtlas.V1/scripts/games/blackjack/rules.js');

const card = t => ({ r: t.replace(/[SHDC]$/, ''), s: /[SHDC]$/.test(t) ? t.slice(-1) : 'S' });
const shoe = list => list.split(/\s+/).filter(Boolean).map(card);
// A table with a fixed shoe and `bet` dollars placed with $5 chips.
function table(cards, bet = 10, balance) {
  const s = R.create({ shoe: shoe(cards), balance });
  for (let n = 0; n < bet; n += 5) assert.ok(R.addChip(s, 500));
  return s;
}
// Play a round and check the money: returns the settled state.
function settle(s, before, net) {
  assert.equal(s.phase, 'settled');
  assert.equal(R.net(s), net, 'net');
  assert.equal(s.balance, before + net, 'balance');
  assert.equal(R.total(s), s.balance, 'nothing left in play');
  return s;
}

test('hand totals: soft and hard aces', () => {
  const t = list => R.score(shoe(list));
  assert.deepEqual(t('A 6'), { total: 17, soft: true });
  assert.deepEqual(t('A 6 10'), { total: 17, soft: false });
  assert.deepEqual(t('A A 9'), { total: 21, soft: true });
  assert.deepEqual(t('A A A A 7'), { total: 21, soft: true });
  assert.deepEqual(t('A A A A 8'), { total: 12, soft: false });
  assert.deepEqual(t('K Q'), { total: 20, soft: false });
  assert.deepEqual(t('10 6 A 4'), { total: 21, soft: false });
});

test('betting reserves chips; clear gives them back; illegal wagers are refused', () => {
  const s = R.create({ balance: 2000 });
  assert.ok(R.addChip(s, 1000));
  assert.equal(s.balance, 1000); assert.equal(s.bet, 1000);
  assert.equal(R.addChip(s, 2500), false, 'more than the balance');
  assert.equal(R.addChip(s, 700), false, 'not a chip');
  assert.ok(R.addChip(s, 1000));
  assert.equal(R.addChip(s, 500), false, 'nothing left');
  assert.equal(s.balance, 0);
  assert.ok(R.clearBet(s));
  assert.equal(s.balance, 2000); assert.equal(s.bet, 0);
  assert.equal(R.deal(s), false, 'no deal without a wager');
});

test('natural blackjack pays 3:2, exactly, in half dollars', () => {
  const s = table('A 9 K 7', 5);
  const before = R.total(s);
  assert.ok(R.deal(s));
  settle(s, before, 750);
  assert.equal(s.hands[0].result, 'blackjack');
  assert.equal(s.dealer.length, 2, 'the dealer does not play against a natural');
});

test('dealer blackjack ends the round before you act', () => {
  const s = table('9 A 9 K', 20);
  const before = R.total(s);
  assert.ok(R.deal(s));
  settle(s, before, -2000);
  assert.equal(s.hands[0].result, 'lose');
  assert.equal(R.hit(s), false, 'no action afterwards');
  // A ten showing and an ace in the hole, too.
  const t = table('9 K 9 A', 10);
  R.deal(t);
  assert.equal(t.phase, 'settled'); assert.equal(t.hands[0].result, 'lose');
});

test('both naturals push', () => {
  const s = table('A A K Q', 25);
  const before = R.total(s);
  R.deal(s);
  settle(s, before, 0);
  assert.equal(s.hands[0].result, 'push');
});

test('ordinary win, loss and push; the dealer stands on soft 17', () => {
  let s = table('10 10 9 7');                         // 19 against 17
  let before = R.total(s);
  R.deal(s); R.stand(s);
  settle(s, before, 1000); assert.equal(s.hands[0].result, 'win');

  s = table('10 10 7 9');                             // 17 against 19
  before = R.total(s);
  R.deal(s); R.stand(s);
  settle(s, before, -1000); assert.equal(s.hands[0].result, 'lose');

  s = table('10 10 8 8');                             // 18 each
  before = R.total(s);
  R.deal(s); R.stand(s);
  settle(s, before, 0); assert.equal(s.hands[0].result, 'push');

  s = table('10 A 9 6 5');                            // dealer A 6: soft 17, stands
  before = R.total(s);
  R.deal(s); R.stand(s);
  assert.equal(s.dealer.length, 2, 'stands on soft 17');
  settle(s, before, 1000);
});

test('busts: yours loses at once, the dealer’s pays', () => {
  let s = table('10 10 6 7 K');                       // 16, hit a king
  let before = R.total(s);
  R.deal(s); R.hit(s);
  settle(s, before, -1000);
  assert.equal(s.hands[0].result, 'bust');
  assert.equal(s.dealer.length, 2, 'the dealer does not draw against a bust');

  s = table('10 10 8 6 K');                           // dealer 16 draws a king
  before = R.total(s);
  R.deal(s); R.stand(s);
  assert.equal(s.dealer.length, 3);
  settle(s, before, 1000); assert.equal(s.hands[0].result, 'win');
});

test('hitting to 21 stands by itself', () => {
  const s = table('5 10 6 7 K');
  const before = R.total(s);
  R.deal(s); R.hit(s);
  assert.equal(s.phase, 'settled');
  settle(s, before, 1000);
});

test('double: one card, twice the stake; win, loss and push', () => {
  let s = table('6 10 5 7 K', 10);                    // 11 + K = 21 against 17
  let before = R.total(s);
  R.deal(s);
  assert.ok(R.canDouble(s).ok);
  assert.ok(R.double(s));
  assert.equal(s.hands[0].cards.length, 3);
  settle(s, before, 2000);

  s = table('6 10 5 9 2', 10);                        // 13 against 19
  before = R.total(s);
  R.deal(s); R.double(s);
  settle(s, before, -2000);

  s = table('6 10 5 8 7', 10);                        // 18 each
  before = R.total(s);
  R.deal(s); R.double(s);
  settle(s, before, 0);

  s = table('6 10 5 7 2 2', 10);                      // only on the first two cards
  R.deal(s); R.hit(s);
  assert.equal(R.canDouble(s).ok, false);
  assert.equal(R.double(s), false);
});

test('double and split need the balance', () => {
  const s = table('8 10 8 7', 10, 1500);              // $15: $10 on the table, $5 left
  R.deal(s);
  assert.equal(R.canDouble(s).ok, false);
  assert.match(R.canDouble(s).reason, /balance/);
  assert.equal(R.canSplit(s).ok, false);
  assert.match(R.canSplit(s).reason, /balance/);
  assert.equal(R.double(s), false); assert.equal(R.split(s), false);
  assert.equal(s.balance, 500, 'nothing taken');
});

test('split: two hands, each settled on its own, with doubling after a split', () => {
  // 8 8 against 10 7; hand 1 gets 3 (11), doubles with 10 = 21; hand 2 gets K (18).
  const s = table('8 10 8 7 3 10 K', 10);
  const before = R.total(s);
  R.deal(s);
  assert.equal(R.canSplit(s).ok, true);
  assert.ok(R.split(s));
  assert.equal(s.hands.length, 2);
  assert.equal(s.balance, before - 2000, 'two stakes out');
  assert.deepEqual(s.hands[0].cards.map(c => c.r), ['8', '3']);
  assert.ok(R.double(s), 'double after split');
  assert.deepEqual(s.hands[1].cards.map(c => c.r), ['8', 'K'], 'the second hand gets its card when it comes up');
  R.stand(s);
  settle(s, before, 2000 + 1000);
  assert.deepEqual(s.hands.map(h => h.result), ['win', 'win']);

  // Ten-value cards are a pair; a split 21 is not a blackjack.
  const t = table('K 9 Q 9 A 5', 10);                 // K Q against 18; hand 1 gets A (21), hand 2 gets 5 (15)
  const b2 = R.total(t);
  R.deal(t); R.split(t);
  assert.equal(t.active, 1, 'a 21 stands by itself');
  R.stand(t);
  settle(t, b2, 1000 - 1000);
  assert.deepEqual(t.hands.map(h => h.result), ['win', 'lose']);
  assert.equal(t.hands[0].payout, 2000, '21 after a split pays 1:1, not 3:2');
});

test('split aces take one card each and are finished', () => {
  const s = table('A 10 A 7 9 K', 10);                // A A against 17 → A 9 (20), A K (21)
  const before = R.total(s);
  R.deal(s);
  assert.ok(R.split(s));
  assert.equal(s.phase, 'settled');
  assert.deepEqual(s.hands.map(h => h.cards.length), [2, 2]);
  settle(s, before, 1000 + 1000);
  assert.deepEqual(s.hands.map(h => h.result), ['win', 'win']);
  // No resplitting or doubling split aces.
  const t = table('A 10 A 7 A K', 10);
  R.deal(t); R.split(t);
  assert.equal(t.phase, 'settled');
});

test('at most four hands', () => {
  const s = table('8 10 8 9 8 8 8 2 2 2 2', 5, 100000);
  R.deal(s);
  assert.ok(R.split(s));                              // 8 8 | 8
  assert.ok(R.split(s));                              // 8 8 | 8 | 8
  assert.ok(R.split(s));                              // four hands
  assert.equal(s.hands.length, 4);
  assert.equal(R.canSplit(s).ok, false);
  assert.match(R.canSplit(s).reason, /Four hands/);
});

test('the round settles once; actions out of turn are refused', () => {
  const s = table('10 10 9 7');
  R.deal(s); R.stand(s);
  const after = s.balance;
  for (const f of [R.hit, R.stand, R.double, R.split, R.deal]) assert.equal(f(s), false);
  assert.equal(s.balance, after);
  assert.equal(R.addChip(s, 500), false, 'no betting until next()');
  assert.ok(R.next(s));
  assert.equal(R.next(s), false);
  assert.equal(s.phase, 'betting');
  assert.equal(R.deal(s), false, 'a second Deal with no new wager does nothing');
});

test('rebet, bankroll exhaustion and refill', () => {
  const s = table('10 10 7 9 10 10 7 9', 10, 2000);   // two losing rounds of $10
  R.deal(s); R.stand(s); R.next(s);
  assert.equal(s.balance, 1000);
  assert.ok(R.rebet(s)); assert.equal(s.bet, 1000); assert.equal(s.balance, 0);
  R.deal(s);
  assert.equal(R.refill(s), false, 'no refill during a round');
  R.stand(s); R.next(s);
  assert.equal(s.balance, 0);
  assert.equal(R.rebet(s), false, 'can’t afford it');
  assert.equal(R.addChip(s, 500), false);
  assert.ok(R.refill(s));
  assert.equal(s.balance, R.START);
});

test('the shoe: six decks, reshuffled between rounds only', () => {
  let n = 0;
  const rand = () => ((n = (n * 16807 + 7) % 2147483647) / 2147483647);
  const s = R.create({ rand, balance: 10000000 });
  assert.equal(R.remaining(s), 312);
  const counts = {};
  for (const c of s.shoe) counts[c.r + c.s] = (counts[c.r + c.s] || 0) + 1;
  assert.equal(Object.keys(counts).length, 52);
  assert.ok(Object.values(counts).every(v => v === 6));
  let shuffles = 0;
  for (let round = 0; round < 200; round++) {
    R.addChip(s, 500);
    R.deal(s);
    if (s.shuffled) shuffles++;
    while (s.phase === 'player') R.stand(s);
    R.next(s);
    assert.ok(R.remaining(s) >= 0);
  }
  assert.ok(shuffles >= 3, `reshuffled ${shuffles} times`);
});

test('money is conserved over many random rounds and every action', () => {
  let n = 12345;
  const rand = () => ((n = (n * 48271) % 2147483647) / 2147483647);
  const s = R.create({ rand, balance: 100000 });
  let expected = s.balance;
  for (let round = 0; round < 3000; round++) {
    if (s.balance < 500) { R.refill(s); expected = s.balance; }
    const chip = R.CHIPS.filter(c => c <= s.balance)[Math.floor(rand() * 3)] || 500;
    R.addChip(s, chip);
    assert.equal(R.total(s), expected);
    R.deal(s);
    let guard = 0;
    while (s.phase === 'player' && guard++ < 40) {
      assert.equal(R.total(s), expected, 'conserved during play');
      const pick = rand();
      if (pick < 0.15 && R.split(s)) continue;
      if (pick < 0.3 && R.double(s)) continue;
      if (pick < 0.65) R.hit(s); else R.stand(s);
    }
    assert.equal(s.phase, 'settled');
    expected += R.net(s);
    assert.equal(s.balance, expected);
    assert.ok(s.balance >= 0);
    assert.ok(Number.isInteger(s.balance));
    R.next(s);
  }
});
