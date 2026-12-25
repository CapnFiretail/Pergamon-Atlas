// Blackjack page (games/blackjack/): draws the compact Page Heading from the
// game's record, the table (dealer, your hands, the cards as they are dealt)
// and keeps the side panel (round, status, bet or move controls, bankroll) in
// step. Rules, wagers and settlement: rules.js. Layout:
// styles/game-workspace.css; side panel: styles/game-elements.css; look:
// styles/games/blackjack.css.
//
//   money     virtual chips only, $200 to start; balance and last wager are
//             kept for this visit (sessionStorage 'pa-blackjack'): leaving in
//             the middle of a round forfeits that round's stakes. When the
//             balance runs out, Reset to $200 (between rounds) refills it;
//             nothing refills by itself.
//   controls  between rounds the side panel shows the chips, Clear bet and
//             Deal (with no chips chosen, Deal repeats the last wager); during
//             a round the same place shows Hit, Stand, Double and Split, each
//             disabled with its reason when it can't be used. A finished
//             round's cards stay on the table until you start the next bet.
//   dealing   the rules settle each action at once; the page then shows the
//             new cards one at a time in the order they were drawn (the hole
//             card turns over before the dealer draws), and the results and
//             the balance once the last card is down. While cards are coming
//             every control waits; each timer carries the state's token, so
//             nothing from an earlier round lands in a later one. Reduced
//             motion: cards appear at once.
//
// Needs, loaded before it: data/entries.js, the Page Heading component,
// rules.js. Markup it fills: [data-game="blackjack"].
(function () {
  'use strict';
  const R = (window.PergamonBlackjack || {}).rules;
  const C = window.PergamonComponents;
  const root = document.querySelector('[data-game="blackjack"]');
  if (!R || !root) return;

  const KEY = 'pa-blackjack';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const PLAYER_PACE = 170, DEALER_PACE = 480;
  const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
  const RANK_NAME = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };

  // ── Heading ────────────────────────────────────────────────────────────
  const lib = window.PergamonGameLibrary;
  const record = lib && lib.games && lib.games.blackjack;
  const slot = root.querySelector('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title: (record && record.name) || 'Blackjack', emblem: 'games' });
    slot.replaceWith(heading.element);
  }

  // ── Elements ───────────────────────────────────────────────────────────
  const $ = sel => root.querySelector(sel);
  const dealerEl = $('[data-hand="dealer"]');
  const dealerTotal = $('[data-total="dealer"]');
  const handsEl = $('.bj-hands');
  const roundEl = $('#bj-round-label');
  const statusEl = $('.game-status');
  const betPanel = $('[data-panel="bet"]');
  const playPanel = $('[data-panel="play"]');
  const moveNote = $('#bj-move-note');
  const btn = name => $(`[data-action="${name}"]`);
  const chips = [...root.querySelectorAll('[data-chip]')];
  const tile = name => $(`.game-score[data-tile="${name}"] .game-score-value`);

  // ── State ──────────────────────────────────────────────────────────────
  const saved = load();
  const s = R.create({ balance: saved.balance });
  s.lastBet = saved.lastBet;
  const seen = new WeakSet();     // cards already on the table
  let holeShown = false;          // the dealer's second card turned over
  let resultsShown = true;        // this round's results and payouts drawn
  let busy = false;
  let timers = [];

  function load() {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (v && Number.isInteger(v.balance) && v.balance >= 0 && v.balance <= 1e9) {
        return { balance: v.balance, lastBet: Number.isInteger(v.lastBet) && v.lastBet > 0 ? v.lastBet : 0 };
      }
    } catch (e) { /* unreadable or blocked: start fresh */ }
    return { balance: R.START, lastBet: 0 };
  }
  function save() {
    try { sessionStorage.setItem(KEY, JSON.stringify({ balance: s.balance + s.bet, lastBet: s.lastBet })); } catch (e) { /* blocked: this visit only */ }
  }

  const money = cents => '$' + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
  const signed = cents => (cents > 0 ? '+' : cents < 0 ? '−' : '') + money(Math.abs(cents));
  const totalText = cards => { const t = R.score(cards); return t.soft && t.total < 21 ? `soft ${t.total}` : String(t.total); };
  const cardName = c => `${RANK_NAME[c.r] || c.r} of ${SUIT_NAME[c.s]}`;

  // ── Cards ──────────────────────────────────────────────────────────────
  function cardEl(c, faceDown, fresh) {
    const el = document.createElement('div');
    el.setAttribute('role', 'listitem');
    if (faceDown) {
      el.className = 'bj-card bj-card--back';
      el.setAttribute('aria-label', 'Face-down card');
    } else {
      const red = c.s === 'H' || c.s === 'D';
      el.className = 'bj-card' + (red ? ' is-red' : '');
      el.setAttribute('aria-label', cardName(c));
      el.innerHTML = `<span class="bj-corner" aria-hidden="true">${c.r}<br>${SUIT[c.s]}</span><span class="bj-pip" aria-hidden="true">${SUIT[c.s]}</span><span class="bj-corner bj-corner--end" aria-hidden="true">${c.r}<br>${SUIT[c.s]}</span>`;
    }
    if (fresh && !reduced.matches && el.animate) {
      el.animate([{ transform: 'translate(40px, -60px) rotate(8deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
    return el;
  }
  function turnOver(el) {
    if (reduced.matches || !el || !el.animate) return;
    el.animate([{ transform: 'scaleX(0.1)' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  // The table shows only the cards already "dealt" (seen); `fresh` is the one
  // arriving now.
  function drawTable(fresh, flipped) {
    const playing = s.phase === 'player';
    const hideHole = s.dealer.length > 1 && !holeShown;
    dealerEl.replaceChildren(...s.dealer.filter(c => seen.has(c)).map((c, i) => {
      const el = cardEl(c, i === 1 && hideHole, c === fresh);
      if (i === 1 && flipped) turnOver(el);
      return el;
    }));
    const dealerShown = s.dealer.filter((c, i) => seen.has(c) && !(i === 1 && hideHole));
    dealerTotal.textContent = dealerShown.length ? totalText(dealerShown) : '';

    handsEl.replaceChildren(...s.hands.map((h, i) => {
      const el = document.createElement('div');
      el.className = 'bj-hand';
      el.setAttribute('role', 'listitem');
      const active = playing && !busy && i === s.active && s.hands.length > 1;
      if (playing && i === s.active && s.hands.length > 1) el.classList.add('is-active');
      if (resultsShown && h.result) el.dataset.result = h.result;
      const cards = document.createElement('div');
      cards.className = 'bj-cards';
      cards.setAttribute('role', 'list');
      const shown = h.cards.filter(c => seen.has(c));
      cards.setAttribute('aria-label', (s.hands.length > 1 ? `Hand ${i + 1}` : 'Your hand') + (shown.length ? `: ${shown.map(cardName).join(', ')}` : ''));
      cards.append(...shown.map(c => cardEl(c, false, c === fresh)));
      const foot = document.createElement('p');
      foot.className = 'bj-who';
      const name = s.hands.length > 1 ? `Hand ${i + 1}` : 'You';
      foot.innerHTML = `<span></span> <span class="bj-total"></span> <span class="bj-stake"></span>`;
      foot.children[0].textContent = name + (active ? ' · playing' : '');
      foot.children[1].textContent = shown.length ? totalText(shown) : '';
      foot.children[2].textContent = money(h.stake) + (h.doubled ? ' doubled' : '');
      el.append(cards, foot);
      if (resultsShown && h.result) {
        const badge = document.createElement('p');
        badge.className = 'bj-result';
        badge.textContent = resultText(h);
        el.append(badge);
      }
      return el;
    }));
  }
  function resultText(h) {
    const n = h.payout - h.stake;
    return { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' }[h.result] + (n ? ' ' + signed(n) : '');
  }

  function drawPanel() {
    const betting = s.phase !== 'player';
    betPanel.hidden = !betting;
    playPanel.hidden = betting;
    roundEl.textContent = `Round ${s.phase === 'betting' ? s.round + 1 : s.round}`;

    // Wagers shown: the bet being placed, or the stakes on the table.
    const onTable = s.hands.reduce((n, h) => n + (h.settled && resultsShown ? 0 : h.stake), 0);
    const pendingPay = resultsShown ? 0 : s.hands.reduce((n, h) => n + (h.settled ? h.payout : 0), 0);
    tile('balance').textContent = money(s.balance - pendingPay);
    tile('wager').textContent = money(s.phase === 'player' || !resultsShown ? onTable : s.bet);
    const last = s.phase === 'settled' && resultsShown ? R.net(s) : lastNet;
    tile('last').textContent = last === null ? '–' : signed(last);

    const idle = !busy;
    const canBet = idle && (s.phase === 'betting' || s.phase === 'settled');
    chips.forEach(ch => { ch.disabled = !canBet || +ch.dataset.chip > s.balance; });
    btn('clear').disabled = !canBet || !s.bet;
    const repeat = !s.bet && s.lastBet && s.lastBet <= s.balance;
    btn('deal').disabled = !canBet || (!s.bet && !repeat);
    btn('deal').textContent = !s.bet && repeat ? `Deal ${money(s.lastBet)} again` : 'Deal';
    btn('refill').disabled = !canBet || (s.balance + s.bet === R.START);

    const d = R.canDouble(s), p = R.canSplit(s);
    const live = s.phase === 'player' && idle;
    btn('hit').disabled = !live;
    btn('stand').disabled = !live;
    btn('double').disabled = !live || !d.ok;
    btn('split').disabled = !live || !p.ok;
    moveNote.textContent = live ? [d.ok ? '' : d.reason, p.ok ? '' : p.reason].filter(Boolean).join(' ') : '';
  }

  function statusText() {
    if (busy && s.phase === 'player') return 'Dealing…';
    if (busy) return holeShown ? 'The dealer plays…' : 'Dealing…';
    if (s.phase === 'player') {
      const h = s.hands[s.active];
      const lead = s.hands.length > 1 ? `Hand ${s.active + 1} of ${s.hands.length}: ` : 'Your turn: ';
      return `${lead}${totalText(h.cards)}. Hit or stand?`;
    }
    if (s.phase === 'settled') return settledText() + (s.balance < R.CHIPS[0] ? ' You’re out of chips: reset to $200 to keep playing.' : '');
    if (s.balance + s.bet < R.CHIPS[0]) return 'You’re out of chips. Reset to $200 to keep playing.';
    if (s.bet) return `Bet ${money(s.bet)}. Add chips or deal.`;
    if (s.lastBet && s.lastBet <= s.balance) return `Deal to bet ${money(s.lastBet)} again, or choose new chips.`;
    return 'Choose your chips, then deal.';
  }
  function settledText() {
    const d = R.score(s.dealer).total;
    const dealerBJ = R.isBlackjack({ cards: s.dealer, split: false });
    if (s.hands.length === 1) {
      const h = s.hands[0], stake = money(h.stake);
      switch (h.result) {
        case 'blackjack': return `Blackjack! You win ${money(h.payout - h.stake)}.`;
        case 'win': return d > 21 ? `The dealer busts with ${d}. You win ${stake}.` : `You win ${stake}, ${R.score(h.cards).total} to ${d}.`;
        case 'push': return dealerBJ ? `Both blackjack: a push. Your ${stake} is returned.` : `Push at ${d}. Your ${stake} is returned.`;
        case 'bust': return `Bust with ${R.score(h.cards).total}. You lose ${stake}.`;
        default: return dealerBJ ? `The dealer has blackjack. You lose ${stake}.` : `The dealer wins, ${d} to ${R.score(h.cards).total}. You lose ${stake}.`;
      }
    }
    const n = R.net(s);
    return `Round over: ${n > 0 ? `you win ${money(n)}` : n < 0 ? `you lose ${money(-n)}` : 'you break even'} across ${s.hands.length} hands.`;
  }

  let lastNet = null;
  function render(fresh, flipped) {
    drawTable(fresh, flipped);
    drawPanel();
    const text = statusText();
    if (statusEl.textContent !== text) statusEl.textContent = text;
  }

  // ── Showing an action's cards, one at a time ──────────────────────────
  function stop() { timers.forEach(clearTimeout); timers = []; busy = false; }
  function reveal() {
    stop();
    const token = s.token;
    const order = c => s.shoe.indexOf(c);
    const unseenPlayer = s.hands.flatMap(h => h.cards).filter(c => !seen.has(c));
    const unseenDealer = s.dealer.filter(c => !seen.has(c));
    const hole = s.dealer[1];
    // The deal itself in draw order; after that, your cards, then (once the
    // round is over) the hole card and the dealer's draws.
    let steps = [...unseenPlayer, ...unseenDealer].sort((a, b) => order(a) - order(b)).map(c => ({ card: c }));
    if (s.phase === 'settled' && !holeShown) {
      const before = steps.filter(x => !s.dealer.includes(x.card) || order(x.card) <= order(hole));
      const after = steps.filter(x => !before.includes(x));
      steps = [...before, { flip: true }, ...after];
    }
    resultsShown = s.phase !== 'settled';
    const finishUp = () => {
      busy = false;
      if (s.phase === 'settled') { resultsShown = true; lastNet = R.net(s); }
      render();
      save();
      focusNext();
    };
    if (reduced.matches || !steps.length) {
      steps.forEach(x => { if (x.card) seen.add(x.card); if (x.flip) holeShown = true; });
      finishUp();
      return;
    }
    busy = true;
    render();
    let t = 0;
    steps.forEach((x, i) => {
      const dealerCard = x.flip || (x.card && s.dealer.includes(x.card) && order(x.card) > order(hole));
      t += i === 0 ? 60 : dealerCard ? DEALER_PACE : PLAYER_PACE;
      timers.push(setTimeout(() => {
        if (s.token !== token) return;
        if (x.flip) { holeShown = true; render(null, true); }
        else { seen.add(x.card); render(x.card); }
      }, t));
    });
    timers.push(setTimeout(() => { if (s.token === token) finishUp(); }, t + 260));
  }

  // Keep keyboard focus where the next action is.
  let focusWanted = false;
  function focusNext() {
    if (!focusWanted) return;
    focusWanted = false;
    const target = s.phase === 'player' ? btn('hit') : btn('deal').disabled ? chips.find(c => !c.disabled) : btn('deal');
    if (target && !target.disabled) target.focus({ preventScroll: true });
  }

  // ── Actions ────────────────────────────────────────────────────────────
  function act(fn) {
    if (busy) return;
    focusWanted = root.contains(document.activeElement);
    if (fn() === false) { render(); return; }
    reveal();
  }
  // Leaving a settled round: clear the table for the next bet.
  function toBetting() {
    if (s.phase !== 'settled') return true;
    R.next(s);
    holeShown = false;
    return true;
  }
  chips.forEach(ch => ch.addEventListener('click', () => {
    if (busy) return;
    toBetting();
    R.addChip(s, +ch.dataset.chip);
    save(); render();
  }));
  btn('clear').addEventListener('click', () => { if (busy) return; toBetting(); R.clearBet(s); save(); render(); });
  btn('refill').addEventListener('click', () => {
    if (busy || (s.phase !== 'betting' && s.phase !== 'settled')) return;
    toBetting();
    R.refill(s); lastNet = null;
    save(); render();
  });
  btn('deal').addEventListener('click', () => act(() => {
    toBetting();
    if (!s.bet && !R.rebet(s)) return false;
    holeShown = false;
    return R.deal(s);
  }));
  btn('hit').addEventListener('click', () => act(() => R.hit(s)));
  btn('stand').addEventListener('click', () => act(() => R.stand(s)));
  btn('double').addEventListener('click', () => act(() => R.double(s)));
  btn('split').addEventListener('click', () => act(() => R.split(s)));

  window.addEventListener('pagehide', save);
  render();

  // For tests: the live state.
  window.PergamonBlackjack.debug = { state: () => s, busy: () => busy };
})();
