# Ember & Tide's route and 0017 on staging: instructions

**Done on staging, 2026-12-24.** Reported by the user: both files applied; verification 4/4;
all six "same before and after" values exactly as in the preflight; Meridian and Ember & Tide
listed in the Game Library, both launching; Geography offered as a category; both games
reachable in Admin Mode. **Not performed:** saving or publishing either record in Admin
Mode. Production: 0017 applied
2026-12-24 with its own checks (`RELEASE-MERIDIAN.md`); Ember & Tide's
route not.

Each step is the user's, in the Supabase dashboard's SQL Editor. Rehearsed beforehand on the
in-process Postgres 17 of the CMS tests.

What it does: adds two rows to `site_content_routes` and the category Geography to three
validation functions. No stored version, library record, visibility override or right is
touched, and nothing visitors see changes.

**Stop and report, changing nothing more,** at the first result that isn't as described.
Before every run: the address has **`rambkiswuigtjfgdxexk`** (staging), the role is
`postgres`, and no text is selected. Files: `supabase/proposed/`.

From step 1 to step 4: no Admin Mode, Studio or Handbook tab open on staging or the local
server, no saves, no publishes.

1. **`preflight_0017.sql`** (read-only). Expected: 10 rows, 4 with `ok` true, none false.
   Export the result.
2. **`ember_and_tide_route.sql`**, once. Expected: success, no rows.
3. **`0017_geography_category.sql`**, once. Expected: success, no rows. One transaction: an
   error means nothing of it was applied (step 2 stays, harmlessly).
4. **`verify_0017.sql`** (read-only). Expected: 10 rows, 4 with `ok` true, none false, no
   error. The six rows "same before and after" read exactly as in step 1. Export it.
5. **The site**, as a guest on staging: Games looks as before. Don't save a library as part
   of this check.

The two files don't depend on each other; this order puts the smaller one first. Both can be
run twice without effect. Run again later, `preflight_0017.sql` shows two rows false (already
applied), and `verify_0016.sql` shows the three changed functions as different: expected.

Afterwards, separately: the two games' records in Admin Mode. Read the library that is there
first; add to it, don't start again from the built-in records. Production has its own
approval; the preflight's "this is staging" row is false there on purpose.

**Undo:** only if agreed, and only while no stored version uses Geography or either page
(`0017_geography_category.sql`, header).
