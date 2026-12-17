// Tic-Tac-Toe rules (PergamonAtlas.V1/scripts/games/tic-tac-toe/rules.js): win
// and draw detection, and that Atlas AI never loses, as X or O and whoever
// starts, against every possible sequence of replies.
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rules = require('../../PergamonAtlas.V1/scripts/games/tic-tac-toe/rules.js');
const B = s => s.replace(/\s/g, '').split('').map(c => (c === '.' ? '' : c));

test('every line wins, for either mark', () => {
  assert.equal(rules.LINES.length, 8);
  for (const line of rules.LINES) for (const mark of ['X', 'O']) {
    const b = Array(9).fill('');
    line.forEach(i => { b[i] = mark; });
    assert.deepEqual(rules.winner(b), { mark, line });
    assert.deepEqual(rules.outcome(b), { winner: mark, line });
  }
});

test('a full board without a line is a draw; an open one is still playing', () => {
  const draw = B('XOX XOO OXX');
  assert.equal(rules.winner(draw), null);
  assert.deepEqual(rules.outcome(draw), { draw: true });
  assert.equal(rules.outcome(B('X.. .O. ...')), null);
  assert.deepEqual(rules.outcome(B('XXX OO. ...')), { winner: 'X', line: [0, 1, 2] }, 'a win is not a draw');
  assert.deepEqual(rules.outcome(B('XOX XOO XXO')).winner, 'X', 'a win on the last move is a win');
});

test('Atlas AI takes a win, and blocks one, as either mark', () => {
  assert.equal(rules.bestMove(B('OO. XX. X..'), 'O'), 2, 'wins rather than blocks');
  assert.equal(rules.bestMove(B('XX. .O. ...'), 'O'), 2, 'blocks');
  assert.equal(rules.bestMove(B('XX. OO. X..'), 'O'), 5, 'O wins');
  assert.equal(rules.bestMove(B('OO. .X. X..'), 'X'), 2, 'X takes the win that also blocks');
  assert.equal(rules.bestMove(B('XOX XOO OXX'), 'O'), null);
});

// Every game the opponent can be dragged into: the other side tries every move.
function neverLoses(computer, starts, rand) {
  let games = 0;
  (function play(board, turn) {
    const done = rules.outcome(board);
    if (done) { games++; assert.notEqual(done.winner, rules.other(computer), board.join(',') || 'empty'); return; }
    if (turn === computer) {
      const i = rules.bestMove(board, computer, rand);
      board[i] = computer; play(board, rules.other(turn)); board[i] = '';
    } else {
      for (const i of rules.empty(board)) { board[i] = turn; play(board, rules.other(turn)); board[i] = ''; }
    }
  })(Array(9).fill(''), starts);
  return games;
}

test('Atlas AI never loses, as X or O, moving first or second', () => {
  for (const rand of [() => 0, () => 0.5, () => 0.9999]) for (const ai of ['X', 'O']) for (const starts of ['X', 'O']) {
    assert.ok(neverLoses(ai, starts, rand) > 0, `${ai}, ${starts} starts`);
  }
});
