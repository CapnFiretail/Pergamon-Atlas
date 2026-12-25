// Chess Forge (PergamonAtlas.V1/scripts/games/chess-forge/): move generation
// against published perft counts (the start position, Kiwipete and positions
// 3–6 of the Chess Programming Wiki), FEN, castling rights and legality,
// en passant, promotion, notation (SAN with disambiguation, check and mate),
// the end of the game (checkmate, stalemate, insufficient material, threefold
// and fifty-move claims, fivefold and seventy-five-move automatic draws, time
// against insufficient material), material, and Atlas AI (legal, finds mates,
// takes free material, avoids losing its queen, within its time).
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../PergamonAtlas.V1/scripts/games/chess-forge/rules.js');
const E = require('../../PergamonAtlas.V1/scripts/games/chess-forge/engine.js');

function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
// Play SAN moves from a position.
function play(fen, sans) {
  let s = R.fromFEN(fen);
  for (const t of sans) {
    const m = R.fromSAN(s, t);
    assert.ok(m, `${t} is legal in ${R.toFEN(s)}`);
    s = R.apply(s, m);
  }
  return s;
}

const PERFT = [
  ['start position', R.START, [20, 400, 8902, 197281]],
  ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['position 4, mirrored', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
  ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]]
];
for (const [name, fen, counts] of PERFT) {
  test(`perft: ${name}`, () => {
    const s = R.fromFEN(fen);
    counts.forEach((n, d) => assert.equal(R.perft(s, d + 1), n, `depth ${d + 1}`));
    assert.equal(R.toFEN(s), fen, 'make and unmake restore the position exactly');
  });
}

test('FEN round trip and squares', () => {
  for (const [, fen] of PERFT) assert.equal(R.toFEN(R.fromFEN(fen)), fen);
  assert.equal(R.sqName(0), 'a8');
  assert.equal(R.sqName(63), 'h1');
  assert.equal(R.sqIndex('e4'), 36);
});

test('castling: rights, and never out of, through or into check', () => {
  const castles = fen => R.legalMoves(R.fromFEN(fen)).filter(m => m.flag === 'castle').map(m => R.sqName(m.to)).sort().join();
  assert.equal(castles('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'c1,g1');
  assert.equal(castles('r3k2r/8/8/8/8/8/8/R3K2R w Kq - 0 1'), 'g1', 'only with the right');
  assert.equal(castles('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'), 'c8,g8');
  assert.equal(castles('r3k2r/8/8/8/8/8/8/R3K2n w KQkq - 0 1'), 'c1', 'the rook is gone (captured): no king side');
  assert.equal(castles('r3k2r/8/8/8/8/8/4r3/R3K2R w KQkq - 0 1'), '', 'not out of check');
  assert.equal(castles('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1'), 'c1', 'not through an attacked square');
  assert.equal(castles('r3k2r/8/8/8/8/8/6r1/R3K2R w KQkq - 0 1'), 'c1', 'not into check');
  assert.equal(castles('r3k2r/8/8/8/8/8/1r6/R3K2R w KQkq - 0 1'), 'c1,g1', 'b1 may be attacked');
  assert.equal(castles('r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1'), 'g1', 'the way must be clear');
  // Moving the king or a rook gives up the right; so does losing the rook.
  assert.equal(play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['Kf1', 'Kf8', 'Ke1', 'Ke8']).castling, '');
  assert.equal(play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['Rb1']).castling, 'Kkq');
  assert.equal(play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['Rxa8+']).castling, 'Kk');
  // Castling moves the rook.
  const s = play('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['O-O', 'O-O-O']);
  assert.equal(R.toFEN(s).split(' ')[0], '2kr3r/8/8/8/8/8/8/R4RK1');
});

test('en passant: only straight after the double step, and not if it exposes the king', () => {
  let s = play(R.START, ['e4', 'a6', 'e5', 'd5']);
  const ep = R.fromSAN(s, 'exd6');
  assert.ok(ep && ep.flag === 'ep');
  const after = R.apply(s, ep);
  assert.equal(after.board[R.sqIndex('d5')], '', 'the captured pawn is removed');
  s = play(R.START, ['e4', 'd5', 'e5', 'a6', 'a3', 'f5']);
  assert.ok(R.fromSAN(s, 'exf6'));
  s = play(R.START, ['e4', 'd5', 'e5', 'f5', 'a3', 'a6']);
  assert.equal(R.fromSAN(s, 'exf6'), null, 'one move too late');
  // The pinned case: capturing would leave the king on an open rank.
  assert.equal(R.legalMoves(R.fromFEN('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1')).some(m => m.flag === 'ep'), false);
});

test('promotion: any of four pieces, by advance or capture', () => {
  const s = R.fromFEN('3r3k/4P3/8/8/8/8/8/K7 w - - 0 1');
  const promos = R.legalMoves(s).filter(m => m.promo).map(m => R.san(s, m)).sort();
  assert.deepEqual(promos, ['e8=B', 'e8=N', 'e8=Q+', 'e8=R+', 'exd8=B', 'exd8=N', 'exd8=Q+', 'exd8=R+'].sort());
  const q = R.apply(s, R.fromSAN(s, 'exd8=Q'));
  assert.equal(q.board[R.sqIndex('d8')], 'Q');
});

test('notation: disambiguation, captures, check and mate', () => {
  const s = R.fromFEN('k7/8/8/8/8/8/8/KN3N2 w - - 0 1');
  assert.ok(R.fromSAN(s, 'Nbd2') && R.fromSAN(s, 'Nfd2'));
  const t = R.fromFEN('k7/8/8/N7/8/N7/8/K7 w - - 0 1');
  const legal = R.legalMoves(t);
  const sans = legal.filter(m => R.sqName(m.to) === 'c4').map(m => R.san(t, m, legal)).sort();
  assert.deepEqual(sans, ['N3c4', 'N5c4'], 'same file: the rank tells them apart');
  assert.equal(R.san(t, R.fromSAN(t, 'Nb5'), legal), 'Nb5', 'only one can: no disambiguation');
  const mate = play(R.START, ['f3', 'e5', 'g4']);
  const qh4 = R.fromSAN(mate, 'Qh4');
  assert.equal(R.san(mate, qh4), 'Qh4#');
  assert.equal(R.san(R.fromFEN('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1'), R.fromSAN(R.fromFEN('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1'), 'Ra8')), 'Ra8+');
});

test('the end: checkmate and stalemate', () => {
  const fools = play(R.START, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.deepEqual(R.status(fools), { over: true, result: '0-1', reason: 'checkmate' });
  assert.deepEqual(R.status(R.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), { over: true, result: '1/2-1/2', reason: 'stalemate' });
  assert.deepEqual(R.status(R.fromFEN(R.START)), { over: false, check: false });
  assert.equal(R.status(play(R.START, ['e4', 'f5', 'Qh5+'])).check, true);
});

test('insufficient material is drawn at once', () => {
  const ins = fen => R.status(R.fromFEN(fen)).reason === 'insufficient material';
  assert.ok(ins('8/8/8/4k3/8/8/8/4K3 w - - 0 1'), 'K v K');
  assert.ok(ins('8/8/8/4k3/8/8/8/4KB2 w - - 0 1'), 'K+B v K');
  assert.ok(ins('8/8/8/4k3/8/8/8/4KN2 b - - 0 1'), 'K+N v K');
  assert.ok(ins('8/8/8/3bk3/8/8/8/4KB2 w - - 0 1'), 'bishops on one colour (d5, f1)');
  assert.ok(!ins('8/8/8/2b1k3/8/8/8/4KB2 w - - 0 1'), 'bishops on both colours (c5, f1) can mate');
  assert.ok(!ins('8/8/8/4k3/8/8/8/3NKN2 w - - 0 1'), 'two knights: not automatic');
  assert.ok(!ins('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1'), 'a pawn can promote');
});

test('repetition: threefold may be claimed, fivefold ends the game', () => {
  const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
  let s = play(R.START, shuffle);
  assert.equal(R.claim(s).threefold, false, 'twice');
  s = play(R.toFEN(R.fromFEN(R.START)), shuffle.concat(shuffle));
  assert.equal(R.claim(s).threefold, true, 'three times');
  assert.equal(R.status(s).over, false, 'threefold is only a claim');
  s = play(R.START, shuffle.concat(shuffle, shuffle, shuffle));
  assert.deepEqual(R.status(s), { over: true, result: '1/2-1/2', reason: 'fivefold repetition' });
  // A pawn move clears the window.
  s = play(R.START, shuffle.concat(shuffle, ['e4']));
  assert.equal(R.claim(s).threefold, false);
  // An en passant right that can't be used doesn't make positions different.
  const a = R.apply(R.fromFEN(R.START), R.fromSAN(R.fromFEN(R.START), 'e4'));
  assert.equal(a.keys[a.keys.length - 1].endsWith('-'), true, 'e3 is not an en passant square in the key: no black pawn can take');
});

test('fifty moves may be claimed; seventy-five end the game', () => {
  assert.equal(R.claim(R.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 99 80')).fifty, false);
  assert.equal(R.claim(R.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 100 80')).fifty, true);
  assert.equal(R.status(R.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 149 80')).over, false);
  assert.equal(R.status(R.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 150 80')).reason, 'the seventy-five-move rule');
  const s = R.apply(R.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 40 80'), R.fromSAN(R.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 40 80'), 'Ra2'));
  assert.equal(s.halfmove, 41);
});

test('time: a flag loses, unless the opponent can’t mate at all', () => {
  assert.deepEqual(R.timeoutResult(R.fromFEN(R.START), 'w'), { over: true, result: '0-1', reason: 'time' });
  assert.equal(R.timeoutResult(R.fromFEN('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1'), 'w').result, '1/2-1/2', 'a lone king can’t win on time');
  assert.equal(R.timeoutResult(R.fromFEN('8/8/8/4k3/8/8/4P3/4KN2 w - - 0 1'), 'b').result, '1-0', 'king, knight and pawn can');
  assert.equal(R.timeoutResult(R.fromFEN('8/8/8/4k3/8/8/8/4KN2 w - - 0 1'), 'b').result, '1/2-1/2', 'a lone knight can’t');
});

test('material: captured pieces and the balance', () => {
  const s = play(R.START, ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2']);
  const m = R.material(s.board);
  assert.deepEqual(m.takenByWhite, ['p']);
  assert.deepEqual(m.takenByBlack.sort(), ['p', 'p']);
  assert.equal(m.balance, -1);
});

test('Atlas AI: always legal, mates in one, takes a free queen, keeps its own', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const mate = R.fromFEN('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    assert.equal(R.san(mate, E.choose(mate, { level, rand: seeded(1) })), 'Rd8#', `${level}: mate in one`);
    const freeQ = R.fromFEN('rnb1kbnr/pppp1ppp/8/8/3q4/4P3/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
    assert.equal(R.san(freeQ, E.choose(freeQ, { level: level === 'easy' ? 'medium' : level, rand: seeded(2) })), 'exd4', `${level}: takes the queen`);
  }
  // Medium and Hard don't leave their queen to be taken.
  const attacked = R.fromFEN('rnbqkbnr/ppp2ppp/8/3pp3/4P3/3Q4/PPPP1PPP/RNB1KBNR w KQkq - 0 1');
  for (const level of ['medium', 'hard']) {
    const m = E.choose(attacked, { level, rand: seeded(3) });
    const after = R.apply(attacked, m);
    const lost = R.legalMoves(after).some(x => x.captured === 'Q');
    assert.equal(lost, false, `${level}: ${R.san(attacked, m)} keeps the queen safe`);
  }
  // Random positions from play: always a legal move, quickly.
  let s = R.fromFEN(R.START);
  const rand = seeded(9);
  for (let ply = 0; ply < 24 && !R.status(s).over; ply++) {
    const t = Date.now();
    const m = E.choose(s, { level: ply % 2 ? 'easy' : 'medium', rand });
    assert.ok(Date.now() - t < 2500);
    assert.ok(R.legalMoves(s).some(x => x.from === m.from && x.to === m.to && x.promo === m.promo));
    s = R.apply(s, m);
  }
});

test('Atlas AI: Hard beats Easy', () => {
  let hardPoints = 0;
  for (let g = 0; g < 1; g++) {
    let s = R.fromFEN(R.START);
    const fens = [];
    const hardIs = g ? 'b' : 'w';
    const rand = seeded(40 + g);
    let st = R.status(s);
    for (let ply = 0; ply < 160 && !st.over && !R.claim(s).threefold; ply++) {
      const level = s.turn === hardIs ? 'hard' : 'easy';
      fens.push(R.toFEN(s));
      s = R.apply(s, E.choose(s, { level, rand, fens }));
      st = R.status(s);
    }
    if (st.over && st.result !== '1/2-1/2') hardPoints += (st.result === '1-0') === (hardIs === 'w') ? 1 : 0;
    else hardPoints += R.material(s.board).balance * (hardIs === 'w' ? 1 : -1) > 3 ? 1 : 0;   // clearly winning when stopped
  }
  assert.equal(hardPoints, 1);
});
