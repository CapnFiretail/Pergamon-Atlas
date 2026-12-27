# Geographic data (Meridian)

Country shapes for the map in `scripts/games/meridian/`. Generated: never edit by hand.

| Part | Source | Version | License |
|---|---|---|---|
| Country boundaries and coastlines, 1:10m | [Natural Earth](https://www.naturalearthdata.com/), Admin 0 countries: `geojson/ne_10m_admin_0_countries.geojson` of `nvkelso/natural-earth-vector`, tag `v5.1.2` (SHA-256 `239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255`) | 5.1.2 | Public domain |
| Lakes and reservoirs, 1:10m | The same, `geojson/ne_10m_lakes.geojson` (SHA-256 `2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9`) | 5.1.2 | Public domain |
| Joining shapes, when building only | npm `topojson-client` | 3.1.0 | ISC, © 2012–2019 Michael Bostock |
| Names | Unicode CLDR through Node's `Intl`, with the exceptions in the build tool | Node's | Unicode License |

No library is sent to the browser.

## Files

- `countries.json`: `{ schema, countries: [{ id, name, label?, tint, area, box, anchors }], waters }`.
  `id` is ISO 3166-1 alpha-2, or `x-…` where ISO has none (Northern Cyprus, Somaliland,
  Akrotiri and Dhekelia); Kosovo is `XK`. `label`: a shorter name for the map. `box`:
  what to show when going there. `anchors`: `[x, y, width, height]`, boxes
  in the name's own proportions that lie wholly on the country's land, the best first
  (`tools/build-labels.mjs`).
  `waters`: names of seas and oceans, placed by hand in the build tool: `{ name, span, ocean, at }`
  (`span`: degrees of water across; `at`: places to try, in order).
- `world.json`, `region.json`, `detail.json`: the shapes, simplified for scales up to 4,000
  and 32,000 pixels across the world, and in full. `arcs` are delta-coded on a `grid`;
  `shapes` are polygons of rings of arcs (`~i`: arc i backwards), as in TopoJSON, already
  projected (`geo.js`: world coordinates). `lakes` are polygons of closed rings, coded like
  arcs; the smallest are left out of each level.

The continents (`scripts/games/meridian/regions.js`) use these files as they are.
The United States can also be drawn as its states: `us/`, with a README of its own.

## Decisions in the data

- 244 countries and territories, as Natural Earth draws them (de facto control). Overseas
  departments belong to their country (French Guiana is France).
- All of them are on the map; which ones a game asks for is the game's to say
  (`scripts/games/meridian/roster.js`: 197 of them).
- Antarctica is left out: the map ends at 60° S.
- Joined to their country: Baikonur (Kazakhstan), Guantánamo Bay (Cuba), the UN buffer
  zone in Cyprus (Cyprus), Ashmore and Cartier and the Coral Sea Islands (Australia),
  Brazilian Island (Brazil).
- Drawn but neither named nor selectable: Siachen Glacier, Spratly Islands, Scarborough
  Reef, Bajo Nuevo Bank, Serranilla Bank, Bir Tawil, the Southern Patagonian Ice Field.
- Christmas Island and the Cocos Islands are separated by longitude.
- Lakes lie over the countries, whose shapes run through them: a lake is chosen as the
  country it is in. The Caspian Sea is sea, as in the source.
- Microstates are as fine as the source draws them (Vatican City: 7 points, Monaco: 12).
  Close up they are recognisable, not exact.

## Building

With the two Natural Earth files in one folder and `topojson-client` unpacked (`npm pack`,
then `tar`), both outside the repository:

    node tools/build-geography.mjs <Natural Earth folder> <topojson-client folder>
    node --test tests/games/meridian.test.mjs

Where names stand is worked out last, from the files above. To do only that, with no source
files: `node tools/build-labels.mjs`.
