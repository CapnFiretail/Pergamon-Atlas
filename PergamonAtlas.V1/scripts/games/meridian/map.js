// Meridian's interactive world map: draws the countries on a canvas and turns pointer,
// touch, wheel and keyboard input into moving about and choosing. It knows nothing of
// games: it reports what was chosen and shows the states it is given. The mathematics
// is geo.js. Its colours are CSS custom properties: the cartography's and, apart from
// them, the land's, which a colour treatment sets (styles/games/meridian.css). Another
// mode, palette or treatment (data-treatment on or above the host) is drawn at once.
//
//   const map = PergamonMeridian.createMap(host, { data, label, describedBy, over })
//     host          an element with a size; data: the folder of data/geography/; over:
//                   elements lying over the map, which labels keep clear of
//   map.ready       a promise: the world is drawn (rejects if it can't be loaded)
//   map.on(type, fn) → off()
//     'select' { country, lon, lat }   a country was chosen, or the sea (country null).
//                                      Nothing changes on the map by itself.
//     'hover'  { country }             the mouse is over another country, or none
//     'view'   { x, y, k, zoom, atMin, atMax }   the camera moved
//   map.countries(), map.country(id)   { id, name }
//   map.setState(id, 'selected' | 'correct' | 'incorrect' | null, { flat }), map.state(id)
//                                      raised above the map, or flat: part of the map
//                                      itself, for the many that stay (hundreds cost nothing)
//   map.clearStates()
//   map.setLabels(true | 'seas' | false)    every label, only the water's, or none
//   map.setLabel(id, true | 'room' | false | null)   one country's, whatever setLabels
//                                      says: always, or where there is room; null: as the rest
//   map.setChoosable(ids | null)       only these are highlighted under the mouse, and their
//                                      dots come first; null: all. 'select' still reports any
//   map.zoomBy(factor), map.resetView(), map.inView(id)
//   map.flyTo(id | [ids], { out })     out: no closer than now, if the first can be seen so
//   map.reset()                        states, labels and view as at the start
//   map.view(), map.stats(), map.destroy()
//
// Choosing: a press that doesn't move. Dragging, pinching, or catching the map while it
// glides never chooses. A country too small to see is a dot, and the dot is easier to
// hit than it looks (REACH); so are small islands.
// Drawing: only when something changes (nothing runs while the map is still), and in
// small steps; see Drawing below. Three files of detail: the world first, the others
// when they are needed.
(function () {
  'use strict';
  const NS = window.PergamonMeridian = window.PergamonMeridian || {};
  const G = NS.geo;
  if (!G) return;

  const DRAG = { mouse: 4, pen: 6, touch: 9 };     // px before a press becomes a drag
  const REACH = { mouse: 8, pen: 10, touch: 20 };  // px around a dot or a small island that still hit it
  const DOT = 9;                       // a country smaller than this (px) is shown as a dot
  const DOT_GAP = 9;                   // px between dots, so that each can be hit
  const ZOOM_TAU = 55, STATE_TAU = 70, LABEL_MS = 170;   // ms
  const GLIDE_TAU = 130, GLIDE_MAX = 1.6;          // after a drag: ms, and px per ms at most
  const COLORS = ['ocean', 'line', 'land-0', 'land-1', 'land-2', 'land-3', 'land-4', 'border', 'coast', 'hover', 'selected', 'correct', 'incorrect', 'selected-line', 'correct-line', 'incorrect-line', 'label', 'halo', 'focus', 'band-1', 'band-2', 'band-3', 'edge', 'shade', 'ink', 'sea-label'];
  // The files, and the scales up to which each is used; each is also thinned for the
  // smaller scales of its range, so there are never many more points than pixels.
  const FILES = [{ name: 'world', scales: [600, 1250, 2200, 4000], from: 0 }, { name: 'region', scales: [11000, 32000], from: 2500 }, { name: 'detail', scales: [90000, Infinity], from: 18000 }];
  // How the map is drawn (px). Its colours are in the style sheet.
  const LOOK = {
    border: 1.15, borderMin: 0.92, coast: 1.05, coastMin: 0.55,
    water: [[30, 'band-1'], [16, 'band-2'], [6, 'band-3']],     // the coasts' glow, widest first
    shade: { width: 9, dark: 0.36, light: 0.2 }                 // along the borders: its width, its strength in each mode
  };
  // Lettering: a country's by the room it has, those beside small countries, and the seas'.
  const grow = (reach, min, max, rate, from) => Math.round(2 * Math.min(max, Math.max(min, min + rate * Math.log2(Math.max(1, reach / from))))) / 2;
  const face = reach => ({ weight: reach > 150 ? 700 : 600, size: grow(reach, 11, 18, 2.1, 80), track: reach > 150 ? 0.03 : 0.01 });
  const BESIDE = { weight: 600, size: 11, track: 0 }, SEA = { weight: 600, italic: true, track: 0.15 };
  const smooth = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function createMap(host, o) {
    const canvas = document.createElement('canvas');
    canvas.className = 'mr-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', o.label || 'World map');
    if (o.describedBy) canvas.setAttribute('aria-describedby', o.describedBy);
    host.append(canvas);
    const g = canvas.getContext('2d', { alpha: false });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listeners = { select: new Set(), hover: new Set(), view: new Set() };
    const emit = (type, e) => listeners[type].forEach(fn => fn(e));

    let size = { w: 1, h: 1 }, dpr = 1, cam = { x: 0.5, y: 0.4, k: 1 }, home = true;
    let countries = new Map(), waters = [], levels = {}, loading = {}, dead = false;
    let color = {}, font = 'sans-serif';
    let frame = 0, last = 0, dirty = true, motion = null, frames = 0, spent = 0;
    let hovered = null, pointer = null, byKeyboard = false;
    let labelsOn = true, seasOn = true, can = null, dots = [], covered = [];
    let bakes = 0;                       // counts changes of what is painted into the map
    const labels = new Map();            // key → { key, item, alpha, on }

    // ── Colours and type, from the page's theme ───────────────────────────
    const probe = document.createElement('span'), dab = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    probe.hidden = true;
    host.append(probe);
    dab.canvas.width = dab.canvas.height = 1;
    function readTheme() {
      COLORS.forEach(n => {
        probe.style.color = `var(--mr-${n})`;
        dab.clearRect(0, 0, 1, 1);
        dab.fillStyle = getComputedStyle(probe).color;
        dab.fillRect(0, 0, 1, 1);
        color[n] = [...dab.getImageData(0, 0, 1, 1).data].slice(0, 3);
      });
      ground.stale = soft.stale = true;
      [job, strips].forEach(j => { if (j && !j.done) j.steps.return(); });
      job = strips = far = null;
      font = getComputedStyle(host).fontFamily;
      seaOf.clear(); labels.clear(); names.clear();
      countries.forEach(c => { c.fill = goal(c).slice(); });
      if (countries.size) makeFar();
      invalidate();
    }
    const rgb = (c, a = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`;
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const land = c => color['land-' + (c.tint % 5)];
    const goal = c => { const base = c.state ? color[c.state] : land(c); return c.id === hovered ? mix(base, color.hover, c.state ? 0.25 : 1) : base; };

    // ── Data ──────────────────────────────────────────────────────────────
    const get = name => fetch(`${o.data}${name}.json`).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); });
    function load(name) {
      if (loading[name]) return loading[name];
      return (loading[name] = get(name).then(raw => {
        if (dead) return;
        levels[name] = FILES.find(f => f.name === name).scales.map(k => {
          const L = G.decode(raw, Number.isFinite(k) && k !== raw.maxScale ? k : 0);
          L.byId = new Map(L.shapes.filter(s => s.id).map(s => [s.id, s]));
          return L;
        });
        invalidate();
      }).catch(e => { delete loading[name]; throw e; }));
    }
    const quietly = name => { if (!loading[name]) load(name).catch(() => {}); };   // a coarser level stays; asked again when next needed
    const ready = Promise.all([get('countries'), load('world')]).then(([c]) => {
      if (dead) return;
      waters = c.waters;
      c.countries.forEach(x => {
        const poly = levels.world[levels.world.length - 1].byId.get(x.id).polygons[0].box;
        countries.set(x.id, Object.assign(x, { label: x.label || x.name, main: poly, island: levels.world[levels.world.length - 1].byId.get(x.id).island, width: new Map(), state: null, flat: false, rest: null, show: null, fill: [0, 0, 0], line: 0, lineOf: null, mark: 0, hot: 0 }));
      });
      readTheme();
      resize();
      idle(() => { if (!dead) quietly('region'); });
    });
    // The level to draw at a scale, of those loaded; level(): at the view's, which also
    // asks for the files that are wanted there.
    function fit(k) {
      k *= dpr > 1 ? 1.4 : 1;
      const all = FILES.flatMap(f => levels[f.name] || []);
      return all.find(L => k <= L.maxScale) || all[all.length - 1];
    }
    function level() {
      FILES.forEach(f => { if (f.from && cam.k > f.from) quietly(f.name); });
      return fit(cam.k);
    }

    // ── Paths, made once and kept ─────────────────────────────────────────
    function trace(path, p) { path.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]); }
    const fillOf = poly => { if (!poly.path) { poly.path = new Path2D(); poly.rings().forEach(r => { trace(poly.path, r); poly.path.closePath(); }); } return poly.path; };
    // The source cuts land in two at the 180° meridian. The cut is no coast: lines leave it
    // out, and the land's own colour closes it (seams).
    const cut = (p, i) => p[i] === p[i - 2] && Number.isInteger(p[i]);
    function traceLine(path, p) { path.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) { if (cut(p, i)) path.moveTo(p[i], p[i + 1]); else path.lineTo(p[i], p[i + 1]); } }
    const lineOf = arc => { if (!arc.path) { arc.path = new Path2D(); traceLine(arc.path, arc.points); } return arc.path; };
    function seams(L) {
      if (L.seams) return L.seams;
      L.seams = [];
      L.shapes.forEach(s => s.coast.forEach(a => { const p = L.arcs[a].points; for (let i = 2; i < p.length; i += 2) if (cut(p, i)) L.seams.push({ id: s.id, box: [p[i], Math.min(p[i - 1], p[i + 1]), p[i], Math.max(p[i - 1], p[i + 1])] }); }));
      return L.seams;
    }

    // ── Drawing ───────────────────────────────────────────────────────────
    // Four pictures, so that a frame seldom paints more than a little:
    //   soft      what is blurred by nature (the coasts' glow, the land's shadow, the shade
    //             along borders), at a third of the size and from coarser outlines
    //   ground    sea, land, lines and lakes, a margin larger than the view, made on top of
    //             soft. A drag moves it and paints the strip that comes in; a zoom stretches it
    //   back      the next ground, painted a few milliseconds a frame (a job) while the old
    //             one is still shown, and swapped in when it is done
    //   far       the whole world, small: what shows where a fast zoom outruns the ground
    // What changes by itself (raised countries, dots, labels) is drawn over them every time;
    // a flat state is painted into them (pic.states; pic.v: which version of `bakes`). At rest the ground is exactly at the view's scale and nothing runs. The pictures
    // are in ordinary memory (willReadFrequently): graphics processors are slower at
    // outlines this detailed.
    const MARGIN = 0.12, STEP = 40, SOFT = 3, SLICE = [3, 7], REST_SLICE = 10;   // STEP: px dragged before a strip is painted; slices: ms a frame, the lesser when frames come late
    const picture = alpha => document.createElement('canvas').getContext('2d', { alpha: !!alpha, willReadFrequently: true });
    const softOf = () => ({ water: picture(), shade: picture(true), k: 0, x: 0, y: 0, ox: 0, W: 0, H: 0, stale: true });
    let soft = softOf(), ground = { g: picture(), cam: null, stale: true, states: new Map(), v: 0 }, back = { g: picture(), cam: null }, job = null, strips = null, slice = SLICE[1], far = null, farJob = 0;
    const dark = () => light(color.ocean) < 0.2;
    // Is the whole world narrower than the view? Then it is drawn once, not repeated.
    const once = k => k < size.w - 0.5;
    const ease = k => Math.min(1.5, Math.max(0.5, 0.55 + 0.26 * Math.log2(k / 1100)));   // soft edges: narrower from afar

    // What of a level lies in a part of the world, copy by copy.
    function within(L, k, left, top, right, bottom, pad, single) {
      const mid = G.nearestX(G.CENTER, (left + right) / 2), out = { polygons: [], coast: [], border: [], lakes: [], copies: [] };
      const seen = (b, n) => b[2] + n > left - pad && b[0] + n < right + pad && b[3] > top - pad && b[1] < bottom + pad && (!single || Math.abs((b[0] + b[2]) / 2 + n - mid) <= 0.5);
      const big = (b, px) => Math.max(b[2] - b[0], b[3] - b[1]) * k > px;
      for (let n = Math.floor(left) - 1; n <= Math.ceil(right); n++) {
        if (1.05 + n < left - pad || n - 0.05 > right + pad) continue;
        out.copies.push(n);
        L.shapes.forEach(q => { const c = countries.get(q.id); q.polygons.forEach(p => { if (big(p.box, 0.7) && seen(p.box, n)) out.polygons.push([n, p, c]); }); });
        L.coast.forEach(a => { const l = L.arcs[a]; if (big(l.box, 0.7) && seen(l.box, n)) out.coast.push([n, l]); });
        L.border.forEach(a => { const l = L.arcs[a]; if (seen(l.box, n)) out.border.push([n, l]); });
        L.lakes.forEach(l => { if (big(l.box, 2.5) && seen(l.box, n)) out.lakes.push([n, l]); });
      }
      out.seen = seen;
      return out;
    }
    // Painting is written as steps: a pause after every few thousand points, handing over the
    // canvas painted on. Browsers put drawing off until its result is needed; asking for a
    // pixel has it done now, in this step's time and not all at once later.
    const settled = step => { if (step.value) step.value.getImageData(0, 0, 1, 1); return step.done; };
    let work = 0;
    const heavy = n => (work += n) > 2500 && !(work = 0);

    function* paintSoft(s, x, y, W, H, single) {
      if (W <= 0 || H <= 0) return;
      const k = s.k / SOFT, L = fit(s.k / 2), left = (s.x + x) / k + s.ox, top = (s.y + y) / k, v = within(L, s.k, left, top, left + W / k, top + H / k, 40 / s.k, single), f = ease(s.k);
      const { water: q, shade: h } = s, at = (c, n, dx = 0, dy = 0) => c.setTransform(k, 0, 0, k, (n - s.ox) * k - s.x + dx / SOFT, -s.y + dy / SOFT);
      [q, h].forEach(c => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(x, y, W, H); c.clip(); c.lineJoin = c.lineCap = 'round'; });
      try {
        q.fillStyle = rgb(color.ocean); q.fillRect(x, y, W, H);
        h.clearRect(x, y, W, H);
        for (const [w, name] of LOOK.water) {
          q.strokeStyle = rgb(color[name]); q.lineWidth = w * f / s.k;
          for (const [n, l] of v.coast) { at(q, n); q.stroke(lineOf(l)); if (heavy(l.points.length)) yield q; }
        }
        q.fillStyle = `rgba(0, 18, 32, ${dark() ? 0.46 : 0.24})`;
        for (const [n, p] of v.polygons) { at(q, n, 1.5, 3.5); q.fill(fillOf(p), 'evenodd'); if (heavy(p.rings()[0].length)) yield q; }
        h.strokeStyle = rgb(color.shade); h.lineWidth = LOOK.shade.width * f / s.k;
        for (const [n, l] of v.border) { at(h, n); h.stroke(lineOf(l)); if (heavy(l.points.length)) yield h; }
      } finally { q.restore(); h.restore(); }
    }
    // The soft picture under a part of the world, moved or made again when it doesn't reach.
    function* readySoft(s, c, left, top, w, h, loose, single) {
      const r = c.k / s.k;
      if (!s.stale && (loose ? r > 0.7 && r < 1.45 : r === 1)) {
        const k = s.k / SOFT;
        s.ox += Math.round(left + w / 2 - (s.ox + (s.x + s.W / 2) / k));
        const x = (left - s.ox) * k - s.x, y = top * k - s.y, X = x + w * k, Y = y + h * k;
        if (x >= 1 && y >= 1 && X <= s.W - 1 && Y <= s.H - 1) return;
        // Only as far as needed and a little on, so that a drag never waits for much of it.
        const by = (a, b, size) => (a < 1 ? Math.floor(Math.max(a - 14, b + 2 - size)) : b > size - 1 ? Math.ceil(Math.min(b + 14 - size, a - 2)) : 0), dx = by(x, X, s.W), dy = by(y, Y, s.H);
        if (r === 1 && X - x <= s.W - 4 && Y - y <= s.H - 4 && Math.abs(dx) < s.W * 0.6 && Math.abs(dy) < s.H * 0.6) {
          s.stale = true;
          [s.water, s.shade].forEach(q => { q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'copy'; q.drawImage(q.canvas, -dx, -dy); q.globalCompositeOperation = 'source-over'; });
          s.x += dx; s.y += dy;
          yield* paintSoft(s, dx > 0 ? s.W - dx : 0, 0, Math.abs(dx), s.H, single);
          yield* paintSoft(s, 0, dy > 0 ? s.H - dy : 0, s.W, Math.abs(dy), single);
          s.stale = false;
          return;
        }
      }
      const k = c.k / SOFT, pad = 26;
      s.stale = true;
      s.k = c.k; s.ox = 0; s.x = Math.floor(left * k) - pad; s.y = Math.floor(top * k) - pad; s.W = Math.ceil(w * k) + 2 * pad + 1; s.H = Math.ceil(h * k) + 2 * pad + 1;
      [s.water, s.shade].forEach(q => { if (q.canvas.width !== s.W || q.canvas.height !== s.H) { q.canvas.width = s.W; q.canvas.height = s.H; } });
      yield* paintSoft(s, 0, 0, s.W, s.H, single);
      s.stale = false;
    }

    // A part (px, from its corner) of a picture { g, cam, w, h, res, L }.
    function* paint(pic, part, s = soft) {
      const { g, cam: c, w, h, res, L, single } = pic, k = c.k, px = 1 / k, left = c.x + (part.x - w / 2) / k, top = c.y + (part.y - h / 2) / k, right = left + part.w / k, bottom = top + part.h / k;
      yield* readySoft(s, c, left, top, right - left, bottom - top, pic.quick, single);
      const v = within(L, k, left, top, right, bottom, 6 * px, single);
      const at = (n, d = 0) => g.setTransform(res * k, 0, 0, res * k, res * (w / 2 + (n - c.x) * k + d), res * (h / 2 - c.y * k + d));
      const flat = () => g.setTransform(res, 0, 0, res, 0, 0), X = x => (x - c.x) * k + w / 2, Y = y => (y - c.y) * k + h / 2;
      function* lay(q, a) {                  // the soft picture, enlarged, a band at a time
        const z = k * SOFT / s.k, x0 = X(s.x * SOFT / s.k + s.ox), y0 = Y(s.y * SOFT / s.k);
        for (let y = part.y, d = 128 / res; y < part.y + part.h; y += d) {
          flat(); g.save(); g.beginPath(); g.rect(part.x, y, part.w, d); g.clip();
          g.globalAlpha = a; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low';
          const from = Math.max(0, Math.floor((y - y0) / z) - 2), rows = Math.min(s.H - from, Math.ceil(d / z) + 5);
          if (rows > 0) g.drawImage(q.canvas, 0, from, s.W, rows, x0, y0 + from * z, s.W * z, rows * z);
          g.restore();
          if (heavy(900)) yield g;
        }
      }
      // Lines up to a pixel wide are quick to draw and wider ones many times slower, so a
      // wider line is two fine ones side by side.
      function* stroke(list, width, shift = 0) {
        const W = width * res, off = W > 1 ? (Math.min(W, 2) - 1) / 2 / res : 0;
        g.lineJoin = 'bevel'; g.lineCap = 'butt';
        for (const d of off ? [-off, off] : [0]) for (const [n, l] of list) { at(n, d + shift); g.lineWidth = Math.min(W, 1) / (res * k); g.stroke(lineOf(l)); if (heavy(l.points.length)) yield g; }
      }
      const tone = q => rgb(!q ? color['land-0'] : pic.states.has(q.id) ? color[pic.states.get(q.id)] : land(q));
      const fine = Math.min(1, 0.5 + k / 9000);      // finer from afar, or the Arctic islands turn to ink
      g.save();
      try {
        flat(); g.beginPath(); g.rect(part.x, part.y, part.w, part.h); g.clip();
        yield* lay(s.water, 1);
        flat(); graticule(g, { k, left, right, top, bottom, x: X, y: Y }, part, res);
        g.strokeStyle = rgb(color.edge); yield* stroke(v.coast, 1, -0.7);    // the land's lit edge
        for (const [n, p, q] of v.polygons) { at(n); g.fillStyle = tone(q); g.fill(fillOf(p), 'evenodd'); if (heavy(p.rings()[0].length)) yield g; }
        v.copies.forEach(n => { at(n); seam(g, L, px, v.seen, n, null, tone); });
        yield* lay(s.shade, dark() ? LOOK.shade.dark : LOOK.shade.light);
        g.strokeStyle = rgb(color.border); yield* stroke(v.border, LOOK.border * Math.max(LOOK.borderMin, fine));
        const e = Math.max(LOOK.coastMin, fine);
        g.strokeStyle = rgb(color.coast, 0.35 + 0.65 * e); yield* stroke(v.coast, LOOK.coast * e);
        yield* lakes(g, v.lakes, at, res * k);
      } finally { g.restore(); }
    }
    function seam(g, L, px, seen, n, id, tone) {
      g.lineCap = 'butt'; g.lineWidth = 1.5 * px;
      seams(L).forEach(m => { if ((id && m.id !== id) || !seen(m.box, n)) return; g.strokeStyle = tone(countries.get(m.id)); g.beginPath(); g.moveTo(m.box[0], m.box[1]); g.lineTo(m.box[0], m.box[3]); g.stroke(); });
    }
    function* lakes(g, list, at, scale) {
      g.fillStyle = rgb(mix(color.ocean, color['band-3'], 0.6)); g.strokeStyle = rgb(color.coast, 0.7);
      for (const [n, l] of list) {
        if (!l.path) { l.path = new Path2D(); l.rings.forEach(r => { trace(l.path, r); l.path.closePath(); }); l.points = l.rings.reduce((s, r) => s + r.length, 0); }
        at(n); g.fill(l.path, 'evenodd'); g.lineWidth = 0.9 / scale; g.stroke(l.path);
        if (heavy(l.points)) yield g;
      }
    }
    const stepOf = k => [30, 15, 10, 5, 2, 1, 0.5].find(d => d / 360 * k < 190) || 0.5;
    function graticule(g, s, part, res) {
      const step = stepOf(s.k), crisp = v => (Math.round(v * res) + 0.5) / res;
      g.strokeStyle = rgb(color.line, 0.5);
      g.lineWidth = 1 / res;
      g.beginPath();
      for (let d = Math.floor(s.left * 360 / step) * step; d <= s.right * 360 + step; d += step) { const x = crisp(s.x(d / 360)); g.moveTo(x, part.y); g.lineTo(x, part.y + part.h); }
      const n = Math.min(85, G.unproject(0, s.top).lat), b = Math.max(-85, G.unproject(0, s.bottom).lat);
      for (let d = Math.ceil(b / step) * step; d <= n; d += step) { const y = crisp(s.y(G.project(0, d).y)); g.moveTo(part.x, y); g.lineTo(part.x + part.w, y); }
      g.stroke();
    }

    const drain = steps => { while (!steps.next().done); };
    // Works on a job for so many ms; true when it is finished.
    function run(j, ms) {
      const end = performance.now() + ms;
      while (!j.done) { if (settled(j.steps.next())) j.done = true; else if (performance.now() > end) return false; }
      return true;
    }
    // The flat states, as they are to be painted.
    const resting = () => new Map([...countries.values()].filter(c => c.rest).map(c => [c.id, c.rest]));
    function begin(c, quick) {
      if (strips) { drain(strips.steps); strips = null; }
      if (job && !job.done) job.steps.return();
      const m = quick ? (c.k > cam.k ? 0.06 : 0.14) : MARGIN, res = quick ? Math.min(dpr, 1.25) : dpr, W = Math.round(Math.ceil(size.w * (1 + 2 * m)) * res), H = Math.round(Math.ceil(size.h * (1 + 2 * m)) * res);
      if (back.g.canvas.width !== W || back.g.canvas.height !== H) { back.g.canvas.width = W; back.g.canvas.height = H; }
      Object.assign(back, { cam: { x: c.x, y: c.y, k: c.k }, w: W / res, h: H / res, res, quick, L: fit(c.k), single: once(c.k), stale: false, states: resting(), v: bakes });
      job = { steps: paint(back, { x: 0, y: 0, w: back.w, h: back.h }), done: false };
    }
    function swap() {
      const was = ground; ground = back; back = was; job = null;
      if (ground.v !== was.v) { dirty = true; if (!far || far.v !== bakes) makeFar(); }    // once more, without what is now in it
    }
    // How the view lies on a picture: its scale beside the picture's, how far it is off the
    // middle, and whether it reaches past the edge.
    function lie(pic) {
      const b = pic.cam, r = cam.k / b.k, x = Math.abs(cam.x - G.nearestX(b.x, cam.x)) * cam.k, y = Math.abs(cam.y - b.y) * cam.k;
      return { r, by: Math.max(x, y), out: x + size.w / 2 > pic.w * r / 2 + 0.5 || y + size.h / 2 > pic.h * r / 2 + 0.5 };
    }
    // The view has moved over the picture: move the picture under it, and paint what is new.
    // That lies in the margin, out of view, so it too is a job; it is finished at once only
    // when the view is about to reach it.
    function slide() {
      const { g, res, cam: b } = ground, W = g.canvas.width, H = g.canvas.height, bx = G.nearestX(b.x, cam.x);
      const dx = Math.round((cam.x - bx) * b.k * res), dy = Math.round((cam.y - b.y) * b.k * res);
      if (Math.abs(dx) > W / 2 || Math.abs(dy) > H / 2) return false;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(g.canvas, -dx, -dy);
      ground.cam = { x: bx + dx / b.k / res, y: b.y + dy / b.k / res, k: b.k };
      const parts = [];
      if (dx) parts.push({ x: dx > 0 ? (W - dx) / res : 0, y: 0, w: Math.abs(dx) / res, h: H / res });
      if (dy) parts.push({ x: 0, y: dy > 0 ? (H - dy) / res : 0, w: W / res, h: Math.abs(dy) / res });
      strips = { steps: (function* () { for (const p of parts) yield* paint(ground, p); })(), done: false, x: (ground.w - size.w) / 2 - Math.abs(dx) / res - 2, y: (ground.h - size.h) / 2 - Math.abs(dy) / res - 2 };
      reached();
      return true;
    }
    function reached() {                   // the part still being painted, by the view
      if (strips && (Math.abs(cam.x - G.nearestX(ground.cam.x, cam.x)) * cam.k > strips.x || Math.abs(cam.y - ground.cam.y) * cam.k > strips.y)) { drain(strips.steps); strips = null; }
    }
    // Where a zoom or a flight will be shortly, and whether it ends there.
    function ahead(now) {
      const m = motion;
      if (m && m.kind === 'zoom') { const k = Math.min(cam.k * 1.5, Math.max(cam.k / 1.5, m.k)); return { c: G.zoomAt(cam, size, k, m.p), end: k === m.k }; }
      if (m && m.kind === 'fly') { const t = m.start === null ? 0 : Math.min(1, (now - m.start + 130) / m.ms); return { c: G.clamp(m.path.at(smooth(t)), size), end: t === 1 }; }
      return { c: cam, end: false };
    }
    // Sees to it that there is a ground to show. True: a job is still to be worked on.
    function prepare(now) {
      const moving = !!pinch || (!!motion && motion.kind !== 'glide');
      if (ground.stale || !ground.cam) { begin(cam, false); drain(job.steps); swap(); return false; }
      const o = lie(ground);
      if (moving && strips) { drain(strips.steps); strips = null; }
      if (moving) {
        if (job && run(job, slice)) { const n = lie(back); if (!n.out || (o.out && n.r < 1)) swap(); else if (n.r < 0.5 || n.r > 2) job = null; }
        else if (!job && (o.out || o.r < 0.9 || o.r > 1.2)) { const a = ahead(now); begin(a.c, !a.end); run(job, slice); }
        return !!job && !job.done;
      }
      // A drag goes on with the picture it has.
      const dragged = (!!press && press.moved) || !!motion;
      if (o.r === 1 && !ground.quick && ground.res === dpr && (dragged || (ground.v === bakes && ground.L === fit(cam.k)))) {
        if (job) { if (!job.done) job.steps.return(); job = null; }
        reached();
        if (strips && run(strips, slice)) strips = null;
        if (!strips && (o.out || o.by > STEP) && !slide()) { begin(cam, false); drain(job.steps); swap(); }     // thrown clear of it
        return !!strips;
      }
      if (!job || back.cam.k !== cam.k || back.quick || back.v !== bakes || back.L !== fit(cam.k) || lie(back).out) begin(cam, false);
      if (!run(job, REST_SLICE)) return true;
      swap();
      return false;
    }
    // The whole world, made when there is time.
    const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 1500 }) : fn => setTimeout(fn, 60);
    function makeFar() {
      const turn = ++farJob, k = 1500, g = picture(), h = Math.ceil(k * (G.BOTTOM - G.TOP));
      g.canvas.width = k; g.canvas.height = h;
      const pic = { g, cam: { x: G.CENTER, y: (G.TOP + G.BOTTOM) / 2, k }, w: k, h, res: 1, quick: false, L: fit(k), single: false, states: resting(), v: bakes }, steps = paint(pic, { x: 0, y: 0, w: k, h }, softOf());
      const go = () => {
        if (dead || turn !== farJob) { steps.return(); return; }
        const end = performance.now() + 6;
        if (!frame) while (performance.now() < end) if (settled(steps.next())) { far = pic; return; }
        idle(go);
      };
      idle(go);
    }
    function backdrop() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = rgb(color.ocean); g.fillRect(0, 0, size.w, size.h);
      if (!far) return;
      const z = cam.k / far.cam.k, left = cam.x - size.w / 2 / cam.k;
      for (let n = Math.floor(left - G.CENTER + 0.5); ; n++) {
        const x = (G.CENTER - 0.5 + n - cam.x) * cam.k + size.w / 2, y = (G.TOP - cam.y) * cam.k + size.h / 2;
        if (x > size.w) break;
        if (once(cam.k) && n !== Math.round(cam.x - G.CENTER)) continue;
        // Only what is in view: enlarged whole, the picture would be immense.
        const a = Math.max(0, -x / z), b = Math.max(0, -y / z), W = Math.min(far.w, (size.w - x) / z) - a, H = Math.min(far.h, (size.h - y) / z) - b;
        if (W > 0 && H > 0) g.drawImage(far.g.canvas, a, b, W, H, x + a * z, y + b * z, W * z, H * z);
      }
    }
    function draw(now) {
      const more = prepare(now), b = ground.cam, o = lie(ground), r = o.r;
      g.imageSmoothingQuality = 'low';
      if (o.out) backdrop();
      // On whole pixels while the scale is right, so that sliding never blurs it.
      const snap = v => (r === 1 && ground.res === dpr ? Math.round(v) : v);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(ground.g.canvas, snap(dpr * (size.w / 2 + (G.nearestX(b.x, cam.x) - cam.x) * cam.k - ground.w * r / 2)), snap(dpr * (size.h / 2 + (b.y - cam.y) * cam.k - ground.h * r / 2)), ground.w * r * dpr, ground.h * r * dpr);
      drawStates();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawLeaders();
      drawDots();
      drawLabels();
      drawBadges();
      if (byKeyboard && document.activeElement === canvas) {
        const x = size.w / 2, y = size.h / 2;
        g.lineCap = 'round';
        [[color.halo, 4], [color.focus, 2]].forEach(([c, width]) => { g.strokeStyle = rgb(c); g.lineWidth = width; g.beginPath(); g.arc(x, y, 9, 0, 7); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([i, j]) => { g.moveTo(x + i * 5, y + j * 5); g.lineTo(x + i * 14, y + j * 14); }); g.stroke(); });
      }
      return more;
    }
    // Countries under the mouse or with a state: raised a little, with a shadow and an outline.
    const shadow = picture(true);
    function drawStates() {
      const lively = [...countries.values()].filter(c => c.live);
      if (!lively.length) return;
      const L = fit(cam.k), px = 1 / cam.k, w = size.w, h = size.h, left = cam.x - w / 2 * px, top = cam.y - h / 2 * px, right = left + w * px, bottom = top + h * px, mid = G.nearestX(G.CENTER, cam.x), single = once(cam.k);
      const seen = (b, n) => b[2] + n > left - 20 * px && b[0] + n < right + 20 * px && b[3] > top - 20 * px && b[1] < bottom + 20 * px && (!single || Math.abs((b[0] + b[2]) / 2 + n - mid) <= 0.5);
      const up = c => -2.2 * Math.max(c.line, 0.5 * c.hot);
      const parts = [];
      lively.forEach(c => { const q = L.byId.get(c.id); for (let n = Math.floor(left) - 1; n <= Math.ceil(right); n++) { const p = q.polygons.filter(p => seen(p.box, n)); if (p.length) parts.push({ c, q, n, p }); } });
      if (!parts.length) return;
      const at = (n, y = 0) => g.setTransform(dpr * cam.k, 0, 0, dpr * cam.k, dpr * (w / 2 + (n - cam.x) * cam.k), dpr * (h / 2 - cam.y * cam.k + y));
      // The shadow: the shapes drawn at a quarter of the size, a few times about their place.
      const F = 4, S = fit(cam.k / 2), cast = parts.filter(({ c }) => Math.max(c.line, 0.5 * c.hot) > 0.01);
      if (cast.length) {
        const W = Math.ceil(w / F), H = Math.ceil(h / F), q = shadow;
        q.setTransform(1, 0, 0, 1, 0, 0);
        if (q.canvas.width !== W || q.canvas.height !== H) { q.canvas.width = W; q.canvas.height = H; } else q.clearRect(0, 0, W, H);
        cast.forEach(({ c, n }) => { q.fillStyle = `rgba(0, 12, 24, ${0.17 * Math.max(c.line, 0.5 * c.hot)})`; [[0, 2], [-4, 4], [4, 4], [0, 8]].forEach(([dx, dy]) => { q.setTransform(cam.k / F, 0, 0, cam.k / F, (w / 2 + (n - cam.x) * cam.k + dx) / F, (h / 2 - cam.y * cam.k + dy) / F); S.byId.get(c.id).polygons.forEach(p => { if (seen(p.box, n)) q.fill(fillOf(p), 'evenodd'); }); }); });
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingQuality = 'low';
        g.drawImage(q.canvas, 0, 0, W * F, H * F);
      }
      parts.forEach(({ c, n, p }) => { const paint = rgb(c.fill); at(n, up(c)); g.fillStyle = paint; p.forEach(q => g.fill(fillOf(q), 'evenodd')); seam(g, L, px, seen, n, c.id, () => paint); });
      // Between raised and flat: the map's own lines, on their way in.
      parts.forEach(({ c, q, n }) => {
        const a = 1 - Math.max(c.line, 0.55 * c.hot);
        if (a < 0.01 || !(c.flat || ground.states.has(c.id))) return;
        const fine = Math.min(1, 0.5 + cam.k / 9000), list = [[q.border, color.border, a], [q.coast, color.coast, a * (0.35 + 0.65 * fine)]];
        at(n, up(c)); g.lineJoin = 'bevel'; g.lineCap = 'butt'; g.lineWidth = px;
        list.forEach(([arcs, of, alpha]) => { g.strokeStyle = rgb(of, alpha); arcs.forEach(i => { if (seen(L.arcs[i].box, n)) g.stroke(lineOf(L.arcs[i])); }); });
      });
      parts.forEach(({ c, q, n }) => {
        const a = Math.max(c.line, 0.55 * c.hot), known = c.line > 0.01;
        if (a < 0.01) return;
        at(n, up(c));
        g.lineJoin = 'bevel'; g.lineCap = 'butt';
        g.strokeStyle = rgb(color[(known ? c.lineOf : 'selected') + '-line'], a);
        g.lineWidth = Math.min(2.2, 1.1 + cam.k / 9000) * (known && c.lineOf === 'selected' ? 1.4 : 1) * px;
        g.setLineDash(known && c.lineOf === 'incorrect' ? [6 * px, 4 * px] : []);
        q.coast.concat(q.border).forEach(i => { if (seen(L.arcs[i].box, n)) g.stroke(lineOf(L.arcs[i])); });
        g.setLineDash([]);
      });
      const wet = [];
      parts.forEach(({ q, n }) => L.lakes.forEach(l => { if (seen(l.box, n) && Math.max(l.box[2] - l.box[0], l.box[3] - l.box[1]) * cam.k > 2.5 && q.polygons.some(p => p.box[0] < l.box[2] && p.box[2] > l.box[0] && p.box[1] < l.box[3] && p.box[3] > l.box[1])) wet.push([n, l]); }));
      drain(lakes(g, wet, at, dpr * cam.k));
    }

    // The countries too small to see, as dots; where they would crowd, the bigger ones first.
    function findDots() {
      const boxes = [], mid = G.nearestX(G.CENTER, cam.x);
      countries.forEach(c => {
        const b = c.main, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2;
        c.dot = false;
        if (Math.max(b[2] - b[0], b[3] - b[1]) * cam.k >= DOT) return;
        const wx = once(cam.k) ? G.nearestX(x, mid) : G.nearestX(x, cam.x), p = G.toScreen(cam, size, { x: wx, y });
        if (p.x < -20 || p.y < -20 || p.x > size.w + 20 || p.y > size.h + 20) return;
        boxes.push({ x: p.x, y: p.y, w: DOT_GAP, h: DOT_GAP, priority: (c.state ? 1 : 0) + (can && can.has(c.id) ? 0.5 : 0) + c.area, c, world: { x: wx, y } });
      });
      const shown = G.place(boxes);
      dots = boxes.filter(b => shown.has(b));
      dots.forEach(d => { d.c.dot = true; });
    }
    // A small quiet point; it grows and takes its colour when hovered, chosen or answered.
    // Flat, a wrong one is a diamond: colour never stands alone.
    function drawDots() {
      const r0 = cam.k < 700 ? 1.3 : cam.k < 1800 ? 1.7 : 2.1;
      const shape = (d, r, square) => { g.beginPath(); if (!square) g.arc(d.x, d.y, r, 0, 7); else { r *= 1.3; g.moveTo(d.x, d.y - r); g.lineTo(d.x + r, d.y); g.lineTo(d.x, d.y + r); g.lineTo(d.x - r, d.y); g.closePath(); } };
      dots.forEach(d => {
        const c = d.c, on = Math.max(c.line, 0.6 * c.hot, 0.45 * c.mark), r = r0 + 3.6 * on, square = c.mark > 0.5 && c.line < 0.5 && c.lineOf === 'incorrect';
        shape(d, r + 1, square); g.fillStyle = rgb(color.ocean, 0.55 + 0.35 * on); g.fill();
        shape(d, r, square);
        g.fillStyle = rgb(mix(mix(color.ocean, color.label, 0.72), c.fill, Math.min(1, Math.max(on * 1.5, c.mark)))); g.fill();
        if (c.line > 0.01) { g.lineWidth = 1.6; g.strokeStyle = rgb(color[c.lineOf + '-line'], c.line); g.stroke(); }
      });
    }

    // ── Labels ────────────────────────────────────────────────────────────
    const widths = new Map(), spaced = 'letterSpacing' in g;
    const setFont = (f, size, q = g) => { q.font = `${f.italic ? 'italic ' : ''}${f.weight} ${size}px ${font}`; };
    function measure(t, f) {               // in ems, without the spacing
      const key = `${f.weight}${f.italic ? 1 : 0}|${t}`;
      if (!widths.has(key)) { if (spaced) g.letterSpacing = '0px'; setFont(f, 100); widths.set(key, g.measureText(t).width / 100); }
      return widths.get(key);
    }
    const wide = (lines, f, track = f.track) => Math.max(...lines.map(l => (measure(l, f) + track * (l.length - 1)) * f.size));
    function write(g, t, x, y, f, track, halo) {
      const px = track * f.size;
      setFont(f, f.size, g);
      if (spaced || !px) {
        g.textAlign = 'center';
        if (spaced) g.letterSpacing = px + 'px';
        if (halo) g.strokeText(t, x + px / 2, y); else g.fillText(t, x + px / 2, y);
        if (spaced) g.letterSpacing = '0px';
        return;
      }
      g.textAlign = 'left';                // browsers without canvas letter spacing
      let at = x - (measure(t, f) + track * (t.length - 1)) * f.size / 2;
      [...t].forEach(ch => { if (halo) g.strokeText(ch, at, y); else g.fillText(ch, at, y); at += g.measureText(ch).width + px; });
    }
    const light = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    // The label colour that reads best on this fill.
    const on = c => (contrast(color.label, c) >= contrast(color.ink, c) ? color.label : color.ink);
    function twoLines(text) {
      let best = null;
      for (let i = text.indexOf(' '); i > 0; i = text.indexOf(' ', i + 1)) { const d = Math.abs(text.length - 2 * i); if (!best || d < best.d) best = { d, lines: [text.slice(0, i), text.slice(i + 1)] }; }
      return best && best.lines;
    }
    // Where a name can stand, best first: on the land, moved about within it to keep clear
    // of markers; or, for the small ones, in the water around, joined by a line when it has
    // to stand off. Countries are placed one after another, the larger first, then the seas.
    const seaOf = new Map();               // country → directions towards open water; sea → is it clear
    const AROUND = [0, Math.PI, -0.6, 0.6, Math.PI + 0.6, Math.PI - 0.6, -Math.PI / 2, Math.PI / 2];
    function around(c, x, y) {
      const key = c.id + '|' + Math.round(Math.log2(cam.k) * 2);
      if (!seaOf.has(key)) {
        const L = level(), out = [];
        [0, 15, 32].forEach((far, i) => AROUND.forEach((a, j) => {
          const d = far + 24;
          let land = 0;
          [0, 1, 2].forEach(m => { const e = d + m * 14, id = G.pick(L, x + Math.cos(a) * e / cam.k, y + Math.sin(a) * e / cam.k); if (id && id !== c.id) land++; });
          out.push({ far, a, cost: land * 3 + i * 1.6 + j * 0.12 });
        }));
        seaOf.set(key, out.sort((p, q) => p.cost - q.cost).slice(0, 9));
      }
      return seaOf.get(key);
    }
    // Is there only water under a sea's name? Asked once for each step of scale.
    function openWater(key, p, w, h) {
      key += '~' + Math.round(Math.log2(cam.k) * 3);
      if (!seaOf.has(key)) seaOf.set(key, [-0.5, -0.25, 0, 0.25, 0.5].every(q => [-0.4, 0.4].every(v => !G.pick(level(), p.x + q * w * 1.05 / cam.k, p.y + v * h / cam.k))));
      return seaOf.get(key);
    }
    function placeLabels() {
      const placed = [], breadth = b => Math.max(b[2] - b[0], b[3] - b[1]) * cam.k, L = level(), ponds = [];
      const fits = (x, y, w, h) => x - w / 2 > 5 && x + w / 2 < size.w - 5 && y - h / 2 > 4 && y + h / 2 < size.h - 4 &&
        covered.every(b => x + w / 2 < b.x || x - w / 2 > b.x + b.w || y + h / 2 < b.y || y - h / 2 > b.y + b.h);
      const wet = (x, y, w, h) => ponds.some(b => b[2] > x - w / 2 && b[0] < x + w / 2 && b[3] > y - h / 2 && b[1] < y + h / 2);
      const free = (x, y, w, h, pad = 3) => placed.every(p => Math.abs(p.x - x) * 2 >= p.w + w + 2 * pad || Math.abs(p.y - y) * 2 >= p.h + h + 2 * pad);
      const clear = (c, x, y, w, h, gap) => dots.every(d => d.c === c || Math.abs(d.x - x) > w / 2 + gap || Math.abs(d.y - y) > h / 2 + gap * 0.6);
      const sx = x => (G.nearestX(x, cam.x) - cam.x) * cam.k + size.w / 2, sy = y => (y - cam.y) * cam.k + size.h / 2;
      L.lakes.forEach(({ box: b }) => { if (breadth(b) < 10) return; const l = sx(b[0]), t = sy(b[1]); if (l < size.w && t < size.h && l + (b[2] - b[0]) * cam.k > 0 && t + (b[3] - b[1]) * cam.k > 0) ponds.push([l, t, l + (b[2] - b[0]) * cam.k, t + (b[3] - b[1]) * cam.k]); });
      labels.forEach(l => { l.on = false; });
      const keep = i => { placed.push(i); const l = labels.get(i.key); if (l) { l.item = i; l.on = true; } else labels.set(i.key, { key: i.key, item: i, alpha: 0, on: true, under: i.out ? G.pick(level(), cam.x + (i.x - size.w / 2) / cam.k, cam.y + (i.y - size.h / 2) / cam.k) : null }); };
      const had = key => labels.has(key);

      const list = [...countries.values()].filter(c => (c.show === null ? labelsOn : c.show)).map(c => ({ c, must: c.show === true || (c.show === null && !!c.state && !c.flat) })).sort((a, b) => b.must - a.must || b.c.area - a.c.area);
      const later = [];
      list.forEach(({ c, must }) => {
        const reach = Math.max(c.anchors[0][2], 0) * cam.k, f = face(reach), text = c.label, one = [text], two = twoLines(text);
        let best = null, score = Infinity;
        if (!c.dot) c.anchors.forEach(([ax, ay, aw, ah], i) => [one, two].forEach((lines, j) => {
          if (!lines) return;
          const key = `${c.id}|${i}|${lines.length}`, stays = had(key), ease = (stays ? 0.85 : 1) * (must ? 0.4 : 1);
          const w = wide(lines, f);
          const h = lines.length * f.size * 1.15, room = aw * cam.k, tall = ah * cam.k;
          if (room * 1.1 < w * ease || tall * 1.45 < h * ease) return;
          const dx = Math.max(0, room - w) / 2, dy = Math.max(0, tall - h) / 2;
          [[0, 0], [0, -0.55], [0, 0.55], [0.55, 0], [-0.55, 0], [0, -1], [0, 1], [1, 0], [-1, 0]].forEach(([p, q], m) => {
            const x = sx(ax) + p * dx, y = sy(ay) + q * dy, cost = i * 3 + j * 0.8 + m * 0.5 - (stays ? 1 : 0) + (clear(c, x, y, w, h, 9) ? 0 : 2.5) + (wet(x, y, w, h) ? 2 : 0);
            if (cost >= score || !fits(x, y, w, h) || !free(x, y, w, h) || !clear(c, x, y, w, h, 5)) return;
            // The room was measured from the anchor: moved off it, a name must still be on its land.
            if (m && [-0.35, 0, 0.35].some(e => G.pick(L, cam.x + (x + e * w - size.w / 2) / cam.k, cam.y + (y - size.h / 2) / cam.k) !== c.id)) return;
            score = cost;
            best = { key, c, lines, f, track: f.track, x, y, w, h, world: [ax, ay], dx: p * dx, dy: q * dy };
          });
        }));
        if (!best) { later.push({ c, must }); return; }
        keep(best);
        if (ticked(c)) placed.push({ x: best.x, y: best.y - best.h / 2 - 12, w: 18, h: 18 });     // its tick or cross
      });
      // The seas.
      if (seasOn) waters.forEach(({ name, span, at: spots, ocean }, i) => {
        const roomy = span / 360 * cam.k;
        if (ocean ? cam.k > 6500 : cam.k < 2300) return;
        const size0 = (ocean ? Math.min(17, 10 + cam.k / 420) : Math.min(16, 10.5 + 1.6 * Math.log2(Math.max(1, roomy / 90)))) * 1.08, f = Object.assign({}, SEA, { size: size0 });
        for (let j = 0; j < spots.length; j++) for (const lines of [[name.replace('|', ' ')], name.split('|')]) {
          const w = wide(lines, f), h = lines.length * f.size * 1.3, p = { x: spots[j][0], y: spots[j][1] }, x = sx(p.x), y = sy(p.y);
          if (!openWater(`${i}|${j}|${lines.length}`, p, w, h)) continue;
          if (w > roomy * (ocean ? 1.1 : 0.95) || !fits(x, y, w, h) || !free(x, y, w, h, 6) || !clear(null, x, y, w, h, 5)) continue;
          return keep({ key: `~${i}|${j}|${lines.length}`, sea: true, lines, f, track: f.track, x, y, w, h, world: [p.x, p.y], dx: 0, dy: 0 });
        }
      });
      later.forEach(({ c, must }) => {
        const b = c.main, wideOn = (b[2] - b[0]) * cam.k;
        if (!(must || (cam.k > 2700 && (c.dot || c.island)) || (cam.k > 9000 && wideOn < 60)) || wideOn > 130) return;
        const f = BESIDE, lines = [c.label], w = wide(lines, f), h = f.size * 1.2, wx = G.nearestX((b[0] + b[2]) / 2, cam.x), wy = (b[1] + b[3]) / 2, x0 = sx(wx), y0 = sy(wy);
        if (x0 < 0 || y0 < 0 || x0 > size.w || y0 > size.h) return;
        const rx = c.dot ? 6 : Math.max(5, wideOn / 2), ry = c.dot ? 6 : Math.max(5, (b[3] - b[1]) * cam.k / 2), old = [...labels.keys()].find(k => k.startsWith(c.id + '|out|'));
        const ways = around(c, wx, wy).map(o => Object.assign({ key: `${c.id}|out|${o.far}|${o.a.toFixed(1)}` }, o)).sort((p, q) => (q.key === old) - (p.key === old));
        for (const o of ways) {
          if (o.cost > 8 && !must) continue;
          const cx = Math.cos(o.a), cy = Math.sin(o.a), ex = x0 + cx * (rx + 3 + o.far), ey = y0 + cy * (ry + 2 + o.far);
          const x = ex + (cx > 0.3 ? w / 2 : cx < -0.3 ? -w / 2 : 0), y = ey + (Math.abs(cx) <= 0.3 ? Math.sign(cy) * h / 2 : 0);
          if (!fits(x, y, w, h) || !free(x, y, w, h, 2) || !clear(c, x, y, w, h, 3)) continue;
          const line = o.far ? [0.15, 0.4, 0.65, 0.9].map(t => ({ x: x0 + cx * (rx + 1 + t * o.far), y: y0 + cy * (ry + 1 + t * o.far), w: 3, h: 3 })) : [];
          if (!line.every(q => free(q.x, q.y, q.w, q.h, 1))) continue;                 // nor its line through a name
          placed.push(...line);
          return keep({ key: o.key, c, out: true, lines, f, track: f.track, x, y, w, h, world: [wx, wy], dx: x - x0, dy: y - y0,
            leader: o.far ? [cx * (rx + 1), cy * (ry + 1), ex - x0 - cx * 2, ey - y0 - cy * 2] : null });
        }
      });
    }
    // A tick or a cross on an answered country, labels or not: colour never stands alone.
    // Flat ones have it where there is room for it.
    const ticked = c => !!c.state && c.state !== 'selected' && (!c.flat || (!c.dot && Math.min(c.main[2] - c.main[0], (c.main[3] - c.main[1]) * 1.3) * cam.k > 26));
    // A flat one gives way to names and to those already there.
    let badges = [];
    function drawBadges() {
      const shown = badges = [], names = [...labels.values()].filter(l => l.on).map(({ item: i }) => { const [x, y] = spot(i); return { c: i.c, x: i.out ? i.x : x + (i.dx || 0), y: i.out ? i.y : y + (i.dy || 0), w: i.w, h: i.h }; });
      [...countries.values()].filter(c => c.mark > 0.01 && c.lineOf !== 'selected' && (c.line > 0.01 || ticked(c))).sort((a, b) => b.line - a.line || b.area - a.area).forEach(c => {
        const l = [...labels.values()].find(q => q.on && q.item.c === c && !q.item.out), d = c.dot && dots.find(q => q.c === c);
        let x, y;
        if (l) { [x, y] = spot(l.item); x += l.item.dx; y += l.item.dy - l.item.h / 2 - 12; }
        else if (c.dot) { if (!d) return; x = d.x; y = d.y; }
        else [x, y] = spot({ world: c.anchors[0] });
        if (c.line < 0.5 && (shown.some(q => Math.hypot(q[0] - x, q[1] - y) < 19) || names.some(n => n.c !== c && Math.abs(n.x - x) < n.w / 2 + 8 && Math.abs(n.y - y) < n.h / 2 + 7))) return;
        shown.push([x, y]);
        const r = 8.5 * c.mark, small = 0.95;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = rgb(color[c.lineOf + '-line'], c.mark); g.fill();
        if (c.dot) { g.lineWidth = 2; g.strokeStyle = rgb(color[c.lineOf], c.mark); g.stroke(); }
        g.strokeStyle = rgb(c.dot || light(color.ocean) > 0.2 ? mix(color[c.lineOf], color.ocean, light(color.ocean) > 0.2 ? 0.55 : 0) : color[c.lineOf], c.mark); g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
        const m = (i, j) => g.moveTo(x + i * small, y + j * small), t = (i, j) => g.lineTo(x + i * small, y + j * small);
        if (c.lineOf === 'correct') { m(-3.6, 0.3); t(-1, 2.9); t(3.8, -2.8); } else { m(-2.9, -2.9); t(2.9, 2.9); m(2.9, -2.9); t(-2.9, 2.9); }
        g.stroke();
      });
    }
    const spot = i => [(G.nearestX(i.world[0], cam.x) - cam.x) * cam.k + size.w / 2, (i.world[1] - cam.y) * cam.k + size.h / 2];
    function drawLeaders() {
      g.lineCap = 'round';
      labels.forEach(l => {
        const i = l.item;
        if (!i.leader || l.alpha <= 0) return;
        const [x, y] = spot(i), [a, b, c, d] = i.leader, t = l.alpha;
        [[color.ocean, 2.6, 0.5], [color.label, 0.9, 0.75]].forEach(([q, w, o]) => { g.strokeStyle = rgb(q, o * t); g.lineWidth = w; g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + a + (c - a) * t, y + b + (d - b) * t); g.stroke(); });
      });
    }
    // One name, its lines about the origin. The outline takes the colour of what lies under
    // the name, so it only shows where a line would cross the letters.
    function letter(q, i, f, ink, under) {
      q.textBaseline = 'middle'; q.lineJoin = 'round'; q.lineWidth = 3; q.strokeStyle = rgb(under, 0.85); q.fillStyle = rgb(ink);
      i.lines.forEach((t, n) => {
        const y = (n - (i.lines.length - 1) / 2) * f.size * (i.sea ? 1.3 : 1.15);
        if (!i.sea) write(q, t, 0, y, f, i.track, true);
        write(q, t, 0, y, f, i.track, false);
      });
    }
    // Lettering is slow to draw and seldom changes: each name is kept as a small picture.
    const names = new Map();
    function pictured(i, ink, under) {
      const f = i.f, key = [i.lines.join('|'), f.size, f.weight, i.sea ? 1 : 0, ink, under, dpr].join();
      let n = names.get(key);
      if (n) { names.delete(key); names.set(key, n); return n; }       // the latest used last
      n = document.createElement('canvas');
      n.width = Math.ceil((i.w + 10) * dpr); n.height = Math.ceil((i.h + 10) * dpr);
      const q = n.getContext('2d');
      q.setTransform(dpr, 0, 0, dpr, n.width / 2, n.height / 2);
      letter(q, i, f, ink, under);
      names.set(key, n);
      if (names.size > 400) names.delete(names.keys().next().value);
      return n;
    }
    function drawLabels() {
      labels.forEach(l => {
        if (l.alpha <= 0) return;
        const i = l.item, e = 1 - Math.pow(1 - l.alpha, 3), c = i.c, [wx, wy] = spot(i);
        const x = wx + i.dx, y = wy + i.dy + (c && !i.out ? -2.2 * c.line : 0), size = 0.9 + 0.1 * e;
        const over = i.out ? countries.get(l.under) : c, under = over ? over.fill : color.ocean, ink = i.sea ? color['sea-label'] : on(under);
        g.globalAlpha = l.alpha;
        if (over && over.turning) { g.setTransform(dpr * size, 0, 0, dpr * size, dpr * x, dpr * y); letter(g, i, i.f, ink, under); }
        else { const n = pictured(i, ink, under); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(n, Math.round(dpr * x - n.width * size / 2), Math.round(dpr * y - n.height * size / 2), n.width * size, n.height * size); }
      });
      g.globalAlpha = 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ── Time ──────────────────────────────────────────────────────────────
    function invalidate() { dirty = true; if (!frame && !dead && levels.world && countries.size) { last = 0; frame = requestAnimationFrame(tick); } }
    const still = () => reduce.matches;
    function setCam(c) {
      const n = G.clamp(c, size);
      if (n.x === cam.x && n.y === cam.y && n.k === cam.k) return;
      cam = n;
      emit('view', view());
    }
    function advance(now, dt) {
      if (!motion) return;
      const m = motion;
      if (m.kind === 'zoom') {
        const k = Math.abs(Math.log(m.k / cam.k)) < 0.002 ? m.k : cam.k * Math.pow(m.k / cam.k, 1 - Math.exp(-dt / ZOOM_TAU));
        setCam(G.zoomAt(cam, size, k, m.p));
        if (k === m.k) motion = null;
      } else if (m.kind === 'glide') {
        const f = Math.exp(-dt / GLIDE_TAU);
        setCam({ x: cam.x - m.vx * dt / cam.k, y: cam.y - m.vy * dt / cam.k, k: cam.k });
        m.vx *= f; m.vy *= f;
        if (Math.hypot(m.vx, m.vy) < 0.02) motion = null;
      } else {
        if (m.start === null) m.start = now;
        const t = Math.min(1, (now - m.start) / m.ms), n = smooth(t);
        setCam(m.path.at(n));
        if (t >= 1) { motion = null; home = !!m.home; }
      }
      if (!motion) { cam.x -= Math.floor(cam.x); dirty = true; }     // one more, sharp
    }
    function settle(dt) {                  // colours and labels on their way
      let busy = false;
      const f = still() ? 1 : 1 - Math.exp(-dt / STATE_TAU);
      countries.forEach(c => {
        const to = goal(c), line = c.state && !c.flat ? 1 : 0, mark = c.state ? 1 : 0;
        if (c.state) c.lineOf = c.state;
        const far = Math.max(...to.map((v, i) => Math.abs(v - c.fill[i])));
        c.turning = far > 0.6;
        if (c.turning) { c.fill = mix(c.fill, to, f); busy = true; } else c.fill = to.slice();
        const hot = c.id === hovered ? 1 : 0;
        if (Math.abs(hot - c.hot) > 0.01) { c.hot += (hot - c.hot) * f; busy = true; } else c.hot = hot;
        if (Math.abs(line - c.line) > 0.01) { c.line += (line - c.line) * f; busy = true; } else c.line = line;
        if (Math.abs(mark - c.mark) > 0.01) { c.mark += (mark - c.mark) * f; busy = true; } else c.mark = mark;
        const rest = c.state && c.flat && !c.line ? c.state : null;
        if (rest !== c.rest) { c.rest = rest; bakes++; }
        c.live = (!!c.state && !rest) || c.id === hovered || far > 0.6 || c.line > 0 || c.hot > 0 || rest !== (ground.states.get(c.id) || null);
      });
      labels.forEach((l, key) => {
        const step = still() ? 1 : dt / LABEL_MS;
        l.alpha = Math.min(1, Math.max(0, l.alpha + (l.on ? step : -step)));
        if (l.on ? l.alpha < 1 : l.alpha > 0) busy = true;
        if (!l.on && l.alpha <= 0) labels.delete(key);
      });
      return busy;
    }
    function tick(now) {
      frame = 0;
      const t0 = performance.now(), dt = last ? Math.min(50, now - last) : 16;
      last = now;
      slice = Math.min(SLICE[1], Math.max(SLICE[0], slice + (dt > 19 ? -2 : 0.5)));
      dirty = false;
      advance(now, dt);
      findDots();
      placeLabels();
      if (pointer) hover(find(pointer.x, pointer.y, pointer.type));
      const busy = settle(dt);
      const more = draw(now);
      frames++; spent = performance.now() - t0;
      if ((motion || busy || more || dirty) && !frame) frame = requestAnimationFrame(tick);
    }

    // ── Asking the map ────────────────────────────────────────────────────
    function find(x, y, type) {
      const p = G.toWorld(cam, size, { x, y }), reach = REACH[type] || REACH.mouse;
      if (once(cam.k) && Math.abs(p.x - G.nearestX(G.CENTER, cam.x)) > 0.5) return null;      // beside the world
      // On a country's own land a dot must be hit more nearly than at sea, or a finger on
      // France would find Andorra.
      const on = countries.get(G.pick(level(), p.x, p.y)), near = (on && !on.dot ? Math.min(reach, 10) : reach) / cam.k;
      return G.pick(level(), p.x, p.y, { reach: Math.min(reach, 12) / cam.k, dots: dots.filter(d => Math.hypot(d.world.x - G.nearestX(p.x, d.world.x), d.world.y - p.y) <= near).map(d => ({ id: d.c.id, x: d.world.x, y: d.world.y, r: near })) });
    }
    // Whether a country's middle is in a view, and not under a button.
    function clearOf(c, view) {
      const a = c.anchors[0], p = G.toScreen(view, size, { x: G.nearestX(a[0], view.x), y: a[1] });
      return p.x > 20 && p.y > 20 && p.x < size.w - 20 && p.y < size.h - 20 && covered.every(b => p.x < b.x - 6 || p.x > b.x + b.w + 6 || p.y < b.y - 6 || p.y > b.y + b.h + 6);
    }
    const publicOf = c => (c ? { id: c.id, name: c.name } : null);
    function hover(id) {
      if (id && can && !can.has(id)) id = null;
      if (id === hovered) return;
      hovered = id;
      canvas.style.cursor = id ? 'pointer' : '';
      emit('hover', { country: publicOf(countries.get(id)) });
      invalidate();
    }
    function choose(x, y, type) {
      if (!countries.size) return;
      const p = G.toWorld(cam, size, { x, y });
      emit('select', Object.assign({ country: publicOf(countries.get(find(x, y, type))) }, G.unproject(p.x, p.y)));
    }

    // ── Pointers ──────────────────────────────────────────────────────────
    const down = new Map();
    let press = null, pinch = null, trail = [];
    const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const stop = () => { const moving = !!motion && (motion.kind !== 'glide' || Math.hypot(motion.vx, motion.vy) > 0.15); motion = null; return moving; };
    const held = () => { const [a, b] = [...down.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }; };
    function onDown(e) {
      if (e.button !== 0 && e.button !== 1) return;
      if (e.button === 1) e.preventDefault();
      byKeyboard = false;
      const p = local(e), caught = stop();
      down.set(e.pointerId, p);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
      if (down.size === 1) press = { p, cam, type: e.pointerType, quiet: caught || e.button === 1, moved: false };
      else if (down.size === 2) { press.quiet = press.moved = true; pinch = Object.assign(held(), { cam }); }
      if (e.pointerType === 'touch') { pointer = null; hover(null); }
      trail = [];
      invalidate();
    }
    function onMove(e) {
      const p = local(e);
      if (!down.has(e.pointerId)) { if (e.pointerType !== 'touch' && !down.size) { pointer = { x: p.x, y: p.y, type: e.pointerType }; invalidate(); } return; }
      down.set(e.pointerId, p);
      if (pinch) {
        if (down.size < 2) return;
        const s = held(), at = G.toWorld(pinch.cam, size, pinch), k = Math.min(G.MAX_K, Math.max(G.minScale(size), pinch.cam.k * s.d / pinch.d));
        home = false;
        setCam({ x: at.x - (s.x - size.w / 2) / k, y: at.y - (s.y - size.h / 2) / k, k });
        invalidate();
        return;
      }
      if (!press) return;
      if (!press.moved && Math.hypot(p.x - press.p.x, p.y - press.p.y) >= (DRAG[press.type] || DRAG.mouse)) {
        press.moved = true;
        // From where it became a drag, so the map neither jumps nor lags behind.
        const f = (DRAG[press.type] || DRAG.mouse) / Math.hypot(p.x - press.p.x, p.y - press.p.y);
        press.p = { x: press.p.x + (p.x - press.p.x) * f, y: press.p.y + (p.y - press.p.y) * f };
        press.cam = cam;
        pointer = null; hover(null);
        canvas.classList.add('is-dragging');
      }
      if (!press.moved) return;
      home = false;
      setCam({ x: press.cam.x - (p.x - press.p.x) / cam.k, y: press.cam.y - (p.y - press.p.y) / cam.k, k: cam.k });
      // Held against an edge, the map follows again as soon as the pointer turns back.
      press.cam = cam; press.p = p;
      trail.push({ t: e.timeStamp, x: p.x, y: p.y });
      while (trail.length > 2 && e.timeStamp - trail[0].t > 80) trail.shift();
      invalidate();
    }
    function onUp(e) {
      if (!down.has(e.pointerId)) return;
      const p = local(e);
      down.delete(e.pointerId);
      if (pinch) {
        if (down.size >= 2) { pinch = Object.assign(held(), { cam }); return; }
        pinch = null;
        invalidate();                      // sharp again
        const [rest] = down.values();      // the finger left behind goes on panning, and never chooses
        if (rest) { press = { p: rest, cam, type: 'touch', quiet: true, moved: true }; trail = []; return; }
      }
      if (down.size) return;
      const was = press;
      press = null;
      canvas.classList.remove('is-dragging');
      if (!was) return;
      if (e.type === 'pointercancel') { cam.x -= Math.floor(cam.x); return; }
      if (e.pointerType !== 'touch') pointer = { x: p.x, y: p.y, type: e.pointerType };
      if (was.moved) {
        const a = trail[0], b = trail[trail.length - 1];
        if (a && b && b.t > a.t && e.timeStamp - b.t < 60 && !still()) {
          let vx = (b.x - a.x) / (b.t - a.t), vy = (b.y - a.y) / (b.t - a.t);
          const v = Math.hypot(vx, vy), f = Math.min(1, GLIDE_MAX / (v || 1));
          if (v > 0.12) motion = { kind: 'glide', vx: vx * f, vy: vy * f };
        }
        if (!motion) cam.x -= Math.floor(cam.x);
      } else if (!was.quiet && e.button === 0) choose(was.p.x, was.p.y, was.type);
      invalidate();
    }
    const onLeave = () => { if (!down.size) { pointer = null; hover(null); } };
    function zoomTo(k, p) {
      home = false;
      k = Math.min(G.MAX_K, Math.max(G.minScale(size), k));
      if (still()) { motion = null; setCam(G.zoomAt(cam, size, k, p)); } else motion = { kind: 'zoom', k, p };
      invalidate();
    }
    const aimed = () => (motion && motion.kind === 'zoom' ? motion.k : cam.k);
    function onWheel(e) {
      e.preventDefault();
      if (down.size) return;
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.h : 1);
      const p = local(e);
      zoomTo(aimed() * Math.exp(-Math.max(-240, Math.min(240, d)) * (e.ctrlKey ? 0.01 : 0.0022)), p);
    }
    const MOVES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    function onKey(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const m = MOVES[e.key];
      if (m) { const by = e.shiftKey ? 160 : 48; motion = null; home = false; setCam({ x: cam.x + m[0] * by / cam.k, y: cam.y + m[1] * by / cam.k, k: cam.k }); }
      else if (e.key === '+' || e.key === '=') zoomBy(1.6);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.6);
      else if (e.key === '0') resetView();
      else if (e.key === 'Enter' || e.key === ' ') { if (!e.repeat) choose(size.w / 2, size.h / 2, 'mouse'); }
      else return;
      e.preventDefault();
      byKeyboard = true;
      invalidate();
    }
    const onFocus = () => { byKeyboard = canvas.matches(':focus-visible') && !down.size; invalidate(); };
    const events = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave], ['keydown', onKey], ['focus', onFocus], ['blur', onFocus]];
    events.forEach(([n, fn]) => canvas.addEventListener(n, fn));
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // ── Size ──────────────────────────────────────────────────────────────
    const start = () => G.clamp({ x: G.CENTER, y: 0.4, k: G.minScale(size) }, size);     // the whole world
    function resize() {
      const w = host.clientWidth, h = host.clientHeight, d = Math.min(window.devicePixelRatio || 1, 3);
      if (!w || !h) return;
      size = { w, h }; dpr = d;
      const at = host.getBoundingClientRect();
      covered = (o.over || []).map(n => { const b = n.getBoundingClientRect(); return { x: b.left - at.left, y: b.top - at.top, w: b.width, h: b.height }; });
      const W = Math.round(w * d), H = Math.round(h * d);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      ground.stale = true;
      if (motion && motion.kind === 'fly') { const m = motion; motion = null; home = !!m.home; cam = m.to; }
      cam = home ? start() : G.clamp(cam, size);
      if (levels.world && countries.size) { cancelAnimationFrame(frame); frame = 0; tick(performance.now()); emit('view', view()); }   // at once: a resized canvas is blank
    }
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    window.addEventListener('resize', resize);       // the pixel ratio can change without the size
    const theme = new MutationObserver(readTheme);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-palette', 'data-treatment'] });
    const treated = host.closest('[data-treatment]');
    if (treated) theme.observe(treated, { attributes: true, attributeFilter: ['data-treatment'] });
    if (document.fonts) document.fonts.ready.then(() => { if (!dead) { widths.clear(); names.clear(); invalidate(); } });

    // ── For the page ──────────────────────────────────────────────────────
    function view() { const min = G.minScale(size); return { x: cam.x - Math.floor(cam.x), y: cam.y, k: cam.k, zoom: cam.k / min, atMin: cam.k <= min * 1.001, atMax: cam.k >= G.MAX_K * 0.999 }; }
    function fly(to, isHome) {
      if (still()) { motion = null; cam = to; home = !!isHome; emit('view', view()); invalidate(); return; }
      const path = G.flight(cam, to, size);
      motion = { kind: 'fly', path, to, home: isHome, start: null, ms: Math.min(1400, Math.max(280, path.length * 420)) };
      home = false;
      invalidate();
    }
    const zoomBy = f => zoomTo(aimed() * f, { x: size.w / 2, y: size.h / 2 });
    const resetView = () => fly(start(), true);
    const known = id => { const c = countries.get(id); if (!c) throw new Error('No such country: ' + id); return c; };
    const map = {
      ready,
      on(type, fn) { listeners[type].add(fn); return () => listeners[type].delete(fn); },
      countries: () => [...countries.values()].map(publicOf),
      country: id => publicOf(countries.get(id)),
      setState(id, s, { flat } = {}) { if (s && !['selected', 'correct', 'incorrect'].includes(s)) throw new Error('No such state: ' + s); const c = known(id); c.state = s || null; c.flat = !!s && !!flat; invalidate(); },
      state: id => known(id).state,
      clearStates() {
        countries.forEach(c => { if (c.rest) { c.fill = land(c).slice(); c.mark = 0; ground.stale = true; } c.state = null; c.flat = false; });
        if (ground.stale) { [job, strips].forEach(j => { if (j && !j.done) j.steps.return(); }); job = strips = far = null; }
        invalidate();
      },
      setLabels(on) { labelsOn = !!on && on !== 'seas'; seasOn = !!on; invalidate(); },
      setLabel(id, on) { known(id).show = on === null || on === undefined ? null : on === 'room' ? on : !!on; invalidate(); },
      setChoosable(ids) { can = ids ? new Set([...ids].map(id => known(id).id)) : null; if (hovered) hover(hovered); invalidate(); },
      zoomBy, resetView,
      inView: id => clearOf(known(id), cam),
      flyTo(ids, { out } = {}) {
        const list = [].concat(ids).map(known), to = (some, near, most) => {
          const box = [Infinity, Infinity, -Infinity, -Infinity];
          some.forEach(c => { const by = G.nearestX(c.box[0], near) - c.box[0]; box[0] = Math.min(box[0], c.box[0] + by); box[1] = Math.min(box[1], c.box[1]); box[2] = Math.max(box[2], c.box[2] + by); box[3] = Math.max(box[3], c.box[3]); });
          return G.fitBox(box, size, Math.min(size.w, size.h) * 0.18, most);
        };
        const x = list[0].box[0];
        if (!out) { fly(to(list, x, 60000), false); return; }
        // The short way round, unless that is past the edge of a map this far out; then the
        // other way; then the first by itself, closer if need be.
        const most = Math.min(cam.k, 60000), ways = [[list, x, most], [list, G.CENTER, most], [[list[0]], x, most], [[list[0]], x, Math.max(most, 2 * size.w)]].map(w => to(...w));
        fly(ways.find(c => clearOf(list[0], c)) || ways[3], false);
      },
      reset() { map.clearStates(); labelsOn = seasOn = true; countries.forEach(c => { c.show = null; }); resetView(); },
      view,
      // For tests and measuring: what is drawn, and what it cost.
      stats: () => ({ frames, ms: spent, moving: !!frame, level: levels.world ? level().name : null, labels: [...labels.values()].filter(l => l.on).map(l => ({ id: l.item.c ? l.item.c.id : '~' + l.item.lines.join(' '), x: l.item.x, y: l.item.y, w: l.item.w, h: l.item.h, alpha: l.alpha, beside: !!l.item.out })), raised: [...countries.values()].filter(c => c.live).map(c => c.id), badges: badges.map(([x, y]) => ({ x, y })), dots: dots.map(d => ({ id: d.c.id, x: d.x, y: d.y })), hovered }),
      screen: (lon, lat) => { const p = G.project(lon, lat); return G.toScreen(cam, size, { x: G.nearestX(p.x, cam.x), y: p.y }); },
      destroy() {
        dead = true;
        cancelAnimationFrame(frame);
        ro.disconnect(); theme.disconnect();
        window.removeEventListener('resize', resize);
        canvas.remove(); probe.remove();
      }
    };
    return map;
  }

  NS.createMap = createMap;
})();
