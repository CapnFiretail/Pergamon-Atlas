// Atlas AI for Connect Four: the computer opponent, run locally in the page (no
// external service). Pure: a board in, a column out. Uses rules.js's board.
//
//   choose(board, me, level, opts?)   a legal column for `me` to play, or -1 on
//                                     a full board. opts: { rand, budget }
//   levels
//     easy     approachable: always takes a win in one, blocks an immediate
//              threat only about half the time, otherwise plays a random column
//              weighted towards the centre. It leaves real openings.
//     medium   tactical: takes wins, blocks threats, never plays under the
//              opponent's winning cell when it has another choice, and searches
//              4 moves ahead with a positional score; ties broken at random.
//     hard     strategic: negamax with alpha-beta pruning, iterative deepening
//              (up to 12 moves ahead) and centre-first move ordering, bounded
//              by `budget` positions (default 250,000: on the development PC
//              about 0.05s a move on average, under 0.2s at worst) so it never
//              stalls the page. It plays strongly; it is not proven unbeatable.
//   rand     () => [0, 1), Math.random by default; tests pass their own
//   score(board, me)   the positional score used at the search's horizon
//
// Works in the browser (window.PergamonConnectFour.ai) and in Node.
(function (root) {
  'use strict';
  const R = typeof module === 'object' && module.exports
    ? require('./rules.js')
    : root.PergamonConnectFour && root.PergamonConnectFour.rules;

  const { COLS, ROWS } = R;
  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  const WIN = 1000000;
  const DR = [0, 1, 1, 1], DC = [1, 0, 1, -1];

  // Every window of four cells on the board (69 of them).
  const WINDOWS = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + dr * 3, ec = c + dc * 3;
      if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
      WINDOWS.push([0, 1, 2, 3].map(k => (r + dr * k) * COLS + c + dc * k));
    }
  }

  const FLAT = Int8Array.from(WINDOWS.flat());
  // Threat parity: gold moves first in every round Atlas AI plays, so late in a
  // round gold tends to get the odd rows (counted from the bottom) and silver
  // the even ones. A three with its gap on the owner's parity is worth more.
  const good = (p, gap) => ((ROWS - ((gap / COLS) | 0)) % 2 === 1) === (p === R.GOLD);
  function score(b, me) {
    const them = R.other(me);
    let s = 0;
    for (let r = 0; r < ROWS; r++) {
      const v = b[r * COLS + 3];
      if (v === me) s += 3; else if (v === them) s -= 3;
    }
    for (let k = 0; k < FLAT.length; k += 4) {
      let mine = 0, theirs = 0, gap = -1;
      for (let j = k; j < k + 4; j++) { const v = b[FLAT[j]]; if (v === me) mine++; else if (v === them) theirs++; else gap = FLAT[j]; }
      if (mine && theirs) continue;
      if (mine === 3) s += good(me, gap) ? 7 : 5;
      else if (mine === 2) s += 2;
      else if (theirs === 3) s -= good(them, gap) ? 6 : 4;
      else if (theirs === 2) s -= 2;
    }
    return s;
  }

  const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];

  // Columns where `p` would complete a line at once.
  function winsFor(b, p) {
    return R.legal(b).filter(c => { const d = R.drop(b, c, p); return d && R.lineAt(d.board, d.index); });
  }
  // Playing `c` lets the opponent win at once, in the cell just above.
  function givesAway(b, c, p) {
    const d = R.drop(b, c, p);
    return !!d && winsFor(d.board, R.other(p)).length > 0;
  }

  // ── Search: negamax with alpha-beta over a working copy ─────────────────
  function search(board, me, maxDepth, budget, rand) {
    const b = board.slice();
    const tops = [];
    for (let c = 0; c < COLS; c++) tops[c] = R.landing(b, c);
    let nodes = 0;
    const STOP = {};

    // Does the disc at i complete a line? (The search's hot path: counts only.)
    function wonAt(i) {
      const p = b[i], r0 = (i / COLS) | 0, c0 = i % COLS;
      for (let d = 0; d < 4; d++) {
        const dr = DR[d], dc = DC[d];
        let n = 1;
        for (let r = r0 + dr, c = c0 + dc; r >= 0 && r < ROWS && c >= 0 && c < COLS && b[r * COLS + c] === p; r += dr, c += dc) n++;
        for (let r = r0 - dr, c = c0 - dc; r >= 0 && r < ROWS && c >= 0 && c < COLS && b[r * COLS + c] === p; r -= dr, c -= dc) n++;
        if (n >= 4) return true;
      }
      return false;
    }

    function negamax(depth, alpha, beta, p, ply) {
      if (++nodes > budget) throw STOP;
      let any = false;
      for (const c of ORDER) {                      // a win now ends it
        const r = tops[c];
        if (r < 0) continue;
        any = true;
        const i = r * COLS + c;
        b[i] = p; const w = wonAt(i); b[i] = '';
        if (w) return WIN - ply;
      }
      if (!any) return 0;                           // full board: a draw
      if (depth === 0) return score(b, p);
      let best = -Infinity;
      for (const c of ORDER) {
        const r = tops[c];
        if (r < 0) continue;
        const i = r * COLS + c;
        b[i] = p; tops[c] = r - 1;
        const v = -negamax(depth - 1, -beta, -alpha, R.other(p), ply + 1);
        b[i] = ''; tops[c] = r;
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      return best;
    }

    // Root: every legal column, best of the last depth that finished in budget.
    let order = ORDER.filter(c => tops[c] >= 0);
    let chosen = null;
    for (let depth = 1; depth <= maxDepth; depth++) {
      const values = new Map();
      try {
        let alpha = -Infinity;
        for (const c of order) {
          const r = tops[c], i = r * COLS + c;
          b[i] = me; tops[c] = r - 1;
          let v;
          // A window one below the best so far: a move that fails low is
          // strictly worse, so equal values are exact ties, not bounds.
          if (wonAt(i)) v = WIN;
          else v = -negamax(depth - 1, -Infinity, -(alpha - 1), R.other(me), 1);
          b[i] = ''; tops[c] = r;
          values.set(c, v);
          if (v > alpha) alpha = v;
        }
      } catch (e) {
        if (e !== STOP) throw e;
        for (let c = 0; c < COLS; c++) for (let r = ROWS - 1; r >= 0; r--) { const i = r * COLS + c; b[i] = board[i]; }
        break;
      }
      const top = Math.max(...values.values());
      const best = order.filter(c => values.get(c) === top);
      chosen = { values, best, depth };
      order = best.concat(order.filter(c => !best.includes(c)));  // search the best first next time
      if (top >= WIN - maxDepth || top <= -WIN + maxDepth) break;    // the outcome is settled
    }
    return chosen;
  }

  function choose(board, me, level, opts) {
    const o = opts || {};
    const rand = o.rand || Math.random;
    const moves = R.legal(board);
    if (!moves.length) return -1;
    if (moves.length === 1) return moves[0];

    const wins = winsFor(board, me);
    if (wins.length) return pick(wins, rand);
    const threats = winsFor(board, R.other(me));

    if (level === 'easy') {
      if (threats.length && rand() < 0.5) return pick(threats, rand);
      const weights = moves.map(c => 4 - Math.abs(3 - c));
      let roll = rand() * weights.reduce((a, w) => a + w, 0);
      for (let k = 0; k < moves.length; k++) { roll -= weights[k]; if (roll < 0) return moves[k]; }
      return moves[moves.length - 1];
    }

    if (threats.length) return threats.includes(3) ? 3 : threats[0];
    const safe = moves.filter(c => !givesAway(board, c, me));
    const pool = safe.length ? safe : moves;

    if (level === 'medium') {
      const found = search(board, me, 4, o.budget || 60000, rand);
      const best = found ? found.best.filter(c => pool.includes(c)) : [];
      return pick(best.length ? best : pool, rand);
    }

    const found = search(board, me, 12, o.budget || 250000, rand);
    const best = found ? found.best.filter(c => pool.includes(c)) : [];
    if (best.length) return ORDER.find(c => best.includes(c));
    return ORDER.find(c => pool.includes(c));
  }

  const api = { choose, score };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonConnectFour = root.PergamonConnectFour || {}; root.PergamonConnectFour.ai = api; }
})(typeof window !== 'undefined' ? window : globalThis);
