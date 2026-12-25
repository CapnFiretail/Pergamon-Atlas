# Tests

## Run

| Changed | Run (from the repository root unless shown) |
|---|---|
| CMS code, migrations, functions, build config | `cd tests/cms`, then `npm test` (first time: `npm install`) |
| Any migration 0013 onward, or schema 2 | Also the same with `CMS_EXTRA_MIGRATIONS=0013_site_sidebar,0014_page_layout,0015_studio_documents` (and with `,0016_game_library`) |
| Design registries, styles, grid, the Widgets catalogue, the Studio, the local development server, a page's `<head>`, the vision | `node --test "tests/design/*.test.mjs"` |
| `scripts/design/typography.js` | `node tools/build-typography.mjs` (`--check` to verify) |
| A game's rules (`scripts/games/`) | `node --test "tests/games/*.test.mjs"` (about a minute: Chess Forge's perft and engine checks take about 40 s); then the game's browser suite below |
| `docs/design/ATLAS_VISION.md` | `node tools/build-vision.mjs` (`--check` to verify) |
| The page renderer, the loader, Admin Mode, the registries | Also `tests/site/` (below) |
| Documentation only | The check for its generated copy, if any; links and paths exist |

`tests/cms/staging-*.mjs` **write to staging**: run them only with approval.
The other tests need no Supabase project, and none touches production. Each
test file's header says what it covers; the table below has the original CMS
suites.

## What the CMS suites cover

| File | Covers |
|---|---|
| `db.test.mjs` | 0008 + 0009 (+ 0011) on an emulated Supabase (roles, default grants, `auth.uid()`, storage RLS) with production's 0001–0006 applied first. Authorization for guest / user / admin / service role, role spoofing, direct table access, draft privacy, validation (34 malformed or unsafe documents), conflicts, atomic publish, concurrent publish, failed-publish recovery, rollback, immutability, upload reservations, draft-bucket and public-bucket policies, prepared-media rules, identical uploads sharing one public copy (0011) without loosening the path/hash rule, write-once fields or service-role-only recording. |
| `content`, `collections`, `saved-cards`, `site-sidebar`, `page-layout`, `layout-editing` `.test.mjs` | See their headers (0012–0014 and the editor). |
| `game-library.test.mjs` | 0016: the Game Library and the Games page, references, what visitors receive, authorization, that everything valid before is judged and answered as before, and its preflight, verification and recovery scripts. |
| `geography-category.test.mjs` | 0017 on the real migrations: Geography and Meridian's page refused before, accepted after; no other function, right or stored version changes; a second run changes nothing |
| `meridian-publication.test.mjs` | `verify_meridian_publication.sql`: true for the intended publication, and false for each way it can go wrong |
| `library-editing.test.mjs` | The Game Library in the browser (`library.js`, `library-editing.js`) and cards that refer to its games, against 0016: both accept the same, drafts, conflicts, references, crops, what visitors receive, warnings, earlier versions, the homepage unchanged. |
| `convert.test.mjs` | Converting the homepage's cards: differences, choices, pictures, what visitors are drawn, drafts, conflicts, history, schema 1 and 2. |
| `studio-documents.test.mjs` | 0015, and the Studio's storage and store through it. See its header. |
| `hardening.test.mjs` | Optional 0010: profiles privileges, `homepage_settings` column grant, legacy bucket listing. |
| `function.test.mjs` | `publish-media` handler and byte checks with in-memory Auth/DB/Storage: real PNG/JPEG/WebP fixtures, SVG/GIF/HTML/EXE/truncated/oversized/huge-dimension rejection, auth, admin check, CORS, request shape, path tampering, type mismatch, failed copy/record and retry. |
| `config.test.mjs` | `tools/write-supabase-config.mjs`: production/preview/development separation, secret-key refusal, malformed input. |
| `editor.test.mjs` | Card editor logic: the declarative field schema (`content.cardFields`, `checkField` against the server's limits and unsafe links) and `workspace.js` (published / draft / working states, Save Draft keeps other cards, discard, tab-scoped persistence and tampering, conflicting saves never overwrite, combine / use theirs). |
| `images.test.mjs` | Card images (`scripts/cms/images.js`): the image slot and its parts in the schema, file checks by content (PNG/JPEG/WebP only, 5 MB, 10,000px), desktop / phone framing in schema v1's fields (each layout independent, server ranges, reset, match desktop, replacement), geometry matching the homepage CSS and drag maths, the upload store against a fake Supabase (issued path only, signed previews, failures and tampered answers change nothing, no retry loop), and image edits through the workspace (saved with text, discard, revert, conflicts). |
| `publish.test.mjs` | Publishing (`scripts/cms/publish.js`): the change summary (per card, framing as each layout shows it, new images), the sequence against a fake server (only unprepared images of the draft are prepared, publish only after all are ready, a failed image publishes nothing and a retry skips prepared ones, stale draft / live version refused, concurrent publishes create one version), and the workspace after publishing (excluded edits stay unsaved). |

## Browser checks (`tests/site/`)

They need the local development server and an installed Playwright (not a dependency;
`lib.mjs` says how it is found). The database is emulated and sign-in is a stand-in:
nothing leaves the machine, and they say nothing about real authentication. Run one at
a time.

| File | Use |
|---|---|
| `snapshot.mjs` | What visitors see of the homepage, before and after a change that must not alter it: markup, geometry, styles, pictures, requests (43 views). |
| `admin.mjs` | Admin Mode end to end, before and after: what an administrator sees and what the database holds at each step. Two transcripts must be the same. |
| `header.mjs` | The shared header on every page, for guests, members and administrators: the administrator controls, Admin Mode by page, sign-in and sign-out, every width. |
| `games.mjs` | The Games page: games, destinations, artwork, availability and stored overrides, the shared frame, every width, palette and mode, the sidebar, keyboard. |
| `ember-and-tide.mjs` | A simulated homepage with Game Library references, card navigation and a Chromium keyboard solution with controlled frame times. Checks death, restart, blur, all gems, both exits, replay and narrow layouts. Pass a screenshot directory as the first argument for pictures. |
| `library.mjs` | The Game Library and editing the Games page end to end on the real migrations: first library, drafts, publishing, the identity warning, history, conflicts, references, crops, missing games, Layout Mode, visitors (cached, offline, tampered), widths, sign-out. |
| `convert.mjs` | The conversion end to end, and 19 views of the homepage before and after it; shared updates, visibility, history, editing afterwards. |
| `ads.mjs` | Advertising on its ten pages: guests and members get it, administrators and unanswered checks don't. |
| `widgets.mjs` | Page Heading and Card Grid, and widgets that grow: drawing at every width, palette and mode, and editing them in both modes on a made-up page. |
| `second-page.mjs` | A made-up second page on the shared code: its own content, cache, draft and ids; Site Navigation from the homepage. |
| `connect-four.mjs` | Connect Four: the compact heading and the split workspace at six widths in both modes and other palettes; column targets; Two Players (starters alternate, restarts keep an unfinished round's), gravity, full columns, wins, scores, keyboard and 1–7; Atlas AI as gold or silver, difficulty, Hard's time per move, no stale Atlas AI move after restart, reset, mode, colour or difficulty changes; falling discs. |
| `blackjack.mjs` | Blackjack: the split workspace at six widths in both modes; betting, rounds on fixed shoes (naturals 3:2, dealer blackjack, split and double, busts) with tiles and status agreeing; unavailable moves explained; quick clicks while dealing; repeating the wager; running out and Reset; storage; keyboard; dealing motion. |
| `breakout.mjs` | Breakout: the arcade workspace (4:3) at six widths in both modes; the paddle by pointer and keys, launching by click, tap or Space (never a drag); 120 steps a second; pausing, hidden tabs; lives, a cleared level and the next arrangement, game over, the best score; keys scoped to the game. |
| `pong.mjs` | Pong: the arcade workspace at six widths in both modes; Atlas AI (Medium) by default, Settings applied from the next match; two players on one keyboard, pointer and two-finger touch by halves; 120 steps a second; pausing; a won match; keys between matches left to the page. |
| `battleship.mjs` | Battleship: the dual-board workspace at six widths in both modes; placing by mouse, touch and keyboard with previews and refusals, moving and turning ships; Start battle; turns, paced Atlas moves and stale ones dropped; the board switch on a phone; the end and New game's confirmation. |
| `chess-forge.mjs` | Chess Forge: the three-column workspace at six widths in both modes (three columns, two, one with the board first) and the original pieces, nothing fetched from elsewhere; moving by mouse, keyboard and touch; promotion (choice, Cancel, Escape); two players with the board turning after each move, Flip; Atlas AI from its worker as White or Black, stale answers dropped; clocks (elapsed time, a free first move, a flag losing or drawing); read-only review; checkmate, stalemate, a threefold claim, resignation; a move or the end cancelling a pending Resign or New game; settings. About 2 minutes. |
| `meridian.mjs` | Meridian's map: choosing by mouse, touch, keyboard and dot, microstates and enclaves; drags, flicks and pinches that choose nothing; zoom about the pointer, edges, reset, resizing; the whole world in view on every screen; label collisions, visibility and that names stand on their own land and leader lines start there and cross nothing, and that every name off its land has one; both label styles, switched in a round and remembered; idle drawing; reduced motion; a failed load; six sizes; every treatment, palette and mode. Country Quest: a full round of 197 by real clicks, microstates too; results that stay; territories, the sea, drags, pinches, double taps and held keys that answer nothing; both feedbacks; restarting, also in the middle of one; streaks, the settings, the mode selector; the results. Every answer named as it is given, on three screens. The United States as its states (`states`): the flight there and back, each state chosen by a click, the insets in every shape of window, the bounds, leaving a round, reduced motion, a map that can't be loaded. US States Quest (`quest`): two full rounds of 50, by clicks and by taps on a phone; what is no answer; both feedbacks, the keyboard, restarting, the results; Country Quest as it was afterwards. In parts: `desktop`, `fly`, `named`, `touch`, `play`, `side`, `round`, `taps`, `look`, `states`, `quest`. |
| `snake.mjs` | Snake: the compact heading and the arcade workspace at six widths in both modes; the start, playing, paused and game-over cards; measured steps per second for each speed and one loop through restarts and pauses; steering, reversal, pausing, settings and pending speed; keys scoped to the game and the page scrolling when not playing; swipes; hidden-tab pause with no catch-up; the best score (`sn-hi`), including invalid storage. |
| `tic-tac-toe.mjs` | Tic-Tac-Toe: the compact heading and the split workspace at five widths in both modes; the board's cells and size steady through moves, hover and the winning pulse; Two Players (starters alternate), Atlas AI as X or O (never beaten; X starts every round, after restarts and resets too), the mark selector at every width, scores, restarting, resetting, keyboard. |

Not covered by a committed suite: account pages and redirects. The arcade games' shared behaviour (`scripts/games/arcade/`) is covered through `snake.mjs`, `breakout.mjs` and `pong.mjs`.

## What the emulation can't prove (run on staging)

1. The real Storage API: bucket size and MIME limits, `upsert: false`, signed
   URLs for draft previews, public URL serving, listing denied for anon/users.
2. PostgREST: HTTP status mapping of `PTnnn` errors; RPC over GET for
   `get_published_content`; direct REST requests to the CMS tables as anon,
   user and admin (expect 401/403/empty).
3. The deployed Edge Function: JWT verification, CORS from the preview
   origin, a real draft → public copy, retry after a forced failure.
4. Real concurrency: two browsers saving/publishing at once. (0016: `CONCURRENCY-0016.md`.)
5. End-to-end: admin uploads → prepares → saves → publishes → visitor sees
   the new version without a deploy → rollback restores the previous one.

None of these touch production: they run against the staging project only.
