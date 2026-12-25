// Battleship (PergamonAtlas.V1/scripts/games/battleship/rules.js): placement
// (bounds, overlap, touching allowed, moving and rotating a ship, random
// fleets), starting only with a full valid fleet, the phases (a hit earns
// another shot for both sides, a miss passes the turn), sinking, the end and
// nothing after it, duplicate and out-of-turn shots refused, and Atlas AI
// (uses only public knowledge, follows a hit along the ship, beats random
// shooting by a wide margin, always finishes). Deterministic.
//
//   node --test "tests/games/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../PergamonAtlas.V1/scripts/games/battleship/rules.js');

function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const cell = l => (l.charCodeAt(0) - 65) * 10 + Number(l.slice(1)) - 1;
// A fixed fleet: every ship across, in rows A, C, E, G, I from column 1.
const ROWS_FLEET = R.FLEET.map((f, i) => ({ id: f.id, row: i * 2, col: 0, across: true }));
function battle(seed, enemy) {
  const s = R.create({ rand: seeded(seed), enemy: enemy || ROWS_FLEET });
  for (const p of ROWS_FLEET) R.place(s, p);
  assert.ok(R.start(s));
  return s;
}

test('labels and cells', () => {
  assert.equal(R.label(0), 'A1');
  assert.equal(R.label(99), 'J10');
  assert.equal(cell('C5'), 24);
  assert.deepEqual(R.cellsOf({ id: 'destroyer', row: 0, col: 8, across: true }), [8, 9]);
  assert.equal(R.cellsOf({ id: 'destroyer', row: 0, col: 9, across: true }), null, 'off the right edge');
  assert.equal(R.cellsOf({ id: 'carrier', row: 6, col: 0, across: false }), null, 'off the bottom');
  assert.deepEqual(R.cellsOf({ id: 'cruiser', row: 7, col: 3, across: false }), [73, 83, 93]);
});

test('placing: inside the board, no overlap, touching allowed, moving and turning', () => {
  const s = R.create({ rand: seeded(1) });
  assert.ok(R.place(s, { id: 'carrier', row: 0, col: 0, across: true }).ok);
  assert.deepEqual(R.place(s, { id: 'battleship', row: 0, col: 3, across: false }), { ok: false, reason: 'overlap', with: 'carrier' });
  assert.deepEqual(R.place(s, { id: 'battleship', row: 0, col: 7, across: true }), { ok: false, reason: 'off' });
  assert.ok(R.place(s, { id: 'battleship', row: 1, col: 0, across: true }).ok, 'touching is allowed');
  assert.ok(R.place(s, { id: 'destroyer', row: 0, col: 5, across: true }).ok, 'end to end is allowed');
  // Moving a ship: it doesn't collide with itself.
  assert.ok(R.place(s, { id: 'carrier', row: 2, col: 0, across: true }).ok);
  assert.equal(s.placements.filter(p => p.id === 'carrier').length, 1);
  assert.ok(R.place(s, { id: 'carrier', row: 2, col: 0, across: false }).ok, 'turned where it lies');
  assert.equal(R.place(s, { id: 'carrier', row: 6, col: 0, across: false }).reason, 'off');
  assert.ok(R.remove(s, 'destroyer'));
  assert.equal(R.remove(s, 'destroyer'), false);
  assert.equal(R.fleetReady(s.placements), false);
  assert.equal(R.start(s), false, 'not without a full fleet');
  assert.equal(s.phase, 'setup');
});

test('random fleets are always valid and varied', () => {
  const rand = seeded(9);
  const seen = new Set();
  for (let k = 0; k < 500; k++) {
    const f = R.randomFleet(rand);
    assert.ok(R.fleetReady(f));
    seen.add(JSON.stringify(f));
  }
  assert.ok(seen.size > 490);
  const s = R.create({ rand: seeded(2) });
  R.randomize(s);
  assert.ok(R.fleetReady(s.placements));
  R.clear(s);
  assert.equal(s.placements.length, 0);
  assert.equal(R.fleetReady([...ROWS_FLEET.slice(0, 4), ROWS_FLEET[0]]), false, 'a ship twice is not a fleet');
});

test('start: the battle begins with the player; setup is closed', () => {
  const s = battle(3);
  assert.equal(s.phase, 'player');
  assert.ok(R.fleetReady(s.enemyPlacements));
  assert.equal(R.place(s, { id: 'carrier', row: 9, col: 0, across: true }).ok, false);
  assert.equal(R.randomize(s), false);
  assert.equal(R.start(s), false);
  // Without a given enemy fleet, Atlas gets a random one.
  const t = R.create({ rand: seeded(4) });
  R.randomize(t);
  R.start(t);
  assert.equal(t.enemy.ships.length, 5);
});

test('a hit earns another shot; a miss passes the turn; both sides alike', () => {
  const s = battle(5);
  const v0 = s.version;
  assert.equal(R.fire(s, cell('A1')).result, 'hit');
  assert.equal(s.phase, 'player-resolve');
  assert.ok(s.version > v0);
  assert.equal(R.fire(s, cell('A2')), null, 'no second shot before it resolves');
  R.resolve(s);
  assert.equal(s.phase, 'player', 'hit: the player shoots again');
  assert.equal(R.fire(s, cell('A1')), null, 'the same cell twice is refused');
  assert.equal(R.fire(s, -1), null);
  assert.equal(R.fire(s, 100), null);
  assert.equal(R.fire(s, cell('B1')).result, 'miss');
  R.resolve(s);
  assert.equal(s.phase, 'ai', 'miss: Atlas’s turn');
  assert.equal(R.fire(s, cell('B2')), null, 'not the player’s turn');
  assert.equal(R.aiFire(s, cell('A1')).result, 'hit');
  R.resolve(s);
  assert.equal(s.phase, 'ai', 'Atlas hit: it shoots again');
  assert.equal(R.aiFire(s, cell('A1')), null, 'Atlas can’t repeat a shot');
  assert.equal(R.aiFire(s, cell('B5')).result, 'miss');
  R.resolve(s);
  assert.equal(s.phase, 'player');
  assert.equal(R.aiFire(s, cell('B6')), null, 'a late Atlas move does nothing');
  assert.equal(R.resolve(s), false, 'nothing to resolve');
});

test('sinking names the ship; the last ship ends the game; nothing after', () => {
  const s = battle(6);
  const shotAt = l => { const r = R.fire(s, cell(l)); R.resolve(s); return r; };
  shotAt('I1');
  const sunk = shotAt('I2');
  assert.equal(sunk.result, 'sunk');
  assert.equal(sunk.name, 'Destroyer');
  assert.deepEqual(sunk.cells, [80, 81]);
  [['A', 5], ['C', 4], ['E', 3], ['G', 3]].forEach(([row, n]) => { for (let c = 1; c <= n; c++) shotAt(row + c); });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'player');
  assert.equal(R.fire(s, cell('J10')), null);
  assert.equal(R.aiPick(s), -1);
  assert.equal(R.aiFire(s, 0), null);
  // Atlas wins the other way.
  const t = battle(7);
  R.fire(t, cell('J10')); R.resolve(t);
  // The player keeps missing (row J and the empty rows are water); Atlas shoots between.
  const water = [];
  for (let c = 0; c < 100; c++) if (Math.floor(c / 10) % 2 === 1 || c % 10 >= 5) water.push(c);
  for (let guard = 0; t.phase !== 'over' && guard < 400; guard++) {
    if (t.phase === 'ai') R.aiFire(t, R.aiPick(t));
    else R.fire(t, water.find(c => !t.enemy.shots[c]));
    R.resolve(t);
  }
  assert.equal(t.winner, 'ai');
});

test('Atlas AI uses only public knowledge', () => {
  // Two different player fleets with the same shot history so far: same choice.
  const a = battle(8), b = R.create({ rand: seeded(8), enemy: ROWS_FLEET });
  const other = R.FLEET.map((f, i) => ({ id: f.id, row: 9 - i * 2, col: 10 - f.size, across: true }));
  for (const p of other) R.place(b, p);
  R.start(b);
  for (const s of [a, b]) { R.fire(s, cell('J10')); R.resolve(s); }
  assert.equal(R.aiPick(a), R.aiPick(b), 'the first shot doesn’t depend on where the ships are');
  // knowledge() shows hits, misses and sunk ships, never unhit ships.
  const k = R.knowledge(a.player);
  assert.ok(k.cells.every(v => v === null));
  assert.deepEqual(k.afloat, [5, 4, 3, 3, 2]);
});

test('Atlas AI follows a hit along the ship and sinks it quickly', () => {
  // A lone cruiser across D4–D6, already hit at D5.
  const k = { cells: new Array(100).fill(null), afloat: [3] };
  k.cells[cell('D5')] = 'hit';
  const next = R.choose(k, seeded(1));
  assert.ok([cell('C5'), cell('E5'), cell('D4'), cell('D6')].includes(next), `next to the hit (${R.label(next)})`);
  // With two hits in a line, it extends the line.
  k.cells[cell('D6')] = 'hit';
  const along = R.choose(k, seeded(1));
  assert.ok([cell('D4'), cell('D7')].includes(along), `along the line (${R.label(along)})`);
  // A miss at one end sends it to the other.
  k.cells[cell('D7')] = 'miss';
  assert.equal(R.choose(k, seeded(1)), cell('D4'));
  // Hunting avoids cells no ship could fill: a cell boxed in by misses.
  const h = { cells: new Array(100).fill(null), afloat: [2] };
  for (const l of ['A2', 'B1']) h.cells[cell(l)] = 'miss';
  for (let i = 0; i < 20; i++) assert.notEqual(R.choose(h, seeded(i + 1)), cell('A1'));
});

test('Atlas AI against many random fleets: always finishes, far better than chance', () => {
  let total = 0, most = 0;
  const games = 120;
  for (let g = 0; g < games; g++) {
    const rand = seeded(1000 + g);
    const s = R.create({ rand });
    R.randomize(s);
    R.start(s);
    s.phase = 'ai';                                   // let Atlas shoot alone
    let shots = 0;
    while (s.phase !== 'over' && shots < 100) {
      const c = R.aiPick(s);
      assert.ok(c >= 0 && !s.player.shots[c], 'a fresh cell every time');
      R.aiFire(s, c);
      R.resolve(s);
      if (s.phase === 'player') s.phase = 'ai';
      shots++;
    }
    assert.equal(s.phase, 'over');
    total += shots;
    most = Math.max(most, shots);
  }
  const mean = total / games;
  // Random shooting needs about 96 shots on average; hunt-and-target about 65;
  // density search well under 60.
  assert.ok(mean < 60, `mean ${mean.toFixed(1)} shots`);
  assert.ok(most < 90, `worst ${most}`);
});
