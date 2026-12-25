// Meridian's interactive world map: draws the countries on a canvas and turns pointer,
// touch, wheel and keyboard input into moving about and choosing. It knows nothing of
// games: it reports what was chosen and shows the states it is given. The mathematics
// is geo.js. Its colours are CSS custom properties: the cartography's and, apart from
// them, the land's, which a colour treatment sets (styles/games/meridian.css). Another
// mode, palette or treatment (data-treatment on or above the host) is drawn at once.
//
//   const map = PergamonMeridian.createMap(host, { data, label, describedBy, over, first })
//     host          an element with a size; data: the folder of data/geography/; over:
//                   elements lying over the map, which labels keep clear of; first: ids of
//                   the countries named before the others (all alike without it)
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
//   map.setLettering(name)             how names are drawn: one of STYLES, below, at any time;
//                                      a promise, kept once its font is there and it shows
//   map.setChoosable(ids | null)       only these are highlighted under the mouse, and their
//                                      dots come first; null: all. 'select' still reports any
//   map.setMarked(ids | null)          which of the places too small to see get a dot; null: all.
//                                      The others keep their land, and can still be chosen by it
//   map.zoomBy(factor), map.resetView(), map.inView(id)
//   map.flyTo(id | [ids], { out })     out: no closer than now, if the first can be seen so
//   map.reset()                        states, labels and view as at the start
//   map.prepare(part)                  a promise: a country drawn as its own parts can be gone
//                                      to. part: its folder in `data` ('us/'); null: the world.
//                                      Rejects if it can't be loaded; the map stays as it is
//   map.travel(part, { ids, label })   goes there, prepared: a flight that nothing interrupts,
//                                      on which the parts appear (or, back, fade); a promise of
//                                      the arrival. The states are cleared. ids: named first,
//                                      choosable and marked. Then countries(), country() and the
//                                      rest are about what is there: the parts and the world
//                                      about them; the whole view is that country, and the map
//                                      keeps near it
//   map.view(), map.stats(), map.destroy()
//
// Choosing: a press that doesn't move. Dragging, pinching, or catching the map while it
// glides never chooses. A zoom or an arrow key while it flies somewhere counts from where it
// is going, and a press that doesn't move lets it fly on. A country too small to see is a dot, and the dot is easier to
// hit than it looks (REACH); so are small islands.
// A country drawn as its parts (its states) is the same map: in each level its shape gives way
// to theirs (geo.js: compose), and everything here draws, asks and names them as it does
// countries. Insets are shapes in open water, each in a frame: part of the map, whose size and
// place there depend only on the shape of the view (the data's layouts). The land about the
// country is darker, and nothing on it is named.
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
  const ZOOM_TAU = 55, STATE_TAU = 70, LABEL_MS = 170, GLIDE_LABEL = 80;   // ms
  const GLIDE_TAU = 130, GLIDE_MAX = 1.6;          // after a drag: ms, and px per ms at most
  const COLORS = ['ocean', 'line', 'land-0', 'land-1', 'land-2', 'land-3', 'land-4', 'border', 'coast', 'hover', 'selected', 'correct', 'incorrect', 'selected-line', 'correct-line', 'incorrect-line', 'label', 'halo', 'focus', 'band-1', 'band-2', 'band-3', 'edge', 'shade', 'ink', 'sea-label', 'beyond'];
  // The files, and the scales up to which each is used; each is also thinned for the
  // smaller scales of its range, so there are never many more points than pixels.
  const FILES = [{ name: 'world', scales: [600, 1250, 2200, 4000], from: 0 }, { name: 'region', scales: [11000, 32000], from: 2500 }, { name: 'detail', scales: [90000, Infinity], from: 18000 }];
  // How the map is drawn (px). Its colours are in the style sheet.
  const LOOK = {
    border: 1.15, borderMin: 0.92, coast: 1.05, coastMin: 0.55,
    water: [[30, 'band-1'], [16, 'band-2'], [6, 'band-3']],     // the coasts' glow, widest first
    shade: { width: 9, dark: 0.36, light: 0.2 },                // along the borders: its width, its strength in each mode
    about: { dark: 0.64, light: 0.55 }                          // how far the land about a country drawn as its parts leans to `beyond`
  };
  // Lettering: every country's name the same size, a new answer's a little larger; how big a
  // country is shows in how soon it is named. The territories are a weight lighter; the seas
  // have their own.
  const NAME = 12, ANSWER = 2;         // px; a new answer: so much more
  // The two styles of lettering (the page's Label Style). file: its font, upright and italic, in
  // vendor/map-fonts/, fetched when first used; scale: to look as large as the interface's font
  // at the same size; backing, behind each name: 'halo', soft, or 'veil', a translucent plate.
  const STYLES = {
    classic: { file: 'alegreya', scale: 1.16, backing: 'halo' },
    modern: { file: 'source-serif-4', scale: 1.08, backing: 'veil' }
  };
  const WEIGHTS = [600, 500, 700];     // countries', territories', a new answer's
  const PAD = { halo: [0, 0], veil: [4, 1], answer: [9, 4] };        // px about a name, part of its room; answer: a new one's plate
  // Fetched as data: the site's content policy names no fonts of its own. Both slants or neither.
  const fonts = {};
  const fontOf = file => fonts[file] || (fonts[file] = Promise.all([['', 'normal'], ['-italic', 'italic']].map(async ([end, slant]) => {
    const r = await fetch(`/vendor/map-fonts/${file}${end}.woff2`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return new FontFace(`Map ${file}`, await r.arrayBuffer(), { style: slant, weight: '400 900' }).load();
  })).then(both => both.forEach(f => document.fonts.add(f))).catch(e => { delete fonts[file]; throw e; }));
  const SEA = { weight: 500, italic: true, track: 0.15 };
  const TRAVEL = 1700, sweep = t => (1 - Math.cos(Math.PI * t)) / 2;      // ms, from the world to a country's parts; one long ease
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
    // What the map can be of: the world, or it with one country in parts. levels: by file.
    const WORLD = { folder: '', levels: {}, loading: {}, places: new Map(), first: o.first && new Set(o.first), frames: [] }, parts = new Map();
    let now = WORLD, countries = WORLD.places, waters = [], dead = false;
    let shown = null, passing = null;    // the parts that are to be seen, or were until the flight ends; that flight: { done, out: to the parts, e: how far it is, single }
    let color = {}, font = 'sans-serif', style = STYLES[o.lettering] || STYLES.classic, wanted = style, lift = 0;
    let frame = 0, last = 0, dirty = true, motion = null, frames = 0, spent = 0;
    let hovered = null, pointer = null, byKeyboard = false;
    let labelsOn = true, seasOn = true, can = null, marked = null, dots = [], covered = [];
    let chosen = null;                   // the country chosen last, and where: { id, at }
    let bakes = 0;                       // counts changes of what is painted into the map
    const labels = new Map();            // key → { key, item, alpha, on, gx, gy: still to glide }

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
      job = strips = null; far.clear(); themes++;
      if (passing && shown) makeVeil(shown);       // the old one is seen until the new one is painted
      font = getComputedStyle(host).fontFamily;
      seaOf.clear(); labels.clear(); names.clear();
      [WORLD, ...parts.values()].forEach(s => s.places.forEach(c => { c.fill = goal(c).slice(); }));
      if (countries.size) makeFar();
      invalidate();
    }
    const rgb = (c, a = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`;
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const land = c => color['land-' + (c.tint % 5)];
    const goal = c => { const base = c.state ? color[c.state] : land(c); return c.id === hovered ? mix(base, color.hover, c.state ? 0.25 : 1) : base; };

    // ── Data ──────────────────────────────────────────────────────────────
    // A country's parts are waited for, so not for ever.
    const get = name => fetch(`${o.data}${name}.json`, name.includes('/') ? { signal: AbortSignal.timeout(20000) } : {}).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); });
    const indexed = L => { L.byId = new Map(L.shapes.filter(s => s.id).map(s => [s.id, s])); return L; };
    const composed = (set, name, i) => indexed(G.compose(WORLD.levels[name][i], G.arrange(set.own[name][i], set.moves), set.part, set.kept));
    // A part's insets as they are for this shape of view: a layout is { from: its least width to
    // height, home: the box to show, frames: [{ id, box }] }, the shapes as in the last of them.
    function arrange(set) {
      const lay = set.layouts.find(l => size.w >= size.h * l.from), made = set.layouts[set.layouts.length - 1];
      if (set.layout === lay) return;
      Object.assign(set, { layout: lay, home: lay.home, frames: lay.frames, moves: new Map(made.frames.map((f, i) => [f.id, [f.box, lay.frames[i].box]])) });
      Object.keys(set.levels).forEach(name => { set.levels[name] = set.own[name].map((L, i) => composed(set, name, i)); });
      set.moves.forEach((m, id) => { if (set.places.has(id)) settleIn(set.places.get(id), m, set); });
      far.delete(set); seaOf.clear();
      if (shown === set) { ground.stale = soft.stale = true; labels.clear(); [job, strips].forEach(j => { if (j && !j.done) j.steps.return(); }); job = strips = null; makeFar(); }
    }
    function settleIn(c, m, set) {
      const { box: b, anchors, area } = c.made || (c.made = { box: c.box, anchors: c.anchors, area: c.area }), z = (m[1][2] - m[1][0]) / (m[0][2] - m[0][0]);
      Object.assign(c, { box: [...G.moved(m, b[0], b[1]), ...G.moved(m, b[2], b[3])], anchors: anchors.map(([x, y, w, h]) => [...G.moved(m, x, y), w * z, h * z]), area: area * z * z, main: set.levels.world[FILES[0].scales.length - 1].byId.get(c.id).polygons[0].box, seen: null });
    }
    function load(name, set = WORLD) {
      const { levels, loading, folder } = set;
      if (loading[name]) return loading[name];
      return (loading[name] = Promise.all([get(folder + name), set !== WORLD && load(name)]).then(([raw]) => {
        if (dead) return;
        levels[name] = FILES.find(f => f.name === name).scales.map((k, i) => {
          let L = G.decode(raw, Number.isFinite(k) && k !== raw.maxScale ? k : 0);
          if (set !== WORLD) { (set.own[name] || (set.own[name] = []))[i] = L; return composed(set, name, i); }
          return indexed(L);
        });
        invalidate();
      }).catch(e => { delete loading[name]; throw e; }));
    }
    const quietly = (name, set) => { if (!set.loading[name]) load(name, set).catch(() => {}); };   // a coarser level stays; asked again when next needed
    const placeOf = (x, set) => { const s = set.levels.world[FILES[0].scales.length - 1].byId.get(x.id), text = x.label || x.name; return Object.assign(x, { label: text, two: twoLines(text), main: s.polygons[0].box, island: s.island, width: new Map(), state: null, flat: false, rest: null, show: null, fill: [0, 0, 0], line: 0, lineOf: null, mark: 0, hot: 0 }); };
    const ready = Promise.all([get('countries'), load('world')]).then(([c]) => {
      if (dead) return;
      waters = c.waters;
      c.countries.forEach(x => { WORLD.places.set(x.id, placeOf(x, WORLD)); });
      readTheme();
      resize();
      idle(() => { if (!dead) quietly('region', WORLD); });
    });
    // A country's parts: { part: its id, layouts, countries }.
    async function loadParts(folder) {
      if (!parts.has(folder)) parts.set(folder, { folder, levels: {}, loading: {}, places: new Map(), own: {}, first: null, frames: [] });
      const set = parts.get(folder);
      if (!set.places.size) {
        const c = await (set.asked || (set.asked = get(folder + 'countries').catch(e => { set.asked = null; throw e; })));
        if (!set.layouts) Object.assign(set, { part: c.part, layouts: c.layouts, kept: c.countries.filter(x => x.shown) });
        arrange(set);
        await load('world', set);
        if (set.places.size || dead) return set;                       // asked for twice at once
        WORLD.places.forEach((c, id) => { if (id !== set.part) set.places.set(id, c); });
        c.countries.forEach(x => { set.places.set(x.id, Object.assign(placeOf(x, set), { of: set.part, anchors: x.anchors || [[(x.box[0] + x.box[2]) / 2, (x.box[1] + x.box[3]) / 2, 0, 0]] })); set.places.get(x.id).fill = land(x).slice(); });
        set.moves.forEach((m, id) => settleIn(set.places.get(id), m, set));
      }
      arrange(set);
      // The finer level it will be shown at, unless that takes too long: a coarser one does till then.
      const k = homeOf(set).k * (dpr > 1 ? 1.4 : 1), finer = FILES.filter(f => f.from && FILES[0].scales[3] < k && f.from < k).map(f => load(f.name, set).catch(() => {}));
      await Promise.race([Promise.all(finer), new Promise(r => setTimeout(r, 5000))]);
      return set;
    }
    // The level to draw at a scale, of those loaded; level(): at the view's, which also
    // asks for the files that are wanted there.
    function fit(k, set) {
      k *= dpr > 1 ? 1.4 : 1;
      const all = FILES.flatMap(f => set.levels[f.name] || []);
      return all.find(L => k <= L.maxScale) || all[all.length - 1];
    }
    function level() {
      FILES.forEach(f => { if (f.from && cam.k > f.from) quietly(f.name, now); });
      return fit(cam.k, now);
    }
    // How much of the parts is to be seen: all of it, but on the way there, when it goes with
    // the flight, and on the way back, when it goes with the scale (it may start from close up).
    function emerged(k, e = passing && passing.e) {
      if (!shown || !passing) return shown ? 1 : 0;
      const soft = t => t * t * (3 - 2 * t);
      if (passing.out) return soft(Math.min(1, Math.max(0, (e - 0.1) / 0.8)));
      const from = Math.log(G.minScale({ w: size.w, h: size.h }) * 1.25), to = Math.log(homeOf(shown).k * 0.9), t = Math.min(1, Math.max(0, (Math.log(k) - from) / (to - from)));
      return soft(t);
    }
    const painted = (k = cam.k, e) => (shown && emerged(k, e) === 1 ? shown : WORLD);      // what the ground is painted from; in between, the veil lies over it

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
    //   veil      a country's parts as they will be seen on arrival, cut out along its outline:
    //             laid over the ground on the way there and back, the more the nearer
    // What changes by itself (raised countries, dots, labels) is drawn over them every time;
    // a flat state is painted into them (pic.states; pic.v: which version of `bakes`). At rest the ground is exactly at the view's scale and nothing runs. The pictures
    // are in ordinary memory (willReadFrequently): graphics processors are slower at
    // outlines this detailed.
    const MARGIN = 0.12, STEP = 40, SOFT = 3, SLICE = [3, 7], REST_SLICE = 10;   // STEP: px dragged before a strip is painted; slices: ms a frame, the lesser when frames come late
    const picture = alpha => document.createElement('canvas').getContext('2d', { alpha: !!alpha, willReadFrequently: true });
    const softOf = () => ({ water: picture(), shade: picture(true), k: 0, x: 0, y: 0, ox: 0, W: 0, H: 0, stale: true, set: null });
    let soft = softOf(), ground = { g: picture(), cam: null, stale: true, states: new Map(), v: 0, set: WORLD, mute: 0 }, back = { g: picture(), cam: null }, job = null, strips = null, slice = SLICE[1], farJob = 0, veil = null, themes = 0;
    const far = new Map();               // of the world, and of the parts being seen
    const dark = () => light(color.ocean) < 0.2;
    // Is the whole world narrower than the view? Then it is drawn once, not repeated.
    // On the way to and from a country's parts it isn't repeated until its sides are out of view.
    const once = k => k < size.w * (passing && passing.single ? 2.2 : 1) - 0.5;
    const ease = k => Math.min(1.5, Math.max(0.5, 0.55 + 0.26 * Math.log2(k / 1100)));   // soft edges: narrower from afar

    // What of a level lies in a part of the world, copy by copy.
    function within(L, k, left, top, right, bottom, pad, single, places) {
      const mid = G.nearestX(G.CENTER, (left + right) / 2), out = { polygons: [], coast: [], border: [], lakes: [], copies: [] };
      const seen = (b, n) => b[2] + n > left - pad && b[0] + n < right + pad && b[3] > top - pad && b[1] < bottom + pad && (!single || Math.abs((b[0] + b[2]) / 2 + n - mid) <= 0.5);
      const big = (b, px) => Math.max(b[2] - b[0], b[3] - b[1]) * k > px;
      for (let n = Math.floor(left) - 1; n <= Math.ceil(right); n++) {
        if (1.05 + n < left - pad || n - 0.05 > right + pad) continue;
        out.copies.push(n);
        L.shapes.forEach(q => { const c = places.get(q.id); q.polygons.forEach(p => { if (big(p.box, 0.7) && seen(p.box, n)) out.polygons.push([n, p, c]); }); });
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
      const k = s.k / SOFT, L = fit(s.k / 2, s.set), left = (s.x + x) / k + s.ox, top = (s.y + y) / k, v = within(L, s.k, left, top, left + W / k, top + H / k, 40 / s.k, single, s.set.places), f = ease(s.k);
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
    function* readySoft(s, c, left, top, w, h, loose, single, set) {
      const r = c.k / s.k;
      if (!s.stale && s.set === set && (loose ? r > 0.7 && r < 1.45 : r === 1)) {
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
      s.set = set; s.k = c.k; s.ox = 0; s.x = Math.floor(left * k) - pad; s.y = Math.floor(top * k) - pad; s.W = Math.ceil(w * k) + 2 * pad + 1; s.H = Math.ceil(h * k) + 2 * pad + 1;
      [s.water, s.shade].forEach(q => { if (q.canvas.width !== s.W || q.canvas.height !== s.H) { q.canvas.width = s.W; q.canvas.height = s.H; } });
      yield* paintSoft(s, 0, 0, s.W, s.H, single);
      s.stale = false;
    }

    // A part (px, from its corner) of a picture { g, cam, w, h, res, L }.
    function* paint(pic, part, s = soft) {
      const { g, cam: c, w, h, res, L, single, set, mute } = pic, k = c.k, px = 1 / k, left = c.x + (part.x - w / 2) / k, top = c.y + (part.y - h / 2) / k, right = left + part.w / k, bottom = top + part.h / k;
      yield* readySoft(s, c, left, top, right - left, bottom - top, pic.quick, single, set);
      const v = within(L, k, left, top, right, bottom, 6 * px, single, set.places);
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
      const about = shown && LOOK.about[dark() ? 'dark' : 'light'] * mute, native = (q, p) => !!q && (q.of ? !q.shown : q.id === shown.part && !(p && apart(shown, p)));
      const base = q => (q ? land(q) : color['land-0']), tone = (q, p) => rgb(q && pic.states.has(q.id) ? color[pic.states.get(q.id)] : about && !native(q, p) ? mix(base(q), color.beyond, about) : base(q));
      const frames = set.frames.map(f => { const x = X(G.nearestX(f.box[0], c.x)), y = Y(f.box[1]); return [x, y, (f.box[2] - f.box[0]) * k, (f.box[3] - f.box[1]) * k]; });
      const fine = Math.min(1, 0.5 + k / 9000);      // finer from afar, or the Arctic islands turn to ink
      g.save();
      try {
        flat(); g.beginPath(); g.rect(part.x, part.y, part.w, part.h); g.clip();
        yield* lay(s.water, 1);
        flat(); graticule(g, { k, left, right, top, bottom, x: X, y: Y }, part, res, frames);
        g.strokeStyle = rgb(color.edge); yield* stroke(v.coast, 1, -0.7);    // the land's lit edge
        for (const [n, p, q] of v.polygons) { at(n); g.fillStyle = tone(q, p); g.fill(fillOf(p), 'evenodd'); if (heavy(p.rings()[0].length)) yield g; }
        v.copies.forEach(n => { at(n); seam(g, L, px, v.seen, n, null, tone); });
        yield* lay(s.shade, dark() ? LOOK.shade.dark : LOOK.shade.light);
        g.strokeStyle = rgb(color.border); yield* stroke(v.border, LOOK.border * Math.max(LOOK.borderMin, fine));
        const e = Math.max(LOOK.coastMin, fine);
        g.strokeStyle = rgb(color.coast, 0.35 + 0.65 * e); yield* stroke(v.coast, LOOK.coast * e);
        yield* lakes(g, v.lakes, at, res * k);
        flat(); g.strokeStyle = rgb(color.coast, 0.6); g.lineWidth = 1;
        frames.forEach(f => { g.beginPath(); corners(g, ...f); g.stroke(); });
      } finally { g.restore(); }
    }
    // Is this piece of the country where one of the insets really lies?
    const apart = (set, p) => set.kept.some(({ box: b }) => p.box[1] >= b[1] - 1e-3 && p.box[3] <= b[3] + 1e-3);
    const all = id => WORLD.places.get(id) || (shown && shown.places.get(id));
    const corners = (g, x, y, w, h) => { if (g.roundRect) g.roundRect(x, y, w, h, 4); else g.rect(x, y, w, h); };
    function seam(g, L, px, seen, n, id, tone) {
      g.lineCap = 'butt'; g.lineWidth = 1.5 * px;
      seams(L).forEach(m => { if ((id && m.id !== id) || !seen(m.box, n)) return; g.strokeStyle = tone(all(m.id)); g.beginPath(); g.moveTo(m.box[0], m.box[1]); g.lineTo(m.box[0], m.box[3]); g.stroke(); });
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
    function graticule(g, s, part, res, frames) {
      const step = stepOf(s.k), crisp = v => (Math.round(v * res) + 0.5) / res;
      g.save();
      if (frames.length) { g.beginPath(); g.rect(part.x, part.y, part.w, part.h); frames.forEach(f => corners(g, ...f)); g.clip('evenodd'); }      // an inset has a scale of its own
      g.strokeStyle = rgb(color.line, 0.5);
      g.lineWidth = 1 / res;
      g.beginPath();
      for (let d = Math.floor(s.left * 360 / step) * step; d <= s.right * 360 + step; d += step) { const x = crisp(s.x(d / 360)); g.moveTo(x, part.y); g.lineTo(x, part.y + part.h); }
      const n = Math.min(85, G.unproject(0, s.top).lat), b = Math.max(-85, G.unproject(0, s.bottom).lat);
      for (let d = Math.ceil(b / step) * step; d <= n; d += step) { const y = crisp(s.y(G.project(0, d).y)); g.moveTo(part.x, y); g.lineTo(part.x + part.w, y); }
      g.stroke();
      g.restore();
    }

    const drain = steps => { while (!steps.next().done); };
    // Works on a job for so many ms; true when it is finished.
    function run(j, ms) {
      const end = performance.now() + ms;
      while (!j.done) { if (settled(j.steps.next())) j.done = true; else if (performance.now() > end) return false; }
      return true;
    }
    // The flat states, as they are to be painted.
    const resting = set => new Map([...set.places.values()].filter(c => c.rest).map(c => [c.id, c.rest]));
    function begin(c, quick, e) {
      if (strips) { drain(strips.steps); strips = null; }
      if (job && !job.done) job.steps.return();
      const m = quick ? (c.k > cam.k ? 0.06 : 0.14) : MARGIN, res = quick ? Math.min(dpr, 1.25) : dpr, W = Math.round(Math.ceil(size.w * (1 + 2 * m)) * res), H = Math.round(Math.ceil(size.h * (1 + 2 * m)) * res);
      if (back.g.canvas.width !== W || back.g.canvas.height !== H) { back.g.canvas.width = W; back.g.canvas.height = H; }
      const set = painted(c.k, e);
      Object.assign(back, { cam: { x: c.x, y: c.y, k: c.k }, w: W / res, h: H / res, res, quick, set, mute: emerged(c.k, e), L: fit(c.k, set), single: once(c.k), stale: false, states: resting(set), v: bakes });
      job = { steps: paint(back, { x: 0, y: 0, w: back.w, h: back.h }), done: false };
    }
    function swap() {
      const was = ground; ground = back; back = was; job = null;
      if (ground.v !== was.v) { dirty = true; makeFar(); }    // once more, without what is now in it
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
      if (m && m.kind === 'fly') { const t = m.start === null ? 0 : Math.min(1, (now - m.start + 130) / m.ms); const e = m.ease(t), c = m.path.at(e); return { c: passing ? c : G.clamp(c, size), end: t === 1, e }; }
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
        else if (!job && (o.out || o.r < 0.9 || o.r > 1.2 || ground.set !== painted())) { const a = ahead(now); begin(a.c, !a.end, a.e); run(job, slice); }
        return !!job && !job.done;
      }
      // A drag goes on with the picture it has.
      const dragged = (!!press && press.moved) || !!motion;
      const same = pic => pic.L === fit(cam.k, painted()) && pic.mute === emerged(cam.k) && pic.single === once(cam.k);
      if (o.r === 1 && !ground.quick && ground.res === dpr && (dragged || (ground.v === bakes && same(ground)))) {
        if (job) { if (!job.done) job.steps.return(); job = null; }
        reached();
        if (strips && run(strips, slice)) strips = null;
        if (!strips && (o.out || o.by > STEP) && !slide()) { begin(cam, false); drain(job.steps); swap(); }     // thrown clear of it
        return !!strips;
      }
      if (!job || back.cam.k !== cam.k || back.quick || back.v !== bakes || !same(back) || lie(back).out) begin(cam, false);
      if (!run(job, REST_SLICE)) return true;
      swap();
      return false;
    }
    // The whole world, made when there is time: as it is seen now, and without a country's parts,
    // for the way back.
    const idle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 1500 }) : fn => setTimeout(fn, 60);
    function makeFar() {
      const turn = ++farJob, set = [painted(), WORLD].find((s, i) => { const f = far.get(s); return !f || (!i && f.v !== bakes); });
      if (!set) return;
      const k = 1500, g = picture(), h = Math.ceil(k * (G.BOTTOM - G.TOP));
      g.canvas.width = k; g.canvas.height = h;
      const pic = { g, cam: { x: G.CENTER, y: (G.TOP + G.BOTTOM) / 2, k }, w: k, h, res: 1, quick: false, L: fit(k, set), single: false, set, mute: set === WORLD ? 0 : 1, states: resting(set), v: bakes }, steps = paint(pic, { x: 0, y: 0, w: k, h }, softOf());
      const go = () => {
        if (dead || turn !== farJob) { steps.return(); return; }
        const end = performance.now() + 6;
        if (!frame) while (performance.now() < end) if (settled(steps.next())) { far.set(set, pic); makeFar(); return; }
        idle(go);
      };
      idle(go);
    }
    // The parts, painted as at the end of the flight, and only the country itself and the insets.
    let veiling = null;
    const makeVeil = set => veiling || (veiling = drawVeil(set).finally(() => { veiling = null; }));
    async function drawVeil(set) {
      const stamp = () => [set.folder, set.home, size.w, size.h, dpr, themes].join();
      while (!dead && !(veil && veil.stamp === stamp())) {
        const is = stamp(), c = homeOf(set), res = Math.min(dpr, 2), g = picture(true), W = g.canvas.width = Math.ceil(size.w * res), H = g.canvas.height = Math.ceil(size.h * res), was = shown;
        const pic = { g, cam: c, w: W / res, h: H / res, res, quick: false, L: fit(c.k, set), single: once(c.k), set, mute: 0, states: new Map() }, steps = paint(pic, { x: 0, y: 0, w: pic.w, h: pic.h }, softOf());
        for (let done = false; !done;) { const end = performance.now() + REST_SLICE; while (!(done = settled(steps.next())) && performance.now() < end); if (!done) await new Promise(r => setTimeout(r)); if (dead || is !== stamp()) { steps.return(); break; } }
        if (dead || is !== stamp()) continue;
        const cut = picture(true), q = cut.canvas.getContext('2d'), L = fit(c.k, WORLD), whole = L.byId.get(set.part), x = v => (v - c.x) * c.k * res + W / 2, y = v => (v - c.y) * c.k * res + H / 2;
        q.canvas.width = W; q.canvas.height = H;
        q.fillStyle = q.strokeStyle = '#000'; q.lineJoin = 'round';
        q.setTransform(c.k * res, 0, 0, c.k * res, x(0), y(0)); q.lineWidth = 1.2 / c.k;
        whole.polygons.forEach(p => { if (apart(set, p)) return; q.fill(fillOf(p), 'evenodd'); q.stroke(fillOf(p)); });
        q.setTransform(res, 0, 0, res, 0, 0);
        set.frames.forEach(({ box: b }) => { q.beginPath(); corners(q, x(b[0]) / res, y(b[1]) / res, (b[2] - b[0]) * c.k, (b[3] - b[1]) * c.k); q.lineWidth = 1; q.fill(); q.stroke(); });
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(q.canvas, 0, 0); g.globalCompositeOperation = 'source-over';
        // Copied to a canvas the graphics processor may keep: it is drawn at every frame.
        const kept = document.createElement('canvas'); kept.width = W; kept.height = H; kept.getContext('2d').drawImage(g.canvas, 0, 0);
        veil = { canvas: kept, cam: c, w: pic.w, h: pic.h, stamp: is };
      }
    }
    function backdrop() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = rgb(color.ocean); g.fillRect(0, 0, size.w, size.h);
      const pic = far.get(painted()) || far.get(WORLD);
      if (!pic) return;
      const z = cam.k / pic.cam.k, left = cam.x - size.w / 2 / cam.k;
      for (let n = Math.floor(left - G.CENTER + 0.5); ; n++) {
        const x = (G.CENTER - 0.5 + n - cam.x) * cam.k + size.w / 2, y = (G.TOP - cam.y) * cam.k + size.h / 2;
        if (x > size.w) break;
        if (once(cam.k) && n !== Math.round(cam.x - G.CENTER)) continue;
        // Only what is in view: enlarged whole, the picture would be immense.
        const a = Math.max(0, -x / z), b = Math.max(0, -y / z), W = Math.min(pic.w, (size.w - x) / z) - a, H = Math.min(pic.h, (size.h - y) / z) - b;
        if (W > 0 && H > 0) g.drawImage(pic.g.canvas, a, b, W, H, x + a * z, y + b * z, W * z, H * z);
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
      if (shown && veil && ground.set === WORLD && emerged(cam.k) > 0) {
        const z = cam.k / veil.cam.k;
        g.globalAlpha = emerged(cam.k);
        g.drawImage(veil.canvas, dpr * (size.w / 2 + (G.nearestX(veil.cam.x, cam.x) - cam.x) * cam.k - veil.w * z / 2), dpr * (size.h / 2 + (veil.cam.y - cam.y) * cam.k - veil.h * z / 2), veil.w * z * dpr, veil.h * z * dpr);
        g.globalAlpha = 1;
      }
      drawStates();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawLeaders();
      drawDots();
      drawLabels();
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
      const L = fit(cam.k, now), px = 1 / cam.k, w = size.w, h = size.h, left = cam.x - w / 2 * px, top = cam.y - h / 2 * px, right = left + w * px, bottom = top + h * px, mid = G.nearestX(G.CENTER, cam.x), single = once(cam.k);
      const seen = (b, n) => b[2] + n > left - 20 * px && b[0] + n < right + 20 * px && b[3] > top - 20 * px && b[1] < bottom + 20 * px && (!single || Math.abs((b[0] + b[2]) / 2 + n - mid) <= 0.5);
      const up = c => -2.2 * Math.max(c.line, 0.5 * c.hot);
      const parts = [];
      lively.forEach(c => { const q = L.byId.get(c.id); for (let n = Math.floor(left) - 1; n <= Math.ceil(right); n++) { const p = q.polygons.filter(p => seen(p.box, n)); if (p.length) parts.push({ c, q, n, p }); } });
      if (!parts.length) return;
      const at = (n, y = 0) => g.setTransform(dpr * cam.k, 0, 0, dpr * cam.k, dpr * (w / 2 + (n - cam.x) * cam.k), dpr * (h / 2 - cam.y * cam.k + y));
      // The shadow: the shapes drawn at a quarter of the size, a few times about their place.
      const F = 4, S = fit(cam.k / 2, now), cast = parts.filter(({ c }) => Math.max(c.line, 0.5 * c.hot) > 0.01);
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
    // unseen: too small, and not to be marked; it isn't named either.
    function findDots() {
      const boxes = [], mid = G.nearestX(G.CENTER, cam.x);
      countries.forEach(c => {
        const b = c.main, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2;
        c.dot = c.unseen = false;
        if (passing && c.of) return;       // not yet there to be found
        if (Math.max(b[2] - b[0], b[3] - b[1]) * cam.k >= DOT) return;
        if (marked && !marked.has(c.id)) { c.unseen = true; return; }
        const wx = once(cam.k) ? G.nearestX(x, mid) : G.nearestX(x, cam.x), p = G.toScreen(cam, size, { x: wx, y });
        if (p.x < -20 || p.y < -20 || p.x > size.w + 20 || p.y > size.h + 20) return;
        boxes.push({ x: p.x, y: p.y, w: DOT_GAP, h: DOT_GAP, priority: (c.state ? 1 : 0) + (can && can.has(c.id) ? 0.5 : 0) + c.area, c, world: { x: wx, y } });
      });
      const shown = G.place(boxes);
      dots = boxes.filter(b => shown.has(b));
      dots.forEach(d => { d.c.dot = true; });
    }
    // A small quiet point; it grows and takes its colour when hovered, chosen or answered.
    function drawDots() {
      const r0 = cam.k < 700 ? 1.3 : cam.k < 1800 ? 1.7 : 2.1;
      const shape = (d, r) => { g.beginPath(); g.arc(d.x, d.y, r, 0, 7); };
      dots.forEach(d => {
        const c = d.c, on = Math.max(c.line, 0.6 * c.hot, 0.45 * c.mark), r = r0 + 3.6 * on;
        shape(d, r + 1); g.fillStyle = rgb(color.ocean, 0.55 + 0.35 * on); g.fill();
        shape(d, r);
        g.fillStyle = rgb(mix(mix(color.ocean, color.label, 0.72), c.fill, Math.min(1, Math.max(on * 1.5, c.mark)))); g.fill();
        if (c.line > 0.01) { g.lineWidth = 1.6; g.strokeStyle = rgb(color[c.lineOf + '-line'], c.line); g.stroke(); }
      });
    }

    // ── Labels ────────────────────────────────────────────────────────────
    const widths = new Map(), spaced = 'letterSpacing' in g;
    const setFont = (f, size, q = g) => { q.font = `${f.italic ? 'italic ' : ''}${f.weight} ${size * style.scale}px "Map ${style.file}", Georgia, ${font}`; };
    // A new answer, until the next is asked for; and a name's lettering, room and text.
    const fresh = c => !!c.state && !c.flat && c.state !== 'selected';
    const extra = c => (fresh(c) ? ANSWER : 0);
    const lettering = c => ({ weight: WEIGHTS[fresh(c) ? 2 : first(c) ? 0 : 1], size: NAME + extra(c), track: 0.02 });
    const pad = c => PAD[fresh(c) ? 'answer' : style.backing];
    // The font or the style has changed: everything measured or drawn with the old one goes.
    function relettered() {
      widths.clear(); names.clear(); seaOf.clear();
      // The middle of the letters on the middle of the name.
      const mid = t => { const m = g.measureText(t); return (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 200; };
      g.save(); setFont({ weight: WEIGHTS[0] }, 100); g.textBaseline = 'middle'; lift = (mid('H') + mid('x')) / 2; g.restore();
      invalidate();
    }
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
    // Where a name can stand, best first: on the land, in the boxes made for it (tools/
    // build-labels.mjs), sliding within them to stay in view and clear of markers; or, for
    // the small and the narrow, at the end of a leader line. Off its land no name goes without
    // one, but a new answer's, which may stand against its coast.
    // First the names that must be there, then the others as they fit: the countries asked
    // for before the territories, the larger before the smaller, and the seas among them.
    const first = c => !now.first || now.first.has(c.id);
    //
    // What lies under a name is asked again at each step of scale, a few milliseconds a frame:
    // until its turn the last answer stands, or null if there is none. urgent: at once.
    const seaOf = new Map();               // key → { at, is }
    let asking = 0, urgent = false, scale = 0, detail = '';      // asking: ms spent in this frame
    function recall(key, steps, make) {
      const at = detail + Math.round(scale * steps), old = seaOf.get(key);
      if (old && old.at === at) return old.is;
      if (asking > 2.5 && !urgent) { dirty = true; return old ? old.is : null; }
      const t = performance.now(), is = make();
      seaOf.set(key, { at, is });
      asking += performance.now() - t;
      return is;
    }
    const AROUND = [0, -0.6, 0.6, Math.PI, Math.PI + 0.6, Math.PI - 0.6, -Math.PI / 2, Math.PI / 2];
    // The middle of a name w × h that starts d from a point, in direction a.
    const offset = (a, d, w, h) => { const cx = Math.cos(a), cy = Math.sin(a), side = Math.abs(cx) > 0.3; return [cx * d + (side ? Math.sign(cx) * w / 2 : 0), cy * d + (side ? 0 : Math.sign(cy) * h / 2)]; };
    // How much of a name's box is land: its own country's, and others'.
    function under(c, wx, wy, dx, dy, w, h) {
      const L = level(), nx = Math.max(3, Math.ceil(w / 11)), r = { own: 0, other: 0 }, one = 1 / (3 * (nx + 1));
      for (let i = 0; i <= nx; i++) for (let j = -1; j <= 1; j++) { const id = G.pick(L, wx + (dx + (i / nx - 0.5) * w) / cam.k, wy + (dy + j * h * 0.42) / cam.k); if (id) r[id === c.id ? 'own' : 'other'] += one; }
      return r;
    }
    // From the middle of a country in direction a: where its land ends and a name can start,
    // and how much of others' land would lie under it and close about it.
    function shore(c, wx, wy, a, w, h) {
      const [d, other, near] = recall(`${c.id}|${c.dot}|${a.toFixed(1)}|${extra(c)}`, 4, () => {
        let d = c.dot ? 9 : 4;
        for (; d < 170; d += 4) { const u = under(c, wx, wy, ...offset(a, d, w, h), w, h); if (!u.own || c.dot) return [d + (c.dot ? 0 : 2), u.other, c.dot ? 0 : under(c, wx, wy, ...offset(a, d, w, h), w + 12, h + 30).other]; }
        return [Infinity, 1, 1];
      }) || [Infinity, 1, 1];
      return { d, other, near };
    }
    // Surrounded by land: an enclave shares no boundary in the data, like an island.
    const enclosed = (c, wx, wy) => recall(c.id + '|in', 1, () => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([i, j]) => G.pick(level(), wx + i * ((c.main[2] - c.main[0]) / 2 + 0.0008), wy + j * ((c.main[3] - c.main[1]) / 2 + 0.0008))).length > 2);
    // Is there only water under a sea's name?
    const openWater = (key, p, w, h) => recall(key + '~', 3, () => [-4, -3, -2, -1, 0, 1, 2, 3, 4].every(i => [-0.5, 0, 0.5].every(j => !G.pick(level(), p.x + i / 8 * w * 1.06 / cam.k, p.y + j * h / cam.k))));
    const FAR = [14, 28, 46, 68, 96];        // how far beyond a country's edge a name at the end of a line stands, px
    const NARROW = 0.152;                   // the size of name a country has room for, to its own size: below this it is too slim
    // A state's name moves off its middle only as far as it must, to clear a lake or a marker.
    const NEAR = [[0, 0], ...[0.2, 0.4, 0.6, 0.8, 1].flatMap(d => [[0, -d], [0, d], [d, 0], [-d, 0]])];
    const SLOTS = [[0, 0], [0, -0.6], [0, 0.6], [0.6, 0], [-0.6, 0], [0, -1], [0, 1], [1, 0], [-1, 0]];
    function placeLabels() {
      const placed = [], lines = [], L = level(), ponds = [];
      let early = 0;                       // lines for countries not yet due a name beside them
      // An inset's frame: nothing across it, and nothing in it but its own name.
      let whose = null;
      const framed = (x, y, w, h) => boxes.every(f => x + w / 2 < f.l - 2 || x - w / 2 > f.r + 2 || y + h / 2 < f.t - 2 || y - h / 2 > f.b + 2 || (f.id === whose && x - w / 2 > f.l + 2 && x + w / 2 < f.r - 2 && y - h / 2 > f.t + 1 && y + h / 2 < f.b - 1));
      const fits = (x, y, w, h, m = 5) => framed(x, y, w, h) && x - w / 2 > m && x + w / 2 < size.w - m && y - h / 2 > m && y + h / 2 < size.h - m &&
        covered.every(b => x + w / 2 < b.x || x - w / 2 > b.x + b.w || y + h / 2 < b.y || y - h / 2 > b.y + b.h);
      const wet = (x, y, w, h) => ponds.some(b => b[2] > x - w / 2 && b[0] < x + w / 2 && b[3] > y - h / 2 && b[1] < y + h / 2);
      const free = (x, y, w, h, pad = 3) => placed.every(p => Math.abs(p.x - x) * 2 >= p.w + w + 2 * pad || Math.abs(p.y - y) * 2 >= p.h + h + 2 * pad) && lines.every(l => !G.cuts(l, x, y, w + 4, h + 2));
      // Leader lines: never through a name or a marker, nor across one another; and only so
      // many for countries not yet due a name.
      const most = Math.max(4, Math.min(8, Math.round(size.w * size.h / 97000)));
      const open = (l, c) => placed.every(p => !G.cuts(l, p.x, p.y, p.w + 4, p.h + 2)) && lines.every(q => !G.cross(l, q)) && dots.every(d => d.c === c || !G.cuts(l, d.x, d.y, 11, 11));
      const clear = (c, x, y, w, h, gap) => dots.every(d => d.c === c || Math.abs(d.x - x) > w / 2 + gap || Math.abs(d.y - y) > h / 2 + gap * 0.6);
      const sx = x => (G.nearestX(x, cam.x) - cam.x) * cam.k + size.w / 2, sy = y => (y - cam.y) * cam.k + size.h / 2;
      const boxes = now.frames.map(({ id, box: b }) => { const l = sx((b[0] + b[2]) / 2) - (b[2] - b[0]) * cam.k / 2, t = sy(b[1]); return { id, l, t, r: l + (b[2] - b[0]) * cam.k, b: t + (b[3] - b[1]) * cam.k }; });
      L.lakes.forEach(({ box: b }) => { if (Math.max(b[2] - b[0], b[3] - b[1]) * cam.k < 10) return; const l = sx(b[0]), t = sy(b[1]); if (l < size.w && t < size.h && l + (b[2] - b[0]) * cam.k > 0 && t + (b[3] - b[1]) * cam.k > 0) ponds.push([l, t, l + (b[2] - b[0]) * cam.k, t + (b[3] - b[1]) * cam.k]); });
      if (passing) { labels.forEach(l => { l.on = false; }); return; }      // the seas' names would jump from place to place; back on arrival
      const before = new Map();            // country → its name as it is now
      asking = 0; scale = Math.log2(cam.k); detail = L.name;
      labels.forEach(l => { if (l.on && l.item.c) before.set(l.item.c.id, l); l.on = false; });
      // A name that only moves a little glides there; one that goes elsewhere fades over.
      const keep = i => {
        placed.push(i);
        const old = i.c && before.get(i.c.id);
        let l = labels.get(i.key), jump = null;
        if (l || (old && old.item.lines.length === i.lines.length)) {
          const m = l || old, [ax, ay] = spot(m.item), [bx, by] = spot(i);
          jump = [ax + m.item.dx + m.gx - bx - i.dx, ay + m.item.dy + m.gy - by - i.dy];
          if (!l && Math.hypot(...jump) < 70) { l = m; labels.delete(m.key); l.key = i.key; labels.set(i.key, l); }
        }
        const moved = !l || Math.hypot(jump[0] - l.gx, jump[1] - l.gy) > 2.5;
        if (!l) labels.set(i.key, l = { key: i.key, alpha: 0, gx: 0, gy: 0, grow: 1, lit: i.c && fresh(i.c) ? 1 : 0 });
        else if (moved && Math.hypot(...jump) >= 70) { l.alpha = l.gx = l.gy = 0; }
        else if (moved && !still()) { l.gx = jump[0]; l.gy = jump[1]; }
        if (moved && i.out) {                // the country it mostly lies over, or the water
          const wx = cam.x + (i.x - size.w / 2) / cam.k, wy = cam.y + (i.y - size.h / 2) / cam.k, u = under(i.c, wx, wy, 0, 0, i.w, i.h);
          l.under = u.own + u.other > 0.5 ? G.pick(L, wx, wy) : null;
        }
        if (l.item && l.lit && !fresh(i.c) && !still()) l.grow = l.item.f.size > i.f.size ? l.item.f.size / i.f.size : l.grow;     // an answer's name settles to its usual size
        l.item = i; l.on = true;
        return true;
      };

      // On its land. loose: a name that must be there may be a little too big for it, and
      // cover other countries' dots.
      function inside(c, must, loose) {
        c.fit = 0; whose = c.id;
        if (c.dot) return false;
        const f = lettering(c), [px, py] = pad(c), old = before.get(c.id), two = c.two, [hx, hy] = c.anchors[0];
        let best = null, score = Infinity;
        c.anchors.forEach(([ax, ay, aw, ah], i) => [[c.label], two].forEach((lines, j) => {
          if (!lines) return;
          const key = `${c.id}|${i}|${lines.length}`, stays = !!old && old.key === key, room = aw * cam.k, tall = ah * cam.k;
          const w = wide(lines, f) + 2 * px, h = lines.length * f.size * 1.15 + 2 * py, em = (w - 2 * px) / f.size, most = Math.min((room - 2 * px) / (em + 0.5), (tall - 2 * py) / (lines.length * 1.15 + 0.25));
          c.fit = Math.max(c.fit, most);
          if (most * 1.45 < f.size || (!must && i > 1 && most < f.size)) return;       // most: the size it has room for
          const tight = most * (stays ? 1.15 : 1.08) < f.size;
          // A little too big for its box: still good if next to nothing of it leaves the country.
          if (tight && !loose && (recall(`${key}|${extra(c)}`, 6, () => under(c, ax, ay, 0, 0, w, h).own) || 0) < (stays ? 0.86 : 0.9)) return;
          const slackX = Math.max(0, room - w - f.size * 0.5) / 2, slackY = Math.max(0, tall - h - f.size * 0.25) / 2, m = must || stays ? 6 : 16;
          const mid = (v, half, edge, slack) => Math.max(-slack, Math.min(slack, Math.max(m + 1 + half - v, Math.min(0, edge - m - 1 - half - v))));
          const cx = sx(ax), cy = sy(ay), bx = mid(cx, w / 2, size.w, slackX), by = mid(cy, h / 2, size.h, slackY);
          const base = 3.2 * Math.min(1, Math.hypot(ax - hx, ay - hy) / Math.sqrt(c.area)) + j * 0.7 + (tight ? 1 : 0) - (stays ? (c.of ? 0.4 : 1.2) : 0);      // a state's goes back to its middle sooner
          (c.of ? NEAR : SLOTS).forEach(([p, q], n) => {
            const dx = n ? p * slackX : bx, dy = n ? q * slackY : by, x = cx + dx, y = cy + dy, dodge = clear(c, x, y, w, h, 5);
            const cost = base + (!n ? 0 : c.of ? 0.2 + 0.35 * Math.hypot(dx - bx, dy - by) / f.size : 0.6 + n * 0.12) - (stays && old.item.slot === n ? (c.of ? 0.2 : 0.5) : 0) + (dodge ? 0 : 4) + (wet(x, y, w, h) ? 1.4 : 0);
            if (cost >= score || (!dodge && !loose) || !fits(x, y, w, h, m) || !free(x, y, w, h)) return;
            score = cost;
            best = { key, slot: n, c, lines, f, x, y, w, h, world: [ax, ay], dx, dy };
          });
        }));
        return !!best && keep(best);
      }
      // Beside it: a little way off, at the end of a line from its land or its dot; a new
      // answer's also against its coast. The cheapest of all these places.
      function beside(c, must, loose) {
        const b = c.main, W = (b[2] - b[0]) * cam.k, H = (b[3] - b[1]) * cam.k, big = Math.max(W, H), old = before.get(c.id), had = !!old && !!old.item.out, k = cam.k * (had ? 1.1 : 1), mine = first(c), wx = G.nearestX((b[0] + b[2]) / 2, cam.x), wy = (b[1] + b[3]) / 2, tiny = c.dot || big < 40;
        let due = must;
        whose = c.id;
        if (!must) {
          // When: sooner in open water than among neighbours, and the territories later. A
          // bigger one only if its shape is too narrow for its name, or close up; else that waits for its room.
          const sea = c.island && !enclosed(c, wx, wy), slim = c.fit < NARROW * Math.sqrt(c.area) * cam.k;
          due = tiny ? k > (sea ? (mine ? 2500 : 5200) : (mine ? 9000 : 11000)) : (slim || sea || k > 5200) && big * (had ? 1.1 : 1) > (mine ? 42 : 60);
          if (W > 210 || !(due || (mine && early < most && (c.dot ? k > 5500 : k > 3000 && big * (had ? 1.1 : 1) > 20)))) return false;
        }
        const f = lettering(c), text1 = [c.label], [px, py] = pad(c), w = wide(text1, f) + 2 * px, h = f.size * 1.2 + 2 * py;
        const x0 = sx(wx), y0 = sy(wy);
        let best = null, score = Infinity;
        const rim = must || tiny ? 0 : 24;         // a bigger one only with its middle well in view
        if (x0 < rim || y0 < rim || x0 > size.w - rim || y0 > size.h - rim) return false;
        if (fresh(c)) for (const [j, a] of AROUND.entries()) {
          const key = `${c.id}|out|0|${j}`, base = j * 0.14 - (had && old.key === key ? 2.6 : 0);
          if (base >= score) continue;
          const { d, other, near } = shore(c, wx, wy, a, w, h);
          if (d === Infinity) continue;
          // Over a neighbour only where there is no water to stand in.
          const cost = base + other * 5 + near * 2.5;                  // near: it would seem to name another country
          if (other > 0.3 && !c.dot) continue;                         // it would look like the neighbour's name
          if (cost >= score) continue;
          const [dx, dy] = offset(a, d, w, h), x = x0 + dx, y = y0 + dy;
          if (!fits(x, y, w, h) || !free(x, y, w, h, 2) || (!loose && !clear(c, x, y, w, h, 3))) continue;
          score = cost;
          best = { key, c, out: true, lines: text1, f, x, y, w, h, world: [wx, wy], dx, dy, leader: null };
        }
        const from = c.dot ? [wx, wy] : c.anchors[0], ox = sx(from[0]), oy = sy(from[1]);
        // Seen whole, if early, and not under a button: a line to what is out of sight explains nothing.
        const whole = (due || (x0 - W / 2 > 4 && x0 + W / 2 < size.w - 4 && y0 - H / 2 > 4 && y0 + H / 2 < size.h - 4)) && covered.every(b => ox < b.x - 4 || ox > b.x + b.w + 4 || oy < b.y - 4 || oy > b.y + b.h + 4);
        if (ox > 0 && oy > 0 && ox < size.w && oy < size.h && (must || whole)) for (const [i, far] of FAR.entries()) {
          if ((!must && !c.state && i > 2) || 0.7 + i * 0.5 - (had ? 2.2 : 0) >= score) break;      // long ones only for answered countries: in a round few others are named
          for (const { j, a, d, start, dx, dy, land, crossed, met, by } of reaches(c, from, i, far, w, h, must) || []) {
            // Its name in the water, and a long line only over open water: a short one may cut a
            // corner of one other country. Else it waits for a closer view. The smallest, close
            // up, may stand over a neighbour: the line tells whose it is.
            if (!must && ((!c.dot && crossed > (i > 2 ? 0 : c.state ? 28 : 14)) || land > (tiny && k > 22000 ? 1 : 0.1))) continue;
            const key = `${c.id}|led|${i}|${j}`, cost = 0.7 + i * 0.5 + Math.abs(Math.sin(a)) * 0.25 - (had && old.key === key ? 2.2 : 0) + land * 4 + crossed * 0.03 + met * 0.3 + by;
            if (cost >= score) continue;
            const x = ox + dx, y = oy + dy;
            if (!fits(x, y, w, h, 8) || !free(x, y, w, h, must ? 3 : due ? 5 : 12) || !clear(c, x, y, w, h, 5)) continue;
            const cx = Math.cos(a), cy = Math.sin(a), l = [ox + cx * start, oy + cy * start, ox + cx * (d - 3), oy + cy * (d - 3)];
            if (!open(l, c)) continue;
            score = cost;
            best = { key, c, out: true, lines: text1, f, x, y, w, h, world: from, dx, dy, leader: [cx * start, cy * start, cx * (d - 3), cy * (d - 3)], at: l };
          }
        }
        if (!best) return false;
        if (best.at) lines.push(best.at);
        if (!due) early++;
        return keep(best);
      }
      // The names that could stand far beyond a country's edge, all round, and what lies under
      // each and its line. This only changes with the scale: asked for once at each step.
      const reaches = (c, from, i, far, w, h, must) => recall(`${c.id}|led|${i}|${c.dot}|${extra(c)}|${must}`, 4, () => {
        const list = [], on = (a, t) => G.pick(L, from[0] + Math.cos(a) * t / cam.k, from[1] + Math.sin(a) * t / cam.k);
        for (let j = 0; j < 16; j++) {
          const a = j * Math.PI / 8, met = new Set();
          let edge = 4, crossed = 0;
          if (!c.dot) while (edge < 130 && (on(a, edge) === c.id || on(a, edge + 5) === c.id)) edge += 4;
          if (edge >= 130) continue;
          const d = far + edge, [dx, dy] = offset(a, d, w, h);
          let start = c.dot ? 4 : Math.max(0, edge - 16);          // a little inside its border, not all the way from its middle
          while (!c.dot && start > 0 && on(a, start) !== c.id) start = Math.max(0, start - 4);
          let sea = false, beyond = false;       // beyond: across the water and over another country
          for (let t = edge + 2; t < d; t += 4) { const id = on(a, t); if (!id) sea = true; else if (id !== c.id) { crossed += 4; met.add(id); beyond = beyond || sea; } }
          if (!must && (met.size > 1 || beyond)) continue;
          const u = under(c, from[0], from[1], dx, dy, w, h);
          // by: another country's coast close to the name, as if it were that one's.
          list.push({ j, a, d, start, dx, dy, land: u.own + u.other, crossed, met: met.size, by: (beyond && !fresh(c) ? 4 : 0) + 1.2 * under(c, from[0], from[1], dx, dy, w + 24, h + 30).other });
        }
        return list;
      });
      // A point of a country in the view: where it was seen last, where it was chosen, or a search.
      function visible(c) {
        const on = p => p && sx(p[0]) > 0 && sx(p[0]) < size.w && sy(p[1]) > 0 && sy(p[1]) < size.h && G.pick(L, ...p, { reach: 22 / cam.k }) === c.id;
        if (on(c.seen)) return c.seen;
        if (chosen && chosen.id === c.id && on(chosen.at)) return (c.seen = chosen.at);
        const box = L.byId.get(c.id).polygons.map(p => [(p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2]).find(on);
        if (box) return (c.seen = box);
        for (let i = 1; i < 16; i++) for (let j = 1; j < 12; j++) { const p = [cam.x + (i / 16 - 0.5) * size.w / cam.k, cam.y + (j / 12 - 0.5) * size.h / cam.k]; if (G.pick(L, ...p) === c.id) return (c.seen = p); }
        return null;
      }
      // Somewhere, whatever it covers: over the country, or as near as the view allows.
      function anyway(c) {
        whose = c.id;
        const f = lettering(c), [px, py] = pad(c), w = wide([c.label], f) + 2 * px, h = f.size * 1.2 + 2 * py;
        let [ax, ay] = c.anchors[0], x0 = sx(ax), y0 = sy(ay);
        if (x0 < 0 || y0 < 0 || x0 > size.w || y0 > size.h) {      // its middle is elsewhere: by what can be seen of it
          const seen = visible(c);
          if (!seen) return false;
          [ax, ay] = seen; x0 = sx(ax); y0 = sy(ay);
        }
        const at = (v, half, edge) => Math.max(half + 6, Math.min(edge - half - 6, v));
        for (const loose of [false, true]) for (const d of [0, 16, 30, 46, 64, 84, 110]) for (const a of d ? AROUND : [0]) {
          const x = at(x0 + Math.cos(a) * d, w / 2, size.w), y = at(y0 + Math.sin(a) * d, h / 2, size.h);
          if (fits(x, y, w, h) && (loose || free(x, y, w, h, 1))) {
            // A line, unless it stands on the place itself.
            const end = [Math.max(x - w / 2 - 3, Math.min(x + w / 2 + 3, x0)), Math.max(y - h / 2 - 3, Math.min(y + h / 2 + 3, y0))], led = Math.hypot(end[0] - x0, end[1] - y0) > (fresh(c) ? 9 : 2), at = led ? [x0, y0, ...end] : null;
            if (at && !loose && !open(at, c)) continue;
            if (at) lines.push(at);
            return keep({ key: `${c.id}|any`, c, out: true, lines: [c.label], f, x, y, w, h, world: [ax, ay], dx: x - x0, dy: y - y0, leader: led ? [0, 0, end[0] - x0, end[1] - y0] : null, at });
          }
        }
        return false;
      }

      const inView = c => { const x = sx((c.main[0] + c.main[2]) / 2), y = sy((c.main[1] + c.main[3]) / 2), w = (c.main[2] - c.main[0]) * cam.k / 2 + 9, h = (c.main[3] - c.main[1]) * cam.k / 2 + 9; return x + w > 0 && x - w < size.w && y + h > 0 && y - h < size.h; };
      const needed = c => c.show === true || (c.show === null && !!c.state && !c.flat);
      const list = [...countries.values()].filter(c => !c.shown && (now === WORLD || c.of) && (c.show === null ? labelsOn : c.show) && (!c.unseen || needed(c)) && (c.anchors.length > 2 || needed(c) || inView(c))).sort((a, b) => first(b) - first(a) || b.area - a.area);
      urgent = true;
      list.filter(needed).forEach(c => inside(c, false, false) || beside(c, true, false) || inside(c, true, true) || beside(c, true, true) || anyway(c));
      urgent = false;
      const later = list.filter(c => !needed(c) && !inside(c, false, false));
      const narrow = c => !c.dot && first(c) && Math.max(c.main[2] - c.main[0], c.main[3] - c.main[1]) * cam.k >= 40;
      later.sort((a, b) => first(b) - first(a) || before.has(b.id) - before.has(a.id));      // those there already keep their places
      // The oceans before the lines, which find room elsewhere; the smaller seas after.
      const seas = big => seasOn && waters.forEach(({ name, span, at: spots, ocean }, i) => {
        if (!!ocean !== big) return;
        whose = null;
        const roomy = span / 360 * cam.k;
        if (ocean ? cam.k > 6500 : cam.k < 2300) return;
        const size0 = (ocean ? Math.min(17, 10 + cam.k / 420) : Math.min(16, 10.5 + 1.6 * Math.log2(Math.max(1, roomy / 90)))) * 1.08, f = Object.assign({}, SEA, { size: size0 });
        for (let j = 0; j < spots.length; j++) for (const lines of [[name.replace('|', ' ')], name.split('|')]) {
          const w = wide(lines, f), h = lines.length * f.size * 1.3, p = { x: spots[j][0], y: spots[j][1] }, x = sx(p.x), y = sy(p.y);
          if (w > roomy * (ocean ? 1.1 : 0.95) || !fits(x, y, w, h) || !free(x, y, w, h, 6) || !clear(null, x, y, w, h, 5)) continue;
          if (!openWater(`${i}|${j}|${lines.length}`, p, w, h)) continue;
          return keep({ key: `~${i}|${j}|${lines.length}`, sea: true, lines, f, x, y, w, h, world: [p.x, p.y], dx: 0, dy: 0 });
        }
      });
      seas(true);
      const rest = later.filter(c => !(narrow(c) && beside(c, false, false)));
      seas(false);
      rest.forEach(c => beside(c, false, false));
    }
    const spot = i => [(G.nearestX(i.world[0], cam.x) - cam.x) * cam.k + size.w / 2, (i.world[1] - cam.y) * cam.k + size.h / 2];
    // Leader lines: fine, in the lettering's colour over its opposite, so they read on any land
    // or water in either mode; from a small point in the country, or its dot.
    function drawLeaders() {
      g.lineCap = 'round';
      labels.forEach(l => {
        const i = l.item;
        if (!i.leader || l.alpha <= 0) return;
        const [x, y] = spot(i), [a, b, c, d] = i.leader, t = l.alpha, ex = x + a + (c + l.gx - a) * t, ey = y + b + (d + l.gy - b) * t, lit = l.lit > 0.5 && i.c.lineOf;
        const line = lit ? color[i.c.lineOf + '-line'] : color.label, strong = first(i.c) ? 0.92 : 0.7;
        [[color.ink, 3, 0.4, 2.6], [line, lit ? 1.5 : 1.15, strong, 1.8]].forEach(([q, w, o, r]) => {
          g.strokeStyle = g.fillStyle = rgb(q, o * t); g.lineWidth = w;
          g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(ex, ey); g.stroke();
          if (!i.c.dot) { g.beginPath(); g.arc(x + a, y + b, r, 0, 7); g.fill(); }
        });
      });
    }
    const other = ink => (ink === color.label ? color.ink : color.label);
    function plate(q, w, h, r, fill, rim, width = 1) {
      q.beginPath();
      if (q.roundRect) q.roundRect(-w / 2, -h / 2, w, h, Math.min(r, h / 2)); else q.rect(-w / 2, -h / 2, w, h);
      q.fillStyle = fill; q.fill();
      if (rim) { q.strokeStyle = rim; q.lineWidth = width; q.stroke(); }
    }
    // One name, its lines about the origin, over its backing: the colour of what lies under it,
    // leaning towards the letters' opposite. bare: on an answer's plate.
    const HALO = [[9, 0.12], [7, 0.18], [5, 0.3], [3, 0.6]];
    function letter(q, i, f, ink, under, bare) {
      const back = i.sea || bare ? null : style.backing, far = other(ink);
      if (back === 'veil') plate(q, i.w, i.h, 3, rgb(mix(under, far, 0.5), 0.5));
      q.textBaseline = 'middle'; q.lineJoin = 'round'; q.fillStyle = rgb(ink);
      const each = draw => i.lines.forEach((t, n) => draw(t, (n - (i.lines.length - 1) / 2) * f.size * (i.sea ? 1.3 : 1.15) + lift * f.size));
      if (back === 'halo') HALO.forEach(([w, o]) => { q.lineWidth = w; q.strokeStyle = rgb(mix(under, far, 0.6), o); each((t, y) => write(q, t, 0, y, f, f.track, true)); });
      each((t, y) => write(q, t, 0, y, f, f.track, false));
    }
    // Lettering is slow to draw and seldom changes: each name is kept as a small picture.
    const names = new Map();
    function pictured(i, ink, under, bare) {
      const f = i.f, key = [i.lines.join('|'), f.size, f.weight, i.sea ? 1 : 0, ink, under, dpr, bare, i.w | 0].join();
      let n = names.get(key);
      if (n) { names.delete(key); names.set(key, n); return n; }       // the latest used last
      n = document.createElement('canvas');
      n.width = Math.ceil((i.w + 10) * dpr); n.height = Math.ceil((i.h + 10) * dpr);
      const q = n.getContext('2d');
      q.setTransform(dpr, 0, 0, dpr, n.width / 2, n.height / 2);
      letter(q, i, f, ink, under, bare);
      names.set(key, n);
      if (names.size > 400) names.delete(names.keys().next().value);
      return n;
    }
    function drawLabels() {
      const one = l => {
        if (l.alpha <= 0) return;
        const i = l.item, e = 1 - Math.pow(1 - l.alpha, 3), c = i.c, [wx, wy] = spot(i);
        const x = wx + i.dx + l.gx, y = wy + i.dy + l.gy + (c && !i.out ? -2.2 * c.line : 0), size = (0.9 + 0.1 * e) * l.grow;
        const over = i.out ? countries.get(l.under) : c, under = over ? over.fill : color.ocean, plated = l.lit > 0 && !!c.lineOf, bare = plated && l.lit > 0.5;
        let ink = i.sea ? color['sea-label'] : on(under);
        if (plated) {
          // A new answer's plate: the labels' opposite, edged in the answer's colour.
          g.globalAlpha = l.alpha * l.lit;
          g.setTransform(dpr * size, 0, 0, dpr * size, dpr * x, dpr * y);
          plate(g, i.w, i.h, 6, rgb(color.ink, 0.94), rgb(color[c.lineOf]), 2);
          if (bare) ink = on(color.ink);
        }
        g.globalAlpha = l.alpha;
        if (over && over.turning && !bare) { g.setTransform(dpr * size, 0, 0, dpr * size, dpr * x, dpr * y); letter(g, i, i.f, ink, under, bare); }
        else { const n = pictured(i, ink, under, bare); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(n, Math.round(dpr * x - n.width * size / 2), Math.round(dpr * y - n.height * size / 2), n.width * size, n.height * size); }
      };
      labels.forEach(l => { if (!l.lit) one(l); });
      labels.forEach(l => { if (l.lit) one(l); });       // new answers over the rest
      g.globalAlpha = 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ── Time ──────────────────────────────────────────────────────────────
    function invalidate() { dirty = true; if (!frame && !dead && WORLD.levels.world && countries.size) { last = 0; frame = requestAnimationFrame(tick); } }
    const still = () => reduce.matches;
    function setCam(c) {
      const n = passing ? c : G.clamp(c, size);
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
        const t = Math.min(1, (now - m.start) / m.ms), n = m.ease(t);
        if (passing) passing.e = n;
        setCam(m.path.at(n));
        if (t >= 1) { motion = null; home = !!m.home; if (passing) arrive(); }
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
        if (l.gx || l.gy) { const far = Math.hypot(l.gx, l.gy) > 0.4 && !still() ? Math.exp(-dt / GLIDE_LABEL) : 0; l.gx *= far; l.gy *= far; busy = true; }
        const lit = l.item.c && fresh(l.item.c) ? 1 : 0;
        if (l.lit !== lit) { l.lit = still() ? lit : lit ? Math.min(1, l.lit + step) : Math.max(0, l.lit - step); busy = true; }
        if (l.grow !== 1) { l.grow = l.grow > 1.01 && !still() ? 1 + (l.grow - 1) * Math.exp(-dt / GLIDE_LABEL) : 1; busy = true; }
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
      if (pointer && !passing) hover(find(pointer.x, pointer.y, pointer.type));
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
      // France would find Andorra; on a small state, more nearly still (Massachusetts, Rhode Island).
      const on = countries.get(G.pick(level(), p.x, p.y)), own = on && !on.dot ? Math.min(reach, 10, on.of ? Math.max(3, Math.min(on.main[2] - on.main[0], on.main[3] - on.main[1]) * cam.k / 4) : 10) : reach, near = own / cam.k;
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
      const id = find(x, y, type);
      chosen = id ? { id, at: [p.x, p.y] } : null;
      emit('select', Object.assign({ country: publicOf(countries.get(id)) }, G.unproject(p.x, p.y)));
    }

    // ── Pointers ──────────────────────────────────────────────────────────
    const down = new Map();
    let press = null, pinch = null, trail = [];
    const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const stop = () => { const moving = !!motion && (motion.kind !== 'glide' || Math.hypot(motion.vx, motion.vy) > 0.15); motion = null; return moving; };
    const held = () => { const [a, b] = [...down.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }; };
    function onDown(e) {
      if (passing || (e.button !== 0 && e.button !== 1)) return;
      if (e.button === 1) e.preventDefault();
      byKeyboard = false;
      const p = local(e), flight = motion && motion.kind === 'fly' ? motion : null, caught = stop();
      down.set(e.pointerId, p);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
      if (down.size === 1) press = { p, cam, flight, type: e.pointerType, quiet: caught || e.button === 1, moved: false };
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
      } else if (was.flight && !motion && cam === was.cam) fly(was.flight.to, was.flight.home, true);
      else if (!was.quiet && e.button === 0) choose(was.p.x, was.p.y, was.type);
      invalidate();
    }
    const onLeave = () => { if (!down.size) { pointer = null; hover(null); } };
    function zoomTo(k, p) {
      if (passing) return;
      k = Math.min(G.MAX_K, Math.max(G.minScale(size), k));
      if (bound()) { redirect(G.zoomAt(motion.to, size, k, p)); return; }
      home = false;
      if (still()) { motion = null; setCam(G.zoomAt(cam, size, k, p)); } else motion = { kind: 'zoom', k, p };
      invalidate();
    }
    const aimed = () => (motion && motion.kind === 'zoom' ? motion.k : bound() ? motion.to.k : cam.k);
    // On its way somewhere: what is asked for meanwhile counts from there, as if it had arrived.
    const bound = () => !!motion && motion.kind === 'fly';
    function redirect(to) { if (['x', 'y', 'k'].some(n => Math.abs(to[n] - motion.to[n]) > 1e-9 * to[n])) fly(to, false, true); }
    function onWheel(e) {
      e.preventDefault();
      if (down.size) return;
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.h : 1);
      const p = local(e);
      zoomTo(aimed() * Math.exp(-Math.max(-240, Math.min(240, d)) * (e.ctrlKey ? 0.01 : 0.0022)), p);
    }
    const MOVES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    function onKey(e) {
      if (passing || e.altKey || e.ctrlKey || e.metaKey) return;
      const m = MOVES[e.key];
      if (m && bound()) { const by = e.shiftKey ? 160 : 48, t = motion.to; redirect(G.clamp({ x: t.x + m[0] * by / t.k, y: t.y + m[1] * by / t.k, k: t.k }, size)); }
      else if (m) { const by = (e.shiftKey ? 160 : 48) / aimed(); if (motion && motion.kind !== 'zoom') motion = null; home = false; setCam({ x: cam.x + m[0] * by, y: cam.y + m[1] * by, k: cam.k }); }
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
    // The whole view of what the map is of; a country's: its box, and how far from it one can go.
    const homeOf = set => { const s = { w: size.w, h: size.h }; return set === WORLD ? G.clamp({ x: G.CENTER, y: 0.4, k: G.minScale(s) }, s) : G.fitBox(set.home, s, Math.max(6, Math.min(size.w, size.h) * 0.03)); };
    const start = () => homeOf(now), bounds = () => (now === WORLD || passing ? null : { box: now.home, k: homeOf(now).k * 0.8 });
    function resize() {
      const w = host.clientWidth, h = host.clientHeight, d = Math.min(window.devicePixelRatio || 1, 3);
      if (!w || !h || (passing && w === size.w && h === size.h && d === dpr)) return;      // nothing has changed: the flight goes on
      size = { w, h }; dpr = d;
      parts.forEach(s => { if (s.layouts) arrange(s); });
      size.bounds = bounds();
      const at = host.getBoundingClientRect();
      covered = (o.over || []).map(n => { const b = n.getBoundingClientRect(); return { x: b.left - at.left, y: b.top - at.top, w: b.width, h: b.height }; });
      const W = Math.round(w * d), H = Math.round(h * d);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      ground.stale = true;
      if (motion && motion.kind === 'fly') { const m = motion; motion = null; home = !!m.home; cam = m.to; if (passing) arrive(); }
      cam = home ? start() : G.clamp(cam, size);
      if (WORLD.levels.world && countries.size) { cancelAnimationFrame(frame); frame = 0; tick(performance.now()); emit('view', view()); }   // at once: a resized canvas is blank
    }
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    window.addEventListener('resize', resize);       // the pixel ratio can change without the size
    const theme = new MutationObserver(readTheme);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-palette', 'data-treatment'] });
    const treated = host.closest('[data-treatment]');
    if (treated) theme.observe(treated, { attributes: true, attributeFilter: ['data-treatment'] });
    // The first names wait for their font, but not for long: without it they are in a fallback.
    const lettered = setLettering(o.lettering);
    function setLettering(name) {
      const next = wanted = STYLES[name] || STYLES.classic;
      return fontOf(next.file).catch(() => {}).then(() => { if (dead || next !== wanted) return; if (next !== style) labels.clear(); style = next; relettered(); });
    }

    // ── For the page ──────────────────────────────────────────────────────
    function view() { const min = G.minScale(size); return { x: cam.x - Math.floor(cam.x), y: cam.y, k: cam.k, zoom: cam.k / min, atMin: cam.k <= min * 1.001, atMax: cam.k >= G.MAX_K * 0.999 }; }
    // hurried: already moving, so it doesn't start slowly again.
    function fly(to, isHome, hurried) {
      if (still()) { motion = null; cam = to; home = !!isHome; if (passing) arrive(); emit('view', view()); invalidate(); return; }
      const path = (passing ? G.approach : G.flight)(cam, to, size);
      motion = { kind: 'fly', path, to, home: isHome, start: null, ease: passing ? sweep : hurried ? t => 1 - Math.pow(1 - t, 3) : smooth, ms: passing ? TRAVEL : Math.min(hurried ? 700 : 1400, Math.max(280, path.length * (hurried ? 300 : 420))) };
      home = false;
      invalidate();
    }
    const zoomBy = f => zoomTo(aimed() * f, { x: size.w / 2, y: size.h / 2 });
    const resetView = () => { if (!passing && (!bound() || !motion.home)) fly(start(), true); };

    // ── From the world to a country's parts, and back ─────────────────────
    function wipe() {
      countries.forEach(c => { if (c.rest) { c.fill = land(c).slice(); c.mark = 0; ground.stale = true; } c.state = null; c.flat = false; });
      if (ground.stale) { [job, strips].forEach(j => { if (j && !j.done) j.steps.return(); }); job = strips = null; far.forEach((f, s) => { if (f.states.size) far.delete(s); }); }
    }
    function travel(part, { ids, label } = {}) {
      const to = part ? parts.get(part) : WORLD;
      if (passing || !to || !to.places.size) return Promise.reject(new Error('Not prepared: ' + part));
      wipe();
      countries.forEach(c => { c.show = null; });
      hover(null);
      down.clear(); press = pinch = chosen = null; motion = null;
      canvas.classList.remove('is-dragging');
      now = to; countries = to.places; seaOf.clear();
      if (ids) { to.first = can = marked = new Set(ids); }
      if (label) canvas.setAttribute('aria-label', label);
      if (to !== WORLD) shown = to;
      const arrived = new Promise(done => { passing = { done, e: 0, out: to !== WORLD, single: false }; });
      size.bounds = null;
      passing.single = Math.min(cam.k, start().k) < size.w - 0.5;
      fly(start(), true);
      return arrived;
    }
    function arrive() {
      const { done } = passing;
      passing = null;
      shown = now === WORLD ? null : now;
      size.bounds = bounds();
      makeFar();
      invalidate();
      emit('view', view());
      done();
    }
    const known = id => { const c = countries.get(id); if (!c) throw new Error('No such country: ' + id); return c; };
    const map = {
      ready: Promise.all([ready, Promise.race([lettered, new Promise(r => setTimeout(r, 2500))])]).then(() => {}),
      on(type, fn) { listeners[type].add(fn); return () => listeners[type].delete(fn); },
      countries: () => [...countries.values()].map(publicOf),
      country: id => publicOf(countries.get(id)),
      setState(id, s, { flat } = {}) { if (s && !['selected', 'correct', 'incorrect'].includes(s)) throw new Error('No such state: ' + s); const c = known(id); c.state = s || null; c.flat = !!s && !!flat; invalidate(); },
      state: id => known(id).state,
      clearStates() { wipe(); invalidate(); },
      setLabels(on) { labelsOn = !!on && on !== 'seas'; seasOn = !!on; invalidate(); },
      setLabel(id, on) { known(id).show = on === null || on === undefined ? null : on === 'room' ? on : !!on; invalidate(); },
      setLettering,
      setMarked(ids) { marked = ids ? new Set(ids) : null; invalidate(); },
      setChoosable(ids) { can = ids ? new Set([...ids].map(id => known(id).id)) : null; if (hovered) hover(hovered); invalidate(); },
      zoomBy, resetView, travel,
      prepare: async part => { const set = part ? await loadParts(part) : shown; if (set && !still()) await makeVeil(set); },
      inView: id => clearOf(known(id), cam),
      flyTo(ids, { out } = {}) {
        if (passing) return;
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
      stats: () => ({ frames, ms: spent, moving: !!frame, level: WORLD.levels.world ? level().name : null, part: now.part || null, passing: !!passing, emerged: emerged(cam.k), painted: ground.set.folder, backed: far.has(painted()), labels: [...labels.values()].filter(l => l.on).map(l => ({ id: l.item.c ? l.item.c.id : '~' + l.item.lines.join(' '), x: l.item.x, y: l.item.y, w: l.item.w, h: l.item.h, gx: l.gx, gy: l.gy, alpha: l.alpha, size: l.item.f.size, lit: l.lit, beside: !!l.item.out, line: l.item.at || null })), raised: [...countries.values()].filter(c => c.live).map(c => c.id), dots: dots.map(d => ({ id: d.c.id, x: d.x, y: d.y })), hovered }),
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
