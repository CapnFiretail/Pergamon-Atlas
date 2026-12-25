// Chess rules (games/chess-forge/): positions, legal moves, notation and the
// end of the game. No DOM; loaded by the page and by the engine's worker
// (engine-worker.js), and played directly by tests/games/chess-forge.test.mjs
// (perft against published reference counts).
//
// A position: { board, turn, castling, ep, halfmove, fullmove, keys }.
//   board     64 squares, a8 = 0 … h8 = 7, a1 = 56 … h1 = 63; '' empty, else
//             a piece letter, upper case White (PNBRQK), lower case Black.
//   turn      'w' or 'b'; castling: a 'KQkq' subset; ep: the square a pawn
//             may capture en passant onto, or -1.
//   keys      the repetition keys of every position since the last capture or
//             pawn move (the fifty-move window), this one last.
// A move: { from, to, piece, captured, promo, flag } with flag '' (quiet or
// capture), 'double' (a two-square pawn move), 'ep', 'castle'.
//
// Rules in full: castling (not out of, through or into check, the rook still
// on its square), en passant, promotion to any of Q R B N, check, checkmate,
// stalemate. Draws:
//   automatic   insufficient material (neither side can mate: K v K, K+B v K,
//               K+N v K, or kings and bishops all on one colour), fivefold
//               repetition, the seventy-five-move rule.
//   claimable   threefold repetition and the fifty-move rule (claim() says
//               which may be claimed now; the page offers a Claim draw button).
// Repetition compares placement, side to move, castling rights and an en
// passant square only when a capture there is actually legal (FIDE).
// On time, the side whose flag falls loses, unless the opponent has no way to
// mate at all (a lone king, or king and one knight or bishop): then it is a
// draw (timeoutResult()).
(function (root) {
  'use strict';

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = 'abcdefgh';
  const sqName = i => FILES[i & 7] + (8 - (i >> 3));
  const sqIndex = n => (8 - Number(n[1])) * 8 + FILES.indexOf(n[0]);
  const isWhite = p => p !== '' && p === p.toUpperCase();
  const colorOf = p => p === '' ? null : isWhite(p) ? 'w' : 'b';
  const other = c => c === 'w' ? 'b' : 'w';
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  const N_STEPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const K_STEPS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  // Precomputed targets: knight and king steps, and rays, per square.
  const step = (i, list) => list.map(([dr, dc]) => { const r = (i >> 3) + dr, c = (i & 7) + dc; return r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1; }).filter(x => x >= 0);
  const ray = (i, [dr, dc]) => { const out = []; let r = (i >> 3) + dr, c = (i & 7) + dc; while (r >= 0 && r < 8 && c >= 0 && c < 8) { out.push(r * 8 + c); r += dr; c += dc; } return out; };
  const KNIGHT = [], KING = [], DIAG_RAYS = [], ORTH_RAYS = [];
  for (let i = 0; i < 64; i++) {
    KNIGHT.push(step(i, N_STEPS)); KING.push(step(i, K_STEPS));
    DIAG_RAYS.push(DIAG.map(d => ray(i, d))); ORTH_RAYS.push(ORTH.map(d => ray(i, d)));
  }

  // ── FEN ────────────────────────────────────────────────────────────────
  function fromFEN(fen) {
    const [place, turn, cast, ep, half, full] = fen.trim().split(/\s+/);
    const board = [];
    for (const ch of place.replace(/\//g, '')) {
      if (/\d/.test(ch)) for (let k = 0; k < Number(ch); k++) board.push('');
      else board.push(ch);
    }
    if (board.length !== 64) throw new Error('Bad FEN: ' + fen);
    const s = { board, turn: turn === 'b' ? 'b' : 'w', castling: cast && cast !== '-' ? cast : '', ep: ep && ep !== '-' ? sqIndex(ep) : -1, halfmove: Number(half) || 0, fullmove: Number(full) || 1, keys: [] };
    s.keys = [key(s)];
    return s;
  }
  function toFEN(s) {
    let out = '';
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      for (let c = 0; c < 8; c++) {
        const p = s.board[r * 8 + c];
        if (!p) { empty++; continue; }
        if (empty) { out += empty; empty = 0; }
        out += p;
      }
      if (empty) out += empty;
      if (r < 7) out += '/';
    }
    return `${out} ${s.turn} ${s.castling || '-'} ${s.ep >= 0 ? sqName(s.ep) : '-'} ${s.halfmove} ${s.fullmove}`;
  }
  // The repetition key: the en passant square counts only if a capture there is legal.
  function key(s) {
    let ep = '-';
    if (s.ep >= 0 && legalMoves(s).some(m => m.flag === 'ep')) ep = sqName(s.ep);
    return s.board.map(p => p || '.').join('') + s.turn + (s.castling || '-') + ep;
  }

  // ── Attacks ────────────────────────────────────────────────────────────
  // Is square i attacked by colour `by`?
  function attacked(board, i, by) {
    const w = by === 'w';
    const P = w ? 'P' : 'p', N = w ? 'N' : 'n', B = w ? 'B' : 'b', R = w ? 'R' : 'r', Q = w ? 'Q' : 'q', K = w ? 'K' : 'k';
    // Pawns attack diagonally forward (White up the board: from a higher row).
    const r = i >> 3, c = i & 7, pr = w ? r + 1 : r - 1;
    if (pr >= 0 && pr < 8) {
      if (c > 0 && board[pr * 8 + c - 1] === P) return true;
      if (c < 7 && board[pr * 8 + c + 1] === P) return true;
    }
    for (const t of KNIGHT[i]) if (board[t] === N) return true;
    for (const t of KING[i]) if (board[t] === K) return true;
    for (const line of DIAG_RAYS[i]) for (const t of line) { const p = board[t]; if (p) { if (p === B || p === Q) return true; break; } }
    for (const line of ORTH_RAYS[i]) for (const t of line) { const p = board[t]; if (p) { if (p === R || p === Q) return true; break; } }
    return false;
  }
  const kingSquare = (board, c) => board.indexOf(c === 'w' ? 'K' : 'k');
  const inCheck = (s, c) => { const k = kingSquare(s.board, c || s.turn); return k >= 0 && attacked(s.board, k, other(c || s.turn)); };

  // ── Moves ──────────────────────────────────────────────────────────────
  function pseudo(s) {
    const out = [], b = s.board, us = s.turn, them = other(us);
    const add = (from, to, piece, extra) => out.push(Object.assign({ from, to, piece, captured: b[to], promo: '', flag: '' }, extra));
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p || colorOf(p) !== us) continue;
      const t = p.toLowerCase();
      if (t === 'p') {
        const dir = us === 'w' ? -8 : 8, startRow = us === 'w' ? 6 : 1, lastRow = us === 'w' ? 0 : 7;
        const r = i >> 3, c = i & 7, f = i + dir;
        const pushPromo = (to, cap, flag) => {
          if ((to >> 3) === lastRow) for (const q of 'qrbn') add(i, to, p, { promo: us === 'w' ? q.toUpperCase() : q, captured: cap });
          else add(i, to, p, { captured: cap, flag: flag || '' });
        };
        if (f >= 0 && f < 64 && !b[f]) {
          pushPromo(f, '');
          if (r === startRow && !b[f + dir]) add(i, f + dir, p, { flag: 'double' });
        }
        for (const dc of [-1, 1]) {
          const cc = c + dc;
          if (cc < 0 || cc > 7) continue;
          const to = f + dc;
          if (b[to] && colorOf(b[to]) === them) pushPromo(to, b[to]);
          else if (to === s.ep) add(i, to, p, { flag: 'ep', captured: us === 'w' ? 'p' : 'P' });
        }
      } else if (t === 'n' || t === 'k') {
        for (const to of (t === 'n' ? KNIGHT : KING)[i]) if (colorOf(b[to]) !== us) add(i, to, p);
        if (t === 'k') castles(s, i, add);
      } else {
        const rays = t === 'b' ? DIAG_RAYS[i] : t === 'r' ? ORTH_RAYS[i] : DIAG_RAYS[i].concat(ORTH_RAYS[i]);
        for (const line of rays) for (const to of line) {
          if (!b[to]) { add(i, to, p); continue; }
          if (colorOf(b[to]) === them) add(i, to, p);
          break;
        }
      }
    }
    return out;
  }
  function castles(s, i, add) {
    const b = s.board, us = s.turn, them = other(us), w = us === 'w';
    const home = w ? 60 : 4;
    if (i !== home) return;
    const rook = w ? 'R' : 'r';
    const can = (right, rookSq, between, passes) =>
      s.castling.includes(right) && b[rookSq] === rook && between.every(x => !b[x]) &&
      !attacked(b, home, them) && passes.every(x => !attacked(b, x, them));
    if (can(w ? 'K' : 'k', home + 3, [home + 1, home + 2], [home + 1, home + 2])) add(i, home + 2, b[i], { flag: 'castle' });
    if (can(w ? 'Q' : 'q', home - 4, [home - 1, home - 2, home - 3], [home - 1, home - 2])) add(i, home - 2, b[i], { flag: 'castle' });
  }

  // Play a move in place; returns what unmake() needs.
  const CORNER_RIGHT = { 63: 'K', 56: 'Q', 7: 'k', 0: 'q' };
  function make(s, m) {
    const b = s.board;
    const undo = { castling: s.castling, ep: s.ep, halfmove: s.halfmove, fullmove: s.fullmove, keysLength: s.keys.length, keysSaved: null };
    b[m.from] = '';
    b[m.to] = m.promo || m.piece;
    if (m.flag === 'ep') b[m.to + (s.turn === 'w' ? 8 : -8)] = '';
    if (m.flag === 'castle') {
      const kingSide = m.to > m.from;
      const rf = kingSide ? m.from + 3 : m.from - 4, rt = kingSide ? m.from + 1 : m.from - 1;
      b[rt] = b[rf]; b[rf] = '';
    }
    let cast = s.castling;
    if (m.piece === 'K') cast = cast.replace('K', '').replace('Q', '');
    else if (m.piece === 'k') cast = cast.replace('k', '').replace('q', '');
    if (CORNER_RIGHT[m.from] !== undefined) cast = cast.replace(CORNER_RIGHT[m.from], '');
    if (CORNER_RIGHT[m.to] !== undefined) cast = cast.replace(CORNER_RIGHT[m.to], '');
    s.castling = cast;
    s.ep = m.flag === 'double' ? (m.from + m.to) / 2 : -1;
    const irreversible = m.piece.toLowerCase() === 'p' || m.captured;
    s.halfmove = irreversible ? 0 : s.halfmove + 1;
    if (s.turn === 'b') s.fullmove++;
    s.turn = other(s.turn);
    if (irreversible) { undo.keysSaved = s.keys; s.keys = []; }
    return undo;
  }
  function unmake(s, m, undo) {
    const b = s.board;
    s.turn = other(s.turn);
    b[m.from] = m.piece;
    b[m.to] = m.flag === 'ep' ? '' : m.captured;
    if (m.flag === 'ep') b[m.to + (s.turn === 'w' ? 8 : -8)] = m.captured;
    if (m.flag === 'castle') {
      const kingSide = m.to > m.from;
      const rf = kingSide ? m.from + 3 : m.from - 4, rt = kingSide ? m.from + 1 : m.from - 1;
      b[rf] = b[rt]; b[rt] = '';
    }
    s.castling = undo.castling; s.ep = undo.ep; s.halfmove = undo.halfmove; s.fullmove = undo.fullmove;
    if (undo.keysSaved) s.keys = undo.keysSaved;
    s.keys.length = undo.keysLength;
  }

  function legalMoves(s) {
    const us = s.turn, out = [];
    for (const m of pseudo(s)) {
      const u = make(s, m);
      if (!inCheck(s, us)) out.push(m);
      unmake(s, m, u);
    }
    return out;
  }

  // A new position after a move (the page's history keeps one per move).
  function clone(s) { return { board: s.board.slice(), turn: s.turn, castling: s.castling, ep: s.ep, halfmove: s.halfmove, fullmove: s.fullmove, keys: s.keys.slice() }; }
  function apply(s, m) {
    const n = clone(s);
    make(n, m);
    n.keys.push(key(n));
    return n;
  }

  function perft(s, depth) {
    if (depth === 0) return 1;
    const moves = legalMoves(s);
    if (depth === 1) return moves.length;
    let n = 0;
    for (const m of moves) { const u = make(s, m); n += perft(s, depth - 1); unmake(s, m, u); }
    return n;
  }

  // ── Notation ───────────────────────────────────────────────────────────
  function san(s, m, legal) {
    let out;
    if (m.flag === 'castle') out = m.to > m.from ? 'O-O' : 'O-O-O';
    else {
      const t = m.piece.toUpperCase();
      const capture = !!m.captured;
      if (t === 'P') out = (capture ? FILES[m.from & 7] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
      else {
        const rivals = (legal || legalMoves(s)).filter(x => x.piece === m.piece && x.to === m.to && x.from !== m.from);
        let dis = '';
        if (rivals.length) {
          const sameFile = rivals.some(x => (x.from & 7) === (m.from & 7)), sameRank = rivals.some(x => (x.from >> 3) === (m.from >> 3));
          dis = !sameFile ? FILES[m.from & 7] : !sameRank ? String(8 - (m.from >> 3)) : sqName(m.from);
        }
        out = t + dis + (capture ? 'x' : '') + sqName(m.to);
      }
    }
    const u = make(s, m);
    if (inCheck(s)) out += legalMoves(s).length ? '+' : '#';
    unmake(s, m, u);
    return out;
  }
  // A move from its SAN (for tests and replays).
  function fromSAN(s, text) {
    const clean = text.replace(/[+#!?]/g, '');
    const legal = legalMoves(s);
    return legal.find(m => san(s, m, legal).replace(/[+#]/g, '') === clean) || null;
  }

  // ── The end ────────────────────────────────────────────────────────────
  function insufficient(board) {
    const pieces = [];
    for (let i = 0; i < 64; i++) if (board[i] && board[i].toLowerCase() !== 'k') pieces.push({ p: board[i].toLowerCase(), sq: i });
    if (!pieces.length) return true;
    if (pieces.some(x => x.p === 'p' || x.p === 'r' || x.p === 'q')) return false;
    if (pieces.length === 1) return true;                    // a lone minor piece
    if (pieces.every(x => x.p === 'b')) {                    // only bishops, all on one colour
      const shade = x => ((x.sq >> 3) + (x.sq & 7)) % 2;
      return pieces.every(x => shade(x) === shade(pieces[0]));
    }
    return false;
  }
  const repeats = s => { const k = s.keys[s.keys.length - 1]; return s.keys.filter(x => x === k).length; };
  // { over, result: '1-0' | '0-1' | '1/2-1/2', reason } or { over: false, check }.
  function status(s) {
    const moves = legalMoves(s), check = inCheck(s);
    if (!moves.length) return check
      ? { over: true, result: s.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' }
      : { over: true, result: '1/2-1/2', reason: 'stalemate' };
    if (insufficient(s.board)) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
    if (repeats(s) >= 5) return { over: true, result: '1/2-1/2', reason: 'fivefold repetition' };
    if (s.halfmove >= 150) return { over: true, result: '1/2-1/2', reason: 'the seventy-five-move rule' };
    return { over: false, check };
  }
  function claim(s) {
    return { threefold: repeats(s) >= 3, fifty: s.halfmove >= 100 };
  }
  // Can colour c mate at all? (For a flag fall: with only a king, or a king
  // and one knight or bishop, it can't.)
  function canMate(board, c) {
    const own = board.filter(p => p && colorOf(p) === c && p.toLowerCase() !== 'k').map(p => p.toLowerCase());
    if (!own.length) return false;
    if (own.length === 1 && (own[0] === 'n' || own[0] === 'b')) return false;
    return true;
  }
  function timeoutResult(s, flagged) {
    const winner = other(flagged);
    if (!canMate(s.board, winner)) return { over: true, result: '1/2-1/2', reason: 'timeout against insufficient material' };
    return { over: true, result: winner === 'w' ? '1-0' : '0-1', reason: 'time' };
  }
  // Material captured by each side, from the board (pieces missing from the
  // starting set; promotions counted as the pawn's loss and the new piece).
  function material(board) {
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
    for (const p of board) if (p && p.toLowerCase() !== 'k') count[colorOf(p)][p.toLowerCase()]++;
    const lost = c => { const out = []; for (const t of 'qrbnp') for (let k = count[c][t]; k < start[t]; k++) out.push(t); return out; };
    const sum = c => Object.entries(count[c]).reduce((a, [t, n]) => a + VALUE[t] * n, 0);
    return { takenByWhite: lost('b'), takenByBlack: lost('w'), balance: sum('w') - sum('b') };
  }

  const api = {
    START, FILES, VALUE, sqName, sqIndex, colorOf, other,
    fromFEN, toFEN, key, attacked, inCheck, legalMoves, make, unmake, apply, clone, perft,
    san, fromSAN, insufficient, status, claim, canMate, timeoutResult, material
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PergamonChess = root.PergamonChess || {}).rules = api;
})(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis);
