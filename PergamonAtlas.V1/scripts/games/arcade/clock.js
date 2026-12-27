// The arcade games' clock (Snake, Breakout, Pong, Ember & Tide, Ricochet): one fixed-step loop on
// animation frames. Knows nothing about the game: it calls onTick once per step
// and onFrame once per drawn frame. Each page owns one clock for its whole
// life; the tests (tests/games/snake.test.mjs, ember-and-tide.test.mjs) drive it with a
// fake frame scheduler.
//
//   createClock({ onTick, onFrame?, raf?, caf?, maxSteps? })
//     raf, caf    the frame scheduler (requestAnimationFrame and
//                 cancelAnimationFrame by default); raf(cb) calls cb(time in ms)
//     maxSteps    the most steps one frame may run (default 2): Snake's few
//                 big steps use 2; the physics games take many small steps
//                 (8 ms) and allow more, so a 30 Hz screen keeps real time
//   clock.start(ms)   (re)start from zero, one step every `ms`. Whatever ran
//                     before is cancelled first: there is only ever one loop.
//   clock.pause()     stop stepping; the partial step is kept
//   clock.resume()    carry on from where it paused. The time spent paused (or
//                     in a hidden tab, where the page pauses it) never counts.
//   clock.stop()      stop for good, until the next start
//   clock.state       'stopped' | 'running' | 'paused'
//   clock.pending()   frames scheduled: 0 or 1
//
// Timing is independent of the display's refresh rate: steps follow elapsed
// time, not frames. A late frame advances at most maxSteps steps, and any
// longer gap (a stall, a busy main thread) is dropped rather than replayed, so
// nothing jumps after a hitch.
(function (root) {
  'use strict';
  const MAX_STEPS_PER_FRAME = 2;

  function createClock(opts) {
    const o = opts || {};
    const raf = o.raf || (cb => root.requestAnimationFrame(cb));
    const caf = o.caf || (id => root.cancelAnimationFrame(id));
    const maxSteps = o.maxSteps || MAX_STEPS_PER_FRAME;
    let state = 'stopped', step = 100, acc = 0, last = null, id = null, gen = 0;

    function cancel() { if (id !== null) { caf(id); id = null; } }
    function request(g) {
      id = raf(t => {
        id = null;
        if (g !== gen || state !== 'running') return;
        if (last === null) last = t;
        acc += Math.max(0, t - last);
        last = t;
        let n = 0;
        while (acc >= step && n < maxSteps) {
          acc -= step; n++;
          o.onTick();
          if (g !== gen || state !== 'running') return;   // the step ended or restarted the game
        }
        if (acc >= step) acc = acc % step;                  // drop what can't be shown
        if (o.onFrame) o.onFrame();
        if (g === gen && state === 'running') request(g);
      });
    }

    const clock = {
      get state() { return state; },
      pending: () => (id === null ? 0 : 1),
      start(ms) {
        cancel();
        gen++;
        step = ms; acc = 0; last = null; state = 'running';
        request(gen);
      },
      pause() {
        if (state !== 'running') return;
        cancel();
        gen++;
        state = 'paused';
      },
      resume() {
        if (state !== 'paused') return;
        gen++;
        last = null;                                        // the pause doesn't count
        state = 'running';
        request(gen);
      },
      stop() {
        cancel();
        gen++;
        state = 'stopped';
      }
    };
    return clock;
  }

  const api = { createClock };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonArcade = root.PergamonArcade || {}; root.PergamonArcade.clock = api; }
})(typeof window !== 'undefined' ? window : globalThis);
