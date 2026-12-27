// Ricochet's page (games/ricochet/): runs a match on the arcade clock, reads the keys,
// draws the arena and keeps the scores and cards in step. Rules: rules.js; arenas:
// maze.js; Atlas AI: ai.js; drawing: art.js, tanks.js, effects.js; sounds: sound.js. Timing and the
// shell: scripts/games/arcade/. Layout: styles/arcade-workspace.css; the bar's
// buttons, the banner and the arena's colours: styles/games/ricochet.css.
//
//   phases    'ready' (the start card: Atlas AI or Two Players), 'playing', 'paused'.
//             A match has no end: rounds follow each other until another mode is
//             chosen in Settings, which starts a new match at 0–0.
//   keyboard  Player 1: W S drive, A D turn, Q fires, E is special. Player 2: the
//             arrows, M and N. Against Atlas AI both sets drive Player 1. Held keys are let go on
//             release and when the window loses focus; fire and special count once a press.
//             Space or P pauses, Escape pauses (the shell).
//   restart   Restart Round, in the bar and when paused: a new arena for this round, scores
//             kept.
//   powers    power-ups (powers.js, power-art.js): the player chooses which may appear, in
//             the settings' Power Ups view (power-config.js).
//   settings  two views of one panel: everything, and Power Ups. The controls (?), Tank Style
//             and the tanks' colours (the gear) are folded away, as Meridian's settings are.
//             What is Coming Soon is a line of text, not a control.
//             Player 1 (red), Player 2 and Atlas AI (both blue) each have a colour;
//             an opponent's is never Player 1's: taking the other's trades with it. One panel, two places,
//             by the room there is (place): beside the arena when it fits without
//             making the arena smaller, always open, and using it doesn't pause;
//             otherwise under the bar's Settings button, which pauses, and closing
//             it plays on. A click in the panel gives the keys back to the match.
//   access    who plays, the scores and the results are text, and results are
//             announced. Playing needs sight of the arena and a keyboard.
(function () {
  'use strict';
  const A = window.PergamonArcade || {}, X = window.PergamonRicochet || {};
  const root = document.querySelector('[data-game="ricochet"]');
  const M = X.maze, R = X.rules, art = X.art;
  if (!R || !X.ai || !X.effects || !X.powerConfig || !A.clock || !A.shell || !root) return;

  const colors = Object.assign({ one: 'red', two: 'blue', ai: 'blue' }, readColorsKept());
  const COLORS = { get ai() { return [colors.one, colors.ai]; }, get two() { return [colors.one, colors.two]; } };
  const GROW = 0.45;                                         // seconds the walls take to rise
  let m = R.create({ mode: 'ai' });                         // the arena behind the start card
  let phase = 'ready', ids = COLORS.ai, ai = null;
  const held = [{}, {}], press = [{}, {}];                  // press: { fire, special }
  const keysDown = new Set();                                // driving keys held now
  let ticks = 0, drawn = 0, grown = GROW;
  let wanted = null;                                         // a mode chosen during a match, not yet begun
  let playOn = false;                                        // closing the settings goes on with the match
  let design = art.design(stored('pa-ricochet-tank')).id;

  const shell = A.shell.createShell({ root, id: 'ricochet', title: 'Ricochet', phase: () => phase, pause, resume });
  const $ = sel => root.querySelector(sel);
  const canvas = $('.ricochet-canvas'), g = canvas.getContext('2d');
  const banner = $('[data-banner]'), restart = $('[data-action="restart-round"]');
  const playBtn = $('[data-action="play"]'), two = $('[data-action="two"]');
  const choice = $('.ricochet-choice'), again = $('[data-action="restart"]'), choices = [playBtn, two, again];
  const SLIDE = 260;                                         // ms: the highlight's way (ricochet.css) and a moment to see it there
  let sliding = 0;
  const panel = $('.ricochet-settings'), settingsBtn = $('[data-action="settings"]');
  const change = $('[data-change]'), changeBtn = $('[data-action="change-mode"]'), soundBtn = $('[data-action="sound"]');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fx = X.effects.createEffects({ calm: () => reduced.matches });
  const sound = X.sound.createSound('pa-ricochet-sound');
  const config = X.powerConfig.createPowerConfig({
    box: $('[data-powers]'), key: 'pa-ricochet-powers',
    onChange: (n, all) => root.querySelectorAll('[data-powers-on]').forEach(e => { e.textContent = n === all ? 'All on' : n ? `${n} of ${all} on` : 'Off'; })
  });
  const clock = A.clock.createClock({ onTick: tick, onFrame: render, maxSteps: 8 });
  function stored(key) { try { return window.localStorage.getItem(key); } catch (e) { return null; } }
  // The colours kept from last time, if neither opponent has Player 1's.
  function readColorsKept() {
    try {
      const c = JSON.parse(stored('pa-ricochet-colors'));
      return ['one', 'two', 'ai'].every(k => Object.prototype.hasOwnProperty.call(art.TANKS, c[k])) && c.one !== c.two && c.one !== c.ai ? c : null;
    } catch (e) { return null; }
  }
  const name = side => side === 0 ? 'Player 1' : m.mode === 'ai' ? 'Atlas AI' : 'Player 2';

  // ── The match ──────────────────────────────────────────────────────────
  function input(side) {
    const h = held[side], p = press[side];
    press[side] = {};
    return { forward: h.forward, back: h.back, left: h.left, right: h.right, fire: p.fire, special: p.special };
  }
  function tick() {
    ticks++;
    tell(R.step(m, [input(0), ai ? ai.input(m) : input(1)]));
  }
  function tell(events) {
    for (const e of events) {
      fx.event(e, ids);
      if (e.type === 'over') {
        scores(e.winner);
        say(e.winner === null ? 'Draw' : `${name(e.winner)} scores`, e.winner);
        sound.play(e.winner === null ? 'draw' : 'win');
        shell.announce(`${e.winner === null ? 'Draw, no point.' : name(e.winner) + ' scores.'} ${m.score[0]}–${m.score[1]}.`);
      } else if (e.type === 'round') arena();
      else if (e.type === 'go') { say(null); sound.play('go'); }
      else sound.play(e.type);
      if (e.type === 'pickup') call(e);
      if (e.type === 'breach' && backdrop) backdrop.walls = null;
    }
  }
  // The key that uses a side's special; none for Atlas AI.
  const specialKey = side => side === 0 ? 'E' : ai ? null : 'N';
  // A power-up's name, by the tank that took it, with its key if it waits for one.
  function call(e) {
    const c = $(`[data-callout="${e.side}"]`), p = X.powers.BY[e.id], key = p.slot === 'special' && specialKey(e.side);
    c.textContent = p.name + (key ? `: press ${key}` : '');
    c.style.left = Math.max(12, Math.min(88, e.x / M.W * 100)) + '%';
    const low = e.y < 130;                                   // clear of the tank and of the weapon it carries
    c.style.top = (e.y + (low ? 70 : -70)) / M.H * 100 + '%';
    c.classList.toggle('is-low', low);
    c.style.setProperty('--kind', art.rgb(X.powerArt.KINDS[X.powers.BY[e.id].kind]));
    c.classList.remove('is-on'); void c.offsetWidth; c.classList.add('is-on');
  }
  // A new arena is up: everything about the last one goes.
  function arena() {
    fx.clear();
    if (ai) ai.reset();
    press[0] = {}; press[1] = {};
    grown = reduced.matches ? GROW : 0;
    backdrop = null;
    root.querySelectorAll('[data-callout]').forEach(c => c.classList.remove('is-on'));
    say(`Round ${m.round}`);
  }
  function start(mode) {
    settle();
    wanted = null;
    playOn = false;
    shell.settings.close(false);
    m = R.create({ mode, powers: config.powers });
    ids = COLORS[mode];
    ai = mode === 'ai' ? X.ai.createAI({ side: 1 }) : null;
    phase = 'playing';
    letGo();
    arena();
    clock.start(R.STEP * 1000);
    shell.focusField();
    shell.announce(`${mode === 'ai' ? 'Match against Atlas AI' : 'Two-player match'} started. Round 1.`);
    update();
  }
  function pause() {
    if (phase !== 'playing') return;
    clock.pause();
    phase = 'paused';
    letGo();
    shell.announce('Paused.');
    update();
  }
  function resume() {
    if (phase !== 'paused') return;
    settle();
    phase = 'playing';
    playOn = false;
    shell.settings.close(false);                            // however it goes on, never under the open settings
    last = null;
    clock.resume();
    shell.focusField();
    shell.announce('Resumed.');
    update();
  }
  function restartRound() {
    if (phase === 'ready') return;
    settle();
    R.restartRound(m);
    letGo();
    arena();
    shell.announce(`Round ${m.round}, new arena.`);
    if (phase === 'paused') resume(); else { shell.focusField(); update(); }
  }
  // Forget waiting shots; keys still down count on (a restart doesn't stop a tank
  // whose key is held).
  function letGo() {
    press[0] = {}; press[1] = {};
    read();
  }

  // ── Bar, cards, banner ─────────────────────────────────────────────────
  function scores(winner) {
    [0, 1].forEach(i => {
      const el = $(`[data-stat="${i}"]`);
      el.textContent = String(m.score[i]);
      if (i === winner) { const c = el.parentNode; c.classList.remove('is-scored'); void c.offsetWidth; c.classList.add('is-scored'); }
    });
  }
  function say(text, side) {
    // At the foot of the arena when a tank (the winner's, if both are) is under the top.
    const under = t => t.y < 170 && Math.abs(t.x - M.W / 2) < 210;
    const low = m.tanks.some(under) && !(m.winner !== null && !under(m.tanks[m.winner]) && m.tanks[m.winner].y > M.H - 170);
    banner.classList.toggle('is-low', low);
    banner.hidden = !text;
    banner.textContent = text || '';
    banner.style.setProperty('--livery', side === 0 || side === 1 ? art.rgb(art.TANKS[ids[side]].body) : 'var(--color-accent)');
  }
  function card() {
    if (phase === 'playing' || (playOn && popped())) return null;   // the arena stays in view behind the settings
    if (phase === 'paused') return { title: 'Paused', text: '', play: 'Resume', restart: true };
    return { title: shell.title, text: '', play: 'Atlas AI' };
  }
  function update() {
    const c = card();
    shell.card(c);
    shell.sync();
    shell.field.classList.toggle('is-band', !!c);
    shell.field.classList.toggle('is-start', phase === 'ready');
    two.hidden = phase !== 'ready';
    if (!sliding) mark(phase === 'ready' && m.mode === 'two' ? two : playBtn);
    restart.disabled = phase === 'ready';
    [0, 1].forEach(i => {
      $(`[data-name="${i}"]`).textContent = name(i);
      $(`[data-side="${i}"]`).style.setProperty('--livery', art.rgb(art.TANKS[ids[i]].body));
      shell.field.style.setProperty('--livery-' + i, art.rgb(art.TANKS[ids[i]].body));
    });
    scores();
    settings();
    root.querySelectorAll('[data-hint-for]').forEach(h => { h.hidden = phase !== 'ready' && h.dataset.hintFor !== m.mode; });
    render();
  }
  // The band's two choices are one control, looking as the settings' Game Mode does. The
  // other one pressed: the highlight slides to it, then it is done. The one that has the
  // highlight, and the keys (Space, P), do it at once.
  function mark(b) {
    choices.forEach(c => c.classList.toggle('is-chosen', c === b));
    choice.classList.toggle('is-second', b !== playBtn);
  }
  function pick(b, act) {
    const there = b.classList.contains('is-chosen');
    if (there && sliding) return;
    if (there || reduced.matches) { act(); return; }
    settle();
    mark(b);
    sliding = setTimeout(() => { sliding = 0; act(); }, SLIDE);
  }
  function settle() { clearTimeout(sliding); sliding = 0; }
  const drop = () => { if (sliding) { settle(); update(); } };   // the player went elsewhere: nothing chosen
  document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
  shell.onPlay(() => pick(playBtn, () => { if (phase === 'paused') resume(); else start('ai'); }));
  two.addEventListener('click', () => pick(two, () => start('two')));
  restart.addEventListener('click', restartRound);
  shell.onRestart(() => pick(again, restartRound));

  // ── Settings ───────────────────────────────────────────────────────────
  const PANEL = 316, LOWEST = 700;                           // its width with the gap; the lowest window it stands beside the arena in
  const beside = () => root.dataset.panel === 'side';
  const popped = () => !beside() && !panel.hidden;
  // Beside the arena only where the arena keeps the size it would have alone.
  function place() {
    const box = $('.arcade-workspace'), cs = getComputedStyle(box);
    const room = box.getBoundingClientRect().width - 2 * parseFloat(cs.paddingLeft) - 2 * parseFloat(cs.borderLeftWidth);
    const alone = (window.innerHeight - parseFloat(cs.getPropertyValue('--arcade-reserve'))) * M.W / M.H;
    const side = window.innerHeight >= LOWEST && room - PANEL >= Math.max(320, alone) ? 'side' : 'pop';
    if (root.dataset.panel === side) return;
    playOn = false;
    shell.settings.close(false);
    view('main');
    root.dataset.panel = side;
    if (C) update();
  }
  // The panel shows what is so: called with every update.
  function settings() {
    const mode = wanted || m.mode;
    panel.querySelectorAll('input[name="ricochet-mode"]').forEach(i => { i.checked = i.value === mode; });
    panel.querySelectorAll('input[name="ricochet-tank"]').forEach(i => { i.checked = i.value === design; });
    soundBtn.setAttribute('aria-pressed', String(sound.on));
    change.hidden = !wanted;
    changeBtn.textContent = wanted === 'two' ? 'Start Two Players' : 'Start Atlas AI';
    panel.querySelectorAll('[data-keys-for]').forEach(k => { k.hidden = k.dataset.keysFor !== m.mode; });
    [0, 1].forEach(i => {
      portrait($(`[data-portrait="${i}"]`), ids[i], design, i ? Math.PI : 0, 1.25);
      portrait($(`[data-band-tank="${i}"]`), ids[i], design, i ? Math.PI : 0, 1.9);
    });
    panel.querySelectorAll('[data-style]').forEach(c => portrait(c, ids[0], c.dataset.style, 0, 0.8));
    [0, 1].forEach(i => {
      const row = $(`[data-color-row="${i}"]`);
      row.setAttribute('aria-label', `${name(i)}’s color`);
      row.querySelector('.ricochet-color-name').textContent = name(i);
      row.querySelectorAll('input').forEach(c => { c.checked = c.value === ids[i]; });
    });
  }
  // A tank on a canvas of its own, `size` of its arena units to a pixel.
  function portrait(c, livery, id, a, size) {
    const k = Math.min(window.devicePixelRatio || 1, 3), w = 66 * size, h = 44 * size;
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.style.width = w + 'px'; c.style.height = h + 'px';
    const p = c.getContext('2d');
    p.scale(k * size, k * size);
    art.tank(p, { x: a ? 37 : 28, y: 21, a }, livery, { design: id });
  }
  function choose(id) {
    design = id;
    try { window.localStorage.setItem('pa-ricochet-tank', id); } catch (e) { /* no storage */ }
    update();
  }
  $('[data-designs]').append(...art.DESIGNS.map(d => {
    const row = document.createElement('label'), input = document.createElement('input'), text = document.createElement('span'), c = document.createElement('canvas');
    row.className = 'game-segment ricochet-style';
    Object.assign(input, { type: 'radio', name: 'ricochet-tank', value: d.id, autocomplete: 'off' });
    text.textContent = d.name;
    c.setAttribute('aria-hidden', 'true');
    c.dataset.style = d.id;
    row.append(input, c, text);
    return row;
  }));
  $('[data-colors]').append(...[0, 1].map(side => {
    const row = document.createElement('div'), who = document.createElement('span');
    row.className = 'ricochet-color-row';
    row.dataset.colorRow = side;
    row.setAttribute('role', 'radiogroup');
    who.className = 'ricochet-color-name';
    who.setAttribute('aria-hidden', 'true');
    row.append(who, ...Object.keys(art.TANKS).map(id => {
      const l = document.createElement('label'), i = document.createElement('input');
      l.className = 'ricochet-color';
      l.title = art.TANKS[id].name;
      l.style.setProperty('--swatch', art.rgb(art.TANKS[id].body));
      Object.assign(i, { type: 'radio', name: `ricochet-color-${side}`, value: id, autocomplete: 'off' });
      i.setAttribute('aria-label', art.TANKS[id].name);
      l.append(i);
      return l;
    }));
    return row;
  }));
  // Player 1 and the opponent trade when one takes the other's colour. The two opponents,
  // Player 2 and Atlas AI, never meet: they may wear the same.
  function paint(side, id) {
    const who = side === 0 ? 'one' : m.mode === 'ai' ? 'ai' : 'two', before = colors.one;
    if (colors[who] === id) return;
    if (who !== 'one' && id === before) colors.one = colors[who];
    colors[who] = id;
    for (const k of ['two', 'ai']) if (colors[k] === colors.one) colors[k] = before;
    try { window.localStorage.setItem('pa-ricochet-colors', JSON.stringify(colors)); } catch (e) { /* no storage */ }
    ids = COLORS[m.mode];
    shell.announce([0, 1].map(i => `${name(i)}: ${art.TANKS[ids[i]].name}.`).join(' '));
    update();
  }

  // Everything, or the power-ups. Escape goes back.
  function view(id, by) {
    const was = panel.querySelector('.ricochet-view:not([hidden])');
    if (was.dataset.view === id) return;
    panel.querySelectorAll('.ricochet-view').forEach(v => { v.hidden = v.dataset.view !== id; });
    panel.scrollTop = 0;
    if (by) panel.querySelector(`[data-open="${was.dataset.view}"]`).focus({ preventScroll: true });
  }
  panel.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { view(b.dataset.open, b); giveBack(); }));

  // Folded parts, as Meridian's: the controls and the gear's share one place, so one is
  // open at a time. Escape closes the one it is pressed in.
  const folds = [...panel.querySelectorAll('[data-fold]')].map(by => ({ by, el: root.querySelector('#' + by.getAttribute('aria-controls')) }));
  function fold(f, on) {
    if (on) folds.forEach(o => { if (o !== f) fold(o, false); });
    f.el.inert = !on;
    f.by.setAttribute('aria-expanded', String(on));
  }
  folds.forEach(f => f.by.addEventListener('click', () => { fold(f, f.el.inert); giveBack(); }));
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !panel.querySelector('[data-view="powers"]').hidden) { e.preventDefault(); e.stopPropagation(); view('main', panel); return; }
    const f = e.key === 'Escape' && folds.find(o => !o.el.inert && (o.el.contains(e.target) || o.by === e.target));
    if (!f) return;
    e.preventDefault(); e.stopPropagation();
    f.by.focus({ preventScroll: true });
    fold(f, false);
  });
  soundBtn.addEventListener('click', () => { sound.toggle(); update(); giveBack(); });

  // Chosen with the mouse, the keys go back to the match; with the keyboard, focus
  // stays, so the arrows can go on to the next choice.
  let byPointer = false;
  panel.addEventListener('pointerdown', () => { byPointer = true; });
  panel.addEventListener('keydown', () => { byPointer = false; });
  // Paused beside the arena, too: Space must resume.
  const giveBack = () => { if (byPointer && (phase === 'playing' || (phase === 'paused' && beside()))) shell.focusField(); };
  panel.addEventListener('change', e => {
    const { name: what, value } = e.target;
    if (what === 'ricochet-tank') choose(value);
    else if (what.startsWith('ricochet-color-')) paint(Number(what.slice(-1)), value);
    else if (what !== 'ricochet-mode') { /* a power-up: power-config.js */ }
    else if (phase === 'ready') { settle(); m = R.create({ mode: value }); ids = COLORS[value]; backdrop = null; update(); }
    else { wanted = value === m.mode ? null : value; update(); }
    giveBack();
  });
  // A choice that is already made is no change, but was pressed all the same.
  panel.addEventListener('click', e => { if (e.target.closest('[data-powers] button') || e.target.tagName === 'INPUT') giveBack(); });
  changeBtn.addEventListener('click', () => { if (wanted) start(wanted); });
  // The shell opens, pauses and closes. Closed by its button or Escape the match goes
  // on; by a press elsewhere it stays paused, with the card.
  settingsBtn.addEventListener('click', () => { drop(); if (panel.hidden) playOn = phase === 'playing'; }, true);
  document.addEventListener('pointerdown', e => {
    if (popped() && !panel.contains(e.target) && !settingsBtn.contains(e.target)) playOn = false;
  }, true);
  new MutationObserver(() => {
    if (beside()) return;
    if (!panel.hidden && !panel.contains(document.activeElement)) panel.querySelector('input[name="ricochet-mode"]:checked').focus({ preventScroll: true });
    if (panel.hidden) { view('main'); wanted = null; if (playOn) { playOn = false; resume(); return; } if (phase === 'paused') setTimeout(() => { if (phase === 'paused' && document.activeElement === settingsBtn) shell.focusField(); }); }
    update();
  }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });

  // ── Keyboard ───────────────────────────────────────────────────────────
  const KEYS = {
    w: [0, 'forward'], s: [0, 'back'], a: [0, 'left'], d: [0, 'right'], q: [0, 'fire'], e: [0, 'special'],
    arrowup: [1, 'forward'], arrowdown: [1, 'back'], arrowleft: [1, 'left'], arrowright: [1, 'right'], m: [1, 'fire'], n: [1, 'special']
  };
  const once = what => what === 'fire' || what === 'special';
  // Held keys become each tank's input here. Against Atlas AI both sets are Player 1's.
  function read() {
    for (const h of held) for (const k in h) h[k] = false;
    for (const k of keysDown) { const [side, what] = KEYS[k]; if (!once(what)) held[ai ? 0 : side][what] = true; }
  }
  const keyOf = e => { const k = String(e.key).toLowerCase(); return Object.prototype.hasOwnProperty.call(KEYS, k) ? k : null; };
  shell.keys(e => {
    if (e.key === 'Escape' && popped()) { shell.settings.close(true); return true; }
    const k = keyOf(e);
    if (!k) return false;
    if (phase !== 'playing') return k.startsWith('arrow') ? 'pass' : false;
    if (once(KEYS[k][1])) { if (!e.repeat) press[ai ? 0 : KEYS[k][0]][KEYS[k][1]] = true; }
    else { keysDown.add(k); read(); }
    return true;
  });
  shell.onKeyUp(e => { const k = keyOf(e); if (k && keysDown.delete(k)) read(); });
  shell.onBlur(() => { keysDown.clear(); letGo(); });

  // ── Drawing ────────────────────────────────────────────────────────────
  let W = 0, H = 0, C = null, backdrop = null, last = null;
  // The theme's colours as numbers: the browser works out color-mix() on a probe.
  function readColors() {
    const probe = document.createElement('span');
    shell.field.append(probe);
    C = { dark: document.documentElement.dataset.mode !== 'light' };
    for (const n of ['floor', 'glow', 'line', 'side', 'top', 'edge', 'smoke']) {
      probe.style.color = `var(--ricochet-${n})`;
      const v = getComputedStyle(probe).color, nums = (v.match(/-?[\d.]+(?:e-?\d+)?/g) || [0, 0, 0]).slice(0, 3).map(Number);
      C[n] = nums.map(x => Math.round(v.startsWith('color(') ? x * 255 : x));
    }
    probe.remove();
    backdrop = null;
  }
  // The floor and the standing walls don't change in a round: each is drawn once, then
  // copied. The walls' shadows join the floor when the walls are up.
  function layer(paint) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const b = c.getContext('2d');
    b.scale(W / M.W, H / M.H);
    paint(b);
    return c;
  }
  function render() {
    if (!W || !H || !C) return;
    drawn++;
    const now = performance.now();
    const dt = phase === 'playing' && last !== null ? Math.min(0.1, (now - last) / 1000) : 0;
    last = phase === 'playing' ? now : null;
    if (dt) { fx.drive(m); fx.update(dt); grown = Math.min(GROW, grown + dt); }
    const up = grown >= GROW, rise = up ? 1 : 1 - Math.pow(1 - grown / GROW, 3);
    if (!backdrop) backdrop = { bare: layer(b => art.floor(b, C)), floor: null, walls: null };
    if (up && !backdrop.walls) {
      backdrop.floor = layer(b => { b.save(); b.setTransform(1, 0, 0, 1, 0, 0); b.drawImage(backdrop.bare, 0, 0); b.restore(); art.shadows(b, m.arena, C); });
      backdrop.walls = layer(b => art.walls(b, m.arena, C));
    }
    const shake = fx.shake();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(up ? backdrop.floor : backdrop.bare, 0, 0);
    g.base = new DOMMatrix([W / M.W, 0, 0, H / M.H, shake.x * W / M.W, shake.y * H / M.H]);
    g.setTransform(g.base);
    if (!up) art.shadows(g, m.arena, C, rise);
    fx.under(g);
    X.powerArt.ground(g, m, C, reduced.matches);
    if (m.phase === 'ready' && phase === 'playing') m.tanks.forEach((t, i) => halo(t, art.TANKS[ids[i]].body, m.timer / R.READY));
    if (m.phase === 'over' && m.winner !== null) halo(m.tanks[m.winner], art.TANKS[ids[m.winner]].body, (m.timer / R.OVER * 2) % 1);
    const inSmoke = q => R.powers.hidden(m, q.x, q.y, -1e4, -1e4);
    const body = i => art.tank(g, m.tanks[i], ids[i], { design, recoil: fx.recoil[i] });
    const shot = b => art.shell(g, b, ids[b.owner], C, Math.min(1, 0.25 + ((b.life || R.SHELL.life) - b.age) / 0.8));
    for (const b of m.shells) fx.trail(g, b, ids[b.owner], C);
    m.tanks.forEach((t, i) => { if (t.alive && !(t.ghost && !inSmoke(t))) body(i); });
    m.shells.forEach(shot);
    X.powerArt.clouds(g, m, C);
    if (up) {
      g.setTransform(1, 0, 0, 1, Math.round(g.base.e), Math.round(g.base.f));
      g.drawImage(backdrop.walls, 0, 0);
      g.setTransform(g.base);
    } else art.walls(g, m.arena, C, rise);
    // What passes through walls is seen over them.
    m.tanks.forEach((t, i) => { if (t.alive && t.ghost && !inSmoke(t)) { g.globalAlpha = 0.6; body(i); g.globalAlpha = 1; } });
    for (const b of m.shells) if (b.pierce && !inSmoke(b)) shot(b);
    X.powerArt.above(g, m, C, ids, reduced.matches, [specialKey(0), specialKey(1)]);
    fx.over(g, C);
  }
  // A ring about a tank: whose is whose as a round starts, and who won it.
  function halo(t, color, k) {
    const r = reduced.matches ? 34 : 30 + 26 * k;
    g.strokeStyle = art.rgb(color, reduced.matches ? 0.8 : 0.25 + 0.6 * (1 - k));
    g.lineWidth = 3;
    g.beginPath(); g.arc(t.x, t.y, r, 0, Math.PI * 2); g.stroke();
  }

  place();
  new ResizeObserver(place).observe($('.arcade-workspace'));
  window.addEventListener('resize', place);
  readColors();
  shell.onTheme(() => { readColors(); render(); });
  shell.fit(canvas, (w, h) => { if (w !== W || h !== H) backdrop = null; W = w; H = h; render(); });
  update();

  // For the browser tests, as the other arcade games have it.
  X.debug = { state: () => m, phase: () => phase, clock: () => clock, ticks: () => ticks, frames: () => drawn, effects: () => fx.count(), ai: () => ai, held: () => held, design: () => design, powers: () => config.powers };
})();
