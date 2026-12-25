// Battleship rules and Atlas AI (games/battleship/). No DOM, no timers: the
// page drives the phases and paces them. tests/games/battleship.test.mjs plays
// it directly.
//
// Two 10 × 10 boards; a cell is its index, row × 10 + column (A1 is 0, J10 is
// 99; rows are letters, columns numbers).
//   fleet     Carrier 5, Battleship 4, Cruiser 3, Submarine 3, Destroyer 2.
//             Ships lie across or down, inside the board; they may touch but
//             not overlap.
//   phases    'setup' (placing the player's fleet) → start() → 'player'.
//             'player': fire() → 'player-resolve' → resolve() → 'player' again
//             after a hit (a hit earns another shot), 'ai' after a miss, or
//             'over'. 'ai': aiPick() then aiFire() → 'ai-resolve' → resolve() →
//             'ai' again after a hit, 'player' after a miss, or 'over'. Every
//             action checks its phase, so a repeated shot, a shot out of turn,
//             a late Atlas move or anything after the end does nothing.
//             s.version changes with every transition: the page's timers
//             carry it and stand down if it has moved on.
//   sinking   a ship is sunk when all its cells are hit; sinking is announced,
//             so its name and cells become known to the shooter.
//   the end   when one fleet is sunk; the enemy fleet is then shown.
//   Atlas AI  sees only what a player sees: its own shots (hit or miss) and
//             the ships it has sunk. It counts, for every cell, how many ways
//             the ships still afloat could lie across it without crossing a
//             miss or a sunk ship. Hunting, the busiest cell is the likeliest
//             to hold a ship; once it has hit a ship not yet sunk (targeting),
//             only lies through those hits count, weighted by how many hits
//             they explain, so it follows the line of a ship it has found.
//             Ties are broken by its random source.
(function (root) {
  'use strict';

  const SIZE = 10, CELLS = SIZE * SIZE;
  const FLEET = [
    { id: 'carrier', name: 'Carrier', size: 5 },
    { id: 'battleship', name: 'Battleship', size: 4 },
    { id: 'cruiser', name: 'Cruiser', size: 3 },
    { id: 'submarine', name: 'Submarine', size: 3 },
    { id: 'destroyer', name: 'Destroyer', size: 2 }
  ];
  const BY_ID = Object.fromEntries(FLEET.map(f => [f.id, f]));
  const ROWS = 'ABCDEFGHIJ';
  const label = cell => ROWS[Math.floor(cell / SIZE)] + (cell % SIZE + 1);

  // The cells a ship covers, or null when it runs off the board.
  function cellsOf(p) {
    const f = BY_ID[p.id];
    if (!f || !Number.isInteger(p.row) || !Number.isInteger(p.col) || p.row < 0 || p.col < 0) return null;
    const out = [];
    for (let k = 0; k < f.size; k++) {
      const r = p.row + (p.across ? 0 : k), c = p.col + (p.across ? k : 0);
      if (r >= SIZE || c >= SIZE) return null;
      out.push(r * SIZE + c);
    }
    return out;
  }

  // Why a ship can't go where it is asked, given the others: null when it can.
  // { reason: 'off' } or { reason: 'overlap', with: id }.
  function problem(placements, p) {
    const cells = cellsOf(p);
    if (!cells) return { reason: 'off' };
    for (const q of placements) {
      if (q.id === p.id) continue;
      const other = cellsOf(q);
      if (other && other.some(c => cells.includes(c))) return { reason: 'overlap', with: q.id };
    }
    return null;
  }
  // A whole fleet: every ship once, each where it can go.
  function fleetReady(placements) {
    if (!Array.isArray(placements) || placements.length !== FLEET.length) return false;
    const ids = new Set(placements.map(p => p.id));
    if (ids.size !== FLEET.length || FLEET.some(f => !ids.has(f.id))) return false;
    return placements.every(p => !problem(placements, p));
  }
  function randomFleet(rand) {
    for (;;) {
      const out = [];
      let failed = false;
      for (const f of FLEET) {
        let placed = false;
        for (let tries = 0; tries < 400 && !placed; tries++) {
          const p = { id: f.id, across: rand() < 0.5, row: Math.floor(rand() * SIZE), col: Math.floor(rand() * SIZE) };
          if (!problem(out, p)) { out.push(p); placed = true; }
        }
        if (!placed) { failed = true; break; }
      }
      if (!failed) return out;
    }
  }

  function board(placements) {
    const at = new Array(CELLS).fill(-1);
    const ships = FLEET.map((f, i) => {
      const p = placements.find(q => q.id === f.id);
      const cells = cellsOf(p);
      cells.forEach(c => { at[c] = i; });
      return { id: f.id, name: f.name, size: f.size, across: !!p.across, cells, hits: 0, sunk: false };
    });
    return { ships, at, shots: new Array(CELLS).fill(null) };
  }

  function create(o) {
    const opts = o || {};
    return {
      rand: opts.rand || Math.random,
      phase: 'setup',
      version: 0,
      placements: [],
      player: null,                                        // the player's board (Atlas shoots at it)
      enemy: null,                                         // Atlas's board (the player shoots at it)
      enemyPlacements: opts.enemy || null,
      last: null,                                          // the last shot's outcome
      winner: null
    };
  }

  // ── Setup ──────────────────────────────────────────────────────────────
  function place(s, p) {
    if (s.phase !== 'setup') return { ok: false, reason: 'phase' };
    const q = { id: p.id, row: p.row, col: p.col, across: !!p.across };
    const why = problem(s.placements, q);
    if (why) return Object.assign({ ok: false }, why);
    s.placements = s.placements.filter(x => x.id !== q.id).concat(q);
    s.version++;
    return { ok: true };
  }
  function remove(s, id) {
    if (s.phase !== 'setup') return false;
    const before = s.placements.length;
    s.placements = s.placements.filter(x => x.id !== id);
    if (s.placements.length !== before) s.version++;
    return s.placements.length !== before;
  }
  function randomize(s) {
    if (s.phase !== 'setup') return false;
    s.placements = randomFleet(s.rand);
    s.version++;
    return true;
  }
  function clear(s) {
    if (s.phase !== 'setup') return false;
    s.placements = [];
    s.version++;
    return true;
  }
  function start(s) {
    if (s.phase !== 'setup' || !fleetReady(s.placements)) return false;
    s.player = board(s.placements);
    const enemy = s.enemyPlacements && fleetReady(s.enemyPlacements) ? s.enemyPlacements : randomFleet(s.rand);
    s.enemy = board(enemy);
    s.phase = 'player';
    s.version++;
    return true;
  }

  // ── Battle ─────────────────────────────────────────────────────────────
  function shoot(b, cell) {
    const i = b.at[cell];
    if (i < 0) { b.shots[cell] = 'miss'; return { cell, result: 'miss' }; }
    b.shots[cell] = 'hit';
    const ship = b.ships[i];
    ship.hits++;
    if (ship.hits === ship.size) { ship.sunk = true; return { cell, result: 'sunk', ship: ship.id, name: ship.name, cells: ship.cells.slice() }; }
    return { cell, result: 'hit' };
  }
  const allSunk = b => b.ships.every(x => x.sunk);
  const valid = cell => Number.isInteger(cell) && cell >= 0 && cell < CELLS;

  function fire(s, cell) {
    if (s.phase !== 'player' || !valid(cell) || s.enemy.shots[cell]) return null;
    const out = shoot(s.enemy, cell);
    out.by = 'player';
    s.last = out;
    s.phase = 'player-resolve';
    s.version++;
    return out;
  }
  function aiFire(s, cell) {
    if (s.phase !== 'ai' || !valid(cell) || s.player.shots[cell]) return null;
    const out = shoot(s.player, cell);
    out.by = 'ai';
    s.last = out;
    s.phase = 'ai-resolve';
    s.version++;
    return out;
  }
  function resolve(s) {
    if (s.phase !== 'player-resolve' && s.phase !== 'ai-resolve') return false;
    const mine = s.phase === 'player-resolve';
    if (allSunk(mine ? s.enemy : s.player)) { s.phase = 'over'; s.winner = mine ? 'player' : 'ai'; }
    else if (s.last.result === 'miss') s.phase = mine ? 'ai' : 'player';
    else s.phase = mine ? 'player' : 'ai';
    s.version++;
    return true;
  }

  // What a shooter knows of a board: per cell, null (not fired), 'miss',
  // 'hit' (a ship not yet sunk) or 'sunk'; and the ships still afloat.
  function knowledge(b) {
    const cells = b.shots.map((shot, c) => shot === 'hit' && b.ships[b.at[c]].sunk ? 'sunk' : shot);
    return { cells, afloat: b.ships.filter(x => !x.sunk).map(x => x.size) };
  }

  // Atlas AI: the busiest cell, from public knowledge only.
  function choose(k, rand) {
    const open = k.cells.map((v, c) => v === null ? c : -1).filter(c => c >= 0);
    if (!open.length) return -1;
    const hits = k.cells.map((v, c) => v === 'hit' ? c : -1).filter(c => c >= 0);
    const score = new Array(CELLS).fill(0);
    for (const size of k.afloat) for (let across = 0; across < 2; across++) {
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (across ? c + size > SIZE : r + size > SIZE) continue;
        let blocked = false, covers = 0;
        const cells = [];
        for (let i = 0; i < size; i++) {
          const cell = (r + (across ? 0 : i)) * SIZE + c + (across ? i : 0);
          const v = k.cells[cell];
          if (v === 'miss' || v === 'sunk') { blocked = true; break; }
          if (v === 'hit') covers++;
          cells.push(cell);
        }
        if (blocked) continue;
        if (hits.length && !covers) continue;              // targeting: only lies through a hit
        const w = hits.length ? Math.pow(8, covers) : 1;
        for (const cell of cells) if (k.cells[cell] === null) score[cell] += w;
      }
    }
    let best = -1;
    for (const c of open) if (score[c] > best) best = score[c];
    if (best <= 0) return open[Math.floor(rand() * open.length)];
    const top = open.filter(c => score[c] === best);
    return top[Math.floor(rand() * top.length)];
  }
  function aiPick(s) {
    if (s.phase !== 'ai') return -1;
    return choose(knowledge(s.player), s.rand);
  }

  const api = { SIZE, CELLS, FLEET, label, cellsOf, problem, fleetReady, randomFleet, create, place, remove, randomize, clear, start, fire, aiFire, aiPick, resolve, knowledge, choose };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.PergamonBattleship = root.PergamonBattleship || {}).rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
