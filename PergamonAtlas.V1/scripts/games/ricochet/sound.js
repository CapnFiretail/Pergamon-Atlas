// Ricochet's sounds, made with Web Audio as they are needed: no files. Quiet by
// design, and off for good once turned off (kept in this browser only).
//
//   createSound(key)   → { on, toggle(), play(name) }
//     names: the match's events (rules.js, powers.js) and 'win', 'draw', 'go'; one that
//     has no sound is let pass
//
// The audio starts with the first sound after a press (browsers ask for one).
// Where Web Audio or storage isn't available the game is simply silent or forgets.
(function (root) {
  'use strict';
  const VOLUME = 0.22;

  function createSound(key) {
    let on = true, ctx = null, out = null, hiss = null, lastTick = 0;
    try { on = root.localStorage.getItem(key) !== 'off'; } catch (e) { /* no storage */ }

    function ready() {
      if (!ctx) {
        const C = root.AudioContext || root.webkitAudioContext;
        if (!C) return false;
        try { ctx = new C(); } catch (e) { return false; }
        out = ctx.createGain(); out.gain.value = VOLUME; out.connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = hiss.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    function envelope(at, peak, time) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(peak, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + time);
      g.connect(out);
      return g;
    }
    function tone(type, from, to, time, peak, delay) {
      const at = ctx.currentTime + (delay || 0), o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(from, at);
      o.frequency.exponentialRampToValueAtTime(to, at + time);
      o.connect(envelope(at, peak, time));
      o.start(at); o.stop(at + time);
    }
    function noise(low, time, peak) {
      const at = ctx.currentTime, n = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      n.buffer = hiss; f.type = 'lowpass';
      f.frequency.setValueAtTime(low, at);
      f.frequency.exponentialRampToValueAtTime(80, at + time);
      n.connect(f); f.connect(envelope(at, peak, time));
      n.start(at, Math.random() * 0.3, time);
    }
    const SOUNDS = {
      fire() { tone('square', 240, 70, 0.1, 0.35); noise(2400, 0.09, 0.5); },
      ricochet() {
        if (ctx.currentTime - lastTick < 0.03) return;         // several at once are one
        lastTick = ctx.currentTime;
        tone('triangle', 1250 + Math.random() * 350, 620, 0.06, 0.28);
      },
      expire() { tone('sine', 320, 150, 0.08, 0.12); },
      destroy() { noise(1500, 0.6, 1.3); tone('sine', 150, 36, 0.5, 0.9); },
      spawn() { tone('sine', 880, 1175, 0.12, 0.1); },
      pickup() { tone('triangle', 587, 587, 0.08, 0.26); tone('triangle', 880, 880, 0.14, 0.26, 0.07); },
      special() { tone('triangle', 420, 1050, 0.18, 0.26); },
      ended() { tone('triangle', 520, 300, 0.16, 0.16); },
      absorb() { tone('sine', 900, 210, 0.3, 0.45); noise(5200, 0.16, 0.45); },
      deflect() { tone('triangle', 1900, 1300, 0.12, 0.3); },
      charge() { tone('sawtooth', 160, 900, 0.44, 0.12); },
      beam() { tone('sawtooth', 1400, 110, 0.3, 0.32); noise(4200, 0.2, 0.5); },
      mine() { tone('square', 180, 130, 0.06, 0.22); },
      fuse() { tone('square', 1100, 1100, 0.05, 0.22); tone('square', 1100, 1100, 0.05, 0.22, 0.1); },
      blast() { noise(1100, 0.45, 1.1); tone('sine', 120, 34, 0.4, 0.7); },
      breach() { noise(900, 0.25, 0.9); tone('square', 130, 50, 0.18, 0.35); },
      smoke() { noise(700, 0.5, 0.5); },
      swapping() { tone('sine', 300, 900, 0.5, 0.2); },
      switched() { tone('triangle', 1200, 500, 0.18, 0.3); },
      win() { [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.2, 0.32, 0.22 + i * 0.09)); },
      draw() { [440, 370].forEach((f, i) => tone('triangle', f, f, 0.22, 0.28, 0.22 + i * 0.13)); },
      go() { tone('triangle', 660, 880, 0.12, 0.25); }
    };
    return {
      get on() { return on; },
      toggle() {
        on = !on;
        try { root.localStorage.setItem(key, on ? 'on' : 'off'); } catch (e) { /* no storage */ }
        if (on) this.play('go');
        return on;
      },
      play(name) { if (on && SOUNDS[name] && ready()) SOUNDS[name](); }
    };
  }

  root.PergamonRicochet.sound = { createSound };
})(window);
