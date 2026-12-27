// The globe on Meridian's cards: the world seen from afar. Before a Quest its places are in gold,
// within a compass's marks, and all land is until one is chosen; on the results, they are in the
// colours of their answers.
// It can be turned by hand.
// It is drawn from the map's own outlines, as an SVG that the style sheet colours
// (.mr-globe-* in styles/games/meridian.css), so a new theme needs nothing from here.
//
//   const globe = PergamonMeridian.createGlobe(host, { record })
//       record: the results' globe, which colours the answers; without it, the start card's
//   globe.show({ at: [lon, lat, scale], ids, world, parts, marks, whole })
//       turns to `at` from where it is (at once with reduced motion). scale: 1 is the whole globe,
//       more is nearer. ids: the Quest's shapes. world, parts: map.outlines(): the world's, and
//       those of a country whose parts are the Quest, for the borders within it. marks: a Map, id →
//       'correct' | 'incorrect' (locate.js: round.results), of those to colour. whole: all land as the Quest's (data-whole on the host).
//       The host has data-rest once that turn is over.
//
//   Turning: a drag on the sphere turns it under the pointer, any way; let go, it runs on and slows
//   down. Left alone it goes slowly round its own axis (IDLE). Only the sphere turns: its light and
//   what is about it stay. With reduced motion it follows the hand and does nothing else. Out of
//   sight nothing is drawn. The drag and the run-on are adapted from the globe studies' arcball.
(function () {
  'use strict';
  const NS = window.PergamonMeridian = window.PergamonMeridian || {};
  if (!NS.geo) return;
  const RAD = Math.PI / 180, R = 100, SMALL = 1.5;                 // SMALL: a place smaller than this is a point
  const FINE = 0.0015, LONG = 3;                                   // an outline's points: left out if it stays this near without (radii); added along a line longer than LONG (degrees)
  const IDLE = { after: 1900, ease: 1450, speed: 2.75, every: 30 };   // ms, ms, degrees a second, ms between drawings
  const SLOW = 3.8, FASTEST = 8, STILL = 0.02;                     // the run-on: how it slows (per second), and speeds in radians a second
  const TAP = 4;                                                   // px: a press that moves less than this doesn't stop a turn to a Quest
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), half = d => ((d % 360) + 540) % 360 - 180;
  const svg = (name, attrs, into) => { const e = document.createElementNS('http://www.w3.org/2000/svg', name); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); into.append(e); return e; };

  // ── On the sphere ───────────────────────────────────────────────────────
  const onSphere = (lon, lat) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const placeOf = ([x, y, z]) => [Math.atan2(y, x) / RAD, Math.asin(clamp(z, -1, 1)) / RAD];
  // Without the points that make no difference to be seen (Douglas-Peucker).
  function thin(line) {
    const keep = new Uint8Array(line.length), todo = [[0, line.length - 1]];
    keep[0] = keep[line.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), p = line[a], q = line[b], u = q[0] - p[0], v = q[1] - p[1], w = q[2] - p[2], l = u * u + v * v + w * w;
      let far = FINE * FINE, at = 0;
      for (let i = a + 1; i < b; i++) {
        const x = line[i][0] - p[0], y = line[i][1] - p[1], z = line[i][2] - p[2], t = l ? clamp((x * u + y * v + z * w) / l, 0, 1) : 0, d = (x - t * u) ** 2 + (y - t * v) ** 2 + (z - t * w) ** 2;
        if (d > far) { far = d; at = i; }
      }
      if (at) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return line.filter((_, i) => keep[i]);
  }
  // A line of the map (x, y, x, y…) as points on the sphere; a long one follows its parallel.
  function lifted(p) {
    const out = []; let last = null;
    for (let i = 0; i < p.length; i += 2) {
      const { lon, lat } = NS.geo.unproject(p[i], p[i + 1]), by = last ? half(lon - last[0]) : 0, n = last ? Math.ceil(Math.max(Math.abs(by), Math.abs(lat - last[1])) / LONG) : 1;
      for (let j = 1; j < n; j++) out.push(onSphere(last[0] + by * j / n, last[1] + (lat - last[1]) * j / n));
      out.push(onSphere(lon, lat)); last = [lon, lat];
    }
    return thin(out);
  }

  let grid = null;                       // meridians and parallels, every 30 and 20 degrees
  const graticule = () => grid || (grid = [
    ...Array.from({ length: 12 }, (_, i) => Array.from({ length: 33 }, (_, j) => onSphere(i * 30, j * 5 - 80))),
    ...[-60, -40, -20, 0, 20, 40, 60].map(lat => Array.from({ length: 73 }, (_, j) => onSphere(j * 5, lat)))]);

  // The states that the map shows in frames, where they really are: these rings of the country.
  const APART = { 'US-AK': ([lon, lat]) => lat > 50 && (lon < -129 || lon > 170), 'US-HI': ([lon, lat]) => lat < 30 && lon < -150 };

  // ── How it is turned ────────────────────────────────────────────────────
  // A pose is [lon, lat, scale, roll]: over what it is seen from, and how far north leans to the
  // left (degrees). As a matrix, its rows are to the right, up and towards the eye.
  function matrix([lon, lat, , roll]) {
    const a = lon * RAD, b = lat * RAD, c = roll * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cr = Math.cos(c), sr = Math.sin(c);
    const e = [-sa, ca, 0], n = [-ca * sb, -sa * sb, cb];
    return [...e.map((v, i) => v * cr - n[i] * sr), ...e.map((v, i) => v * sr + n[i] * cr), ca * cb, sa * cb, sb];
  }
  function poseOf(m, scale) {
    const [lon, lat] = placeOf([m[6], m[7], m[8]]), e = [-Math.sin(lon * RAD), Math.cos(lon * RAD)];
    return [lon, lat, scale, Math.atan2(m[3] * e[0] + m[4] * e[1], m[0] * e[0] + m[1] * e[1]) / RAD];
  }
  function rotated(m, [x, y, z], angle) {
    const c = Math.cos(angle), s = Math.sin(angle), v = 1 - c, r = [c + x * x * v, x * y * v - z * s, x * z * v + y * s, y * x * v + z * s, c + y * y * v, y * z * v - x * s, z * x * v - y * s, z * y * v + x * s, c + z * z * v];
    return m.map((_, i) => { const j = i - i % 3, k = i % 3; return r[j] * m[k] + r[j + 1] * m[k + 3] + r[j + 2] * m[k + 6]; });
  }
  // The point of the sphere under the pointer (in radii); beyond its edge, further round it.
  function under(x, y) {
    const d = Math.hypot(x, y);
    if (d <= 1) return [x, y, Math.sqrt(1 - d * d)];
    const a = Math.min(1.4, d - 1);
    return [x / d * Math.cos(a), y / d * Math.cos(a), -Math.sin(a)];
  }

  let made = 0;
  NS.createGlobe = function (host, { record = false } = {}) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)'), TURN = 1100;      // ms
    const id = `mr-globe-${++made}-`, path = n => svg('path', { class: 'mr-globe-' + n }, disc);
    const root = svg('svg', { viewBox: record ? '-101 -101 202 202' : '-109 -109 218 218', focusable: 'false' }, host);
    svg('circle', { r: R }, svg('clipPath', { id: id + 'disc' }, root));
    svg('circle', { r: R, class: 'mr-globe-sea' }, root);
    const disc = svg('g', { 'clip-path': `url(#${id}disc)` }, root), lines = path('lines'), land = path('land'), quest = path('quest');
    const right = record && path('right'), wrong = record && path('wrong'), borders = path('borders');
    const shade = svg('radialGradient', { id: id + 'shade', cx: 0.42, cy: 0.38, r: 0.64 }, root);      // round, lit from the upper left
    svg('stop', { offset: 0.5, class: 'mr-globe-near' }, shade); svg('stop', { offset: 1, class: 'mr-globe-far' }, shade);
    svg('circle', { r: R, class: 'mr-globe-shade', fill: `url(#${id}shade)` }, root);
    svg('circle', { r: R, class: 'mr-globe-rim' }, root);
    // The compass's marks: 50, which stay while the globe turns.
    if (!record) svg('circle', { r: 106, class: 'mr-globe-ticks', 'stroke-width': 4, pathLength: 5000, 'stroke-dasharray': '9 91', 'stroke-dashoffset': 4.5 }, root);
    const grip = svg('circle', { r: R, class: 'mr-globe-grip' }, root);

    // ── Drawing ───────────────────────────────────────────────────────────
    let pose = null, marks = null, places = null, shapes = null, inner = [], lit = null;
    const outlines = new Map();          // a level → its shapes and borders on the sphere
    // A ring, with the cap it lies in: its middle, and how far behind the horizon that must be for none of it to show.
    function capped(ring) {
      const c = ring.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]), n = Math.hypot(...c) || 1, mid = c.map(v => v / n), near = Math.min(...ring.map(p => p[0] * mid[0] + p[1] * mid[1] + p[2] * mid[2]));
      return Object.assign(ring, { mid, gone: near > 0 ? -Math.sqrt(1 - Math.min(1, near) ** 2) : -2 });
    }
    function raise(L) {
      const framed = new Set(L.shapes.filter(s => APART[s.id]).flatMap(s => s.border));      // where the map's frames are, not where they belong
      if (!outlines.has(L)) outlines.set(L, { shapes: L.shapes.filter(s => s.id || !record).map(s => ({ id: s.id, rings: s.polygons.map(p => capped(lifted(p.rings()[0]))) })), borders: L.border.filter(a => !framed.has(a)).map(a => lifted(L.arcs[a].points)) });
      return outlines.get(L);
    }
    function draw() {
      const [a, b, c, e, f, g, h, i, j] = matrix(pose), r = R * pose[2];
      const put = (x, y) => (x * r).toFixed(1) + ' ' + (-y * r).toFixed(1);
      const open = list => { let d = ''; list.forEach(l => { let on = false; l.forEach(([x, y, z]) => { if (h * x + i * y + j * z > 0) { d += (on ? 'L' : 'M') + put(a * x + b * y + c * z, e * x + f * y + g * z); on = true; } else on = false; }); }); return d; };
      // What lies beyond the horizon is drawn along it.
      const closed = (rings, points) => {
        let d = '';
        rings.forEach(ring => {
          const m = ring.mid;
          if (h * m[0] + i * m[1] + j * m[2] < ring.gone) return;
          let seen = false, x0 = 9, y0 = 9, x1 = -9, y1 = -9, s = '', mx = 0, my = 0;
          for (let k = 0; k < ring.length; k++) {
            const [px, py, pz] = ring[k]; let x = a * px + b * py + c * pz, y = e * px + f * py + g * pz;
            if (h * px + i * py + j * pz > 0) seen = true; else { const n = Math.hypot(x, y) || 1; x /= n; y /= n; }
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            mx += x; my += y; s += (k ? 'L' : 'M') + put(x, y);
          }
          if (!seen) return;
          if (Math.max(x1 - x0, y1 - y0) * r > SMALL) d += s + 'Z';
          else if (points) d += `M${put(mx / ring.length, my / ring.length)}m-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0`;
        });
        return d;
      };
      const some = list => list.map(s => closed(s.rings.slice(0, 1), true) + closed(s.rings.slice(1))).join('');
      lines.setAttribute('d', open(graticule()));
      const others = shapes.filter(s => !lit.has(s.id));
      land.setAttribute('d', record ? others.map(s => closed(s.rings)).join('') : some(others));      // all of the world on the start card, the smallest too
      quest.setAttribute('d', some(shapes.filter(s => lit.has(s.id))));
      if (record) [[right, 'correct'], [wrong, 'incorrect']].forEach(([p, as]) => p.setAttribute('d', some(places.filter(s => marks && marks.get(s.id) === as))));
      borders.setAttribute('d', open(inner));
    }

    // ── Moving ────────────────────────────────────────────────────────────
    // One loop, for as long as it is in sight and there is something to do.
    let seen = false, frameOf = 0, drawn = 0, dirty = false, left = 0;     // left: when it was last touched, or came to rest
    let turn = null, hand = null, run = null, size = null;      // the turn to a Quest, the pointer that holds it, the run-on, the scale it was still to reach when a hand took over
    const wake = () => { if (!frameOf && seen && pose) frameOf = requestAnimationFrame(tick); };
    function arrive() { pose = turn.to; turn = null; dirty = true; left = performance.now(); host.dataset.rest = ''; }
    function tick(t) {
      frameOf = 0;
      const still = reduce.matches, dt = clamp((t - drawn) / 1000, 0, 0.12);
      if (still) run = null;
      if (turn) {
        if (turn.start === null) turn.start = t;
        if (hand) hand.at = null;             // it has moved under the hand
        const e = still ? 1 : 1 - Math.pow(1 - clamp((t - turn.start) / TURN, 0, 1), 4);
        if (e < 1) { pose = turn.from.map((v, k) => v + turn.by[k] * e); dirty = true; } else arrive();
      } else if (!hand && run) {
        const k = Math.exp(-SLOW * dt);
        pose = poseOf(rotated(matrix(pose), run.axis, run.speed * (1 - k) / SLOW), pose[2]); dirty = true; left = t;
        if ((run.speed *= k) < STILL) run = null;
      } else if (!hand && !still && t - left > IDLE.after && t - drawn >= IDLE.every) {
        const e = clamp((t - left - IDLE.after) / IDLE.ease, 0, 1);
        pose = [half(pose[0] + IDLE.speed * dt * e * e * (3 - 2 * e)), pose[1], pose[2], pose[3]]; dirty = true;
      }
      if (size !== null) {
        const d = size - pose[2], near = still || Math.abs(d) < 0.002;
        pose = [pose[0], pose[1], near ? size : pose[2] + d * (1 - Math.exp(-7 * dt)), pose[3]]; dirty = true;
        if (near) size = null;
      }
      if (dirty) { draw(); dirty = false; drawn = t; } else if (t - left <= IDLE.after) drawn = t;
      if (turn || run || !still) wake();
    }
    // Out of sight: a turn is over, a hand lets go, and nothing more is drawn until it is back.
    new IntersectionObserver(all => {
      seen = all[all.length - 1].isIntersecting;
      if (seen) { drawn = performance.now(); wake(); return; }
      cancelAnimationFrame(frameOf); frameOf = 0; run = null;
      if (hand) release();
      if (turn) arrive();
      if (size !== null) { pose[2] = size; size = null; dirty = true; }
      if (dirty) { draw(); dirty = false; }
    }).observe(host);
    reduce.addEventListener('change', wake);

    // ── By hand ───────────────────────────────────────────────────────────
    const pointed = e => { const b = grip.getBoundingClientRect(), r = b.width / 2 * pose[2]; return under((e.clientX - b.left - b.width / 2) / r, (b.top + b.height / 2 - e.clientY) / r); };
    function release() { hand = null; host.classList.remove('is-held'); left = performance.now(); wake(); }
    // The page doesn't scroll under a finger on the sphere (touch-action isn't heeded on a shape of an SVG).
    grip.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    grip.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || hand || !pose) return;
      e.preventDefault();
      run = null;
      hand = { id: e.pointerId, x: e.clientX, y: e.clientY, at: pointed(e), time: e.timeStamp, speed: [0, 0, 0] };
      grip.setPointerCapture(e.pointerId);
      host.classList.add('is-held');
    });
    grip.addEventListener('pointermove', e => {
      if (!hand || e.pointerId !== hand.id) return;
      if (turn) {
        if (Math.hypot(e.clientX - hand.x, e.clientY - hand.y) < TAP) return;      // a tap changes nothing
        size = turn.to[2]; turn = null; drawn = performance.now(); host.dataset.rest = ''; hand.at = null; wake();
      }
      if (!hand.at) { hand.at = pointed(e); hand.time = e.timeStamp; return; }
      const p = hand.at, q = pointed(e), dt = Math.max(2, e.timeStamp - hand.time) / 1000, share = 1 - Math.exp(-35 * dt);
      const v = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], n = Math.hypot(...v), angle = Math.atan2(n, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]), axis = v.map(k => k / (n || 1));
      if (!n) return;
      hand.speed = hand.speed.map((s, k) => s * (1 - share) + axis[k] * Math.min(FASTEST, angle / dt) * share);
      hand.at = q; hand.time = e.timeStamp;
      pose = poseOf(rotated(matrix(pose), axis, angle), pose[2]); dirty = true; wake();
    });
    const letGo = e => {
      if (!hand || e.pointerId !== hand.id) return;
      // Held still before it was let go, it stays; taken away by the browser, too.
      const speed = Math.hypot(...hand.speed), on = e.type === 'pointerup' && !reduce.matches ? speed * Math.exp(-Math.max(0, e.timeStamp - hand.time - 25) / 45) : 0;
      if (on > STILL) { run = { axis: hand.speed.map(k => k / speed), speed: on }; drawn = performance.now(); }
      release();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => grip.addEventListener(n, letGo));

    return {
      show({ at, ids, world, parts, marks: given = null, whole = false }) {
        if (!world) return;
        host.toggleAttribute('data-whole', whole);
        const w = raise(world), to = [...at, 0];
        marks = given;
        shapes = w.shapes; lit = new Set(ids); inner = !parts ? w.borders : record ? raise(parts).borders : [...w.borders, ...raise(parts).borders];
        places = !parts ? shapes.filter(s => lit.has(s.id)) : raise(parts).shapes.map(s => (APART[s.id] ? { id: s.id, rings: shapes.filter(c => lit.has(c.id)).flatMap(c => c.rings).filter(r => APART[s.id](placeOf(r[0]))) } : s));
        const from = pose || [at[0] - 80, at[1] * 0.4, at[2], 0], by = [half(to[0] - from[0]), to[1] - from[1], to[2] - from[2], half(to[3] - from[3])];
        run = size = null;
        if (hand) hand.at = null;
        turn = { to, from, by, start: null };
        if (reduce.matches || by.every(v => Math.abs(v) < 0.01)) arrive(); else { pose = from; host.removeAttribute('data-rest'); }
        draw(); dirty = false; wake();
      }
    };
  };
})();
