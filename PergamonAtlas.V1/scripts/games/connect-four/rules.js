// Connect Four rules and the match around them. No DOM and no timing: the page
// (game.js), Atlas AI (ai.js) and the tests (tests/games/connect-four.test.mjs)
// use the same code.
//
//   board        an array of 42: 'G' (gold), 'S' (silver) or '' (empty), row by
//                row from the top: index = row * 7 + col, row 5 is the bottom
//   COLS, ROWS   7 and 6
//   other(p)     the opposing colour
//   landing(b, col)        the row a disc dropped in `col` comes to rest in, or
//                          -1 if the column is full (or not a column)
//   legal(b)               the columns that still take a disc, left to right
//   drop(b, col, p)        { board (a new array), row, index }, or null if the
//                          move is illegal; `b` is not changed
//   lineAt(b, index)       every cell of every line of four or more through
//                          `index` that is all one colour (sorted), or null
//   winner(b)              { player, cells } for any completed line, or null
//   isFull(b)              no empty cell left
//
// A match: Two Players ('local', the default) or against Atlas AI ('ai'), with
// the human's colour and Atlas AI's level. Session scores, round numbers and
// who starts live here; the page draws them.
//
//   newMatch({ mode, human, level })   round 1, scores at zero. Gold starts.
//   play(m, col, token?)   the match after the side to move drops in `col`, or
//                          null if refused: the round is over, the column is full
//                          or not a column, or `token` is given and is not the
//                          match's current token (a stale move, e.g. Atlas AI's
//                          answer to a position that has since been restarted).
//                          The finishing move scores the round.
//   nextRound(m)           Restart round: an unfinished round is replayed with
//                          the same starter and number; after a finished one the
//                          next round begins (number + 1). In Two Players the
//                          starter alternates after every finished round; against
//                          Atlas AI gold always starts.
//   aiTurn(m)              true when it is Atlas AI's move
//   m.token                changes with every move and every new round
//   m.result               null while playing, { winner, cells } or { draw: true }
//
// Works in the browser (window.PergamonConnectFour.rules) and in Node.
(function (root) {
  'use strict';

  const COLS = 7, ROWS = 6, SIZE = COLS * ROWS;
  const GOLD = 'G', SILVER = 'S';
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

  const other = p => (p === GOLD ? SILVER : GOLD);
  const create = () => Array(SIZE).fill('');
  const isFull = b => b.every(Boolean);
  const isCol = col => Number.isInteger(col) && col >= 0 && col < COLS;

  function landing(b, col) {
    if (!isCol(col)) return -1;
    for (let r = ROWS - 1; r >= 0; r--) if (!b[r * COLS + col]) return r;
    return -1;
  }
  const legal = b => [0, 1, 2, 3, 4, 5, 6].filter(c => !b[c]);

  function drop(b, col, p) {
    const row = landing(b, col);
    if (row < 0 || (p !== GOLD && p !== SILVER)) return null;
    const board = b.slice();
    const index = row * COLS + col;
    board[index] = p;
    return { board, row, index };
  }

  function lineAt(b, index) {
    const p = b[index];
    if (!p) return null;
    const r0 = Math.floor(index / COLS), c0 = index % COLS;
    const cells = new Set();
    for (const [dr, dc] of DIRS) {
      const run = [index];
      for (const s of [1, -1]) {
        for (let k = 1; ; k++) {
          const r = r0 + dr * k * s, c = c0 + dc * k * s;
          if (r < 0 || r >= ROWS || c < 0 || c >= COLS || b[r * COLS + c] !== p) break;
          run.push(r * COLS + c);
        }
      }
      if (run.length >= 4) run.forEach(i => cells.add(i));
    }
    return cells.size ? [...cells].sort((x, y) => x - y) : null;
  }

  function winner(b) {
    for (let i = 0; i < SIZE; i++) {
      const cells = lineAt(b, i);
      if (cells) return { player: b[i], cells };
    }
    return null;
  }

  // ── The match ───────────────────────────────────────────────────────────
  function round(m, number, starter) {
    return Object.assign({}, m, {
      board: create(), turn: starter, roundStarter: starter, round: number,
      result: null, last: -1, moves: 0, token: (m.token || 0) + 1
    });
  }

  function newMatch(opts) {
    const o = opts || {};
    const m = {
      mode: o.mode === 'ai' ? 'ai' : 'local',
      human: o.human === SILVER ? SILVER : GOLD,
      level: ['easy', 'medium', 'hard'].includes(o.level) ? o.level : 'medium',
      scores: { G: 0, S: 0, draw: 0 },
      token: 0
    };
    return round(m, 1, GOLD);
  }

  function play(m, col, token) {
    if (!m || m.result) return null;
    if (token !== undefined && token !== m.token) return null;
    const d = drop(m.board, col, m.turn);
    if (!d) return null;
    const next = Object.assign({}, m, { board: d.board, last: d.index, moves: m.moves + 1, token: m.token + 1 });
    const cells = lineAt(d.board, d.index);
    if (cells) next.result = { winner: m.turn, cells };
    else if (isFull(d.board)) next.result = { draw: true };
    else next.turn = other(m.turn);
    if (next.result) {
      next.scores = Object.assign({}, m.scores);
      next.scores[next.result.draw ? 'draw' : next.result.winner]++;
    }
    return next;
  }

  function nextRound(m) {
    if (!m.result) return round(m, m.round, m.roundStarter);
    return round(m, m.round + 1, m.mode === 'ai' ? GOLD : other(m.roundStarter));
  }

  const aiTurn = m => m.mode === 'ai' && !m.result && m.turn === other(m.human);

  const api = { COLS, ROWS, SIZE, GOLD, SILVER, other, create, landing, legal, drop, lineAt, winner, isFull, newMatch, play, nextRound, aiTurn };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonConnectFour = root.PergamonConnectFour || {}; root.PergamonConnectFour.rules = api; }
})(typeof window !== 'undefined' ? window : globalThis);
