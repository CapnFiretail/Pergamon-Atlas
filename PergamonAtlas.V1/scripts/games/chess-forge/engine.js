// Atlas AI for Chess Forge: the page's own local engine, no external
// service. It keeps the legacy engine's evaluation (material and the same
// piece-square tables) and improves its search: negamax with alpha-beta,
// iterative deepening within a time budget, captures searched first (most
// valuable victim, least valuable attacker) and to quiet positions
// (quiescence), checkmates scored by distance, and a repeated position scored
// as a draw. Runs in a Web Worker (engine-worker.js) so the page never
// freezes; tests/games/chess-forge.test.mjs runs it directly.
//
//   choose(position, { level, rand, now }) → a legal move, or null
//   levels    easy     depth 1, then a random move among those within
//                      EASY_MARGIN of the best (it makes human mistakes)
//                      medium   depth 3 (+ captures), up to 0.8 s
//                      hard     deepening to depth 5 (+ captures), up to 2 s
(function (root) {
  'use strict';
  const R = (typeof module === 'object' && module.exports) ? require('./rules.js') : root.PergamonChess.rules;

  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  // The legacy tables, from White's side, a8 first.
  const PST = {
    p: [[0,0,0,0,0,0,0,0],[50,50,50,50,50,50,50,50],[10,10,20,30,30,20,10,10],[5,5,10,25,25,10,5,5],[0,0,0,20,20,0,0,0],[5,-5,-10,0,0,-10,-5,5],[5,10,10,-20,-20,10,10,5],[0,0,0,0,0,0,0,0]],
    n: [[-50,-40,-30,-30,-30,-30,-40,-50],[-40,-20,0,0,0,0,-20,-40],[-30,0,10,15,15,10,0,-30],[-30,5,15,20,20,15,5,-30],[-30,0,15,20,20,15,0,-30],[-30,5,10,15,15,10,5,-30],[-40,-20,0,5,5,0,-20,-40],[-50,-40,-30,-30,-30,-30,-40,-50]],
    b: [[-20,-10,-10,-10,-10,-10,-10,-20],[-10,0,0,0,0,0,0,-10],[-10,0,5,10,10,5,0,-10],[-10,5,5,10,10,5,5,-10],[-10,0,10,10,10,10,0,-10],[-10,10,10,10,10,10,10,-10],[-10,5,0,0,0,0,5,-10],[-20,-10,-10,-10,-10,-10,-10,-20]],
    r: [[0,0,0,0,0,0,0,0],[5,10,10,10,10,10,10,5],[-5,0,0,0,0,0,0,-5],[-5,0,0,0,0,0,0,-5],[-5,0,0,0,0,0,0,-5],[-5,0,0,0,0,0,0,-5],[-5,0,0,0,0,0,0,-5],[0,0,0,5,5,0,0,0]],
    q: [[-20,-10,-10,-5,-5,-10,-10,-20],[-10,0,0,0,0,0,0,-10],[-10,0,5,5,5,5,0,-10],[-5,0,5,5,5,5,0,-5],[0,0,5,5,5,5,0,-5],[-10,5,5,5,5,5,0,-10],[-10,0,5,0,0,0,0,-10],[-20,-10,-10,-5,-5,-10,-10,-20]],
    k: [[-30,-40,-40,-50,-50,-40,-40,-30],[-30,-40,-40,-50,-50,-40,-40,-30],[-30,-40,-40,-50,-50,-40,-40,-30],[-30,-40,-40,-50,-50,-40,-40,-30],[-20,-30,-30,-40,-40,-30,-30,-20],[-10,-20,-20,-20,-20,-20,-20,-10],[20,20,0,0,0,0,20,20],[20,30,10,0,0,10,30,20]]
  };
  const MATE = 100000;
  const LEVELS = {
    easy:   { depth: 1, ms: 300,  quiesce: false, margin: 90 },
    medium: { depth: 3, ms: 800,  quiesce: true,  margin: 0 },
    hard:   { depth: 5, ms: 2000, quiesce: true,  margin: 0 }
  };

  // From the side to move's point of view.
  function evaluate(s) {
    let score = 0;
    const b = s.board;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const t = p.toLowerCase(), white = p !== t, row = i >> 3, col = i & 7;
      const v = VAL[t] + PST[t][white ? row : 7 - row][col];
      score += white ? v : -v;
    }
    return s.turn === 'w' ? score : -score;
  }
  const cheapKey = s => s.board.join(',') + s.turn + s.castling + s.ep;
  const order = moves => moves.sort((a, b) => score(b) - score(a));
  const score = m => (m.captured ? 10 * VAL[m.captured.toLowerCase()] - VAL[m.piece.toLowerCase()] + 1000 : 0) + (m.promo ? 800 : 0);

  function search(s, opts) {
    const L = LEVELS[opts.level] || LEVELS.medium;
    const now = opts.now || (() => Date.now());
    const deadline = now() + L.ms;
    const seen = new Set(opts.history || []);
    let nodes = 0, stopped = false;

    function quiesce(alpha, beta, ply) {
      nodes++;
      const stand = evaluate(s);
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      const moves = order(R.legalMoves(s).filter(m => m.captured || m.promo));
      for (const m of moves) {
        const u = R.make(s, m);
        const v = -quiesce(-beta, -alpha, ply + 1);
        R.unmake(s, m, u);
        if (v >= beta) return beta;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    function negamax(depth, alpha, beta, ply, path) {
      if ((++nodes & 1023) === 0 && now() > deadline) stopped = true;
      if (stopped) return 0;
      const k = cheapKey(s);
      if (ply > 0 && (path.has(k) || seen.has(k))) return 0;    // a repetition: a draw
      const moves = R.legalMoves(s);
      if (!moves.length) return R.inCheck(s) ? -(MATE - ply) : 0;
      if (s.halfmove >= 100) return 0;
      if (depth <= 0) return L.quiesce ? quiesce(alpha, beta, ply) : evaluate(s);
      order(moves);
      path.add(k);
      let best = -Infinity;
      for (const m of moves) {
        const u = R.make(s, m);
        const v = -negamax(depth - 1, -beta, -alpha, ply + 1, path);
        R.unmake(s, m, u);
        if (stopped) break;
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      path.delete(k);
      return best;
    }

    const rand = opts.rand || Math.random;
    const root = R.legalMoves(s);
    if (!root.length) return null;
    // Shuffled, then ordered (a stable sort): equally good moves vary from game to game.
    for (let i = root.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [root[i], root[j]] = [root[j], root[i]]; }
    order(root);
    let scored = root.map(m => ({ m, v: 0 }));
    for (let depth = 1; depth <= L.depth; depth++) {
      const results = [];
      let alpha = -Infinity;
      for (const { m } of scored) {
        const u = R.make(s, m);
        const v = -negamax(depth - 1, -Infinity, L.margin ? Infinity : -alpha, 1, new Set());
        R.unmake(s, m, u);
        if (stopped) break;
        results.push({ m, v });
        if (v > alpha) alpha = v;
      }
      if (stopped && results.length < scored.length) {
        // Out of time mid-depth: keep the last full depth's order, unless a
        // move searched this time beat the previous best outright.
        const done = results.slice().sort((a, b) => b.v - a.v);
        if (done.length && done[0].v > results[0].v) scored = [done[0]].concat(scored.filter(x => x.m !== done[0].m));
        break;
      }
      scored = results.sort((a, b) => b.v - a.v);
      if (scored[0].v >= MATE - 100) break;                  // a mate found: no need to look deeper
      if (now() > deadline) break;
    }
    // With a margin (Easy) every root move was searched with a full window, so
    // its value is exact: pick among the near-best. Otherwise later moves only
    // proved they are no better: the best is the first to reach the top value.
    let pick = scored[0];
    if (L.margin) {
      const pool = scored.filter(x => x.v >= scored[0].v - L.margin && x.v > -MATE + 100);
      if (pool.length) pick = pool[Math.floor(rand() * pool.length)];
    }
    return { move: pick.m, value: pick.v, nodes };
  }

  function choose(s, opts) {
    const work = R.clone(s);
    const history = [];
    // The game's earlier positions, for repetition, in the engine's own key.
    if (opts && opts.fens) for (const f of opts.fens) history.push(cheapKey(R.fromFEN(f)));
    const out = search(work, Object.assign({}, opts, { history }));
    return out ? out.move : null;
  }

  const api = { LEVELS, evaluate, choose, search };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PergamonChess = root.PergamonChess || {}).engine = api;
})(typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : globalThis);
