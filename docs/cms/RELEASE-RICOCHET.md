# Ricochet: release

**Prepared 2026-12-27 from `main` at `2ab5b6f`; each stage waits for the founder.** Results at
the end. Ricochet is released alone: a two-tank arcade game at `/games/ricochet/`, with the
shared parts it needs and nothing else from the development branch. Rehearsed on the
in-process Postgres of the CMS tests (`tests/cms/ricochet-route.test.mjs`).

**The order matters: database, then code, then content.** Until its route is registered, the
server refuses any Game Library with Ricochet in it, also one started from the built-in records.

**Stop and report, changing nothing more,** at the first result that isn't as described.

## What is in it

- Ricochet's page, scripts, styles, power-up pictures and card artwork; its tests.
- Shared parts new on `main`: the arcade workspace (`styles/arcade-workspace.css`,
  `scripts/games/arcade/shell.js`, `clock.js`) and the icon set (`images/icons/controls.svg`).
- Shared files with additions only: `styles/game-elements.css` (icon buttons, a disabled game
  button; on `main` only Meridian and Ricochet load it), `scripts/design/colors.js`, and the
  Handbook's entries for both (Library › Elements › Icon buttons, Layouts › Arcade Workspace).
- Ricochet in the built-in records and on the built-in Games page.
- The site's standard ad tag (`scripts/ads.js`), as on every game page but Meridian's.

The shared files' header comments name games that are only on the development branch: they are
its files, unchanged, so that the two branches merge.

## After the founder's review on staging (2026-12-27)

Red against blue by default in both modes (colours already chosen are kept); the start in the
pause screen's band; its moving shot without the line it follows; no explanation above Start
when changing the mode. The scoreboard's names and scores no longer run into each other or the
tanks in low or narrow windows. The bands say no more than their title, and their two choices are
one control like the settings' Game Mode, whose highlight slides before the choice is carried out.
Nothing else changed since `4a711ce`. **Staging's route is registered and
verified (the founder, 2026-12-27);** production's isn't.

## 1. Database: staging, later production

SQL Editor, role `postgres`, no text selected; check the project in the address: staging
`rambkiswuigtjfgdxexk`, production `rddijjezqrcjrnwskenb`. No Admin Mode tab open, no saves
until step 3 is done. Files in `supabase/proposed/`.

1. `preflight_ricochet.sql` (read-only): 9 rows, 3 with `ok` true, none false. Export.
   Production's live versions should be games 69, home 86 (both read 2026-12-27) and library 89
   (its last publication, 2026-12-24). "Unpublished drafts" should read `none` on production: decide about any before stage 3.
2. `ricochet_route.sql`, once: success, no rows. It adds one row to `site_content_routes`.
3. `verify_ricochet.sql` (read-only): 9 rows, 3 with `ok` true, none false; the six "same before
   and after" rows exactly as in step 1. Export. The second row's value must be
   `1 live library` on production. `0 live library`, possible on staging, means that row
   checked nothing there; saving the library in Admin Mode is then the check.

No migration: Arcade is a category already. Visitors see no difference.

**Undo**, only while no stored library has Ricochet:
`delete from public.site_content_routes where path = '/games/ricochet/';`

## 2. Code

**Staging:** the branch `atlas/ricochet-release` is pushed on its own; Vercel builds a preview of
it on staging's database. The development branch, staging's usual source, isn't touched.
**Pictures can't be published from that preview:** staging's image service accepts only listed
addresses (`STAGING.md`, `PUBLISH_MEDIA_ALLOWED_ORIGINS`), and it isn't one. Check a library with
a picture from the development preview or the local server instead.

**Production:** `main` is fast-forwarded from `2ab5b6f` to the approved commit; Vercel deploys it.
Then as a guest: `/`, `/games/` (still the published nine), every game page, `/games/ricochet/`.
The game can be reached by its address from here on.

## 3. Content (Admin Mode, by the founder, after stage 2)

Close every tab opened before stage 2. **Never "Start with the built-in games" on production:**
the library must open with 9 of 64 games. If it doesn't, close it and stop.

1. Game Library › Add game: `Ricochet`, id `ricochet`, destination `/games/ricochet/`, category
   Arcade, Available; square artwork `images/featured/ricochet-card.webp` (640 × 640; live after
   stage 2 under the same address). Description: *Two tanks, one maze and shells that bounce.
   Bank your shots, grab power-ups and outplay Atlas AI or a friend at the same keyboard.*
   Save Draft, Publish…: the review must name **only Ricochet · Game · Added**.
2. On `/games/`: Manage cards › Add card › Ricochet › Save Draft. Publish Changes: **only its
   card, Added**.
3. As a guest, in a private window: ten games, Ricochet last, its picture loads, its card opens
   the game; the homepage as before.

## Rollback

**Content first, code second.** With the old code its card would open a missing page.

1. Drafts: discard the library's (Game Library › Discard draft…), and take Ricochet's card out of
   the Games page's, if it has one. Other work in a draft: stop and decide first.
2. If published: the Games page's version before it (Version History; 69 on 2026-12-27), and
   the library's Ricochet to Hidden. Don't restore the library: published records are never
   removed. A later version than Ricochet's own on the Games page: take the card out by hand.
3. In Vercel, promote the deployment of `2ab5b6f` (8851676048). It knows Arcade, so every
   published page stays as it is. Undo that before the next release.
4. The route can stay: it only allows more.

## Known and accepted

- It needs a keyboard: a phone can open the page, which says so, but not play.
- One level of Atlas AI. Arena, Power-Up Lab and Arena Lab are only announced (Coming Soon).
- Ads are automatic: where they appear is Google's choice and the AdSense account's settings,
  and can't be seen before production. An ad put in below the game doesn't move or resize the arena. **One pinned to the window's foot would cover it:** the arena ends 19px above
  the foot, so a 90px one hides its lowest strip until closed or the page is scrolled (simulated
  at three window sizes). Look at the page after stage 2; such an ad is stopped for this page alone in AdSense (Auto ads › Excluded pages), without a release.
- Leaving for an ad lets the tank's keys go, but doesn't pause a match.
