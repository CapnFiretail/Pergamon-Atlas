// TEMPORARY: a selector for comparing how the map's names are drawn, on the real map.
// Remove before release: this file, its line in games/meridian/index.html, and the fonts in
// vendor/map-fonts/ that weren't chosen. The choice itself is map.js's BASE.
//
// Shown only at /games/meridian/?labels, and only on the local server and the development
// branch's staging address: anywhere else this file does nothing. Nothing is stored; the
// address keeps the choice (?labels=C), so it can be shared.
// The fonts are fetched when first chosen.
(function () {
  'use strict';
  const query = new URLSearchParams(location.search), M = window.PergamonMeridian;
  const here = ['localhost', 'pergamon-atlas-git-development-v-778ce8-cms12306-9421s-projects.vercel.app'].includes(location.hostname);
  if (!here || !query.has('labels') || !M || !M.map) return;

  // scale: each font as large to the eye as Manrope, by the height of its small letters.
  const OPTIONS = {
    A: { name: 'Current', about: 'Manrope, thin outline' },
    B: { name: 'Modern atlas', about: 'Source Sans, soft halo', file: 'source-sans-3', style: { scale: 1.09, backing: 'halo', answer: 'plate' } },
    C: { name: 'Classic atlas', about: 'Alegreya serif, soft halo', file: 'alegreya', style: { scale: 1.16, backing: 'halo', answer: 'plate' } },
    D: { name: 'Grand atlas', about: 'Alegreya capitals, thin outline', file: 'alegreya', style: { scale: 1.12, caps: true, answer: 'larger' } },
    E: { name: 'British atlas', about: 'Cabin sans, thin outline', file: 'cabin', style: { scale: 1.07, answer: 'solid' } },
    F: { name: 'Modern serif', about: 'Source Serif, translucent', file: 'source-serif-4', style: { scale: 1.08, backing: 'veil', answer: 'plate' } },
    G: { name: 'Compact labels', about: 'Sofia Sans, rounded labels', file: 'sofia-sans-semi-condensed', style: { scale: 1.08, track: 0.005, backing: 'pill', answer: 'solid' } }
  };

  const loads = {};
  const load = file => loads[file] || (loads[file] = Promise.all([['', 'normal'], ['-italic', 'italic']].map(async ([end, slant]) => {
    const r = await fetch(`/vendor/map-fonts/${file}${end}.woff2`);
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    const face = await new FontFace(`Map ${file}`, await r.arrayBuffer(), { style: slant, weight: '400 900' }).load();
    document.fonts.add(face);
  })).catch(e => { delete loads[file]; throw e; }));

  let now = 'A', turn = 0, shown = null;
  async function draw() {
    const mine = ++turn, { file, style } = OPTIONS[now];
    try { if (file) await load(file); } catch (e) { say('That font couldn’t be loaded.'); return; }
    if (mine !== turn) return;
    shown = M.map;
    M.map.setLettering(file ? Object.assign({ family: `"Map ${file}"` }, style) : null);
  }
  function choose(letter) {
    now = letter;
    panel.querySelectorAll('[data-option]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.option === letter)));
    panel.firstElementChild.textContent = `Labels: ${letter}, ${OPTIONS[letter].name}`;
    query.set('labels', letter);
    history.replaceState(history.state, '', `${location.pathname}?${query}${location.hash}`);
    say(OPTIONS[letter].about);
    draw();
  }

  const css = document.createElement('style');
  css.textContent = `
    .lab { position: fixed; left: 12px; bottom: 12px; z-index: 40; width: min(300px, calc(100vw - 24px)); max-height: calc(100svh - 24px); overflow-y: auto; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text-primary); box-shadow: var(--shadow-raised); font: 500 13px/1.35 var(--font-ui); }
    .lab:not([open]) { width: auto; }
    .lab summary { padding: 10px 14px; font-weight: 700; cursor: pointer; }
    @media (min-width: 701px) { .lab { left: 92px; } }
    .lab-body { display: grid; gap: 8px; padding: 0 12px 12px; }
    .lab-row { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
    .lab-pair { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
    .lab button { width: 100%; min-height: 34px; padding: 4px 6px; border: 1px solid var(--color-border); border-radius: 6px; background: var(--color-background); color: inherit; font: inherit; cursor: pointer; }
    .lab button[aria-pressed="true"] { border-color: var(--color-accent); background: var(--color-accent-soft); color: var(--color-accent-text); }
    .lab button:disabled { opacity: .5; cursor: default; }
    .lab button:focus-visible, .lab summary:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
    .lab p { margin: 0; color: var(--color-text-secondary); font-size: 12px; }
    .lab p:empty { display: none; }
    @media (pointer: coarse) { .lab button { min-height: 42px; } }`;
  document.head.append(css);
  const panel = document.createElement('details');
  panel.className = 'lab';
  panel.open = window.innerWidth > 700;
  panel.innerHTML = `<summary></summary><div class="lab-body">
    <div class="lab-row" role="group" aria-label="Options">${Object.entries(OPTIONS).map(([k, { name }]) => `<button type="button" data-option="${k}" title="${name}" aria-label="${k}, ${name}">${k}</button>`).join('')}</div>
    <div class="lab-pair"><button type="button" data-do="right">Right answer</button><button type="button" data-do="wrong">Missed answer</button><button type="button" data-do="play">Play a round</button></div>
    <p role="status"></p></div>`;
  document.body.append(panel);
  const act = n => panel.querySelector(`[data-do="${n}"]`), say = t => { panel.querySelector('[role="status"]').textContent = t; };

  panel.querySelectorAll('[data-option]').forEach(b => b.addEventListener('click', () => choose(b.dataset.option)));
  // Outside a round: every name on the map, and answers to try. In a round the game decides.
  const playing = () => !!M.game && !!M.game.round && M.game.round.phase !== 'done';
  let last = null, count = 0, wait = 0;
  function settle() { clearTimeout(wait); if (last) { M.map.setState(last, null); M.map.setLabel(last, null); last = null; } }
  function answer(state) {
    if (playing()) return;
    settle();
    const near = M.roster.world.filter(id => M.map.inView(id));
    if (!near.length) { say('Move the map to some countries first.'); return; }
    last = near[(count += 7) % near.length];
    M.map.setState(last, state);
    M.map.setLabel(last, true);
    const id = last;
    wait = setTimeout(() => { if (last === id && !playing()) { M.map.setState(id, state, { flat: true }); M.map.setLabel(id, 'room'); } }, 3000);
  }
  function explore() {
    document.querySelector('[data-card]').hidden = true;
    M.map.setLabels(true);
    M.map.setChoosable(null);
  }
  act('right').addEventListener('click', () => answer('correct'));
  act('wrong').addEventListener('click', () => answer('incorrect'));
  act('play').addEventListener('click', () => { if (playing()) return; settle(); M.map.setLabels('seas'); setTimeout(() => { if (!playing()) document.querySelector('[data-action="start"]').click(); }, 400);     // once the names have gone
    if (window.innerWidth <= 700) panel.open = false; });
  setInterval(() => {
    const on = playing();
    ['right', 'wrong', 'play'].forEach(n => { act(n).disabled = on; });
    if (shown && M.map !== shown) { shown = M.map; draw(); }            // the map was loaded again
  }, 400);

  const asked = query.get('labels').toUpperCase();
  choose(Object.hasOwn(OPTIONS, asked) ? asked : 'A');
  M.map.ready.then(() => setTimeout(() => { if (!playing()) explore(); })).catch(() => {});
})();
