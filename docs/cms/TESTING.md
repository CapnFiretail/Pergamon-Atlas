# Tests

## Run

| Changed | Run (from the repository root unless shown) |
|---|---|
| CMS code, migrations, functions, build config | `cd tests/cms`, then `npm test` (first time: `npm install`) |
| Any migration 0013 onward, or schema 2 | Also the same with `CMS_EXTRA_MIGRATIONS=0013_site_sidebar,0014_page_layout,0015_studio_documents` (and with `,0016_game_library`) |
| Design registries, styles, grid, the Widgets catalogue, the Studio, the local development server, a page's `<head>`, the vision | `node --test "tests/design/*.test.mjs"` |
| `scripts/design/typography.js` | `node tools/build-typography.mjs` (`--check` to verify) |
| A game's rules (`scripts/games/`) | `node --test "tests/games/*.test.mjs"` |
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
| `library.mjs` | The Game Library and editing the Games page end to end on the real migrations: first library, drafts, publishing, the identity warning, history, conflicts, references, crops, missing games, Layout Mode, visitors (cached, offline, tampered), widths, sign-out. |
| `convert.mjs` | The conversion end to end, and 19 views of the homepage before and after it; shared updates, visibility, history, editing afterwards. |
| `ads.mjs` | Advertising on its ten pages: guests and members get it, administrators and unanswered checks don't. |
| `widgets.mjs` | Page Heading and Card Grid, and widgets that grow: drawing at every width, palette and mode, and editing them in both modes on a made-up page. |
| `second-page.mjs` | A made-up second page on the shared code: its own content, cache, draft and ids; Site Navigation from the homepage. |
| `meridian.mjs` | Meridian's map: choosing by mouse, touch, keyboard and dot, microstates and enclaves; drags, flicks and pinches that choose nothing; zoom about the pointer, edges, reset, resizing; the whole world in view on every screen; label collisions, visibility and that names stand on their own land and leader lines start there and cross nothing, and that every name off its land has one; both label styles, switched in a round and remembered; idle drawing; reduced motion; a failed load; six sizes; every treatment, palette and mode. Country Quest: a full round of 197 by real clicks, microstates too; results that stay; territories, the sea, drags, pinches, double taps and held keys that answer nothing; both feedbacks; restarting, also in the middle of one; streaks, the settings, the mode selector; the results. Every answer named as it is given, on three screens. The United States as its states (`states`): the flight there and back, each state chosen by a click, the insets in every shape of window, the bounds, leaving a round, reduced motion, a map that can't be loaded. US States Quest (`quest`): two full rounds of 50, by clicks and by taps on a phone; what is no answer; both feedbacks, the keyboard, restarting, the results; Country Quest as it was afterwards. The six continents: the flight to each and between them, the words, every country chosen by a click in the whole view, only its own countries named, the land about it darker in every appearance, Game Modes in reach in low windows (`continents`); the same by taps on a phone (`continents-touch`); a whole round of each, 197 answers in all, with the results (`continents-round`). Every press there is at a fixed place, so which country is asked for changes nothing. Game Modes' three choices, the continents unfolding, the current Quest told, quick presses, four screens (`modes`). End Quest before the first answer, half way, one short, during a red flash and on the last answer; its figures, the marks, the stopped clock, looking about, restarting and changing mode afterwards (`end`). The camera, by the change of speed between frames: buttons, wheel, arrow keys, flights sent on, turned back and to the map's edge; where each ends; a drag during a flight; a wrong answer out of view; the time from Quest to Quest; orders in quick succession; reduced motion (`motion`). From Quest to Quest: the land's colour at seven places, frame by frame, never changing by more than a set step, with answers too; another Quest chosen on the way, up to five in a row, or while one loads; reduced motion (`switch`). The start card of all eight Quests on four screens in both modes: its words, that it fits, its globe, how to play, Begin Quest, the keyboard, reduced motion (`start`). The results of all eight Quests on four screens in both modes, ended early, complete and perfect: the ring in the order asked, the best streak where it was, the globe's colours, that all of it fits; View map, another round at once, reduced motion (`results`). Both cards' globes turned by mouse and touch: places where a globe has them, colours kept, the run-on, going round by themselves, nothing pressed, scrolled or moved about them, nothing drawn once put away, taken hold of during a turn, all land in gold as it opens and then each Quest's own places alone, the 50 marks, reduced motion (`globe`). In parts: `desktop`, `fly`, `named`, `touch`, `play`, `side`, `round`, `taps`, `look`, `states`, `quest`, `continents`, `continents-touch`, `continents-round`, `modes`, `end`, `motion`, `switch`, `start`, `results`, `globe`. |
| `ricochet.mjs` | Ricochet: the arcade workspace at six widths in both modes, and the arena in every palette; two players on one keyboard by real keys, kills, self-hits, draws, scores and the next arena; Restart Round, pausing, blur; the start and pause band at nine sizes, its sliding choices, the default colours; Atlas AI against real keys; 120 steps a second; reduced motion. The settings beside the arena and as a pop-out, what they fold away, Tank Style and colours changed in a match, and all three styles against the hit box. The Power Ups view: switched one by one and together, remembered, by keyboard; every power-up driven over and used by its own key; no development control left. The scoreboard at sixty sizes. In parts, one at a time: `layout`, `scores`, `settings`, `powers`, `play` (about three minutes). Its rules, maze and Atlas AI: `tests/games/ricochet.test.mjs`; beside it the power-ups, `ricochet-powers.test.mjs`. Its route: `tests/cms/ricochet-route.test.mjs`. |
| `tic-tac-toe.mjs` | Tic-Tac-Toe: the compact heading and the split workspace at five widths in both modes; the board's cells and size steady through moves, hover and the winning pulse; Two Players (starters alternate), Atlas AI as X or O (never beaten; X starts every round, after restarts and resets too), the mark selector at every width, scores, restarting, resetting, keyboard. |

Not covered by a committed suite: the seven other games themselves, account pages and redirects.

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
