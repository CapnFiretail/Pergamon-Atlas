// Meridian's page (games/meridian/): Country Quest and, the same game, a Quest for each
// continent and US States Quest with the 50 states. A country (here for either) is named; the player finds it on the map and clicks or taps it, which answers at once. This file joins the rules
// (locate.js), the countries asked for (roster.js; the continents' maps, regions.js) and the map (map.js), and keeps the
// target, the counts and the clock on the page. The map knows nothing of the game.
//
//   start     the card over the map, with the Quest's place on a globe (globe.js), its name and how
//             many it asks for; how it is played is folded into it. Nothing can be answered before
//   answer    right: the country turns green, with its name. Wrong: the one chosen flashes
//             red, unnamed, then the one asked for turns red, with its name; if it is out
//             of view the map moves back to show it. Then the next, by itself (PACE).
//   no answer the sea, a territory that isn't in the game, a country already asked, and any
//             press begun before the present country was named (so a double tap can't answer
//             twice). Drags and pinches never reach here: map.js.
//   names     hidden until answered; an answered country has its name where there is room,
//             and whenever the mouse is on it. The seas keep theirs.
//   clock     from Begin Quest to the last answer; it doesn't run while the page is hidden.
//   streaks   right answers in a row, and the most in the round.
//   restart   asks first once something has been answered.
//   end quest the round is over where it stands: asks first in the same way, then finishes as a
//             whole round does. What was never answered is counted apart and stays uncoloured.
//   settings  the map's appearance and its label style, folded into the card. Neither touches
//             the round. The label style is remembered in this browser.
//   modes     MODES, below: Country Quest, always the first, US States Quest and, folded under one
//             button, the six continents (unfolded when one of them is being played). The map flies from any to any other (the states are fetched as soon as the
//             panel opens, so that the flight starts at once); leaving a round with answers asks
//             first. If a map can't be loaded, everything stays as it was.
//             Another can be chosen while one loads or on the way there: the last one counts.
//   end       the results, on a card that can be put away to look at the map, fully named: the
//             globe with every answer's colour, in a ring with a mark for each question in the
//             order asked (gold beside it: the best streak). A whole round is a Quest complete,
//             or a perfect one, in gold; one ended early says so, plainly, its ring left open.
//
// Needs, loaded before it: the Page Heading component, geo.js, map.js, globe.js, roster.js,
// regions.js, locate.js. Markup: [data-game="meridian"].
(function () {
  'use strict';
  const M = window.PergamonMeridian, C = window.PergamonComponents;
  const root = document.querySelector('[data-game="meridian"]');
  if (!M || !M.createMap || !M.locate || !M.roster || !M.regions || !M.createGlobe || !root) return;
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
  const dialog = n => $(`[data-dialog="${n}"]`), settings = $('#mr-settings'), continents = $('#mr-continents'), longest = $('[data-longest]');
  const stat = (n, text) => { const e = $(`[data-stat="${n}"]`); if (e.textContent !== text) e.textContent = text; };
  const clock = () => performance.now();
  let map = null, round = null, timers = [], ticking = 0, asked = 0, pressed = 0, over = null, named = null;
  const nameOf = id => map.country(id).name;

  // part: what map.js goes to: a country drawn as its parts, a continent, or null, the world; ids: the places asked for; name,
  // scope, size, one, extra, help: the page's [data-word]s (extra: what is particular to its map);
  // globe: where the card's globe is turned to, [lon, lat, how near]; not: said of a place that isn't asked for.
  const continent = (part, name, globe, extra = '') => ({ name: name + ' Quest', scope: name, label: 'Map of ' + name, part, ids: part.ids, one: 'Country', many: 'countries', globe, extra, help: 'country', not: id => `${nameOf(id)} isn’t part of ${name} Quest.` });
  const MODES = {
    countries: { name: 'Country Quest', scope: 'World', label: 'World map', part: null, ids: M.roster.world, one: 'Country', many: 'countries', globe: [18, 16, 1], extra: '', help: 'country', not: () => 'That territory isn’t in this game.' },
    states: { name: 'US States Quest', scope: 'United States', label: 'Map of the United States', part: 'us/', ids: M.roster.states, one: 'State', many: 'states', bar: 'States answered',
      globe: [-112, 48, 1.35], extra: 'Alaska and Hawaii are in their own frames.', help: 'state',
      not: id => (id.startsWith('x-') ? `${nameOf(id)} is in its own frame on this map.` : `${nameOf(id)} isn’t one of the 50 states.`) },
    europe: continent(M.regions.europe, 'Europe', [17, 53, 1.9]),
    asia: continent(M.regions.asia, 'Asia', [88, 30, 1.15]),
    africa: continent(M.regions.africa, 'Africa', [17, 2, 1.25]),
    'north-america': continent(M.regions.northAmerica, 'North America', [-94, 43, 1.2], 'The eastern Caribbean is also shown larger, in a frame.'),
    'south-america': continent(M.regions.southAmerica, 'South America', [-61, -21, 1.25]),
    oceania: continent(M.regions.oceania, 'Oceania', [152, -20, 1.2])
  };
  let mode = 'countries', loading = false, flying = false, choice = 0, trip = 0;   // the way to another; choice, trip: count them, so that only the last is heard of
  const now = () => MODES[mode];

  // The style of the map's names: one of map.js's STYLES.
  const STYLE_KEY = 'pergamon-meridian-labels', styles = [...root.querySelectorAll('input[name="mr-labels"]')];
  let style = 'classic';
  try { const kept = localStorage.getItem(STYLE_KEY); if (styles.some(i => i.value === kept)) style = kept; } catch (e) { /* not kept */ }
  styles.forEach(i => { i.checked = i.value === style; });
  root.dataset.lettering = style;            // the card's name is lettered as the map is

  // ── What the page shows ─────────────────────────────────────────────────
  function count() {
    const total = now().ids.length, done = round ? round.results.size : 0;
    stat('question', round && round.phase === 'done' && round.unanswered ? `${done} of ${total} answered` : round ? `Question ${round.number} of ${total}` : `${total} ${now().many}`);
    stat('complete', Math.floor(done / total * 100) + '%');
    stat('streak', String(round ? round.streak : 0));
    $('[data-streak]').toggleAttribute('data-lit', !!round && round.streak > 0);
    stat('longest', String(round ? round.longest : 0));
    stat('correct', String(round ? round.correct : 0));
    stat('incorrect', String(round ? round.incorrect : 0));
    stat('accuracy', M.locate.formatAccuracy(round ? round.accuracy : null));
    bar.setAttribute('aria-label', now().bar || 'Countries answered');
    bar.setAttribute('aria-valuemax', total);
    bar.setAttribute('aria-valuenow', done);
    bar.setAttribute('aria-valuetext', `${done} of ${total}: ${round ? round.correct : 0} correct, ${round ? round.incorrect : 0} incorrect`);
    [['correct', round ? round.correct : 0], ['incorrect', round ? round.incorrect : 0], ['left', total - done]].forEach(([n, v]) => { $(`[data-part="${n}"]`).style.flexGrow = v; });
    time();
  }
  const playing = () => !!round && round.phase !== 'done';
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
  const fold = (el, by, on) => { el.inert = !on; button(by).setAttribute('aria-expanded', String(on)); };
  const openSettings = on => fold(settings, 'settings', on), openContinents = on => fold(continents, 'continents', on);
  // A new longest streak: once more from the start if one is still running.
  function celebrate() { longest.classList.remove('is-new'); void longest.offsetWidth; longest.classList.add('is-new'); }
  function showCard(which) {
    card.hidden = !which;
    if (!which) return;                      // it fades as it was
    card.querySelectorAll('[data-face]').forEach(f => { f.hidden = f.dataset.face !== which; });
    if (which === 'start') { words(); $('[data-how]').open = false; }
    turn(which);
  }
  const globes = { start: M.createGlobe($('[data-globe]')), results: M.createGlobe($('[data-globe-record]'), { record: true }) };
  let chosen = false;                      // a Quest: until then the start card's globe has all land in gold
  function turn(which) {
    const { part, ids, globe: at } = now();
    globes[which].show({ at, ids: part === 'us/' ? ['US'] : ids, world: map.outlines(), parts: part === 'us/' ? map.outlines(part) : null, marks: which === 'results' ? round.results : null, whole: which === 'start' && !chosen });
  }
  function words() {
    root.querySelectorAll('[data-word]').forEach(e => { const w = e.dataset.word; e.textContent = w === 'size' ? `${now().ids.length} ${now().many}` : now()[w]; });
    $('[data-word="extra"]').hidden = !now().extra;
  }

  // ── A round ─────────────────────────────────────────────────────────────
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  function quiet() { timers.forEach(clearTimeout); timers = []; clearInterval(ticking); ticking = 0; }
  function start() {
    quiet();
    chosen = true;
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
    button('restart').disabled = button('end').disabled = false;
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
  // It may end in the middle of a feedback: what was answered as it stays, and nothing else marked.
  function settle() {
    named = null;
    now().ids.forEach(id => { const r = round.results.get(id) || null; map.setState(id, r, { flat: true }); map.setLabel(id, r && 'room'); });
  }
  // The ring about the results' globe: a mark for each question, from the top, clockwise.
  function ring() {
    const NS = 'http://www.w3.org/2000/svg', all = [...round.results.values()], n = round.total, step = 360 / n, gap = Math.min(1.6, step * 0.3), marks = document.createDocumentFragment();
    const at = (a, r) => { const t = (a - 90) * Math.PI / 180; return `${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`; };
    const add = (d, kind, i) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); e.setAttribute('class', 'mr-mark'); e.dataset.kind = kind; e.style.setProperty('--at', (i / n).toFixed(4)); marks.append(e); return e; };
    const arc = (a, b, r) => `M${at(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${at(b, r)}`;
    for (let i = 0; i < n; i++) add(arc(i * step + gap / 2, (i + 1) * step - gap / 2, 112), all[i] || 'unanswered', i);
    // The best streak: the first as long as that.
    let run = 0; const last = all.findIndex(v => (run = v === 'correct' ? run + 1 : 0) === round.longest && run > 1), first = last - round.longest + 1;
    if (last >= 0) add(arc(first * step + gap / 2, Math.min((last + 1) * step - gap / 2, first * step + 359.9), 120.5), 'streak', first).setAttribute('pathLength', 1);
    if (!round.unanswered) for (let i = 0; i < 48; i++) add(`M${at(i * 7.5, 125)}L${at(i * 7.5, i % 4 ? 129 : 135)}`, 'ray', 0);
    $('[data-ring]').replaceChildren(marks);
  }
  function finish() {
    quiet();
    closeDialogs();
    const left = round.unanswered, seen = round.results.size, missed = round.incorrect, { one, many } = now();
    settle();
    count();
    map.setChoosable(now().part ? now().ids : null);      // the land about a part isn't lit up
    map.setLabels(true);
    const title = left ? 'Quest ended early' : missed ? 'Quest complete' : 'Perfect Quest';
    headline(title, `${round.correct} of ${left ? seen : round.total} found`);
    tell('');
    button('end').disabled = true;
    $('[data-result="title"]').textContent = title;
    $('[data-face="results"]').dataset.outcome = left ? 'ended' : missed ? 'complete' : 'perfect';
    $('[data-unanswered]').hidden = !left;
    $('[data-figures]').hidden = !seen;
    $('[data-legend]').hidden = !seen || !left && !missed;      // nothing to tell apart
    $('[data-result="summary"]').textContent = left ? `${seen} of ${round.total} ${many} answered` : missed ? `${round.correct} of ${round.total} ${many} found` : `Every ${one.toLowerCase()} found`;
    [['correct', round.correct], ['incorrect', missed], ['unanswered', left], ['accuracy', M.locate.formatAccuracy(round.accuracy)], ['time', M.locate.formatTime(round.elapsed(clock()))], ['longest', round.longest]].forEach(([n, v]) => { $(`[data-result="${n}"]`).textContent = v; });
    ring();
    map.resetView();
    uncover();
    showCard('results');
    say.textContent = `${title}. ${round.correct} correct, ${missed} incorrect, ${left ? left + ' unanswered, ' : ''}longest streak ${round.longest}.`;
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
  const answered = () => playing() && round.results.size > 0;
  // Narrow, with the page scrolled, the card lies over the map's top: back to where all of it shows.
  function uncover() {
    const h = hud.getBoundingClientRect(), s = $('.mr-stage').getBoundingClientRect();
    if (h.right > s.left + 1 && h.left < s.right - 1 && h.bottom > s.top + 1) window.scrollBy({ top: s.top - h.bottom, behavior: 'instant' });
  }
  // agreed: to lose the round's answers.
  async function go(to, agreed) {
    closeDialogs();
    if (!MODES[to]) return;
    const mine = ++choice;
    chosen = true;
    if (to === mode) { if ($('[data-globe]').hasAttribute('data-whole') && !card.hidden && !$('[data-face="start"]').hidden) turn('start'); if (loading) { loading = false; hush(); } return; }      // here, or on the way here, after all
    loading = true;
    const { part, ids, label, name } = MODES[to], slow = setTimeout(() => { if (mine === choice) tell('Loading the map…'); }, 300);
    try { await map.prepare(part); } catch (e) {
      if (mine !== choice) return;
      loading = false;
      news = { text: 'That map couldn’t be loaded. Try again in a moment.', until: clock() + 6000 };
      say.textContent = news.text;
      hush();
      return;
    } finally { clearTimeout(slow); }
    if (mine !== choice) return;
    loading = false;
    // Answered meanwhile: asked after all.
    if (!agreed && answered()) { hush(); wanted = to; dialog('leave').showModal(); return; }
    // Only now, when nothing can fail any more, does the round end.
    news = null;
    quiet();
    round = named = null;
    mode = to;
    flying = true;
    const leg = ++trip;
    tell('');
    showCard(null);
    longest.classList.remove('is-new');
    button('restart').disabled = button('end').disabled = true;
    map.setLabels('seas');
    uncover();
    const arrived = map.travel(part, { ids, label });
    $('.mr-scope [data-word]').textContent = now().scope;
    $('.mr-workspace').setAttribute('aria-label', name);
    root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-current', String(b.dataset.mode === to)));
    button('continents').toggleAttribute('data-within', !!continents.querySelector('[aria-current="true"]'));
    count();
    headline('Find ' + now().one, 'Ready?');
    say.textContent = `${name}.`;
    $('.mr-canvas').focus({ preventScroll: true });
    await arrived;
    if (leg !== trip) return;                // sent elsewhere on the way
    flying = false;
    showCard('start');
  }

  const loaded = fn => () => { if (map && notice.hidden) fn(); }, ready = fn => loaded(() => { if (!loading && !flying) fn(); });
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
  const end = () => { closeDialogs(); if (playing()) { round.end(clock()); finish(); } };
  button('end').addEventListener('click', ready(() => { if (answered()) dialog('end').showModal(); else end(); }));
  button('finish').addEventListener('click', ready(end));
  button('continents').addEventListener('click', () => openContinents(continents.inert));
  button('modes').addEventListener('click', () => {
    openContinents(!!continents.querySelector('[aria-current="true"]'));
    dialog('modes').showModal();
    if (!now().part) map.prepare(MODES.states.part, { wait: 0 }).catch(() => {});
  });
  let wanted = null;                        // the mode asked for, while its question is open
  // Pointed at, it is made ready; if that fails it is asked for again, and heard of, when it is chosen.
  const warm = n => { if (map && notice.hidden && !flying && n !== mode) map.prepare(MODES[n].part, { wait: 2000 }).catch(() => {}); };
  root.querySelectorAll('[data-mode]').forEach(b => ['pointerenter', 'focus'].forEach(e => b.addEventListener(e, () => warm(b.dataset.mode))));
  root.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', loaded(() => {
    dialog('modes').close();
    wanted = b.dataset.mode;
    if (wanted !== mode && answered()) {
      choice++;                              // one still loading gives way to the question
      if (loading) { loading = false; hush(); }
      dialog('leave').showModal();
      return;
    }
    go(wanted);
  })));
  button('leave').addEventListener('click', loaded(() => go(wanted, true)));
  root.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-action="close"]')) d.close(); }));
  // The card's top bar, for the mouse; the gear for the keyboard too.
  [button('settings'), $('[data-toggle]')].forEach(b => b.addEventListener('click', () => openSettings(settings.inert)));
  settings.addEventListener('keydown', e => { if (e.key === 'Escape') { button('settings').focus({ preventScroll: true }); openSettings(false); } });
  // The style sheet's treatments; the map sees the attribute change. Not remembered.
  root.querySelectorAll('input[name="mr-treatment"]').forEach(i => i.addEventListener('change', () => { root.dataset.treatment = $('input[name="mr-treatment"]:checked').value; }));
  styles.forEach(i => i.addEventListener('change', () => {
    style = root.dataset.lettering = i.value;
    map.setLettering(style);
    try { localStorage.setItem(STYLE_KEY, style); } catch (e) { /* for this visit only */ }
  }));
  document.addEventListener('visibilitychange', () => { if (round) round[document.hidden ? 'pause' : 'resume'](clock()); });
  window.addEventListener('resize', fit);
  if (document.fonts) document.fonts.ready.then(fit);
  begin();
})();
