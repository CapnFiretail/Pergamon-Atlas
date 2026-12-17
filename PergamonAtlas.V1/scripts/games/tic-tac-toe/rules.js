// Tic-Tac-Toe rules and Atlas AI, the computer opponent (local minimax; no
// external service). No DOM: the page (game.js) and the tests
// (tests/games/tic-tac-toe.test.mjs) use the same code. Recovered from the
// archived v1 (commit f4d64bc); its random and Devil modes are left out.
//
//   board        an array of 9: 'X', 'O' or '' (empty), row by row
//   LINES        the eight winning lines, as index triples
//   winner(b)    { mark, line } for a completed line, else null
//   isFull(b)    no empty cell left
//   outcome(b)   { winner: mark, line } | { draw: true } | null (still playing)
//   empty(b)     the empty cells' indices
//   other(mark)  the opposing mark
//   bestMove(b, mark, rand?)       a perfect move for `mark` (minimax: wins
//                                  sooner and loses later; ties between
//                                  equally good moves broken by `rand`), so it
//                                  never loses. null on a finished board.
//   rand         () => [0, 1), Math.random by default; tests pass their own
// Works in the browser (window.PergamonTicTacToe.rules) and in Node.
(function (root) {
  'use strict';

  const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];

  const other = mark => (mark === 'X' ? 'O' : 'X');
  const empty = board => board.reduce((list, v, i) => (v ? list : list.concat(i)), []);
  const isFull = board => board.every(Boolean);

  function winner(board) {
    for (const line of LINES) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line };
    }
    return null;
  }

  function outcome(board) {
    const w = winner(board);
    if (w) return { winner: w.mark, line: w.line };
    return isFull(board) ? { draw: true } : null;
  }

  const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor((rand || Math.random)() * list.length))];

  // The value of `board` for `me` with `turn` to move: +(10 - depth) for a
  // win, -(10 - depth) for a loss, 0 for a draw. Nine cells keep it small.
  function score(board, me, turn, depth) {
    const w = winner(board);
    if (w) return w.mark === me ? 10 - depth : depth - 10;
    if (isFull(board)) return 0;
    let best = turn === me ? -Infinity : Infinity;
    for (const i of empty(board)) {
      board[i] = turn;
      const s = score(board, me, other(turn), depth + 1);
      board[i] = '';
      best = turn === me ? Math.max(best, s) : Math.min(best, s);
    }
    return best;
  }

  function bestMove(board, mark, rand) {
    if (winner(board) || isFull(board)) return null;
    const work = board.slice();
    let top = -Infinity, choices = [];
    for (const i of empty(work)) {
      work[i] = mark;
      const s = score(work, mark, other(mark), 1);
      work[i] = '';
      if (s > top) { top = s; choices = [i]; } else if (s === top) choices.push(i);
    }
    return pick(choices, rand);
  }

  const api = { LINES, winner, isFull, outcome, empty, other, bestMove };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonTicTacToe = root.PergamonTicTacToe || {}; root.PergamonTicTacToe.rules = api; }
})(typeof window !== 'undefined' ? window : globalThis);
