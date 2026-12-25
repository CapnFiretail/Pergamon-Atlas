// Meridian's page (games/meridian/): Country Quest and, the same game with the 50 states, US
// States Quest. A country (here for either) is named; the player finds it on the map and clicks or taps it, which answers at once. This file joins the rules
// (locate.js), the countries asked for (roster.js) and the map (map.js), and keeps the
// target, the counts and the clock on the page. The map knows nothing of the game.
//
//   start     the card over the map; nothing can be answered before
//   answer    right: the country turns green, with its name. Wrong: the one chosen flashes
//             red, unnamed, then the one asked for turns red, with its name; if it is out
//             of view the map moves back to show it. Then the next, by itself (PACE).
//   no answer the sea, a territory that isn't in the game, a country already asked, and any
//             press begun before the present country was named (so a double tap can't answer
//             twice). Drags and pinches never reach here: map.js.
//   names     hidden until answered; an answered country has its name where there is room,
//             and whenever the mouse is on it. The seas keep theirs.
//   clock     from Start to the last answer; it doesn't run while the page is hidden.
//   streaks   right answers in a row, and the most in the round.
//   restart   asks first once something has been answered.
//   settings  the map's appearance and its label style, folded into the card. Neither touches
//             the round. The label style is remembered in this browser.
//   modes     MODES, below: Country Quest, always the first, and US States Quest. The map flies
//             from one to the other (made ready as soon as the panel opens, so that the flight
//             starts at once); leaving a round with answers asks first. If the states can't be
//             loaded, everything stays as it was.
//   end       the results, on a card that can be put away to look at the map, fully named.
//
// Needs, loaded before it: the Page Heading component, geo.js, map.js, roster.js,
// locate.js. Markup: [data-game="meridian"].
(function () {
  'use strict';
  const M = window.PergamonMeridian, C = window.PergamonComponents;
  const root = document.querySelector('[data-game="meridian"]');
  if (!M || !M.createMap || !M.locate || !M.roster || !root) return;
  const $ = s => root.querySelector(s);
  const PACE = { flash: 450, right: 950, wrong: 1700, moved: 900 };       // ms: the red flash; each feedback; more when the map has to move

  const slot = $('[data-slot="heading"]');
  if (C && C.pageHeading && slot) {
    const heading = C.pageHeading({ level: 1, variant: 'compact' });
    heading.apply({ title: 'Meridian', emblem: 'games' });
    slot.replaceWith(heading.element);
  }

  const notice = $('[data-notice]'), card = $('[data-card]'), hud = $('.mr-hud'), targetEl = $('[data-target]'), prompt = $('[data-prompt]'), note = $('[data-note]'), bar = $('.mr-bar'), say = $('[data-announce]');
  const button = n => $(`[data-action="${n}"]`);
  const dialog = n => $(`[data-dialog="${n}"]`), settings = $('#mr-settings'), longest = $('[data-longest]');
  const stat = (n, text) => { const e = $(`[data-stat="${n}"]`); if (e.textContent !== text) e.textContent = text; };
  const clock = () => performance.now();
  let map = null, round = null, timers = [], ticking = 0, asked = 0, pressed = 0, over = null, named = null;
  const nameOf = id => map.country(id).name;

  // part: the country drawn as its parts (map.js), or null; ids: the places asked for; name,
  // scope, intro, help: the page's [data-word]s; not: said of a place that isn't asked for.
  const MODES = {
    countries: { name: 'Country Quest', scope: 'World', label: 'World map', part: null, ids: M.roster.world, one: 'Country', many: 'countries',
      intro: 'You’ll be given 197 countries, one at a time. Find each on the map and click or tap it: your first choice counts.', help: 'country', not: () => 'That territory isn’t in this game.' },
    states: { name: 'US States Quest', scope: 'United States', label: 'Map of the United States', part: 'us/', ids: M.roster.states, one: 'State', many: 'states',
      intro: 'You’ll be given the 50 states, one at a time. Find each on the map and click or tap it: your first choice counts. Alaska and Hawaii are in their own frames.', help: 'state',
      not: id => (id.startsWith('x-') ? `${nameOf(id)} is in its own frame on this map.` : `${nameOf(id)} isn’t one of the 50 states.`) }
  };
  let mode = 'countries', going = false;   // going: on the way to another
  const now = () => MODES[mode];

  // The style of the map's names: one of map.js's STYLES.
  const STYLE_KEY = 'pergamon-meridian-labels', styles = [...root.querySelectorAll('input[name="mr-labels"]')];
  let style = 'classic';
  try { const kept = localStorage.getItem(STYLE_KEY); if (styles.some(i => i.value === kept)) style = kept; } catch (e) { /* not kept */ }
  styles.forEach(i => { i.checked = i.value === style; });

  // ── What the page shows ─────────────────────────────────────────────────
  function count() {
    const total = now().ids.length, done = round ? round.results.size : 0;
    stat('question', round ? `Question ${round.number} of ${total}` : `${total} ${mode}`);
    stat('complete', Math.floor(done / total * 100) + '%');
    stat('streak', String(round ? round.streak : 0));
    $('[data-streak]').toggleAttribute('data-lit', !!round && round.streak > 0);
    stat('longest', String(round ? round.longest : 0));
    stat('correct', String(round ? round.correct : 0));
    stat('incorrect', String(round ? round.incorrect : 0));
    stat('accuracy', M.locate.formatAccuracy(round ? round.accuracy : null));
    bar.setAttribute('aria-label', mode === 'states' ? 'States answered' : 'Countries answered');
    bar.setAttribute('aria-valuemax', total);
    bar.setAttribute('aria-valuenow', done);
    bar.setAttribute('aria-valuetext', `${done} of ${total}: ${round ? round.correct : 0} correct, ${round ? round.incorrect : 0} incorrect`);
    [['correct', round ? round.correct : 0], ['incorrect', round ? round.incorrect : 0], ['left', total - done]].forEach(([n, v]) => { $(`[data-part="${n}"]`).style.flexGrow = v; });
    time();
  }
  const time = () => stat('time', M.locate.formatTime(round ? round.elapsed(clock()) : 0));
  function headline(label, name, tone) {
    prompt.textContent = label;
    targetEl.textContent = name;
    fit();
    hud.dataset.tone = tone || '';
  }
  // As large as the style sheet says, or as the longest word and the room for it allow.
  function fit() {
    targetEl.style.fontSize = '';
    const s = getComputedStyle(targetEl), room = Math.max(parseFloat(s.minHeight) || 0, parseFloat(s.lineHeight)) + 1;
    for (let px = parseFloat(s.fontSize); px > 11 && (targetEl.scrollWidth > targetEl.clientWidth || targetEl.offsetHeight > room);) targetEl.style.fontSize = --px + 'px';
  }
  const tell = text => { note.textContent = text; };
  let news = null;                         // { text, until }: something said that the round's own words don't replace at once
  const fresh = () => (news && clock() < news.until ? news.text : ''), hush = () => tell(fresh());
  function closeDialogs() { root.querySelectorAll('dialog[open]').forEach(d => d.close()); }
  function openSettings(on) { settings.inert = !on; button('settings').setAttribute('aria-expanded', String(on)); }
  // A new longest streak: once more from the start if one is still running.
  function celebrate() { longest.classList.remove('is-new'); void longest.offsetWidth; longest.classList.add('is-new'); }
  function showCard(which) {
    card.hidden = !which;
    card.querySelectorAll('[data-face]').forEach(f => { f.hidden = f.dataset.face !== which; });
  }

  // ── A round ─────────────────────────────────────────────────────────────
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  function quiet() { timers.forEach(clearTimeout); timers = []; clearInterval(ticking); ticking = 0; }
  function start() {
    quiet();
    round = M.locate.createRound(now().ids, { now: clock() });
    if (document.hidden) round.pause(clock());
    named = null;
    map.clearStates();
    now().ids.forEach(id => map.setLabel(id, null));
    map.setLabels('seas');
    map.setChoosable(now().ids);
    map.resetView();
    showCard(null);
    closeDialogs();
    longest.classList.remove('is-new');
    button('restart').disabled = false;
    ticking = setInterval(time, 250);
    ask();
    $('.mr-canvas').focus({ preventScroll: true });
  }
  function ask() {
    asked = clock();
    headline('Find ' + now().one, nameOf(round.target));
    hush();
    count();
    say.textContent = `${fresh()} Find ${nameOf(round.target)}.`.trim();
  }
  function answer(id) {
    if (!round || round.phase !== 'asking' || pressed < asked) return;
    if (!id) return;                                        // the sea
    const best = round.longest, a = round.answer(id, clock());
    if (a.ignored) { tell(a.ignored === 'ineligible' ? now().not(id) : `Already answered: ${nameOf(id)}`); return; }
    count();
    if (round.longest > best) celebrate();
    const name = nameOf(a.target);
    if (a.correct) {
      headline('Correct', name, 'correct');
      hush();
      say.textContent = `Correct: ${name}.`;
      reveal(a.target, 'correct');
      later(() => next(a.target), PACE.right);
      return;
    }
    headline('Incorrect', name, 'incorrect');
    say.textContent = `Incorrect. ${name} is marked on the map.`;
    map.setLabel(a.chosen, false);                          // its name stays a secret
    map.setState(a.chosen, 'incorrect');
    later(() => {
      map.setState(a.chosen, null);
      map.setLabel(a.chosen, null);
      reveal(a.target, 'incorrect');
      const away = !map.inView(a.target);
      if (away) map.flyTo([a.target, a.chosen], { out: true });
      later(() => next(a.target), PACE.wrong - PACE.flash + (away ? PACE.moved : 0));
    }, PACE.flash);
  }
  function reveal(id, result) { map.setState(id, result); map.setLabel(id, true); }
  function next(id) {
    timers = [];
    map.setState(id, round.results.get(id), { flat: true });
    named = over === id ? id : named;
    map.setLabel(id, named === id || 'room');
    round.advance();
    if (round.phase === 'done') finish(); else ask();
  }
  function finish() {
    quiet();
    closeDialogs();
    count();
    map.setChoosable(now().part ? now().ids : null);      // the land about the states isn't lit up
    map.setLabels(true);
    headline('Round complete', `${round.correct} of ${round.total} found`);
    tell('');
    button('restart').disabled = false;
    const missed = round.incorrect;
    $('[data-result="summary"]').textContent = !missed ? `You found every ${now().one.toLowerCase()}.` : `You found ${round.correct} of ${round.total} ${now().many}. The ${missed === 1 ? 'one' : missed} you missed ${missed === 1 ? 'is' : 'are'} red on the map.`;
    [['correct', round.correct], ['incorrect', missed], ['accuracy', M.locate.formatAccuracy(round.accuracy)], ['time', M.locate.formatTime(round.elapsed(clock()))], ['streak', round.streak], ['longest', round.longest]].forEach(([n, v]) => { $(`[data-result="${n}"]`).textContent = v; });
    map.resetView();
    showCard('results');
    say.textContent = `Round complete. ${round.correct} correct, ${missed} incorrect, longest streak ${round.longest}.`;
    $('[data-face="results"]').focus({ preventScroll: true });
  }

  // ── The map ─────────────────────────────────────────────────────────────
  function view(v) {
    // Focus stays on the button: aria-disabled, not disabled.
    button('in').setAttribute('aria-disabled', String(v.atMax));
    button('out').setAttribute('aria-disabled', String(v.atMin));
  }
  // An answered country says its name under the mouse, however small.
  function hovered({ country }) {
    over = country && country.id;
    const id = round && round.phase !== 'done' && round.results.has(over) ? over : null;
    if (named && named !== id && !(round && round.phase === 'feedback' && round.target === named)) map.setLabel(named, 'room');
    if (id) map.setLabel(id, true);
    named = id;
  }
  function begin() {
    notice.hidden = false;
    $('[data-notice-text]').textContent = 'Loading the map…';
    button('retry').hidden = true;
    map = M.createMap($('[data-map]'), { data: '/data/geography/', label: 'World map', describedBy: 'mr-help', over: [$('.mr-tools')], first: M.roster.world, lettering: style });
    M.map = map;                           // for the tests and the console
    map.setLabels('seas');                 // from the first: no name shows while the fonts are fetched
    map.setMarked(M.roster.world);         // no dot for what can't be an answer
    map.on('select', e => answer(e.country && e.country.id));
    map.on('hover', hovered);
    map.on('view', view);
    map.ready.then(() => {
      view(map.view());
      map.setChoosable(M.roster.world);
      headline('Find Country', 'Ready?');
      count();
      showCard('start');
      notice.hidden = true;
    }).catch(() => {
      map.destroy();
      $('[data-notice-text]').textContent = 'The map couldn’t be loaded.';
      button('retry').hidden = false;
    });
  }
  M.game = { get round() { return round; }, pace: PACE, headline };  // likewise

  // ── From one mode to another ────────────────────────────────────────────
  const answered = () => !!round && round.phase !== 'done' && round.results.size > 0;
  // agreed: to lose the round's answers.
  async function go(to, agreed) {
    closeDialogs();
    if (going || to === mode || !MODES[to]) return;
    going = true;
    const { part, ids, label, name } = MODES[to], slow = setTimeout(() => tell('Loading the map…'), 300);
    try { await map.prepare(part); } catch (e) {
      going = false;
      news = { text: 'That map couldn’t be loaded. Try again in a moment.', until: clock() + 6000 };
      say.textContent = news.text;
      hush();
      return;
    } finally { clearTimeout(slow); }
    // Answered meanwhile: asked after all.
    if (!agreed && answered()) { going = false; hush(); wanted = to; dialog('leave').showModal(); return; }
    // Only now, when nothing can fail any more, does the round end.
    news = null;
    quiet();
    round = named = null;
    mode = to;
    tell('');
    showCard(null);
    longest.classList.remove('is-new');
    button('restart').disabled = true;
    map.setLabels('seas');
    const arrived = map.travel(part, { ids, label });
    root.querySelectorAll('[data-word]').forEach(e => { e.textContent = now()[e.dataset.word]; });
    $('.mr-workspace').setAttribute('aria-label', name);
    root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-current', String(b.dataset.mode === to)));
    count();
    headline('Find ' + now().one, 'Ready?');
    say.textContent = `${name}.`;
    $('.mr-canvas').focus({ preventScroll: true });
    await arrived;
    going = false;
    showCard('start');
  }

  const ready = fn => () => { if (map && notice.hidden && !going) fn(); };
  // When the press that answers began, before the map hears of it. A key held down is one press.
  ['pointerdown', 'keydown'].forEach(n => $('[data-map]').addEventListener(n, e => { if (!e.repeat) pressed = clock(); }, true));
  button('in').addEventListener('click', ready(() => map.zoomBy(2)));
  button('out').addEventListener('click', ready(() => map.zoomBy(0.5)));
  button('home').addEventListener('click', ready(() => map.resetView()));
  button('retry').addEventListener('click', begin);
  root.querySelectorAll('[data-action="start"]').forEach(b => b.addEventListener('click', ready(start)));
  button('look').addEventListener('click', () => { showCard(null); $('.mr-canvas').focus({ preventScroll: true }); });
  button('restart').addEventListener('click', ready(() => {
    if (!round) return;
    if (round.phase === 'done' || !round.results.size) { start(); return; }
    dialog('restart').showModal();
  }));
  button('modes').addEventListener('click', () => {
    dialog('modes').showModal();
    if (map && notice.hidden && !going && !now().part) map.prepare(MODES.states.part).catch(() => {});      // asked for again, and heard of, when it is chosen
  });
  let wanted = null;                        // the mode asked for, while its question is open
  root.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', ready(() => {
    dialog('modes').close();
    wanted = b.dataset.mode;
    if (wanted !== mode && answered()) { dialog('leave').showModal(); return; }
    go(wanted);
  })));
  button('leave').addEventListener('click', ready(() => go(wanted, true)));
  root.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-action="close"]')) d.close(); }));
  // The card's top bar, for the mouse; the gear for the keyboard too.
  [button('settings'), $('[data-toggle]')].forEach(b => b.addEventListener('click', () => openSettings(settings.inert)));
  settings.addEventListener('keydown', e => { if (e.key === 'Escape') { button('settings').focus({ preventScroll: true }); openSettings(false); } });
  // The style sheet's treatments; the map sees the attribute change. Not remembered.
  root.querySelectorAll('input[name="mr-treatment"]').forEach(i => i.addEventListener('change', () => { root.dataset.treatment = $('input[name="mr-treatment"]:checked').value; }));
  styles.forEach(i => i.addEventListener('change', () => {
    style = i.value;
    map.setLettering(style);
    try { localStorage.setItem(STYLE_KEY, style); } catch (e) { /* for this visit only */ }
  }));
  document.addEventListener('visibilitychange', () => { if (round) round[document.hidden ? 'pause' : 'resume'](clock()); });
  window.addEventListener('resize', fit);
  if (document.fonts) document.fonts.ready.then(fit);
  begin();
})();
