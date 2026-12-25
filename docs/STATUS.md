# Status

The only record of current state: what is live, active, at risk and next.
Replace outdated lines at the end of each milestone. Last updated 2026-12-25.

## Now

- **Three states, kept apart:**
  - **Production:** `865357f` (`origin/main`), Meridian's map names, released 2026-12-25 from
    `cff0f7d`: Meridian's files only, equal to this branch's `d9e0b1f`.
  - **Staging's source, the development branch:** `development/v1-admin-infrastructure`,
    pushed 2026-12-25 with the merge of `main` (`af17e2f`) and Meridian's leader lines and
    Label Style (`ae9e367`); its newest commit is the deployment (`DEVELOPMENT.md` › Verifying).
    Not on production: Connect Four and Snake (`d402810`), Ember & Tide with the shared
    arcade shell and clock (`3594d16`), and Development Objective 003 (`ac90980`,
    `67780c4`, `fffa3ec`). **The rebuilt games await the founder's acceptance;**
    none of this is approved for release.
  - **Outstanding: merge `main` (`865357f`) into the development branch,** with the founder's
    approval, before the next release: until then `main` can't fast-forward to it. The
    release's code is here already; its documents overlap with these, so keep this branch's.
  - **Reconciled before that:** `af17e2f` brought in everything on `main` up to `cff0f7d`, Meridian's
    Retry fix and production scripts included. The merge was verified: design 169, games 125,
    CMS 213 and 16 browser suites, Meridian's with the exception under Risks; reviewed by
    Codex: nothing lost from either branch. Meridian's update after it: every part of its
    browser suite, its unit tests, and Codex's review of the final corrections.
  GitHub's branch ruleset blocks updates to every branch but `atlas/**` except for the
  Admin role, which bypasses it: an owner's push prints "Bypassed rule violations… Cannot
  update this protected ref" and succeeds.
- **Ember & Tide** at `/games/ember-and-tide/`: implemented by Codex as an authorized
  local prototype; pushed in `3594d16`, not on production; awaiting the founder's review.
  Chromium completed the Moonwell with all twelve gems and both doors from a simulated
  homepage reference (`tests/site/ember-and-tide.mjs`). New-player timing unmeasured.
  Its route is registered on staging (`cms/STAGING-0017.md`), not on production. The
  homepage needs a Game Library reference in Admin Mode (`cms/ARCHITECTURE.md` §13). Its
  built-in document remains unchanged.
- **Released 2026-12-17, not yet checked as an administrator in production:** Tic-Tac-Toe
  on the design system, playable again: Two Players (default; starters alternate) and
  Atlas AI (local minimax, never beaten; you choose X or O, and X starts every round); easy
  and Devil modes left out. With it the Page Heading's compact variant, the split game
  workspace (`styles/game-workspace.css`, Handbook › Library › Layouts) and the Game title
  role on the display font.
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
- **Production baseline:** `865357f` (Vercel deployment 8849545598), released 2026-12-25.
  **Rollback:** promote `cff0f7d` (8835171209), Meridian's first release, 2026-12-24; no
  content or database step. **Before that:** `3c2e9e7` (Vercel `dpl_8WfSVunevGxUvxqSytU2UZnYrxPt`), released
  2026-12-17: Tic-Tac-Toe (`8fcf1db`) and its built-in record and release notes (`3c2e9e7`).
  **Its own rollback then:** `8fcf1db` (`dpl_5revjFHfeUjTXSTSx5Kd9Ama1zTY`);
  no schema or content changed with that release. Content before Meridian was as the
  user published it 2026-11-25 (Games page 58, Game Library 63, homepage 65; P1's rollback
  chain: `cms/RELEASE-P1.md`). **Leave 0015 and 0016 in place**: 0015's rollback deletes the
  saved documents (`design/STUDIO.md` › Saved documents); 0016's recovery has ended.
- **Staging:** homepage 497 (schema 1, own details); no published Games page.
- **Outstanding verification:** production as an administrator, the user's to do: the
  Handbook (Widgets › Page Heading, Library › Layouts), Studio › Monitoring and Ideas, the
  header's controls, Studio › Connections (including the first save or move of a browser
  copy); and, without saving, Environments, Layout Mode, Layout Lab. Not reported
  separately: ads for a member (requested) and an administrator (none).
- **Migrations, production and staging:** 0001–0006, 0008–0016. 0007 (optional) not
  confirmed. Run by the user: 0015 (all 8 rows of `verify_0015.sql` true in both) and 0016
  (`cms/STAGING-0016.md`, `cms/RELEASE-P1.md`).
  0017, run by the user 2026-12-24, both. **Staging only:** `ember_and_tide_route.sql`
  (`cms/STAGING-0017.md`).
- **Pushed (`d402810`), awaiting the founder's review: Development Objective 002.**
  Connect Four on the split game workspace (Two Players; Atlas AI as gold or silver at
  Easy, Medium or Hard, local search) and Snake on the arcade workspace
  (`styles/arcade-workspace.css`; classic rules, Slow/Medium/Fast, best in `sn-hi`);
  Tic-Tac-Toe's side-panel elements extracted to `styles/game-elements.css` (Tic-Tac-Toe
  looks the same); Handbook › Library › Elements and Layouts › Arcade Workspace. Staging
  answers with Vercel's sign-in, so the pages were not opened by Claude; checking them
  is the founder's. Then production, with approval. Tic-Tac-Toe's availability to
  visitors is still the user's Game Library decision.
- **Active milestone: Development Objective 003, five games rebuilt. Awaiting founder
  acceptance; not approved for release** (on staging since `fc6fecd`; no database writes). Blackjack (split workspace), Breakout and Pong (arcade workspace),
  Battleship (new dual-board workspace, `styles/dual-workspace.css`) and Chess Forge (new
  three-column workspace, `styles/trio-workspace.css`) on the design system: compact
  heading, game elements, rules apart from the page (`scripts/games/<game>/rules.js`),
  no inline styles or scripts. The arcade games share `scripts/games/arcade/` (shell,
  clock, best score; Snake moved onto it). Chess Forge: full rules (perft-verified),
  the local engine in a Web Worker (no CSP change: same origin), an original piece set
  replacing the hot-linked Lichess pieces (GPLv2+), clocks by elapsed time, review,
  claims. Retired: the legacy game typography (Game title, legacy; the legacy serif),
  `operation/styles/main.css` and `styles/legacy-frame.css` (no page loaded them).
  Colour exceptions registered for each game's board. Routes, ids, records and
  availability unchanged. Verified locally 2026-12-24: `tests/games` 104/104, design
  169/169, CMS 211/211, both generated files current; browser suites one at a time, all
  passed: blackjack 168, breakout 205, pong 170, battleship 187, chess-forge 183,
  tic-tac-toe 224, connect-four 183, snake 233, ember-and-tide, games 54, header 28,
  ads 59, widgets 61, library 104.
  Next: the founder's acceptance, locally or on staging, then production, with approval. P1 is complete (`cms/ARCHITECTURE.md` §13, `cms/RELEASE-P1.md`);
  its retrospective is still to be discussed. Atlas Worker V0.4 is deferred.
- **Meridian (`/games/meridian/`), first mode Country Quest: released on production, closed by
  the founder 2026-12-24.** Code `cff0f7d` (accepted by Codex), 0017, Game Library 89, Games
  page 69, homepage 86 (Meridian featured, and in the carousel). The map engine
  (`scripts/games/meridian/`: `geo.js`, `map.js`) knows nothing of the game: the countries
  asked for (`roster.js`), its rules (`locate.js`) and its page (`page.js`). Data:
  `data/geography/README.md`. No ads. **Approved, not a defect:** its live record has no
  description; don't "correct" it from the built-in one.
  **Rollback: never the code alone;** the code before it refuses the published homepage and
  Games page. In order: restore homepage 65 and Games page 58; Meridian Archived and Arcade
  in the library, publish; then promote `3c2e9e7`'s deployment (8622733759). In full, with
  what to check first: `cms/RELEASE-MERIDIAN.md` on the development branch. **`main` still has
  the older version, whose rollback lacks the homepage: don't follow that one.**
- **Meridian's map names, approved by the founder and on production since 2026-12-25
  (`865357f`; `cms/RELEASE-MERIDIAN.md` › Update):** new placement
  (`map.js`, positions from `tools/build-labels.mjs`), leader lines, and Label Style in the
  game's settings: Classic (the default) or Modern, kept in the browser. Their fonts are in
  `vendor/map-fonts/`.
  With them: every country's name in one
  size (`map.js`, `NAME`), shorter and clearer leader lines, no dots for territories in
  Country Quest (`setMarked`), zooming while the map flies, and a leader line for every
  country's name off its land,
  new answers' excepted. Deferred: an arrow key pressed just as a zoom in from the whole world
  starts can be lost.
- **Meridian, US States Quest: phase 1 (map and transition, `af7f452`) reviewed by the founder;
  phase 2 (the game) accepted by the founder, 2026-12-25, with a last
  refinement: a state's name stands in the middle of it. Its release is authorized.** The second mode in Game Modes: the 50 states (`roster.states`), once each in random
  order, played by the same code as Country Quest (`page.js` `MODES`: only the words and the list
  differ). Washington, D.C., the territories, other countries and the land where Alaska and
  Hawaii really lie are no answers, say so when chosen, and have no dots. Leaving a round with
  answers asks first. Country Quest stays the mode Meridian opens in. The map is the same
  `map.js` (`prepare`, `travel`; `geo.js` `compose`, `arrange`, `approach`); the states are
  Natural Earth's (`data/geography/us/`), fetched when Game Modes is opened. The insets have
  three layouts, by the shape of the view. The land about the country is darker and unnamed.
- **Ember & Tide and Meridian registered on staging, 2026-12-24** (run and reported by the
  user; `cms/STAGING-0017.md`): both routes and the category Geography; verification 4/4,
  all six baseline values as before. The founder also confirmed that both games appear in
  staging's Game Library and launch, that Geography can be chosen, and that both are
  reachable in Admin Mode. **Not done: an actual Admin Mode save or publish** of either
  record. Production has 0017 but not Ember & Tide's route, which needs
  its own approval before that game is saved in its library.
- **Agents:** the operating agreement (`AGENTS.md`) was accepted 2026-12-17 and put in terms
  of roles 2026-12-24; the reviewer is read-only (`DEVELOPMENT.md` › Agent sessions). Objective 003's Codex review found Chess Forge's Resign and New game
  confirmations surviving a move or the end of a game; fixed, and accepted. Session ids
  and this machine's service state: the local session record, not this file.
- **Standing:** Starting the local server at sign-in is not installed
  (`tools\dev-server install`). Studio sections other than Connections, Ideas,
  Environments and Monitoring are placeholders; S3's visual design is provisional (Next).

## Risks

- **Meridian's `play` checks fail now and then** ("Enter answers" and the three after it): the
  country asked for is random, and for 27 of 197 the middle of the map isn't on it. The test's
  fault, the same on `main`; not fixed.
- **Fallback pictures.** The wide pictures of Chess Forge and Connect Four are uploads, which
  the built-in records (`data/entries.js`) can't hold; nothing drawn from them needs these
  yet (`cms/ARCHITECTURE.md` §13).
- **Ads.** Real AdSense behaviour with `scripts/ads.js` is unverified beyond the request
  for the ad script (guests): check what is shown, and as an administrator that nothing is.
  The tag is no longer in the HTML (AdSense's site check: `ads.txt`).
- Local `main` may be behind `origin/main`; compare with `origin/main`.
- Not in this workspace (checked 2026-12-24), once kept untracked: `production-h53/`
  (release SQL kit), 0012 diagnostics, `review/`, `PergamonAtlas.Legacy/`. They may be on
  another computer; the legacy site itself is in git (`README.md` › History).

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
