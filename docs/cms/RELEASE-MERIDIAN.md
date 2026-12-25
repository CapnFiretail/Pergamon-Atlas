# Meridian on production

**Prepared, not run.** Each stage needs its own approval; stages 1, 3 and any rollback in
Admin Mode are the founder's. Production project: **`rddijjezqrcjrnwskenb`**. Rehearsed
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

## Rollback

**Content first, code second. Never the code alone while Meridian is published.**

| When | What |
|---|---|
| Stage 1 fails | Nothing was applied. After success, always: leave 0017 in place, it only allows more. |
| After stage 2, nothing saved or published yet | Vercel: promote the deployment of `3c2e9e7`. |
| Library draft with Meridian saved, nothing published | Still on the new code: Game Library › Discard draft…. Then, if wanted, promote the deployment of `3c2e9e7`. |
| Library published, Games page still 58 | Visitors see no difference. To stop: leave the Games page alone; Game Library: Meridian **Archived**, category **Arcade**, publish; only then promote `3c2e9e7`. |
| After stage 3, hide Meridian only | Games page › Version History › restore the version before it (58). The code stays. |
| After stage 3, back to the old code | 0. Drafts, as below. 1. Games page: restore 58. 2. Game Library: Meridian's availability **Archived** and category **Arcade**; publish. 3. As a guest: the eight games. 4. Only then promote the deployment of `3c2e9e7`. |

**Drafts, before going back to the old code.** The library's: Game Library › Discard draft….
The Games page has no such button: if its saved draft has Meridian's card, open Manage cards,
delete that card and Save Draft; don't publish it. That holds with 58 live or restored. If a
draft also has other work in it, stop and decide about that first: only Meridian's part goes.

Why the category too: the old code's Admin Mode can't read a library with any Geography
record, archived, published or in a draft. It would show the library as empty and offer to start it again. If
the old code is ever live in that state, don't open the Game Library in Admin Mode.
Meridian's record is never deleted (published records are kept); it returns by setting
Geography and Available again. No other record is touched, and version 63 stays in history.
A promoted deployment stays until another is promoted: undo that before the next release.

## Known and accepted for this release

From Codex's review (2026-12-24), left as they are: a gesture the system interrupts without
saying so can leave a press unfinished; the map can't be played without seeing it; a detail
file that keeps failing is asked for again while the map moves (the coarser map stays). Not
rehearsed: uploading the picture; browsers other than Chromium; a physical phone.

## Results

To be filled in, stage by stage.
