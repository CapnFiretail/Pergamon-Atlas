# Status

The only record of current state: what is live, active, at risk and next.
Replace outdated lines at the end of each milestone. Last updated 2026-12-22.

## Now

- **Staging:** Connect Four and Snake at d402810 await founder review. The push freeze remains in effect.
- **Ember & Tide:** local candidate at `/games/ember-and-tide/` with the shared arcade shell and clock.
  Homepage placement requires a Game Library reference and route registration
  (`supabase/proposed/ember_and_tide_route.sql`). Neither is needed for direct play.
  GitHub's branch ruleset blocks updates to every branch but `atlas/**` except for the
  Admin role, which bypasses it: an owner's push prints "Bypassed rule violations… Cannot
  update this protected ref" and succeeds.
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
- **Production baseline:** `3c2e9e7` (Vercel `dpl_8WfSVunevGxUvxqSytU2UZnYrxPt`), released
  2026-12-17: Tic-Tac-Toe (`8fcf1db`) and its built-in record and release notes (`3c2e9e7`).
  **Previous production, the rollback:** `8fcf1db` (`dpl_5revjFHfeUjTXSTSx5Kd9Ama1zTY`);
  no schema or content changed, so promoting it is all a rollback needs. Content is as the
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
- **Active milestone: Development Objective 002, Connect Four and Snake modernization.
  Local review candidate, uncommitted, not released.** On the development branch's
  working tree only (nothing committed, pushed or deployed; no database writes):
  Connect Four on the split game workspace (Two Players; Atlas AI as gold or silver at
  Easy, Medium or Hard, local search) and Snake on the new arcade workspace
  (`styles/arcade-workspace.css`; classic rules, Slow/Medium/Fast, one clock, best in
  `sn-hi`); Tic-Tac-Toe's side-panel elements extracted to `styles/game-elements.css`
  (Tic-Tac-Toe looks the same); Handbook › Library › Elements built (the game elements)
  and Layouts › Arcade Workspace. Verified locally: `tests/games` 30/30,
  `tests/site/connect-four.mjs`, `snake.mjs`, `tic-tac-toe.mjs` all passed, design tests.
  Next: the founder's review on the local server, then commit, staging and production,
  each with approval. Tic-Tac-Toe's availability to visitors is still the user's Game
  Library decision. P1, Games catalog on the shared page architecture,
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
