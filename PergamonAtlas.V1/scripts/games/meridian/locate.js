// Country Quest's rules (pure: no page, no map, no timers; also runs in Node). One round
// asks for every country once, in random order; one answer each. The page is page.js.
//
//   const round = PergamonMeridian.locate.createRound(ids, { random, now })
//     ids       the countries that can be asked for and answered with (roster.js)
//     now       a round's clock, started here (ms; pass the same clock everywhere)
//   round.phase       'asking' → answer() → 'feedback' → advance() → 'asking' … 'done'
//   round.target      the id asked for (the last one, when done)
//   round.number, round.total       1 to total
//   round.answer(id, now)   → { target, chosen, correct }, and it counts; or { ignored }:
//                             'phase'      not being asked now
//                             'ineligible' not a country of this game
//                             'answered'   already asked, so it can't be the answer
//   round.advance()         to the next country, or to 'done'
//   round.end(now)          'done' at once, with what has been answered; the time stops
//   round.unanswered        how many were never answered (0 once all are)
//   round.results           Map: id → 'correct' | 'incorrect', of those asked so far
//   round.correct, round.incorrect, round.accuracy (0 to 1; null before the first answer)
//   round.streak, round.longest  right answers in a row: now, and the most in this round
//   round.elapsed(now), round.pause(now), round.resume(now)   the time stops with the last
//                             answer, and doesn't run while paused
//   formatTime(ms) → '4:07', '1:02:09';  formatAccuracy(a) → '83%', '–'
(function (root) {
  'use strict';
  function shuffle(list, random) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function createRound(ids, { random = Math.random, now = 0 } = {}) {
    const order = shuffle(new Set(ids), random), eligible = new Set(order), results = new Map();
    if (!order.length) throw new Error('A round needs countries');
    let at = 0, phase = 'asking', correct = 0, streak = 0, longest = 0, since = now, spent = 0;       // since: null while stopped
    const stop = t => { if (since !== null) { spent += Math.max(0, t - since); since = null; } };
    return {
      get phase() { return phase; },
      get target() { return order[at]; },
      get number() { return at + 1; },
      total: order.length,
      results,
      get correct() { return correct; },
      get incorrect() { return results.size - correct; },
      get unanswered() { return order.length - results.size; },
      get streak() { return streak; },
      get longest() { return longest; },
      get accuracy() { return results.size ? correct / results.size : null; },
      answer(id, t) {
        if (phase !== 'asking') return { ignored: 'phase' };
        if (!eligible.has(id)) return { ignored: 'ineligible' };
        if (results.has(id)) return { ignored: 'answered' };
        const target = order[at], right = id === target;
        results.set(target, right ? 'correct' : 'incorrect');
        if (right) correct++;
        streak = right ? streak + 1 : 0;
        longest = Math.max(longest, streak);
        phase = 'feedback';
        if (results.size === order.length) stop(t);
        return { target, chosen: id, correct: right };
      },
      advance() {
        if (phase !== 'feedback') return;
        if (at === order.length - 1) phase = 'done'; else { at++; phase = 'asking'; }
      },
      end(t) { stop(t); phase = 'done'; },
      elapsed: t => spent + (since === null ? 0 : Math.max(0, t - since)),
      pause: stop,
      resume(t) { if (since === null && phase !== 'done' && results.size < order.length) since = t; }
    };
  }
  function formatTime(ms) {
    const s = Math.floor(ms / 1000), two = n => String(n).padStart(2, '0'), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
  }
  // Rounded down, so that 100% means every one.
  const formatAccuracy = a => (a === null ? '–' : Math.floor(a * 100 + 1e-9) + '%');

  const api = { createRound, formatTime, formatAccuracy };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonMeridian = root.PergamonMeridian || {}; root.PergamonMeridian.locate = api; }
})(typeof window !== 'undefined' ? window : globalThis);
