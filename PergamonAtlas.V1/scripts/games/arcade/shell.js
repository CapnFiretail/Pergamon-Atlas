// The arcade games' shell (Snake, Breakout, Pong, Ember & Tide, Ricochet): the parts of the page
// around the game that every arcade game handles the same way, on the arcade
// workspace's markup (styles/arcade-workspace.css). The game keeps its own
// phases, rules, drawing and controls; the shell does the plumbing.
//
//   createShell({ root, id, title, phase, pause, resume })
//     root        the page's [data-game] element
//     id, title   the game's record id and fallback title: the compact Page
//                 Heading is drawn from the record (data/entries.js)
//     phase()     the game's phase now: 'playing' and 'paused' are the ones
//                 the shell acts on; anything else is between games
//     pause(), resume()
//                 called by the pause button, Space or P (unless a button has
//                 focus), Escape (pauses), leaving the tab (pauses) and
//                 opening Settings (pauses)
//
//   shell.title                   the game's name, from its record
//   shell.card(c | null)          the card over the field: { title, text,
//                                 play, restart } (restart: show Restart), or
//                                 null for none while playing
//   shell.onPlay(fn), onRestart   the card's buttons
//   shell.sync()                  the bar's pause button (enabled only in a
//                                 game; Resume when paused) and the field's
//                                 .is-playing (it keeps swipes and drags off
//                                 the page only while playing)
//   shell.keys(fn)                fn(event, { control }) gets each key meant
//                                 for the game first; return true when it was
//                                 used (the shell stops its default action),
//                                 'pass' to leave it alone entirely (e.g.
//                                 arrows between games keep scrolling).
//                                 Keys reach the game only when focus is on the
//                                 page itself or inside the game, never in the
//                                 site's other controls; in Settings only
//                                 Escape (close) is handled. Keys the game
//                                 doesn't use fall to the pause keys.
//   shell.onKeyUp(fn)             every key release (held keys must always
//                                 be let go), and onBlur(fn) when the window
//                                 loses focus
//   shell.fit(canvas, fn)         keeps the canvas's pixels at the field's size
//                                 × device pixel ratio (up to 3); fn(W, H)
//   shell.onTheme(fn)             mode or palette changed: reread colours
//   shell.colors(prefix, names)   the field's CSS custom properties
//                                 (--<prefix>-<name>) as an object
//   shell.announce(text)          the polite live region
//   shell.focusField(), focusPlay()
//   shell.settings                { open(), close(returnFocus) } when the bar
//                                 has a Settings button
//
// Markup: .arcade-workspace, .arcade-field, [data-overlay] with
// [data-overlay-title] and [data-overlay-text], buttons
// [data-action="play|restart|pause|settings"], the pause button's two
// [data-icon="pause|resume"] icons, .arcade-popover, [data-announce].
(function (root) {
  'use strict';

  function createShell(o) {
    const el = o.root;
    const $ = sel => el.querySelector(sel);
    const shellEl = $('.arcade-workspace');
    const field = $('.arcade-field');
    const overlay = $('[data-overlay]');
    const cardTitle = $('[data-overlay-title]');
    const cardText = $('[data-overlay-text]');
    const playBtn = $('[data-action="play"]');
    const restartBtn = $('[data-action="restart"]');
    const pauseBtn = $('[data-action="pause"]');
    const settingsBtn = $('[data-action="settings"]');
    const popover = $('.arcade-popover');
    const announcer = $('[data-announce]');

    // Heading: the game's record names it.
    const C = root.PergamonComponents;
    const lib = root.PergamonGameLibrary;
    const record = lib && lib.games && lib.games[o.id];
    const title = (record && record.name) || o.title;
    const slot = $('[data-slot="heading"]');
    if (C && C.pageHeading && slot) {
      const heading = C.pageHeading({ level: 1, variant: 'compact' });
      heading.apply({ title, emblem: 'games' });
      slot.replaceWith(heading.element);
    }

    const inGame = () => o.phase() === 'playing' || o.phase() === 'paused';

    // ── The card over the field ───────────────────────────────────────────
    function card(c) {
      overlay.hidden = !c;
      if (!c) return;
      cardTitle.textContent = c.title;
      cardText.textContent = c.text;
      playBtn.textContent = c.play;
      if (restartBtn) restartBtn.hidden = !c.restart;
    }
    function sync() {
      const paused = o.phase() === 'paused';
      if (pauseBtn) {
        pauseBtn.disabled = !inGame();
        pauseBtn.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
        const p = pauseBtn.querySelector('[data-icon="pause"]'), r = pauseBtn.querySelector('[data-icon="resume"]');
        if (p) p.hidden = paused;
        if (r) r.hidden = !paused;
      }
      field.classList.toggle('is-playing', o.phase() === 'playing');
    }
    const togglePause = () => { if (o.phase() === 'playing') o.pause(); else if (o.phase() === 'paused') o.resume(); };
    if (pauseBtn) pauseBtn.addEventListener('click', togglePause);

    // ── Settings ──────────────────────────────────────────────────────────
    let settings = null;
    if (settingsBtn && popover) {
      settings = {
        open() {
          if (o.phase() === 'playing') o.pause();
          popover.hidden = false;
          settingsBtn.setAttribute('aria-expanded', 'true');
          const checked = popover.querySelector('input:checked');
          if (checked) checked.focus({ preventScroll: true });
        },
        close(returnFocus) {
          if (popover.hidden) return;
          popover.hidden = true;
          settingsBtn.setAttribute('aria-expanded', 'false');
          if (returnFocus) settingsBtn.focus({ preventScroll: true });
        },
        get isOpen() { return !popover.hidden; }
      };
      settingsBtn.addEventListener('click', () => { if (popover.hidden) settings.open(); else settings.close(true); });
      document.addEventListener('pointerdown', e => {
        if (!popover.hidden && !popover.contains(e.target) && !settingsBtn.contains(e.target)) settings.close(false);
      });
    }

    // ── Keyboard, scoped to the game ──────────────────────────────────────
    let keyFn = null;
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      const onPage = t === document.body || t === document.documentElement;
      if (!onPage && !shellEl.contains(t)) return;           // the site's other controls keep their keys
      if (popover && popover.contains(t)) {
        if (e.key === 'Escape' && settings) { e.preventDefault(); settings.close(true); }
        return;                                               // radios keep their arrows
      }
      const control = t !== field && /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(t.tagName);
      const used = keyFn ? keyFn(e, { control }) : false;
      if (used === 'pass') return;
      if (used) { e.preventDefault(); return; }
      if (e.key === 'Escape' && o.phase() === 'playing') { e.preventDefault(); o.pause(); return; }
      const isPause = e.key === ' ' || e.key === 'p' || e.key === 'P';
      if (!isPause || control) return;                        // a focused button answers Space itself
      if (inGame()) { e.preventDefault(); togglePause(); }
    });

    // ── Leaving the tab pauses ────────────────────────────────────────────
    document.addEventListener('visibilitychange', () => { if (document.hidden && o.phase() === 'playing') o.pause(); });

    // ── Canvas size and colours ───────────────────────────────────────────
    function fit(canvas, fn) {
      function resize() {
        const dpr = Math.min(root.devicePixelRatio || 1, 3);
        const W = Math.max(1, Math.round(field.clientWidth * dpr));
        const H = Math.max(1, Math.round(field.clientHeight * dpr));
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        fn(W, H);
      }
      if (root.ResizeObserver) new root.ResizeObserver(resize).observe(field);
      root.addEventListener('resize', resize);
      resize();
    }
    function onTheme(fn) {
      new root.MutationObserver(fn).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-palette'] });
    }
    function colors(prefix, names) {
      const cs = getComputedStyle(field);
      const out = {};
      names.forEach(n => { out[n.replace(/-(\w)/g, (m, c) => c.toUpperCase())] = cs.getPropertyValue(`--${prefix}-${n}`).trim(); });
      return out;
    }

    return {
      title, field, settings,
      card, sync,
      onPlay(fn) { playBtn.addEventListener('click', fn); },
      onRestart(fn) { if (restartBtn) restartBtn.addEventListener('click', fn); },
      keys(fn) { keyFn = fn; },
      onKeyUp(fn) { document.addEventListener('keyup', fn); },
      onBlur(fn) { root.addEventListener('blur', fn); },
      fit, onTheme, colors,
      announce(text) { if (announcer) announcer.textContent = text; },
      focusField() { field.focus({ preventScroll: true }); },
      focusPlay() {
        const a = document.activeElement;
        if (shellEl.contains(a) || a === document.body) playBtn.focus({ preventScroll: true });
      }
    };
  }

  const api = { createShell };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonArcade = root.PergamonArcade || {}; root.PergamonArcade.shell = api; }
})(typeof window !== 'undefined' ? window : globalThis);
