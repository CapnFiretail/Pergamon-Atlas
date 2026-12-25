// Battleship page (games/battleship/): fleet placement, the battle against
// Atlas AI and the two boards, on the dual-board workspace
// (styles/dual-workspace.css). Rules, phases and Atlas AI: rules.js. The
// boards' look: styles/games/battleship.css.
//
//   setup     the right column is the harbour: the five ships, a direction
//             (Across or Down), Random fleet, Clear and Start battle (enabled
//             only for a full, valid fleet). Choose a ship (in the harbour or
//             on the board), then the square for its bow; a mouse shows where
//             it would go first, in gold, or red where it can't (off the board
//             or over another ship, which the status names). Choosing a placed
//             ship picks it up to move it; choosing it again turns it where it
//             lies. R turns the chosen ship, Escape puts it down. Touch, mouse
//             and keyboard all place the same way; there is no dragging.
//   battle    the right column becomes Enemy waters. Fire by choosing a
//             square. A hit earns another shot, for Atlas too; a miss passes
//             the turn. Atlas's moves are paced (PACE) so each shot can be
//             seen; every pending step carries the rules' version and stands
//             down if the game has moved on (a new game, a later step).
//   narrow    one board at a time (the workspace's switch): Enemy waters by
//             default. The switch follows the turn, showing your fleet while
//             Atlas fires and Enemy waters on yours; it can be changed at any
//             time. During setup the board and the harbour both show.
//   the end   the enemy fleet is shown; the wins (this visit only) count up;
//             New game starts again. During a battle New game asks once more
//             before abandoning it.
//   keys      on a board, the arrow keys move between squares (Home and End:
//             the row's ends), Enter or Space chooses one. The boards are
//             groups of buttons, each named by its square and what is known of
//             it ("C5, hit").
//
// Needs, loaded before it: data/entries.js, the Page Heading component,
// rules.js. Markup it fills: [data-game="battleship"].
(function () {
  'use strict';
  const R = (window.PergamonBattleship || {}).rules;
  const C = window.PergamonComponents;
  const root = document.querySelector('[data-game="battleship"]');
  if (!R || !root) return;
  const PACE = { resolve: 420, think: 620, hit: 260 };    // ms
  const debug = { pace: 1 };                                // tests shorten the pacing
  const wait = ms => ms * debug.pace;
  const NAME = Object.fromEntries(R.FLEET.map(f => [f.id, f.name]));

  // ── Heading ────────────────────────────────────────────────────────────
  const lib = window.PergamonGameLibrary;
  const record = lib && lib.games && lib.games.battleship;
  const slot = root.querySelector('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title: (record && record.name) || 'Battleship', emblem: 'games' });
    slot.replaceWith(heading.element);
  }

  const $ = sel => root.querySelector(sel);
  const work = $('.dual-workspace');
  const statusEl = $('[data-status]');
  const grids = { fleet: $('[data-grid="fleet"]'), enemy: $('[data-grid="enemy"]') };
  const sides = { fleet: $('[data-board="fleet"]'), enemy: $('[data-board="enemy"]'), harbour: $('[data-board="harbour"]') };
  const dock = $('.bs-dock');
  const startBtn = $('[data-action="start"]');
  const newBtn = $('[data-action="new"]');
  const switchEl = $('.dual-switch');

  let s = R.create();
  let selected = null;                                      // the ship being placed or moved
  let across = true;
  let view = 'enemy';
  let hover = null;                                         // the square under the mouse or focus, for the preview
  let flash = null;                                         // cells to mark invalid briefly
  let confirmUntil = 0;
  const wins = { player: 0, ai: 0 };

  // ── Boards ─────────────────────────────────────────────────────────────
  function build(kind) {
    const el = grids[kind];
    const frag = document.createDocumentFragment();
    const corner = document.createElement('span');
    corner.className = 'bs-coord';
    corner.setAttribute('aria-hidden', 'true');
    frag.appendChild(corner);
    for (let c = 1; c <= R.SIZE; c++) {
      const n = document.createElement('span');
      n.className = 'bs-coord';
      n.setAttribute('aria-hidden', 'true');
      n.textContent = String(c);
      frag.appendChild(n);
    }
    for (let r = 0; r < R.SIZE; r++) {
      const l = document.createElement('span');
      l.className = 'bs-coord';
      l.setAttribute('aria-hidden', 'true');
      l.textContent = 'ABCDEFGHIJ'[r];
      frag.appendChild(l);
      for (let c = 0; c < R.SIZE; c++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bs-cell';
        b.dataset.cell = String(r * R.SIZE + c);
        b.tabIndex = r === 0 && c === 0 ? 0 : -1;
        frag.appendChild(b);
      }
    }
    el.appendChild(frag);
  }
  build('fleet');
  build('enemy');
  const cellsOf = kind => grids[kind].querySelectorAll('.bs-cell');

  // ── Harbour ────────────────────────────────────────────────────────────
  for (const f of R.FLEET) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bs-dock-ship';
    b.dataset.ship = f.id;
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="bs-dock-name">${f.name}</span><span class="bs-pips" aria-hidden="true">${'<i></i>'.repeat(f.size)}</span><span class="bs-dock-state"></span>`;
    li.appendChild(b);
    dock.appendChild(li);
  }

  // ── Drawing ────────────────────────────────────────────────────────────
  // Where each ship lies in setup (placements) or battle (the boards).
  function shipsOn(kind) {
    if (kind === 'fleet') {
      if (s.phase === 'setup') return s.placements.map(p => ({ id: p.id, across: p.across, cells: R.cellsOf(p), sunk: false }));
      return s.player.ships;
    }
    if (!s.enemy) return [];
    return s.enemy.ships.filter(x => x.sunk || s.phase === 'over');
  }
  function preview() {
    if (s.phase !== 'setup' || !selected || hover === null) return null;
    const p = { id: selected, row: Math.floor(hover / R.SIZE), col: hover % R.SIZE, across };
    const cells = R.cellsOf(p) || cellsClipped(p);
    return { cells, ok: !R.problem(s.placements, p) };
  }
  function cellsClipped(p) {
    const f = R.FLEET.find(x => x.id === p.id), out = [];
    for (let k = 0; k < f.size; k++) {
      const r = p.row + (p.across ? 0 : k), c = p.col + (p.across ? k : 0);
      if (r < R.SIZE && c < R.SIZE) out.push(r * R.SIZE + c);
    }
    return out;
  }
  function draw(kind) {
    const ships = shipsOn(kind);
    const at = new Map();
    for (const sh of ships) sh.cells.forEach((c, i) => at.set(c, { sh, part: i === 0 ? 'bow' : i === sh.cells.length - 1 ? 'stern' : 'mid' }));
    const shots = kind === 'fleet' ? (s.player ? s.player.shots : null) : (s.enemy ? s.enemy.shots : null);
    const pv = kind === 'fleet' ? preview() : null;
    const pvSet = pv ? new Set(pv.cells) : null;
    const bad = kind === 'fleet' && flash ? new Set(flash) : null;
    cellsOf(kind).forEach(b => {
      const c = Number(b.dataset.cell);
      const here = at.get(c);
      const shot = shots ? shots[c] : null;
      b.dataset.ship = here ? here.sh.id : '';
      b.dataset.part = here ? here.part : '';
      b.dataset.axis = here ? (here.sh.across ? 'across' : 'down') : '';
      b.dataset.shot = shot || '';
      b.dataset.sunk = here && here.sh.sunk ? 'true' : '';
      b.dataset.revealed = kind === 'enemy' && here && !here.sh.sunk ? 'true' : '';
      b.dataset.chosen = kind === 'fleet' && here && here.sh.id === selected ? 'true' : '';
      b.dataset.preview = pvSet && pvSet.has(c) ? (pv.ok ? 'ok' : 'bad') : bad && bad.has(c) ? 'bad' : '';
      b.setAttribute('aria-label', cellLabel(kind, c, here, shot));
      b.setAttribute('aria-disabled', String(!usable(kind, c)));
    });
  }
  function cellLabel(kind, c, here, shot) {
    const sq = R.label(c);
    if (kind === 'enemy') {
      if (!shot) return here ? `${sq}, ${NAME[here.sh.id]}, not hit` : `${sq}, not fired on`;
      if (shot === 'miss') return `${sq}, miss`;
      return here && here.sh.sunk ? `${sq}, sunk ${NAME[here.sh.id]}` : `${sq}, hit`;
    }
    const ship = here ? NAME[here.sh.id] : 'water';
    if (shot === 'hit') return `${sq}, ${ship}, ${here.sh.sunk ? 'sunk' : 'hit'}`;
    if (shot === 'miss') return `${sq}, water, Atlas missed`;
    return `${sq}, ${ship}`;
  }
  function usable(kind, c) {
    if (kind === 'fleet') return s.phase === 'setup';
    return s.phase === 'player' && !s.enemy.shots[c];
  }

  function rosters() {
    for (const kind of ['fleet', 'enemy']) {
      const ul = $(`[data-roster="${kind}"]`);
      const ships = kind === 'fleet' ? (s.player ? s.player.ships : null) : (s.enemy ? s.enemy.ships : null);
      ul.innerHTML = R.FLEET.map(f => {
        const sh = ships && ships.find(x => x.id === f.id);
        const sunk = !!(sh && sh.sunk);
        return `<li class="bs-roster-ship"${sunk ? ' data-sunk="true"' : ''}><span class="bs-pips" aria-hidden="true">${'<i></i>'.repeat(f.size)}</span><span>${f.name}${sunk ? '<span class="pa-visually-hidden">, sunk</span>' : ''}</span></li>`;
      }).join('');
    }
    const fleetNote = $('[data-tally="fleet"]'), enemyNote = $('[data-tally="enemy"]');
    if (s.phase === 'setup') { fleetNote.textContent = ''; enemyNote.textContent = ''; return; }
    const afloat = b => b.ships.filter(x => !x.sunk).length;
    const shots = b => b.shots.filter(Boolean).length, hits = b => b.shots.filter(x => x === 'hit').length;
    fleetNote.textContent = `${afloat(s.player)} of 5 afloat · Atlas: ${shots(s.player)} shots, ${hits(s.player)} hits`;
    enemyNote.textContent = `${afloat(s.enemy)} of 5 afloat · You: ${shots(s.enemy)} shots, ${hits(s.enemy)} hits`;
  }

  function harbour() {
    const placed = new Set(s.placements.map(p => p.id));
    dock.querySelectorAll('.bs-dock-ship').forEach(b => {
      const id = b.dataset.ship;
      b.setAttribute('aria-pressed', String(id === selected));
      b.dataset.placed = placed.has(id) ? 'true' : '';
      b.querySelector('.bs-dock-state').textContent = id === selected ? (placed.has(id) ? 'Moving' : 'Placing') : placed.has(id) ? 'Placed' : '';
    });
    $('[data-placed]').textContent = `${placed.size} of 5 placed`;
    const ready = R.fleetReady(s.placements);
    startBtn.disabled = !ready;
    $('[data-note="start"]').textContent = ready ? 'Your fleet is ready.' : 'Place all five ships to start.';
    root.querySelector(`input[name="bs-direction"][value="${across ? 'across' : 'down'}"]`).checked = true;
  }

  function layout() {
    const setup = s.phase === 'setup';
    work.dataset.phase = s.phase;
    sides.harbour.hidden = !setup;
    sides.enemy.hidden = setup;
    switchEl.hidden = setup;
    newBtn.hidden = setup;
    sides.fleet.classList.toggle('is-shown', setup || view === 'fleet');
    sides.enemy.classList.toggle('is-shown', !setup && view === 'enemy');
    sides.harbour.classList.toggle('is-shown', setup);
    root.querySelector(`input[name="bs-view"][value="${view}"]`).checked = true;
    const over = s.phase === 'over';
    newBtn.classList.toggle('is-primary', over || Date.now() < confirmUntil);
    newBtn.textContent = Date.now() < confirmUntil ? 'Abandon this battle?' : 'New game';
    $('[data-wins="player"]').textContent = String(wins.player);
    $('[data-wins="ai"]').textContent = String(wins.ai);
  }

  function render() {
    draw('fleet');
    draw('enemy');
    rosters();
    harbour();
    layout();
  }
  const say = text => { statusEl.textContent = text; };

  // ── Setup ──────────────────────────────────────────────────────────────
  function setupStatus() {
    const n = s.placements.length;
    if (R.fleetReady(s.placements)) say('Your fleet is ready. Start the battle when you are.');
    else if (selected) say(`Placing your ${NAME[selected]} (${R.FLEET.find(f => f.id === selected).size} squares, ${across ? 'across' : 'down'}). Choose the square for its bow.`);
    else say(`Place your fleet: ${n} of 5 ships placed.`);
  }
  function choose(id) {
    if (s.phase !== 'setup') return;
    selected = selected === id ? null : id;
    if (selected) {
      const p = s.placements.find(x => x.id === selected);
      if (p) across = p.across;
    }
    setupStatus();
    render();
  }
  const nextUnplaced = () => { const placed = new Set(s.placements.map(p => p.id)); const f = R.FLEET.find(x => !placed.has(x.id)); return f ? f.id : null; };
  function placeAt(cell) {
    if (s.phase !== 'setup') return;
    const ship = shipAt(cell);
    if (ship && ship !== selected) { selected = null; choose(ship); return; }   // another ship: pick it up
    if (!selected) {
      selected = nextUnplaced();
      if (!selected) return;
    }
    const current = s.placements.find(x => x.id === selected);
    let p;
    if (current && ship === selected) p = Object.assign({}, current, { across: !current.across });   // turn where it lies
    else p = { id: selected, row: Math.floor(cell / R.SIZE), col: cell % R.SIZE, across };
    const result = R.place(s, p);
    if (!result.ok) {
      const what = NAME[selected];
      say(result.reason === 'off' ? `The ${what} doesn’t fit there: it would run off the board.` : `The ${what} can’t go there: it would overlap your ${NAME[result.with]}.`);
      flash = R.cellsOf(p) || cellsClipped(p);
      render();
      setTimeout(() => { flash = null; draw('fleet'); }, 700);
      return;
    }
    across = p.across;
    if (!(current && ship === selected)) selected = nextUnplaced();   // turned in place: keep it chosen
    setupStatus();
    render();
  }
  function shipAt(cell) {
    const p = s.placements.find(q => (R.cellsOf(q) || []).includes(cell));
    return p ? p.id : null;
  }
  function turn() {
    if (s.phase !== 'setup') return;
    across = !across;
    const current = selected && s.placements.find(x => x.id === selected);
    if (current) {
      const result = R.place(s, Object.assign({}, current, { across }));
      if (!result.ok) {
        across = !across;
        say(result.reason === 'off' ? `The ${NAME[selected]} can’t turn there: it would run off the board.` : `The ${NAME[selected]} can’t turn there: it would overlap your ${NAME[result.with]}.`);
        render();
        return;
      }
    }
    setupStatus();
    render();
  }

  // ── Battle ─────────────────────────────────────────────────────────────
  // A later step, if the game is still where it was.
  function later(ms, fn) {
    const game = s, version = s.version;
    setTimeout(() => { if (s === game && s.version === version) fn(); }, wait(ms));
  }
  function startBattle() {
    if (!R.start(s)) return;
    selected = null; hover = null;
    view = 'enemy';
    say('Battle stations. Your shot: choose a square in Enemy waters.');
    render();
    focusCell('enemy', firstOpen('enemy'));
  }
  function firstOpen(kind) {
    const b = kind === 'enemy' ? s.enemy : s.player;
    const roving = grids[kind].querySelector('.bs-cell[tabindex="0"]');
    const current = roving ? Number(roving.dataset.cell) : 0;
    return b && b.shots[current] ? b.shots.findIndex(x => !x) : current;
  }
  function fireAt(cell) {
    const out = R.fire(s, cell);
    if (!out) return;
    const sq = R.label(cell);
    if (out.result === 'miss') say(`Miss at ${sq}.`);
    else if (out.result === 'hit') say(`Hit at ${sq}! Fire again.`);
    else say(`You sank Atlas’s ${out.name}!`);
    render();
    later(out.result === 'miss' ? PACE.resolve : PACE.hit, settle);
  }
  function settle() {
    R.resolve(s);
    if (s.phase === 'over') return end();
    if (s.phase === 'ai') {
      if (s.last.by === 'player') say(`${statusEl.textContent} Atlas is aiming…`);
      else say(`${statusEl.textContent} Atlas fires again…`);
      view = 'fleet';
      render();
      later(PACE.think, atlasShot);
    } else {
      if (s.last.by === 'ai') { say(`${statusEl.textContent} Your shot.`); view = 'enemy'; }
      else if (s.last.result === 'sunk') say(`${statusEl.textContent} Fire again.`);
      render();
      if (s.last.by === 'ai' && root.contains(document.activeElement)) focusCell('enemy', firstOpen('enemy'));
    }
  }
  function atlasShot() {
    const out = R.aiFire(s, R.aiPick(s));
    if (!out) return;
    const sq = R.label(out.cell);
    if (out.result === 'miss') say(`Atlas missed at ${sq}.`);
    else if (out.result === 'hit') say(`Atlas hit your ${NAME[s.player.ships[s.player.at[out.cell]].id]} at ${sq}.`);
    else say(`Atlas sank your ${out.name}!`);
    render();
    later(out.result === 'miss' ? PACE.resolve : PACE.hit, settle);
  }
  function end() {
    wins[s.winner]++;
    const shots = b => b.shots.filter(Boolean).length;
    if (s.winner === 'player') { say(`Victory! You sank Atlas’s fleet in ${shots(s.enemy)} shots.`); view = 'enemy'; }
    else { say(`Defeat: Atlas sank your fleet in ${shots(s.player)} shots. Its fleet is shown in Enemy waters.`); view = 'enemy'; }
    render();
    newBtn.focus({ preventScroll: true });
  }
  function newGame() {
    if (s.phase !== 'over' && s.phase !== 'setup' && Date.now() >= confirmUntil) {
      confirmUntil = Date.now() + 4000;
      layout();
      setTimeout(layout, 4100);
      return;
    }
    confirmUntil = 0;
    const keep = s.placements;
    s = R.create();
    // Keep the last fleet's layout as a starting point.
    for (const p of keep) R.place(s, p);
    selected = null; hover = null; view = 'enemy';
    setupStatus();
    render();
    focusCell('fleet', 0);
  }

  // ── Input ──────────────────────────────────────────────────────────────
  function focusCell(kind, cell) {
    const all = cellsOf(kind);
    all.forEach(b => { b.tabIndex = -1; });
    const b = all[Math.max(0, cell)];
    if (!b) return;
    b.tabIndex = 0;
    b.focus({ preventScroll: true });
  }
  for (const kind of ['fleet', 'enemy']) {
    const el = grids[kind];
    el.addEventListener('click', e => {
      const b = e.target.closest('.bs-cell');
      if (!b) return;
      const cell = Number(b.dataset.cell);
      cellsOf(kind).forEach(x => { x.tabIndex = x === b ? 0 : -1; });
      if (kind === 'fleet') placeAt(cell); else fireAt(cell);
    });
    el.addEventListener('keydown', e => {
      const b = e.target.closest('.bs-cell');
      if (!b) return;
      const cell = Number(b.dataset.cell), r = Math.floor(cell / R.SIZE), c = cell % R.SIZE;
      const to = { ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1], ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], Home: [r, 0], End: [r, R.SIZE - 1] }[e.key];
      if (!to) return;
      e.preventDefault();
      const [nr, nc] = to;
      if (nr < 0 || nc < 0 || nr >= R.SIZE || nc >= R.SIZE) return;
      focusCell(kind, nr * R.SIZE + nc);
    });
    if (kind === 'fleet') {
      el.addEventListener('pointerover', e => {
        const b = e.target.closest('.bs-cell');
        if (!b || e.pointerType !== 'mouse') return;
        hover = Number(b.dataset.cell);
        draw('fleet');
      });
      el.addEventListener('pointerleave', () => { if (hover !== null) { hover = null; draw('fleet'); } });
      el.addEventListener('focusin', e => {
        const b = e.target.closest('.bs-cell');
        if (!b || !b.matches(':focus-visible')) return;
        hover = Number(b.dataset.cell);
        draw('fleet');
      });
      el.addEventListener('focusout', () => { hover = null; draw('fleet'); });
    }
  }
  dock.addEventListener('click', e => { const b = e.target.closest('.bs-dock-ship'); if (b) choose(b.dataset.ship); });
  root.querySelectorAll('input[name="bs-direction"]').forEach(i => i.addEventListener('change', () => { if ((i.value === 'across') !== across) turn(); }));
  root.querySelectorAll('input[name="bs-view"]').forEach(i => i.addEventListener('change', () => { view = i.value; layout(); }));
  $('[data-action="random"]').addEventListener('click', () => { R.randomize(s); selected = null; setupStatus(); render(); });
  $('[data-action="clear"]').addEventListener('click', () => { R.clear(s); selected = null; setupStatus(); render(); });
  startBtn.addEventListener('click', startBattle);
  newBtn.addEventListener('click', newGame);
  root.addEventListener('keydown', e => {
    if (s.phase !== 'setup' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); turn(); }
    else if (e.key === 'Escape' && selected) { selected = null; setupStatus(); render(); }
  });

  setupStatus();
  render();

  // For the browser tests: the state (read-only) and the pacing.
  window.PergamonBattleship.debug = Object.assign(debug, { state: () => s, selected: () => selected, view: () => view });
})();
