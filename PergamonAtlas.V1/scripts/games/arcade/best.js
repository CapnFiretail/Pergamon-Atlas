// The arcade games' personal best, kept in this browser only (localStorage).
// Nothing is sent anywhere and there are no accounts or leaderboards.
//
//   createBest(key)          one game's best under `key`: Snake uses the key it
//                            has always used, 'sn-hi', so earlier bests carry
//                            over; Breakout uses 'pa-breakout-best'
//   read(storage?)          the stored best: a whole number of 0 or more. Missing,
//                           unreadable or nonsense values, and storage that
//                           can't be used (private modes, blocked cookies), read
//                           as 0.
//   write(score, storage?)  store `score` if it beats the stored best; true if it
//                           did. Fails quietly (false) when storage can't be used.
//   KEY                     the key
//
// storage defaults to window.localStorage; tests pass their own.
(function (root) {
  'use strict';
  const MAX = 1e9;

  function createBest(KEY) {
    function store(s) {
      if (s) return s;
      try { return root.localStorage || null; } catch (e) { return null; }
    }

    function read(storage) {
      try {
        const s = store(storage);
        const raw = s && s.getItem(KEY);
        if (raw === null || raw === undefined || !/^\s*\d{1,10}\s*$/.test(String(raw))) return 0;
        const n = parseInt(raw, 10);
        return Number.isFinite(n) && n >= 0 && n <= MAX ? n : 0;
      } catch (e) {
        return 0;
      }
    }

    function write(score, storage) {
      if (!Number.isInteger(score) || score <= 0 || score > MAX) return false;
      if (score <= read(storage)) return false;
      try {
        const s = store(storage);
        if (!s) return false;
        s.setItem(KEY, String(score));
        return true;
      } catch (e) {
        return false;
      }
    }

    return { KEY, read, write };
  }

  const api = { createBest };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonArcade = root.PergamonArcade || {}; root.PergamonArcade.best = api; }
})(typeof window !== 'undefined' ? window : globalThis);
