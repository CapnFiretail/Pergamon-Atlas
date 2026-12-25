// Chess Forge's pieces: an original set drawn for Pergamon Atlas (no outside
// artwork; the legacy page hot-linked Lichess's cburnett set, which is
// GPLv2+). Staunton-inspired silhouettes on a 45-unit grid: ivory pieces with
// a dark outline, ebony pieces with ivory detail lines.
//
//   PergamonChess.pieces.sprite()     an <svg> holding one <symbol> per piece
//                                     (#cf-wK … #cf-bP), added once to the page
//   PergamonChess.pieces.use(code)    an <svg> showing a piece ('K' white king,
//                                     'k' black king …); decorative (aria-hidden:
//                                     the square's label names the piece)
//   PergamonChess.pieces.NAMES        'K' → 'king' …
// Colours are the --cf-piece-* custom properties (styles/games/chess-forge.css).
(function (root) {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  const BASE = 'M9.5 39.5h26a1.6 1.6 0 0 0 1.6-1.6v-.9a2.1 2.1 0 0 0-2.1-2.1H10a2.1 2.1 0 0 0-2.1 2.1v.9a1.6 1.6 0 0 0 1.6 1.6z';
  // Each piece: body paths (filled, outlined) and detail strokes.
  const SHAPES = {
    p: {
      body: [
        'M17.6 20.2c0 4.6-3.6 8-5.6 14.7h21c-2-6.7-5.6-10.1-5.6-14.7z',
        'M16.2 20.6h12.6a1.2 1.2 0 0 0 0-2.4H16.2a1.2 1.2 0 0 0 0 2.4z',
        'M22.5 7.2a5.1 5.1 0 1 0 0 10.2 5.1 5.1 0 0 0 0-10.2z', BASE
      ],
      detail: []
    },
    r: {
      body: [
        'M14.4 34.9l1.6-15.6h13l1.6 15.6z',
        'M13.2 19.6h18.6v-2.8H13.2z',
        'M12.4 16.8V8.6h4.3v3h3.5v-3h4.6v3h3.5v-3h4.3v8.2z', BASE
      ],
      detail: ['M16.3 22.5h12.4', 'M15.6 31.6h13.8']
    },
    n: {
      body: [
        'M13.2 34.9c.2-5.6 3-9.3 7.4-12.8-2.4.2-4.4 1-6 2.6-1.4 1.4-3.6 1.3-4.4-.3-.9-1.8.1-3.4 1.5-5.1 2.6-3.1 5.4-5.8 6.7-9.1l.4-2.8 2.2 1.8 2-2.8 1 3.6c6 1.6 9.8 7 10.2 13.6.3 4.6-.6 8.3-1.8 11.3z',
        BASE
      ],
      detail: ['M15.2 19.6l1.1.4', 'M27.6 15.2c2 2.2 3.2 5.4 3.4 9.6']
    },
    b: {
      body: [
        'M15.6 34.9c.9-4.8 2.7-7.8 3.8-11.2h6.2c1.1 3.4 2.9 6.4 3.8 11.2z',
        'M17.4 24h10.2a1.2 1.2 0 0 0 0-2.4H17.4a1.2 1.2 0 0 0 0 2.4z',
        'M22.5 7.6c-4.8 3.4-7 7.6-6 13.9h12c1-6.3-1.2-10.5-6-13.9z',
        'M22.5 3.8a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8z', BASE
      ],
      detail: ['M24.9 11.2l-4.6 5.4']
    },
    q: {
      body: [
        'M14.6 34.9c1.5-5.8 2.6-9.8 3.1-13.6h9.6c.5 3.8 1.6 7.8 3.1 13.6z',
        'M15.9 22.2h13.2a1.3 1.3 0 0 0 0-2.6H15.9a1.3 1.3 0 0 0 0 2.6z',
        'M13.4 19.6L10.6 9.8l3.8 5.4 2.2-7.8 3 7 2.9-8.2 2.9 8.2 3-7 2.2 7.8 3.8-5.4-2.8 9.8z',
        'M10.6 8.1a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM16.6 5.7a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM22.5 4.4a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM28.4 5.7a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM34.4 8.1a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z',
        BASE
      ],
      detail: ['M16.6 30.6h11.8']
    },
    k: {
      body: [
        'M14.6 34.9c1.5-5.8 2.6-9.8 3.1-13.6h9.6c.5 3.8 1.6 7.8 3.1 13.6z',
        'M15.9 22.2h13.2a1.3 1.3 0 0 0 0-2.6H15.9a1.3 1.3 0 0 0 0 2.6z',
        'M14 19.6c-1.6-3.8-.4-7.8 3.4-8.6 2.4-.5 4.3.6 5.1 2.6.8-2 2.7-3.1 5.1-2.6 3.8.8 5 4.8 3.4 8.6z',
        'M21.3 2.8h2.4v2.7h2.7v2.4h-2.7v3.6h-2.4V7.9h-2.7V5.5h2.7z', BASE
      ],
      detail: ['M22.5 13.6v5.4', 'M16.6 30.6h11.8']
    }
  };
  const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

  function symbol(white, t) {
    const sym = document.createElementNS(SVG, 'symbol');
    sym.id = `cf-${white ? 'w' : 'b'}${t.toUpperCase()}`;
    sym.setAttribute('viewBox', '0 0 45 45');
    const shape = SHAPES[t];
    const fill = white ? 'var(--cf-piece-light)' : 'var(--cf-piece-dark)';
    const line = white ? 'var(--cf-piece-light-line)' : 'var(--cf-piece-dark-line)';
    const detail = white ? 'var(--cf-piece-light-line)' : 'var(--cf-piece-dark-detail)';
    for (const d of shape.body) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', fill);
      p.setAttribute('stroke', line);
      p.setAttribute('stroke-width', '1.4');
      p.setAttribute('stroke-linejoin', 'round');
      sym.appendChild(p);
    }
    for (const d of shape.detail) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', detail);
      p.setAttribute('stroke-width', '1.3');
      p.setAttribute('stroke-linecap', 'round');
      sym.appendChild(p);
    }
    if (t === 'n') {                                         // the eye
      const eye = document.createElementNS(SVG, 'circle');
      eye.setAttribute('cx', '19.6'); eye.setAttribute('cy', '13.4'); eye.setAttribute('r', '1.2');
      eye.setAttribute('fill', detail);
      sym.appendChild(eye);
    }
    return sym;
  }
  let made = null;
  function sprite() {
    if (made) return made;
    made = document.createElementNS(SVG, 'svg');
    made.setAttribute('aria-hidden', 'true');
    made.setAttribute('focusable', 'false');
    made.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    for (const white of [true, false]) for (const t of 'kqrbnp') made.appendChild(symbol(white, t));
    document.body.appendChild(made);
    return made;
  }
  function use(code) {
    const white = code === code.toUpperCase();
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'cf-piece');
    svg.setAttribute('viewBox', '0 0 45 45');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const u = document.createElementNS(SVG, 'use');
    u.setAttribute('href', `#cf-${white ? 'w' : 'b'}${code.toUpperCase()}`);
    svg.appendChild(u);
    return svg;
  }

  (root.PergamonChess = root.PergamonChess || {}).pieces = { sprite, use, NAMES };
})(window);
