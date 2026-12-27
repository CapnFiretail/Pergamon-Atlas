# Meridian on production

**Done and closed by the founder, 2026-12-24.** Results at the end. Stages 1–3 are kept as
they were run; **the rollback below was revised after publication.** Production project: **`rddijjezqrcjrnwskenb`**. Rehearsed
locally on the in-process Postgres with production's public library and Games page.

**The order matters: database, then code, then content.** The code before this release
doesn't know the category Geography. If it is live while Meridian is published, it refuses
the whole published Games page and shows the built-in one instead.

**Stop and report, changing nothing more,** at the first result that isn't as described.

Baseline (read as a guest, 2026-12-24): Games page 58, Game Library 63, homepage 65; eight
games; Tic-Tac-Toe is `coming-soon` and stays so. `main` at `3c2e9e7`.

## 1. Database

In the SQL Editor of **`rddijjezqrcjrnwskenb`** (check the address), role `postgres`, no
text selected. No Admin Mode, Studio or Handbook tab open on production; no saves. Use only
the files named here: `preflight_0017.sql` and `verify_0017.sql` are staging's.

1. `preflight_0017_production.sql` (read-only). Expected: 12 rows, 5 with `ok` true, none
   false. One of them is that the live versions are games 58, home 65 and library 63: false
   means that something was published since, or that this isn't production. Stop. "unpublished drafts" should read `none`; a draft of
   the library or the Games page would be published along with Meridian in stage 3, so
   decide about it first. Export.
2. `0017_geography_category.sql`, once. Expected: success, no rows. One transaction: an
   error means nothing was applied.
3. `verify_0017_production.sql` (read-only). Expected: 11 rows, 4 with `ok` true, none
   false; the seven "same before and after" rows exactly as in step 1. Export.

Visitors see no difference. Ember & Tide's route isn't part of this release.

## 2. Code

`main` is fast-forwarded from `3c2e9e7` to the approved release commit; Vercel deploys it.
Check that commit's deployment, then as a guest: `/`, `/games/` (still the published eight),
each game page, `/games/meridian/` (a round starts; Classic, Shaded and Colorful; phone and
desktop). Meridian can be reached by its address from here on. The published Games page
doesn't list it; the built-in one, which a visitor sees only when the published one can't be
loaded, does.

## 3. Content (Admin Mode, on `/games/`, signed in, after stage 2)

Close every tab of the site opened before stage 2, then open a new one: an old tab still runs
the old code. In a new game's Category list, Geography must be offered. Run
`preflight_0017_production.sql`'s row "same before and after: live versions" once more if
anyone may have published meanwhile: still 58, 65 and 63. Have the picture at hand:
`https://www.pergamonatlas.com/images/featured/meridian-card.webp`, saved as a file.

**Never "Start with the built-in games": the library must open with 8 of 64 games.** If it
doesn't, close it and stop.

1. Game Library › Add game. Name `Meridian`, id `meridian`, destination `/games/meridian/`
   (proposed by itself) › Add game.
2. Its details. Description: *Explore the world and put your geographical knowledge to the
   test. Locate 197 countries, build your streak and chart your progress across the globe.*
   Category **Geography**, availability **Available**, square artwork: upload the picture.
   No wide artwork. Change no other game.
3. Save Draft, Publish…: the review must name **only Meridian · Game · Added**. Publish now.
4. On the page: the grid's Manage cards › Add card (Meridian is proposed) › Save Draft.
   Then Publish Changes: the review must name **only Meridian · Grid card · Added**.
   Publish now.
5. `verify_meridian_publication.sql` (read-only, SQL Editor). Expected: 12 rows, 10 with
   `ok` true, none false; no drafts left. It compares every earlier record, card, the order
   and the layout with library 63 and Games page 58, and nothing else. If something was
   published twice (a correction), a "directly after" row is false: report it.
6. As a guest, in a private window: nine games, Meridian last, **its picture is the globe and
   loads**, its card opens the game; the homepage as before.

The homepage isn't changed: Meridian gets a card there only if the founder decides so.

## Rollback (revised after publication)

**Content first, code second. Never the code alone while Meridian is published:** the code of
`3c2e9e7` doesn't know Geography, refuses the published homepage and Games page, which both
refer to Meridian, and shows the built-in ones; its Admin Mode shows the library as empty.
Database change 0017 stays in every case: it only allows more.

Live at closing: homepage 86, Games page 69, Game Library 89. Before Meridian: 65, 58, 63.

**First, always:** if a page's live version is newer than the ones at closing, restoring 65 or
58 would also undo that later work. Stop, and take Meridian's cards out by hand instead.

**To take Meridian off the site, keeping the code**
1. Homepage › Version History › restore 65 (Chess Forge is featured again).
2. Games page › Version History › restore 58.

**To go back to the old code**
1. Drafts. The library's: Game Library › Discard draft…. A page has no such button: if its
   saved draft has Meridian's card, take that card out and Save Draft, unpublished. If a
   draft has other work in it, stop and decide first.
2. Homepage: restore 65. Games page: restore 58.
3. Game Library: Meridian's availability **Archived** and category **Arcade**; publish.
   Don't restore library 63: published records are never removed.
4. As a guest: Chess Forge featured, eight games, no Meridian on either page.
5. Only then, in Vercel, promote the deployment of `3c2e9e7` (8622733759,
   `pergamon-atlas-osbaj8y22`). It stays until another is promoted: undo that before the next
   release. Until then don't open the Game Library in Admin Mode if step 3 was left out.

Meridian returns by setting Geography and Available again. Steps 2–4 and the old code
afterwards were rehearsed locally with production's public content, the homepage included.

## Known and accepted for this release

From Codex's review (2026-12-24), left as they are: a gesture the system interrupts without
saying so can leave a press unfinished; the map can't be played without seeing it; a detail
file that keeps failing is asked for again while the map moves (the coarser map stays). Not
rehearsed: uploading the picture; browsers other than Chromium; a physical phone.

## Results

**Stage 1 (the founder, 2026-12-24):** preflight 5/5, no unpublished drafts; 0017 applied;
verification 4/4, all seven baseline values as before.

**Stage 2 (the agent, as a guest, reads only, 2026-12-24):** `main` at `cff0f7d`, Vercel
deployment 8835171209. 175 of 178 site files served exactly (the generated configuration and
two ignored READMEs aside). Games page 58 with library 63: the published eight; homepage 65.
The eight existing game pages drawn as by `3c2e9e7`. Meridian played by mouse and keyboard at
1440px and by keyboard at 390px; the three appearances; no errors, no ads.

**Stage 3 (the founder, in Admin Mode, 2026-12-24):** Meridian published: Game Library 89
(Geography, available), Games page 69, homepage 86. All eight earlier records unchanged; no
unpublished drafts; the results accepted by the founder. Read as a guest by the agent: the
same versions, nine games with Meridian last, its picture loads, no errors.

**Approved differences from the plan, not defects:**
- **No description** in Meridian's record: intentional. The built-in record
  (`data/entries.js`) has one; don't "correct" the live record from it.
- Its own promotional artwork, square and wide, instead of `meridian-card.webp`, which stays
  as the built-in picture.
- The homepage: Meridian is the featured game in place of Chess Forge, and has a card at the
  end of the carousel (its key there is `home.carousel.chess-forge`; the game is Meridian).
- `verify_meridian_publication.sql` is written for the plan, so three of its rows are false by
  design: "directly after 63", "as approved" and "homepage: still version 65".
  `verify_meridian_final.sql` (on the development branch) was written afterwards; its first row expects the description.

First published as Arcade, the default for a new game; corrected before closing.

## Update: the map's names (approved 2026-12-25)

Code only, from `main` at `cff0f7d`: Meridian's own files as approved on staging (`d9e0b1f`),
its two map fonts, label positions, tests and tools. No database, content, artwork or
availability step, and nothing else from the development branch.

**Rollback:** promote the deployment of `cff0f7d` (8835171209). It knows Geography, so the
published pages and Game Library stay as they are; the rollback above isn't needed. The
Label Style kept in a visitor's browser is then ignored.

Accepted: in a very tight spot, a hovered name's line may cross something; an arrow key
pressed just as a zoom in from the whole world starts can be lost. Not verified: a physical
phone.

**Result (the agent, as a guest, reads only, 2026-12-25):** `main` at `865357f`, Vercel
deployment 8849545598, success. 181 of 185 site files served exactly (the generated
configuration and three ignored READMEs aside); of the live files only the release's
changed. Homepage 86, Games page 69 and the Game Library exactly as before. Six answers
played at 1440px and on an emulated phone, both label styles' fonts loaded, no errors;
homepage, Games page, Tic-Tac-Toe and Chess Forge draw. Before it, on the release commit:
unit tests 22/22, Meridian's whole browser suite 192/192, accepted by Codex.

## Update: US States Quest (authorized 2026-12-25)

Code only, from `main` at `865357f`: Meridian's own files as on the development branch at
`dfaed1d`, accepted by the founder on staging (`918772f`) and with a last refinement of where
the states' names stand: the map, the page, the states' data (`data/geography/us/`), tests and
tools. Nothing else from the development branch; no database, content, artwork or availability
step. Country Quest stays the mode Meridian opens in; its data are unchanged.

**Rollback:** promote the deployment of `865357f` (8849545598). Nothing else to undo: no
content or kept setting knows of the second mode.

Accepted: on a phone held sideways the game card covers much of the map, as in Country Quest;
turning or resizing in the flight goes straight to its end. Not verified: a physical phone.

**Result (the agent, as a guest, reads only, 2026-12-25):** `main` at `2ab5b6f`, Vercel
deployment 8851676048, success. Every site file served exactly (the generated configuration
and the ignored READMEs aside); of the live files only the release's changed. At 1440px and on
an emulated phone: opens as Country Quest, six answers; leaving asks; all 50 states played to
the results; back to Country Quest; both label styles; no errors. Homepage, Games page,
Tic-Tac-Toe and Chess Forge draw. Before it, on the release commit: unit tests 35/35 and six
parts of Meridian's browser suite (two needed another run: `../STATUS.md` › Risks); accepted
by Codex.

## Next update: continents, camera, cards (staging approved 2026-12-27; production not authorized)

Code only, from `main` at `a07e7b7` (Ricochet's release, 2026-12-27). No database, content, artwork, header or availability step:
the published record, pages and route stay as they are, and a kept Label Style is still understood.

**In it, Meridian's own files only:** `games/meridian/index.html`; `scripts/games/meridian/`
(`geo.js`, `map.js`, `page.js`, `locate.js`, `roster.js`; new: `regions.js`, `globe.js`);
`styles/games/meridian.css`; `data/geography/README.md`; `tests/games/meridian.test.mjs`,
`tests/site/meridian.mjs`; and Meridian's lines in `docs/`. Everything it uses of the site is on
`main` already. **Not in it:** Ricochet, the rebuilt games and the shared files changed for them.

**Before it:**
1. Done: the globe is chosen (the results', on both cards), the review files are out of the site and in
   `archive/meridian-globes/` on the founder's computer, not committed.
2. Done: the founder approved the release candidate, with the globes' rotation as the last change (2026-12-27).
3. The candidate is the branch `atlas/meridian-release`, one commit on `origin/main` (`a07e7b7`) with these
   files alone, tested as it stands. With approval: commit it, and push that branch only. Vercel builds
   a preview of it on staging's database, as for Ricochet; staging's usual address, the development
   branch's, doesn't change. The founder reviews the preview.
4. With approval, `main` fast-forwards to that commit. Fetch first: if `main` has
   moved on, put Meridian's commit on the new `main`, and run Meridian's checks and the Games page
   again.
5. Then, as a guest: the deployed files against the commit, a round on a desktop and a phone screen,
   the homepage, the Games page and two other games.
6. Record the release and its rollback here and in `../STATUS.md`, and merge `main` into the
   development branch.

**Rollback of the preview:** none needed: nothing public uses it. To withdraw it, revert the commit
on `atlas/meridian-release` or delete that branch. Production's:

**Rollback:** promote the deployment of `a07e7b7` (8876945743). Nothing else to undo:
Ricochet, its card and its record stay as they are.
