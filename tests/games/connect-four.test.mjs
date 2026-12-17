// Connect Four rules and Atlas AI (PergamonAtlas.V1/scripts/games/connect-four/):
// placement and gravity, every winning direction, draws, turns and starters,
// scores, restarts and resets, stale moves, and Atlas AI's legality, tactics,
// strength by level and time per move. Deterministic: every random choice
// comes from a seeded generator.
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const R = require('../../PergamonAtlas.V1/scripts/games/connect-four/rules.js');
const A = require('../../PergamonAtlas.V1/scripts/games/connect-four/ai.js');

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// A board from six rows of seven, top row first: G, S or '.'.
const B = rows => rows.join('').replace(/\s/g, '').split('').map(c => (c === '.' ? '' : c));
const idx = (row, col) => row * 7 + col;
// Play a sequence of columns from a new match.
const winsNow = (b, p) => R.legal(b).filter(c => { const d = R.drop(b, c, p); return !!R.lineAt(d.board, d.index); });
const playAll = (cols, opts) => cols.reduce((m, c) => { const n = R.play(m, c); assert.ok(n, `column ${c} accepted`); return n; }, R.newMatch(opts));

test('discs fall to the lowest free slot; full and unknown columns are refused', () => {
  let b = R.create();
  assert.equal(R.landing(b, 3), 5);
  const d = R.drop(b, 3, 'G');
  assert.deepEqual([d.row, d.index, d.board[idx(5, 3)]], [5, idx(5, 3), 'G']);
  assert.equal(b[idx(5, 3)], '', 'the board given is not changed');
  b = d.board;
  for (let k = 0; k < 5; k++) b = R.drop(b, 3, k % 2 ? 'G' : 'S').board;
  assert.equal(R.landing(b, 3), -1);
  assert.equal(R.drop(b, 3, 'G'), null, 'a full column');
  assert.deepEqual(R.legal(b), [0, 1, 2, 4, 5, 6]);
  for (const bad of [-1, 7, 2.5, '3', null, undefined]) assert.equal(R.drop(R.create(), bad, 'G'), null, `column ${bad}`);
  assert.equal(R.drop(R.create(), 0, 'X'), null, 'not a colour');
});

test('four in a row wins in every direction, for either colour', () => {
  const lines = {
    horizontal: [idx(5, 1), idx(5, 2), idx(5, 3), idx(5, 4)],
    vertical: [idx(2, 6), idx(3, 6), idx(4, 6), idx(5, 6)],
    'diagonal down-right': [idx(2, 0), idx(3, 1), idx(4, 2), idx(5, 3)],
    'diagonal down-left': [idx(2, 6), idx(3, 5), idx(4, 4), idx(5, 3)]
  };
  for (const [name, cells] of Object.entries(lines)) for (const p of ['G', 'S']) {
    const b = R.create();
    cells.forEach(i => { b[i] = p; });
    for (const i of cells) assert.deepEqual(R.lineAt(b, i), cells.slice().sort((x, y) => x - y), `${name}, ${p}, through ${i}`);
    assert.equal(R.winner(b).player, p, name);
    b[cells[0]] = R.other(p);
    assert.equal(R.lineAt(b, cells[1]), null, `${name}: three is not a win`);
  }
  // Five in a row and two lines at once: every cell of each is part of the win.
  const b = B(['.......', '.......', '.......', '.......', '...G...', 'GGGGG..']);
  b[idx(3, 3)] = 'G'; b[idx(2, 3)] = 'G';
  assert.deepEqual(R.lineAt(b, idx(5, 3)), [idx(2, 3), idx(3, 3), idx(4, 3), idx(5, 0), idx(5, 1), idx(5, 2), idx(5, 3), idx(5, 4)].sort((x, y) => x - y));
});

test('a full board without four in a row is a draw', () => {
  // Columns filled in a pattern that never lines up four.
  const order = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6];
  const m = playAll(order);
  assert.deepEqual(m.result, { draw: true });
  assert.ok(R.isFull(m.board));
  assert.equal(R.winner(m.board), null);
  assert.deepEqual(m.scores, { G: 0, S: 0, draw: 1 });
});

test('turns alternate; a finished round takes no more moves', () => {
  let m = R.newMatch();
  assert.deepEqual([m.mode, m.human, m.level, m.round, m.turn], ['local', 'G', 'medium', 1, 'G'], 'Two Players by default; gold starts');
  m = R.play(m, 3); assert.equal(m.turn, 'S');
  m = R.play(m, 3); assert.equal(m.turn, 'G');
  m = playAll([0, 6, 0, 6, 0, 6, 0]);
  assert.deepEqual(m.result.cells, [idx(2, 0), idx(3, 0), idx(4, 0), idx(5, 0)]);
  assert.equal(m.result.winner, 'G');
  assert.deepEqual(m.scores, { G: 1, S: 0, draw: 0 });
  assert.equal(R.play(m, 1), null, 'no moves after the round ends');
  const full = playAll([2, 2, 2, 2, 2, 2]);
  assert.equal(R.play(full, 2), null, 'a full column is refused');
  assert.equal(R.play(full, 9), null, 'not a column');
});

test('Two Players: starters alternate after finished rounds; restarting an unfinished one keeps its starter', () => {
  let m = playAll([0, 6, 0, 6, 0, 6, 0]);             // gold wins round 1
  m = R.nextRound(m);
  assert.deepEqual([m.round, m.turn, m.roundStarter, m.moves], [2, 'S', 'S', 0], 'silver starts round 2');
  assert.deepEqual(m.scores, { G: 1, S: 0, draw: 0 }, 'scores carry over');
  m = R.play(m, 3);
  m = R.nextRound(m);                                  // restart an unfinished round
  assert.deepEqual([m.round, m.turn, m.board.every(v => !v)], [2, 'S', true], 'same round, same starter, empty board');
  for (const c of [1, 6, 1, 6, 1, 6, 1]) m = R.play(m, c);  // silver wins round 2
  assert.equal(m.result.winner, 'S');
  m = R.nextRound(m);
  assert.deepEqual([m.round, m.turn], [3, 'G'], 'gold starts round 3');
  assert.deepEqual(m.scores, { G: 1, S: 1, draw: 0 });
});

test('Atlas AI: gold always starts, so as silver Atlas AI opens; resets start a new match', () => {
  let m = R.newMatch({ mode: 'ai', human: 'S', level: 'hard' });
  assert.deepEqual([m.turn, R.aiTurn(m)], ['G', true], 'Atlas AI (gold) moves first');
  m = R.newMatch({ mode: 'ai', human: 'G' });
  assert.equal(R.aiTurn(m), false, 'you (gold) move first');
  for (const c of [0, 6, 0, 6, 0, 6, 0]) m = R.play(m, c);
  m = R.nextRound(m);
  assert.deepEqual([m.round, m.turn], [2, 'G'], 'gold starts every round against Atlas AI');
  const fresh = R.newMatch({ mode: 'ai', human: 'G' });
  assert.deepEqual([fresh.round, fresh.scores], [1, { G: 0, S: 0, draw: 0 }], 'a new match: round 1, no scores');
  assert.equal(R.newMatch({ mode: 'nonsense', human: 'X', level: 'impossible' }).mode, 'local', 'unknown settings fall back');
});

test('a stale move is refused: it must carry the current token', () => {
  let m = R.newMatch({ mode: 'ai', human: 'S' });
  const token = m.token;                               // Atlas AI starts thinking here
  const restarted = R.nextRound(m);
  assert.notEqual(restarted.token, token);
  assert.equal(R.play(restarted, 3, token), null, 'after a restart');
  assert.equal(R.play(R.newMatch({ mode: 'ai', human: 'S' }), 3, token + 100), null, 'from another match');
  const moved = R.play(m, 3, token);
  assert.ok(moved, 'the current token is accepted');
  assert.equal(R.play(moved, 4, token), null, 'once a move has been made, the old token is spent');
});

test('Atlas AI always plays a legal column, at every level, until the board is full', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const rand = seeded(level.length * 31);
    for (let game = 0; game < 4; game++) {
      let m = R.newMatch();
      while (!m.result) {
        const c = A.choose(m.board, m.turn, level, { rand, budget: 20000 });
        assert.ok(R.legal(m.board).includes(c), `${level}: ${c} is legal`);
        m = R.play(m, c);
      }
    }
  }
  assert.equal(A.choose(playAll([0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6]).board, 'G', 'hard'), -1, 'a full board has no move');
  // One free column: that one.
  const nearly = playAll([0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6]);
  assert.equal(A.choose(nearly.board, nearly.turn, 'easy'), 6);
});

test('Atlas AI takes a win and blocks one; medium and hard never play under your winning slot', () => {
  const win = B(['.......', '.......', '.......', '.......', '.......', 'SSS.GGG']);
  for (const level of ['easy', 'medium', 'hard']) {
    assert.equal(A.choose(win, 'G', level, { rand: seeded(5) }), 3, `${level} wins`);
  }
  const threat = B(['.......', '.......', '.......', '.......', 'G......', 'GSSS.G.']);
  for (const level of ['medium', 'hard']) assert.equal(A.choose(threat, 'G', level, { rand: seeded(9) }), 4, `${level} blocks`);
  // Easy blocks only about half the time: with these seeds, sometimes not.
  const easyRand = seeded(42);
  const easy = new Set(Array.from({ length: 30 }, () => A.choose(threat, 'G', 'easy', { rand: easyRand })));
  assert.ok(easy.has(4) && easy.size > 1, `easy sometimes blocks and sometimes doesn't (${[...easy]})`);
  // Silver has three in a row (row 3, columns 3-5) whose gap at column 2 sits
  // above an empty slot: gold playing column 2 would let silver complete it.
  const under = B(['.......', '.......', '.......', '...SSS.', '...GSS.', 'GGGSGG.']);
  assert.deepEqual([R.landing(under, 2), winsNow(under, 'S'), winsNow(under, 'G')], [4, [], []], 'no one can win at once yet');
  assert.deepEqual(winsNow(R.drop(under, 2, 'G').board, 'S'), [2], 'column 2 hands silver the win');
  for (const level of ['medium', 'hard']) {
    for (let k = 1; k <= 5; k++) {
      const c = A.choose(under, 'G', level, { rand: seeded(k) });
      assert.deepEqual(winsNow(R.drop(under, c, 'G').board, 'S'), [], `${level} (seed ${k}) plays ${c}, which hands silver no win`);
    }
  }
});

test('Hard sees a forced win two moves ahead', () => {
  // Gold to move can make two threats at once on the bottom row.
  const b = B(['.......', '.......', '.......', '.......', '.......', '..GG...']);
  const c = A.choose(b, 'G', 'hard');
  assert.ok(c === 1 || c === 4, `opens a double threat (played ${c})`);
});

test('levels are ordered: hard beats medium, medium beats easy (seeded matches)', () => {
  function match(a, b, games, seed) {
    const rand = seeded(seed);
    const score = { a: 0, b: 0, draw: 0 };
    for (let g = 0; g < games; g++) {
      const aIs = g % 2 ? 'G' : 'S';
      let m = R.newMatch();
      while (!m.result) m = R.play(m, A.choose(m.board, m.turn, m.turn === aIs ? a : b, { rand }));
      if (m.result.draw) score.draw++; else score[m.result.winner === aIs ? 'a' : 'b']++;
    }
    return score;
  }
  const mVsE = match('medium', 'easy', 10, 3);
  assert.ok(mVsE.a >= 8, `medium against easy: ${JSON.stringify(mVsE)}`);
  const hVsM = match('hard', 'medium', 8, 7);
  assert.ok(hVsM.a >= 6 && hVsM.b <= 1, `hard against medium, as either colour: ${JSON.stringify(hVsM)}`);
});

test('Hard answers within its budget: well under a second a move', () => {
  const rand = seeded(17);
  let m = R.newMatch(), worst = 0;
  while (!m.result) {
    const t = performance.now();
    const c = A.choose(m.board, m.turn, m.turn === 'G' ? 'hard' : 'medium', { rand });
    if (m.turn === 'G') worst = Math.max(worst, performance.now() - t);
    m = R.play(m, c);
  }
  assert.ok(worst < 800, `slowest hard move ${Math.round(worst)}ms`);
});
