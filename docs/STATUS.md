# Status

The only record of current state: what is live, active, at risk and next.
Replace outdated lines at the end of each milestone. Last updated 2026-12-27.

## Now

- **Branches:** `main` is production. `development/v1-admin-infrastructure` is ahead with
  games and infrastructure that aren't released; its `STATUS.md` is the fuller record.
  GitHub's branch ruleset blocks updates to every branch but `atlas/**` except for the
  Admin role, which bypasses it: an owner's push prints "Bypassed rule violations… Cannot
  update this protected ref" and succeeds.
- **Meridian** (`/games/meridian/`, first mode Country Quest): released and published
  2026-12-24 (`cff0f7d`; `cms/RELEASE-MERIDIAN.md`). **While it is published, never go back to
  code before `cff0f7d` without that file's rollback.** Map engine and data:
  `scripts/games/meridian/`, `data/geography/README.md`. `styles/game-elements.css` came with
  it; on `main` Meridian and Ricochet use it. No ads.
  **Map names, released 2026-12-25** (`865357f`): names placed on their land, a leader line for every
  country's or territory's name off it, one size for all, Label Style (Classic or Modern,
  fonts in `vendor/map-fonts/`), no dots for territories in Country Quest, and zooming while
  the map flies.
  **US States Quest, authorized by the founder for production 2026-12-25** (`2ab5b6f`): a second mode in Game Modes, the 50 states on the same map, played by the
  same code (`page.js` `MODES`; `data/geography/us/`, fetched when Game Modes opens). Country
  Quest stays the one Meridian opens in. Code only. **Rollback:** promote `865357f` (Vercel
  deployment 8849545598); no content or database step (`cms/RELEASE-MERIDIAN.md` › Update).
  **Continents, camera and cards, a release candidate, not released** (`atlas/meridian-release`): a
  Quest for each of the six continents (`regions.js`; who is in which, `roster.js`), End Quest, one
  spring for all the camera's movement and dissolving from Quest to Quest (`map.js`), a start card
  and results with a globe that can be turned (`globe.js`). Code only; what it waits for and its
  rollback: `cms/RELEASE-MERIDIAN.md` › Next update.
- **Ricochet** (`/games/ricochet/`), approved by the founder 2026-12-27; released alone, in the
  commit that carries this line: a two-tank arcade game, Two Players on one keyboard or Atlas
  AI, a new maze every round, fourteen power-ups, three tank styles. With it the arcade
  workspace and the icon buttons. Standard ads. Its stages, what is done and the rollback:
  `cms/RELEASE-RICOCHET.md`. Rollback in short: its card and record first, then promote
  `2ab5b6f` (Vercel deployment 8851676048).
- **Released 2026-12-17, not yet checked as an administrator in production:** Tic-Tac-Toe
  on the design system, playable again: Two Players (default; starters alternate) and
  Atlas AI (local minimax, never beaten; you choose X or O, and X starts every round); easy
  and Devil modes left out. With it the Page Heading's compact variant, the split game
  workspace (`styles/game-workspace.css`, Handbook › Library › Layouts) and the Game title
  role on the display font (the seven other games keep Game title, legacy).
  **Availability:** production's published Game Library still says `coming-soon` (the
  Games page lists it and links to the playable page; the homepage carousel leaves it
  out; accepted by the user). The built-in record (`data/entries.js`) says available
  (`3c2e9e7`). Making it available to visitors is the user's
  Game Library publish (staging, then production); no migration. Released together: Studio › Infrastructure ›
  Monitoring (`design/STUDIO.md` › Monitoring; **not live monitoring**, every signal is
  Unknown until a verified telemetry source is integrated), the Studio Ideas update and the
  test portability fix. Verified locally (design 169/169, `tests/games` 4/4,
  `tests/site/tic-tac-toe.mjs` 224/224, `header`, `ads`, `games`, `widgets` OK); on staging
  by the user (reported).
- **Development environment:** verified 2026-12-15 on a machine whose paths contain a
  space: the CMS suite passes 211/211 (`tests/cms/config.test.mjs` now resolves its script
  with `fileURLToPath`; no other script had the fault); the local server listens on
  loopback only and draws staging's published homepage (497), never production; Vercel
  read access confirmed.
- **Production before Meridian:** `3c2e9e7` (Vercel deployment 8622733759), 2026-12-17: Tic-Tac-Toe
  (`8fcf1db`, `dpl_5revjFHfeUjTXSTSx5Kd9Ama1zTY`) and its built-in record. Of `8fcf1db`:
  Read by the agent as a guest afterwards: every page and game answers 200, the changed
  files match the commit, the configuration names the production project, Tic-Tac-Toe
  draws and plays at 1440 and 390px without console errors, the Games page lists all eight
  games. Going back to any of these now: `cms/RELEASE-MERIDIAN.md` › Rollback first.
  Content since 2026-12-24: homepage 86, Games page 69, Game Library 89; before Meridian, as
  the user published it 2026-11-25 (Games page 58, Game Library 63, homepage 65; P1's rollback
  chain: `cms/RELEASE-P1.md`). **Leave 0015 and 0016 in place**: 0015's rollback deletes the
  saved documents (`design/STUDIO.md` › Saved documents); 0016's recovery has ended.
- **Staging:** homepage 497 (schema 1, own details); no published Games page.
- **Outstanding verification:** production as an administrator, the user's to do: the
  Handbook (Widgets › Page Heading, Library › Layouts), Studio › Monitoring and Ideas, the
  header's controls, Studio › Connections (including the first save or move of a browser
  copy); and, without saving, Environments, Layout Mode, Layout Lab. Not reported
  separately: ads for a member (requested) and an administrator (none).
- **Migrations, production and staging:** 0001–0006, 0008–0017. 0007 (optional) not
  confirmed. Run by the user: 0015 (all 8 rows of `verify_0015.sql` true in both) and 0016
  (`cms/STAGING-0016.md`, `cms/RELEASE-P1.md`); 0017, 2026-12-24 (`cms/RELEASE-MERIDIAN.md`).
- **Active milestone:** none. Tic-Tac-Toe modernization is released (above); its
  availability is the user's decision. P1, Games catalog on the shared page architecture,
  is complete (`cms/ARCHITECTURE.md` §13, `cms/RELEASE-P1.md`); its retrospective is still
  to be discussed. Atlas Worker V0.4 is deferred.
- **Standing:** Starting the local server at sign-in is not installed
  (`tools\dev-server install`). Studio sections other than Connections, Ideas,
  Environments and Monitoring are placeholders; S3's visual design is provisional (Next).

## Risks

- **Fallback pictures.** The wide pictures of Chess Forge and Connect Four are uploads, which
  the built-in records (`data/entries.js`) can't hold; nothing drawn from them needs these
  yet (`cms/ARCHITECTURE.md` §13).
- **Ads.** Real AdSense behaviour with `scripts/ads.js` is unverified beyond the request
  for the ad script (guests): check what is shown, and as an administrator that nothing is.
  The tag is no longer in the HTML (AdSense's site check: `ads.txt`).
- Local `main` may be behind `origin/main`; compare with `origin/main`.
- Untracked and deliberately left: `supabase/proposed/production-h53/` (release
  SQL kit), 0012 diagnostics, `review/`, `PergamonAtlas.Legacy/`, `-w`.

## Next

- The game catalog's visual refinement is deferred: Studio › Ideas.
- Open from P1, undecided: built-in copies of uploaded pictures, and a built-in homepage
  that refers to game records (`cms/ARCHITECTURE.md` §13).
- Deferred design refinement: revisit the visual design of the editing canvases
  (Layout Mode, Layout Lab). S3 is not finished visual polish.
- Claude Code Analytics, planned for Studio, not started: `design/STUDIO.md` ›
  Planned sections.
- Deferred from S2: `design/STUDIO.md` › Connections.
- Workflow candidates: split `docs/cms/ARCHITECTURE.md`; tidy Claude's memory.
- Planned and deferred work: `design/HANDBOOK.md` › Built and planned.
