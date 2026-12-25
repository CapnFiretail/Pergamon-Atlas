// Chess Forge page (games/chess-forge/): the board, the players and clocks,
// settings, the move history and review, captures and tools, on the
// three-column workspace (styles/trio-workspace.css). Rules: rules.js. Atlas
// AI: engine.js, run in a Web Worker (engine-worker.js), or on the page if a
// worker can't start. Pieces: pieces.js. Look: styles/games/chess-forge.css.
//
//   settings  Opponent (Atlas AI, the default, or Two players); with Atlas AI
//             your side (White, Black or Random) and its level (Easy, Medium,
//             Hard); Time (1, 5 — the default — or 10 minutes each, or None).
//             Before the first move a change applies at once; after it, from
//             New game (Settings says so).
//   moving    choose a piece, then a highlighted square (keyboard: arrow keys
//             move between squares, Enter or Space chooses, Escape lets go).
//             A pawn reaching the last rank asks which piece it becomes; the
//             move is made only once chosen (Cancel takes it back).
//   board     with Atlas AI your side is at the bottom; with two players the
//             board turns after each completed move so the side to move is at
//             the bottom (never during a promotion choice). Flip board turns it
//             over from there.
//   clocks    count real elapsed time: each side's clock runs from the moment
//             its turn begins, and a move charges exactly the time taken.
//             White's first move is free (the clocks start with it). A hidden
//             tab does not stop them, as over the board; when it shows again
//             a fallen flag is applied at once. A flag loses, unless the other
//             side can't mate at all (then it is a draw).
//   the end   checkmate, stalemate, insufficient material, fivefold
//             repetition and seventy-five moves end the game by themselves;
//             threefold repetition and fifty moves may be claimed (Claim draw,
//             on the claiming side's turn; Atlas AI never claims). Resign asks
//             once more before it resigns.
//   review    the history's buttons (or the arrow keys there, or a move in the
//             list) show earlier positions, read-only: nothing can be moved
//             until Latest move. The game and its clocks go on meanwhile.
//   Atlas AI  thinks off the page, so the clocks and buttons stay live; an
//             answer that comes back after a new game, a resignation or the
//             end is ignored.
//
// Needs, loaded before it: data/entries.js, the Page Heading component,
// rules.js, engine.js, pieces.js. Markup it fills: [data-game="chess-forge"].
(function () {
  'use strict';
  const NS = window.PergamonChess || {};
  const R = NS.rules, E = NS.engine, P = NS.pieces;
  const C = window.PergamonComponents;
  const root = document.querySelector('[data-game="chess-forge"]');
  if (!R || !E || !P || !root) return;
  const WORKER = '/scripts/games/chess-forge/engine-worker.js';
  const debug = { pace: 1 };
  const MIN_THINK = 450;                                     // ms: Atlas never moves instantly
  const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const SIDE = { w: 'White', b: 'Black' };
  const TIME_NAME = { 0: 'no clock', 60: '1 minute', 300: '5 minutes', 600: '10 minutes' };

  // ── Heading ────────────────────────────────────────────────────────────
  const lib = window.PergamonGameLibrary;
  const record = lib && lib.games && lib.games['chess-forge'];
  const slot = root.querySelector('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title: (record && record.name) || 'Chess Forge', emblem: 'games' });
    slot.replaceWith(heading.element);
  }
  P.sprite();

  const $ = sel => root.querySelector(sel);
  const boardEl = $('.cf-board');
  const statusEl = $('[data-status]');
  const promoEl = $('[data-promo]');
  const movesEl = $('[data-moves]');
  const newBtn = $('[data-action="new"]');
  const resignBtn = $('[data-action="resign"]');
  const claimBtn = $('[data-action="claim"]');

  const chosen = { mode: 'ai', side: 'w', level: 'medium', time: 300 };
  let game = null;
  let selected = -1;
  let flipped = false;
  let viewPly = null;                                        // null: the live position
  let focusSq = 52;                                          // e2 has the keyboard focus first
  let confirm = { what: null, until: 0 };
  let thinking = 0;                                          // the id of the answer Atlas owes
  let worker = null;

  // ── The game ───────────────────────────────────────────────────────────
  function create(fen) {
    const human = chosen.mode === 'two' ? null : chosen.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : chosen.side;
    const start = R.fromFEN(fen || R.START);
    return {
      mode: chosen.mode, human, level: chosen.level, time: chosen.time,
      positions: [start], moves: [], last: [null],
      clock: { w: chosen.time * 1000, b: chosen.time * 1000 }, turnStart: 0, started: false,
      over: false, result: '', reason: '', id: Math.random()
    };
  }
  const live = () => game.positions[game.positions.length - 1];
  const shown = () => game.positions[viewPly === null ? game.positions.length - 1 : viewPly];
  const reviewing = () => viewPly !== null && viewPly !== game.positions.length - 1;
  const humanTurn = () => !game.over && (game.mode === 'two' || live().turn === game.human);
  const atlasTurn = () => !game.over && game.mode === 'ai' && live().turn !== game.human;
  const bottom = () => {
    const base = game.mode === 'two' ? live().turn : game.human;
    return flipped ? R.other(base) : base;
  };
  const nameOf = c => game.mode === 'two' ? SIDE[c] : c === game.human ? 'You' : `Atlas AI · ${LEVEL_NAME[game.level]}`;

  function newGame(fen) {
    thinking++;                                               // any answer still coming is stale
    game = create(fen);
    selected = -1; viewPly = null; flipped = false; confirm = { what: null, until: 0 };
    focusSq = game.human === 'b' ? 12 : 52;
    closePromo();
    say(opening());
    render();
    if (atlasTurn()) think();
  }
  function opening() {
    if (game.mode === 'two') return `New game: two players, ${TIME_NAME[game.time]} each. White to move.`;
    return `New game against Atlas AI (${LEVEL_NAME[game.level]}), ${TIME_NAME[game.time]} each. You play ${SIDE[game.human]}.` + (game.human === 'w' ? ' Your move.' : '');
  }

  function commit(m) {
    const s = live();
    const legal = R.legalMoves(s);
    const san = R.san(s, m, legal);
    const mover = s.turn;
    const now = performance.now();
    if (game.time && game.started) {
      game.clock[mover] -= now - game.turnStart;
      if (game.clock[mover] <= 0) { game.clock[mover] = 0; return flag(mover); }
    }
    if (!game.started && mover === 'w') game.started = true;
    game.turnStart = now;
    const next = R.apply(s, m);
    game.positions.push(next);
    game.moves.push({ san, by: mover });
    game.last.push({ from: m.from, to: m.to });
    selected = -1; viewPly = null;
    confirm = { what: null, until: 0 };              // a move cancels a pending Resign or New game
    announce(spoken(s, m, san));
    const st = R.status(next);
    if (st.over) return end(st.result, st.reason);
    say(turnText(st.check));
    render();
    if (atlasTurn()) think();
  }
  function turnText(check) {
    const t = live().turn;
    const who = game.mode === 'two' ? `${SIDE[t]} to move` : t === game.human ? 'Your move' : 'Atlas AI is thinking…';
    return (check ? `${SIDE[t]} is in check. ` : '') + who + '.';
  }
  function spoken(s, m, san) {
    const who = game.mode === 'two' ? SIDE[s.turn] : s.turn === game.human ? 'You' : 'Atlas AI';
    if (m.flag === 'castle') return `${who}: castles ${m.to > m.from ? 'king side' : 'queen side'}${san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : ''}.`;
    let text = `${who}: ${P.NAMES[m.piece.toLowerCase()]} ${R.sqName(m.from)} to ${R.sqName(m.to)}`;
    if (m.captured) text += `, takes ${P.NAMES[m.captured.toLowerCase()]}`;
    if (m.promo) text += `, becomes a ${P.NAMES[m.promo.toLowerCase()]}`;
    if (san.endsWith('#')) text += ', checkmate';
    else if (san.endsWith('+')) text += ', check';
    return text + '.';
  }

  function end(result, reason, by) {
    game.over = true;
    game.result = result;
    game.reason = reason;
    thinking++;
    selected = -1;
    confirm = { what: null, until: 0 };              // the game is over: nothing left to confirm
    closePromo();
    const winner = result === '1-0' ? 'White' : result === '0-1' ? 'Black' : null;
    let text;
    if (reason === 'checkmate') text = `Checkmate. ${winner} wins.`;
    else if (reason === 'resignation') text = `${by} resigns. ${winner} wins.`;
    else if (reason === 'time') text = `${by}’s time is up. ${winner} wins.`;
    else text = `Draw: ${reason}.`;
    if (game.mode === 'ai' && winner) text += winner === SIDE[game.human] ? ' Well played!' : '';
    say(text);
    announce(text);
    render();
  }
  function flag(c) {
    const out = R.timeoutResult(live(), c);
    end(out.result, out.reason === 'time' ? 'time' : out.reason, SIDE[c]);
  }

  // ── Atlas AI ───────────────────────────────────────────────────────────
  function think() {
    const id = ++thinking;
    const s = live();
    const asked = performance.now();
    const fens = game.positions.slice(0, -1).map(R.toFEN);
    const answer = mv => {
      if (id !== thinking || game.over) return;               // stale: a new game, a resignation, the end
      const wait = Math.max(0, MIN_THINK * debug.pace - (performance.now() - asked));
      setTimeout(() => {
        if (id !== thinking || game.over) return;
        const m = mv && R.legalMoves(live()).find(x => x.from === mv.from && x.to === mv.to && (x.promo || '') === (mv.promo || ''));
        if (m) commit(m);
      }, wait);
    };
    const local = () => setTimeout(() => { if (id === thinking) answer(E.choose(s, { level: game.level, fens })); }, 30);
    if (!worker) {
      try {
        worker = new Worker(WORKER);
        worker.onmessage = e => { if (worker.pending) worker.pending(e.data); };
        worker.onerror = () => { const retry = worker.retry; worker.terminate(); worker = false; if (retry) retry(); };
      } catch (err) { worker = false; }
    }
    if (worker) {
      worker.pending = data => { if (data.id === id) answer(data.move); };
      worker.retry = local;
      worker.postMessage({ id, fen: R.toFEN(s), fens, level: game.level, seed: Math.floor(Math.random() * 4294967295) });
    } else local();
  }

  // ── Clocks ─────────────────────────────────────────────────────────────
  function remaining(c) {
    if (!game.time) return null;
    let ms = game.clock[c];
    if (game.started && !game.over && live().turn === c) ms -= performance.now() - game.turnStart;
    return Math.max(0, ms);
  }
  function clockText(ms) {
    if (ms === null) return '—';
    if (ms < 10000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
    const total = Math.ceil(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  function tick() {
    if (!game || game.over || !game.time || !game.started) return;
    const c = live().turn;
    if (remaining(c) <= 0) { game.clock[c] = 0; flag(c); return; }
    clocks();
  }
  setInterval(tick, 100);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  // ── Drawing ────────────────────────────────────────────────────────────
  // 64 squares in display order, built once; each shows the square its place maps to.
  const cells = [];
  for (let r = 0; r < 8; r++) {
    const row = document.createElement('div');
    row.setAttribute('role', 'row');
    row.className = 'cf-row';
    for (let c = 0; c < 8; c++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cf-sq';
      b.setAttribute('role', 'gridcell');
      b.dataset.place = String(r * 8 + c);
      row.appendChild(b);
      cells.push(b);
    }
    boardEl.appendChild(row);
  }
  const squareAt = place => bottom() === 'w' ? place : 63 - place;
  const placeOf = sq => bottom() === 'w' ? sq : 63 - sq;

  function drawBoard() {
    const s = shown();
    const ply = viewPly === null ? game.positions.length - 1 : viewPly;
    const last = game.last[ply];
    const legal = !reviewing() && selected >= 0 ? R.legalMoves(s).filter(m => m.from === selected) : [];
    const targets = new Set(legal.map(m => m.to));
    const checkSq = R.inCheck(s) ? s.board.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
    const bw = bottom() === 'w';
    for (const b of cells) {
      const place = Number(b.dataset.place);
      const sq = squareAt(place);
      const piece = s.board[sq];
      b.dataset.sq = String(sq);
      b.dataset.shade = ((sq >> 3) + (sq & 7)) % 2 ? 'dark' : 'light';
      b.dataset.last = last && (last.from === sq || last.to === sq) ? 'true' : '';
      b.dataset.selected = sq === selected ? 'true' : '';
      b.dataset.target = targets.has(sq) ? (piece || legal.some(m => m.to === sq && m.flag === 'ep') ? 'capture' : 'move') : '';
      b.dataset.check = sq === checkSq ? 'true' : '';
      b.tabIndex = sq === focusSq ? 0 : -1;
      b.replaceChildren();
      if (piece) b.appendChild(P.use(piece));
      const r = place >> 3, c = place & 7;
      if (c === 0) b.appendChild(coord('rank', String(8 - (sq >> 3))));
      if (r === 7) b.appendChild(coord('file', R.FILES[sq & 7]));
      let label = R.sqName(sq) + (piece ? `, ${R.colorOf(piece) === 'w' ? 'white' : 'black'} ${P.NAMES[piece.toLowerCase()]}` : '');
      if (sq === selected) label += ', chosen';
      if (targets.has(sq)) label += piece ? ', capture here' : ', move here';
      if (sq === checkSq) label += ', in check';
      b.setAttribute('aria-label', label);
    }
    boardEl.dataset.orientation = bw ? 'white' : 'black';
    boardEl.setAttribute('aria-disabled', String(!humanTurn() || reviewing()));
  }
  function coord(kind, text) {
    const s = document.createElement('span');
    s.className = `cf-coord cf-coord--${kind}`;
    s.setAttribute('aria-hidden', 'true');
    s.textContent = text;
    return s;
  }
  function players() {
    const b = bottom(), t = R.other(b);
    const m = R.material(shown().board);
    for (const [slot, c] of [['bottom', b], ['top', t]]) {
      const el = $(`[data-player="${slot}"]`);
      el.dataset.color = c === 'w' ? 'white' : 'black';
      el.dataset.turn = !game.over && live().turn === c ? 'true' : '';
      $(`[data-name="${slot}"]`).textContent = nameOf(c);
      const lead = c === 'w' ? m.balance : -m.balance;
      $(`[data-taken="${slot}"]`).textContent = lead > 0 ? `+${lead}` : '';
    }
    clocks();
  }
  function clocks() {
    for (const slot of ['top', 'bottom']) {
      const c = slot === 'bottom' ? bottom() : R.other(bottom());
      const ms = remaining(c);
      const el = $(`[data-clock="${slot}"]`);
      el.textContent = clockText(ms);
      el.setAttribute('aria-label', `${SIDE[c]}’s clock: ${ms === null ? 'none' : clockText(ms)}`);
      el.dataset.running = game.time && game.started && !game.over && live().turn === c ? 'true' : '';
      el.dataset.low = ms !== null && ms < 20000 && !game.over ? 'true' : '';
    }
  }
  function history() {
    const ply = viewPly === null ? game.positions.length - 1 : viewPly;
    const rows = [];
    for (let i = 0; i < game.moves.length; i += 2) {
      const cell = k => game.moves[k] ? `<button type="button" class="cf-move" data-ply="${k + 1}"${k + 1 === ply ? ' aria-current="true"' : ''}>${game.moves[k].san}</button>` : '<span></span>';
      rows.push(`<li class="cf-move-row"><span class="cf-move-no">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</li>`);
    }
    movesEl.innerHTML = rows.join('') || '<li class="cf-moves-empty game-note">No moves yet.</li>';
    const current = movesEl.querySelector('[aria-current="true"]');
    if (current && viewPly === null) movesEl.scrollTop = movesEl.scrollHeight;
    else if (current) current.scrollIntoView({ block: 'nearest' });
    $('[data-result]').textContent = game.over ? game.result.replace('1/2-1/2', '½–½').replace('-', '–') : '';
    const n = game.positions.length - 1;
    root.querySelector('[data-nav="first"]').disabled = ply === 0;
    root.querySelector('[data-nav="prev"]').disabled = ply === 0;
    root.querySelector('[data-nav="next"]').disabled = ply === n;
    root.querySelector('[data-nav="last"]').disabled = ply === n;
    const note = $('[data-review]');
    note.hidden = !reviewing();
    if (reviewing()) note.textContent = viewPly === 0 ? 'Reviewing the start position. Latest move returns to the game.' : `Reviewing after ${Math.ceil(viewPly / 2)}${viewPly % 2 ? '.' : '…'} ${game.moves[viewPly - 1].san}. Latest move returns to the game.`;
  }
  function captured() {
    const m = R.material(shown().board);
    const fill = (el, list, white) => { el.replaceChildren(); for (const t of list) el.appendChild(P.use(white ? t.toUpperCase() : t)); if (!list.length) el.textContent = '—'; };
    fill($('[data-captured="w"]'), m.takenByWhite, false);
    fill($('[data-captured="b"]'), m.takenByBlack, true);
    $('[data-captured="w"]').setAttribute('aria-label', m.takenByWhite.length ? m.takenByWhite.map(t => P.NAMES[t]).join(', ') : 'none');
    $('[data-captured="b"]').setAttribute('aria-label', m.takenByBlack.length ? m.takenByBlack.map(t => P.NAMES[t]).join(', ') : 'none');
    $('[data-balance]').textContent = m.balance === 0 ? 'Material is even.' : `${m.balance > 0 ? 'White' : 'Black'} is ahead by ${Math.abs(m.balance)}.`;
  }
  function controls() {
    const now = Date.now();
    const asking = what => confirm.what === what && now < confirm.until;
    const inProgress = !game.over && game.positions.length > 1;
    newBtn.textContent = asking('new') ? 'Abandon this game?' : 'New game';
    resignBtn.textContent = asking('resign') ? 'Really resign?' : 'Resign';
    resignBtn.classList.toggle('is-primary', asking('resign'));
    resignBtn.disabled = !inProgress;
    const cl = R.claim(live());
    const canClaim = !game.over && humanTurn() && (cl.threefold || cl.fifty);
    claimBtn.hidden = !canClaim;
    claimBtn.textContent = cl.threefold ? 'Claim draw (repetition)' : 'Claim draw (50 moves)';
    root.querySelectorAll('[data-only="ai"]').forEach(el => { el.hidden = chosen.mode !== 'ai'; });
    const differs = game.positions.length > 1 && !game.over && (chosen.mode !== game.mode || chosen.time !== game.time || (chosen.mode === 'ai' && (chosen.level !== game.level || (chosen.side !== 'random' && chosen.side !== game.human))));
    $('[data-note="settings"]').textContent = differs ? 'Your choices apply from the next game.' : '';
  }
  function render() {
    drawBoard();
    players();
    history();
    captured();
    controls();
  }
  const say = text => { statusEl.textContent = text; };
  const announce = text => { const a = root.querySelector('[data-announce]'); a.textContent = ''; setTimeout(() => { a.textContent = text; }, 30); };

  // ── Moving ─────────────────────────────────────────────────────────────
  function choose(sq) {
    if (game.over) return;
    if (reviewing()) { say('You are reviewing an earlier position. Latest move returns to the game.'); return; }
    if (!humanTurn() || !promoEl.hidden) return;
    const s = live();
    if (selected >= 0) {
      const here = R.legalMoves(s).filter(m => m.from === selected && m.to === sq);
      if (here.length) {
        if (here[0].promo) openPromo(here);
        else commit(here[0]);
        return;
      }
    }
    const piece = s.board[sq];
    if (piece && R.colorOf(piece) === s.turn && sq !== selected) {
      selected = sq;
      const n = R.legalMoves(s).filter(m => m.from === sq).length;
      announce(`${P.NAMES[piece.toLowerCase()]} on ${R.sqName(sq)}: ${n ? `${n} move${n === 1 ? '' : 's'}` : 'no moves'}.`);
    } else selected = -1;
    drawBoard();
  }
  function openPromo(moves) {
    const box = promoEl.querySelector('.cf-promo-choices');
    box.replaceChildren();
    for (const t of 'qrbn') {
      const m = moves.find(x => x.promo.toLowerCase() === t);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cf-promo-choice';
      b.setAttribute('aria-label', P.NAMES[t][0].toUpperCase() + P.NAMES[t].slice(1));
      b.appendChild(P.use(m.promo));
      b.addEventListener('click', () => { closePromo(); commit(m); });
      box.appendChild(b);
    }
    promoEl.hidden = false;
    box.firstChild.focus({ preventScroll: true });
  }
  function closePromo() {
    if (promoEl.hidden) return;
    promoEl.hidden = true;
  }
  promoEl.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); cancelPromo(); }
    else if (e.key === 'Tab') {                               // keep focus in the choice
      const items = [...promoEl.querySelectorAll('button')];
      const i = items.indexOf(document.activeElement);
      e.preventDefault();
      items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
    }
  });
  function cancelPromo() { closePromo(); selected = -1; drawBoard(); focusBoard(); }
  $('[data-action="promo-cancel"]').addEventListener('click', cancelPromo);

  function focusBoard() {
    const b = cells.find(x => Number(x.dataset.sq) === focusSq);
    if (b) b.focus({ preventScroll: true });
  }
  boardEl.addEventListener('click', e => {
    const b = e.target.closest('.cf-sq');
    if (!b) return;
    focusSq = Number(b.dataset.sq);
    cells.forEach(x => { x.tabIndex = x === b ? 0 : -1; });
    choose(focusSq);
  });
  boardEl.addEventListener('keydown', e => {
    const b = e.target.closest('.cf-sq');
    if (!b) return;
    if (e.key === 'Escape' && selected >= 0) { e.preventDefault(); selected = -1; drawBoard(); focusBoard(); return; }
    const place = Number(b.dataset.place), r = place >> 3, c = place & 7;
    const to = { ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1], ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], Home: [r, 0], End: [r, 7] }[e.key];
    if (!to) return;
    e.preventDefault();
    const [nr, nc] = to;
    if (nr < 0 || nc < 0 || nr > 7 || nc > 7) return;
    focusSq = squareAt(nr * 8 + nc);
    cells.forEach(x => { x.tabIndex = Number(x.dataset.sq) === focusSq ? 0 : -1; });
    focusBoard();
  });

  // ── Review ─────────────────────────────────────────────────────────────
  function view(ply) {
    const n = game.positions.length - 1;
    const p = Math.max(0, Math.min(n, ply));
    viewPly = p === n ? null : p;
    selected = -1;
    render();
  }
  const currentPly = () => viewPly === null ? game.positions.length - 1 : viewPly;
  root.querySelector('.cf-nav').addEventListener('click', e => {
    const b = e.target.closest('[data-nav]');
    if (!b) return;
    const n = game.positions.length - 1;
    view({ first: 0, prev: currentPly() - 1, next: currentPly() + 1, last: n }[b.dataset.nav]);
  });
  movesEl.addEventListener('click', e => { const b = e.target.closest('.cf-move'); if (b) view(Number(b.dataset.ply)); });
  root.querySelector('.cf-history').addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (step) { e.preventDefault(); view(currentPly() + step); }
    else if (e.key === 'Home') { e.preventDefault(); view(0); }
    else if (e.key === 'End') { e.preventDefault(); view(game.positions.length - 1); }
  });

  // ── Settings and tools ─────────────────────────────────────────────────
  root.querySelectorAll('input[name^="cf-"]').forEach(input => {
    const key = input.name.slice(3);
    if (input.checked) chosen[key] = key === 'time' ? Number(input.value) : input.value;
    input.addEventListener('change', () => {
      chosen[key] = key === 'time' ? Number(input.value) : input.value;
      if (game.positions.length === 1) newGame();      // nothing played yet: at once
      else controls();
    });
  });
  function twoStep(what, act) {
    if (confirm.what === what && Date.now() < confirm.until) { confirm = { what: null, until: 0 }; act(); return; }
    confirm = { what, until: Date.now() + 4000 };
    controls();
    setTimeout(controls, 4100);
  }
  newBtn.addEventListener('click', () => {
    if (game.over || game.positions.length === 1) newGame();
    else twoStep('new', () => newGame());
  });
  resignBtn.addEventListener('click', () => {
    if (game.over || game.positions.length === 1) return;
    twoStep('resign', () => {
      const loser = game.mode === 'ai' ? game.human : live().turn;
      end(loser === 'w' ? '0-1' : '1-0', 'resignation', game.mode === 'ai' ? 'You' : SIDE[loser]);
    });
  });
  claimBtn.addEventListener('click', () => {
    const cl = R.claim(live());
    if (game.over || !humanTurn() || !(cl.threefold || cl.fifty)) return;
    end('1/2-1/2', cl.threefold ? 'threefold repetition, claimed' : 'the fifty-move rule, claimed');
  });
  $('[data-action="flip"]').addEventListener('click', () => { flipped = !flipped; render(); });

  newGame();

  // For the browser tests: the game (read-only), pacing, and a position to start from.
  window.PergamonChess.debug = Object.assign(debug, {
    game: () => game, selected: () => selected, view: () => viewPly,
    load: fen => newGame(fen)
  });
})();
