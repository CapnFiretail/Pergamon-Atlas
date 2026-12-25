// Blackjack rules (games/blackjack/): the shoe, the wagers, the player's
// actions, the dealer and settlement. No DOM; the page draws the state
// (game.js) and tests/games/blackjack.test.mjs plays it with fixed shoes.
//
// House rules
//   six decks, reshuffled before a round once fewer than 52 cards remain;
//   the dealer stands on all 17s (soft 17 too); with an ace or a ten-value
//   card showing, the dealer checks for blackjack before you act (a dealer
//   blackjack ends the round at once; yours against it is a push); blackjack
//   pays 3:2, other wins 1:1, a push returns the wager; double on any first
//   two cards (one more card, then the hand stands), after splitting too;
//   split two cards of the same value (10, J, Q, K count as a pair) up to four
//   hands; split aces take one card each and can't be split again or
//   doubled; 21 on a split hand is not a blackjack; no insurance, no surrender.
//
// Money is in cents (integers), so 3:2 on $5 is exactly 750 cents.
//   balance   what you can still bet with
//   bet       the wager chosen for the next deal: taken from the balance as
//             chips are added (Clear bet gives it back), so it is never counted
//             twice
//   stakes    once dealt the bet becomes the hand's stake; doubling and
//             splitting take their extra stake from the balance
//   settle    each hand pays back stake + winnings (blackjack 2.5×, win 2×,
//             push 1×, loss 0) once, when the round ends
// total(state) = balance + bet + stakes in play, which changes only by
// settlement; tests check it.
//
// state.phase: 'betting' → deal → 'player' (a hand to play) → 'settled'
// (dealer done, hands paid; next() returns to 'betting'). Every action
// returns false and changes nothing when it isn't allowed; state.token
// changes with every change, so the page can drop stale timers.
(function (root) {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const DECKS = 6;
  const RESHUFFLE_AT = 52;
  const START = 20000;            // $200
  const CHIPS = [500, 1000, 2500, 5000, 10000];
  const MAX_HANDS = 4;

  const value = r => (r === 'A' ? 11 : r === 'J' || r === 'Q' || r === 'K' ? 10 : +r);

  // Total of a hand: { total, soft } (soft: an ace still counts 11).
  function score(cards) {
    let total = 0, aces = 0;
    for (const c of cards) { total += value(c.r); if (c.r === 'A') aces++; }
    while (total > 21 && aces) { total -= 10; aces--; }
    return { total, soft: aces > 0 };
  }
  const isBlackjack = hand => hand.cards.length === 2 && !hand.split && score(hand.cards).total === 21;

  function freshShoe(rand) {
    const cards = [];
    for (let d = 0; d < DECKS; d++) for (const s of SUITS) for (const r of RANKS) cards.push({ r, s });
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    return cards;
  }

  // A new table. opts: rand (for shuffling), shoe (a fixed list of cards, drawn
  // in order, never reshuffled: for tests), balance (cents).
  function create(opts) {
    const o = opts || {};
    const rand = o.rand || Math.random;
    return {
      rand, fixed: !!o.shoe,
      shoe: o.shoe ? o.shoe.slice() : freshShoe(rand), pos: 0,
      balance: o.balance === undefined ? START : o.balance,
      bet: 0, lastBet: 0,
      phase: 'betting', round: 0, token: 0,
      dealer: [], hands: [], active: -1,
      peeked: false, shuffled: false
    };
  }

  const remaining = s => s.shoe.length - s.pos;
  function draw(s) {
    if (s.pos >= s.shoe.length) throw new Error('The shoe is empty');
    return s.shoe[s.pos++];
  }
  const touch = s => { s.token++; return true; };
  const stakes = s => s.hands.reduce((n, h) => n + (h.settled ? 0 : h.stake), 0);
  const total = s => s.balance + s.bet + stakes(s);

  // ── Betting ──────────────────────────────────────────────────────────
  function addChip(s, cents) {
    if (s.phase !== 'betting' || !CHIPS.includes(cents) || cents > s.balance) return false;
    s.balance -= cents; s.bet += cents;
    return touch(s);
  }
  function clearBet(s) {
    if (s.phase !== 'betting' || !s.bet) return false;
    s.balance += s.bet; s.bet = 0;
    return touch(s);
  }
  // Put the previous wager back on (if it can still be afforded).
  function rebet(s) {
    if (s.phase !== 'betting' || s.bet || !s.lastBet || s.lastBet > s.balance) return false;
    s.balance -= s.lastBet; s.bet = s.lastBet;
    return touch(s);
  }
  // Back to the starting balance, between rounds only.
  function refill(s) {
    if (s.phase !== 'betting') return false;
    s.balance = START; s.bet = 0; s.lastBet = 0;
    return touch(s);
  }

  // ── The round ────────────────────────────────────────────────────────
  function newHand(cards, stake, split) {
    return { cards, stake, doubled: false, split: !!split, splitAces: false, done: false, settled: false, result: null, payout: 0 };
  }

  function deal(s) {
    if (s.phase !== 'betting' || s.bet <= 0) return false;
    s.shuffled = false;
    if (!s.fixed && remaining(s) < RESHUFFLE_AT) { s.shoe = freshShoe(s.rand); s.pos = 0; s.shuffled = true; }
    const p1 = draw(s), d1 = draw(s), p2 = draw(s), d2 = draw(s);
    s.hands = [newHand([p1, p2], s.bet)];
    s.dealer = [d1, d2];
    s.lastBet = s.bet; s.bet = 0;
    s.round++; s.active = 0; s.phase = 'player';
    s.peeked = value(d1.r) >= 10;               // ace or ten showing: the dealer checks
    const dealerBJ = score(s.dealer).total === 21;
    if ((s.peeked && dealerBJ) || isBlackjack(s.hands[0])) {
      s.hands[0].done = true;
      finish(s);
    } else afterCard(s);
    return touch(s);
  }

  const hand = s => (s.phase === 'player' ? s.hands[s.active] : null);

  // Can the active hand double / split, and if not, why not.
  function canDouble(s) {
    const h = hand(s);
    if (!h) return { ok: false, reason: '' };
    if (h.cards.length !== 2) return { ok: false, reason: 'Double is for your first two cards.' };
    if (h.splitAces) return { ok: false, reason: 'Split aces take one card each.' };
    if (s.balance < h.stake) return { ok: false, reason: 'Not enough balance to double.' };
    return { ok: true, reason: '' };
  }
  function canSplit(s) {
    const h = hand(s);
    if (!h) return { ok: false, reason: '' };
    if (h.cards.length !== 2 || value(h.cards[0].r) !== value(h.cards[1].r)) return { ok: false, reason: 'Split needs a pair.' };
    if (h.splitAces) return { ok: false, reason: 'Split aces can’t be split again.' };
    if (s.hands.length >= MAX_HANDS) return { ok: false, reason: 'Four hands is the most.' };
    if (s.balance < h.stake) return { ok: false, reason: 'Not enough balance to split.' };
    return { ok: true, reason: '' };
  }

  function hit(s) {
    const h = hand(s);
    if (!h || h.done) return false;
    h.cards.push(draw(s));
    afterCard(s);
    return touch(s);
  }
  function stand(s) {
    const h = hand(s);
    if (!h || h.done) return false;
    h.done = true;
    advance(s);
    return touch(s);
  }
  function double(s) {
    if (!canDouble(s).ok) return false;
    const h = hand(s);
    s.balance -= h.stake; h.stake *= 2; h.doubled = true;
    h.cards.push(draw(s));
    h.done = true;
    advance(s);
    return touch(s);
  }
  function split(s) {
    if (!canSplit(s).ok) return false;
    const h = hand(s);
    const aces = h.cards[0].r === 'A';
    s.balance -= h.stake;
    const second = newHand([h.cards.pop()], h.stake, true);
    h.split = true;
    s.hands.splice(s.active + 1, 0, second);
    if (aces) {
      // One card each, and both hands are finished.
      for (const x of [h, second]) { x.splitAces = true; x.cards.push(draw(s)); x.done = true; }
      advance(s);
    } else {
      h.cards.push(draw(s));
      afterCard(s);
    }
    return touch(s);
  }

  // After a card: 21 or more finishes the hand.
  function afterCard(s) {
    const h = s.hands[s.active];
    if (score(h.cards).total >= 21) { h.done = true; advance(s); }
  }
  // Move to the next unfinished hand (dealing a split hand its second card),
  // or let the dealer play.
  function advance(s) {
    while (s.active < s.hands.length && s.hands[s.active].done) {
      s.active++;
      const next = s.hands[s.active];
      if (next && next.cards.length === 1) { next.cards.push(draw(s)); if (score(next.cards).total >= 21) next.done = true; }
    }
    if (s.active >= s.hands.length) finish(s);
  }

  // The dealer plays (unless every hand is bust or the round ended on a
  // blackjack), then every hand is settled once.
  function finish(s) {
    const dealerBJ = s.dealer.length === 2 && score(s.dealer).total === 21;
    const live = s.hands.some(h => score(h.cards).total <= 21) && !dealerBJ && !(s.hands.length === 1 && isBlackjack(s.hands[0]));
    if (live) while (score(s.dealer).total < 17) s.dealer.push(draw(s));
    const d = score(s.dealer).total;
    for (const h of s.hands) {
      const p = score(h.cards).total;
      let result, payout;
      if (p > 21) { result = 'bust'; payout = 0; }
      else if (isBlackjack(h) && dealerBJ) { result = 'push'; payout = h.stake; }
      else if (isBlackjack(h)) { result = 'blackjack'; payout = h.stake + (h.stake * 3) / 2; }
      else if (dealerBJ) { result = 'lose'; payout = 0; }
      else if (d > 21 || p > d) { result = 'win'; payout = h.stake * 2; }
      else if (p === d) { result = 'push'; payout = h.stake; }
      else { result = 'lose'; payout = 0; }
      h.result = result; h.payout = payout; h.settled = true; h.done = true;
      s.balance += payout;
    }
    s.active = -1;
    s.phase = 'settled';
  }

  // After a settled round: back to betting with the table cleared.
  function next(s) {
    if (s.phase !== 'settled') return false;
    s.phase = 'betting'; s.hands = []; s.dealer = []; s.active = -1;
    return touch(s);
  }

  // The round's net result in cents (payouts minus every stake).
  const net = s => s.hands.reduce((n, h) => n + h.payout - h.stake, 0);

  const api = {
    SUITS, RANKS, DECKS, START, CHIPS, MAX_HANDS, RESHUFFLE_AT,
    value, score, isBlackjack, create, remaining, total, stakes,
    addChip, clearBet, rebet, refill, deal, hit, stand, double, split, canDouble, canSplit, next, net
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PergamonBlackjack = root.PergamonBlackjack || {}).rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
