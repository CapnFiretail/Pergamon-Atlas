// How Meridian shows each continent (pure data; also runs in Node): the countries are
// roster.js's, the shapes the world's own (data/geography/), and the map is map.js, which is
// given one of these to go to.
//
//   regions.europe … = { name, ids, layouts, places }
//     ids       the countries of the game there; the land about them is darker and unnamed
//     layouts   for views at least `from` times as wide as high, the widest first: `home`, the
//               box the whole view shows, and `frames`, [{ of, box }]: an inset at `box` that
//               shows `of` again, larger (geo.js: enlarge)
//     places    a country that is to be found elsewhere than on the world map, whose middle isn't
//               in the view or isn't where it is looked for: its box, name (and dot, `main`) there
//
// Every country of the game is in the whole view, but not all of its land: Europe ends at the
// Urals, where Russia goes on; North America at 75° N, beyond which are only Canada's
// northernmost islands; far islands (Svalbard, Hawaii's outer chain, Easter Island) are left out.
// Boxes are written as [west, south, east, north] in degrees; past 180° E they count on.
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, NS = node ? null : (root.PergamonMeridian = root.PergamonMeridian || {});
  const G = node ? require('./geo.js') : NS.geo, roster = node ? require('./roster.js') : NS.roster;
  const box = (w, s, e, n) => { const a = G.project(w, n), b = G.project(e, s); return [a.x, a.y, b.x, b.y]; };
  // An inset by its western, northern and eastern edges; its height follows from what it shows.
  const inset = (of, w, n, e) => { const a = G.project(w, n), x = G.project(e, 0).x; return { of, box: [a.x, a.y, x, a.y + (x - a.x) * (of[3] - of[1]) / (of[2] - of[0])] }; };

  // The eastern Caribbean, from Anguilla to Grenada: seven countries within 33 px on a desktop's
  // map of the continent. With open sea beside them, for their names.
  const ANTILLES = box(-65.15, 11.93, -57.6, 18.9);
  const regions = {
    europe: {
      layouts: [{ from: 1.25, home: box(-25, 34.3, 60, 71.4), frames: [] }, { from: 0, home: box(-25, 34.3, 46, 71.4), frames: [] }],
      places: { RU: { box: box(28, 43, 60, 69), anchors: [[45, 58, 12, 3]] } }
    },
    asia: { layouts: [{ from: 0, home: box(25.5, -11.5, 146.5, 55.6), frames: [] }] },
    africa: { layouts: [{ from: 0, home: box(-25.8, -35.4, 58.5, 37.8), frames: [] }] },
    northAmerica: {
      layouts: [
        { from: 1.25, home: box(-169, 0.5, -52, 75), frames: [inset(ANTILLES, -153, 32.6, -119.3)] },
        { from: 0, home: box(-169, -50, -52, 75), frames: [inset(ANTILLES, -168, 8.5, -100)] }
      ]
    },
    southAmerica: { layouts: [{ from: 0, home: box(-92, -56.2, -34, 13), frames: [] }] },
    oceania: {
      layouts: [{ from: 0, home: box(112, -48, 211, 16), frames: [] }],
      // Tarawa, its capital, and the Gilbert Islands: not Kiritimati, 3,000 km to the east.
      places: { KI: { box: box(172.5, -2.8, 177, 3.5), main: box(172.95, 1.21, 173.25, 1.51), anchors: [[173.1, 1.36, 0.02, 0.005]] } }
    }
  };
  Object.entries(regions).forEach(([name, r]) => {
    Object.assign(r, { name, ids: roster[name], places: r.places || {} });
    Object.values(r.places).forEach(p => { p.anchors = p.anchors.map(([lon, lat, w, h]) => { const { x, y } = G.project(lon, lat); return [x, y, w / 360, h / 360]; }); });
  });
  if (node) module.exports = regions;
  else NS.regions = regions;
})(typeof window !== 'undefined' ? window : globalThis);
