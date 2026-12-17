// Snake rules: classic Snake on a fixed landscape field. No DOM and no timing:
// the page (game.js) steps it on the clock (clock.js); the tests
// (tests/games/snake.test.mjs) step it directly. Every function returns a new
// state and leaves the one it was given alone.
//
//   COLS, ROWS     the field: 24 × 15 squares, the same at every screen size
//   SPEEDS         milliseconds per step: slow, medium, fast. Fixed for the
//                  whole game; eating never speeds the snake up.
//   POINTS         score per food (10, as before, so earlier best scores stand)
//   create(rand?, cols?, rows?)
//                  a new game: a snake of 3 heading right on the middle row,
//                  food on a free square, score 0
//   steer(s, dir)  queue a turn ('up', 'down', 'left' or 'right'). Up to two
//                  turns wait, so quick presses between steps all count. A turn
//                  is ignored if it repeats the last queued direction or
//                  reverses it (the snake can't fold back on itself), or if the
//                  game is over.
//   step(s, rand?) one move: the next queued turn is taken, the head advances.
//                  Hitting a wall or the body ends the game (s.over 'wall' or
//                  'self'); the tail's square is free to enter, since the tail
//                  moves on, unless the snake is growing. Eating grows the snake
//                  by one, adds POINTS and places new food on a free square
//                  (s.ate is true for that step). When no square is free the
//                  board is full: s.over 'full', a win.
//   freeCells(s)   the squares the snake doesn't cover
//   rand           () => [0, 1), Math.random by default; tests pass their own
//
// Works in the browser (window.PergamonSnake.rules) and in Node.
(function (root) {
  'use strict';

  const COLS = 24, ROWS = 15;
  const SPEEDS = { slow: 180, medium: 125, fast: 85 };
  const POINTS = 10;
  const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const MAX_QUEUE = 2;

  const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor((rand || Math.random)() * list.length))];

  function freeCells(s) {
    const taken = new Set(s.snake.map(p => p.y * s.cols + p.x));
    const out = [];
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (!taken.has(y * s.cols + x)) out.push({ x, y });
    return out;
  }

  function create(rand, cols, rows) {
    const c = cols || COLS, r = rows || ROWS;
    const y = Math.floor(r / 2), x = Math.max(2, Math.floor(c / 3));
    const s = {
      cols: c, rows: r,
      snake: [{ x, y }, { x: x - 1, y }, { x: x - 2, y }],
      dir: 'right', queue: [], food: null, score: 0, eaten: 0, steps: 0, ate: false, over: null
    };
    const free = freeCells(s);
    s.food = free.length ? pick(free, rand) : null;
    return s;
  }

  function steer(s, dir) {
    if (s.over || !VEC[dir]) return s;
    const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
    if (dir === last || dir === OPPOSITE[last] || s.queue.length >= MAX_QUEUE) return s;
    return Object.assign({}, s, { queue: s.queue.concat(dir) });
  }

  function step(s, rand) {
    if (s.over) return s;
    const queue = s.queue.slice();
    const dir = queue.length ? queue.shift() : s.dir;
    const [dx, dy] = VEC[dir];
    const head = { x: s.snake[0].x + dx, y: s.snake[0].y + dy };
    const next = Object.assign({}, s, { dir, queue, steps: s.steps + 1, ate: false });
    if (head.x < 0 || head.x >= s.cols || head.y < 0 || head.y >= s.rows) return Object.assign(next, { over: 'wall' });
    const eats = !!s.food && head.x === s.food.x && head.y === s.food.y;
    const body = eats ? s.snake : s.snake.slice(0, -1);   // the tail moves on unless growing
    if (body.some(p => p.x === head.x && p.y === head.y)) return Object.assign(next, { over: 'self' });
    next.snake = [head].concat(body);
    if (eats) {
      next.ate = true;
      next.score = s.score + POINTS;
      next.eaten = s.eaten + 1;
      const free = freeCells(next);
      next.food = free.length ? pick(free, rand) : null;
      if (!free.length) next.over = 'full';
    }
    return next;
  }

  const api = { COLS, ROWS, SPEEDS, POINTS, create, steer, step, freeCells };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.PergamonSnake = root.PergamonSnake || {}; root.PergamonSnake.rules = api; }
})(typeof window !== 'undefined' ? window : globalThis);
