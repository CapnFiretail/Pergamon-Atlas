// Chess Forge's engine thread: runs Atlas AI (engine.js) off the page's main
// thread, so the board, clocks and buttons stay responsive while it thinks.
// Same-origin classic worker: the game pages' CSP allows it through
// script-src 'self' (vercel.json); nothing is fetched from elsewhere.
//
//   in   { id, fen, fens, level, seed }   the position, the game's earlier
//                                         positions (repetition), the level
//   out  { id, move: { from, to, promo } | null }
// game.js ignores any answer whose id isn't the one it is waiting for (a new
// game, an undo or a finished game makes an answer stale).
/* global importScripts */
importScripts('/scripts/games/chess-forge/rules.js', '/scripts/games/chess-forge/engine.js');
self.onmessage = e => {
  const { id, fen, fens, level, seed } = e.data;
  const R = self.PergamonChess.rules, E = self.PergamonChess.engine;
  let x = (seed >>> 0) || 1;
  const rand = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const m = E.choose(R.fromFEN(fen), { level, rand, fens });
  self.postMessage({ id, move: m ? { from: m.from, to: m.to, promo: m.promo } : null });
};
