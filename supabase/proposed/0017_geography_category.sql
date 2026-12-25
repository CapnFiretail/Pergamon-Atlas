-- Apply only with approval. Needs 0016. On staging since 2026-12-24; production:
-- docs/cms/RELEASE-MERIDIAN.md.
--
-- Lets the Game Library hold Meridian: Geography becomes a category, and /games/meridian/
-- a page a record may lead to. Until it is applied the server refuses to save either;
-- the built-in records (data/entries.js), which need no database, already have both.
--
-- The category list is written out in three functions: cms_validate_home_v1 and
-- cms_check_tile (0014) and cms_validate_library (0016). Each is defined again exactly as
-- it is in this database, with Geography added to the list and to the message. Nothing
-- else changes: no table, policy, grant or stored content. Everything stored stays valid.
-- Safe to run twice.
--
-- Not to be undone: leave it in place, it only allows more. Run the environment's own
-- preflight first (it compares the functions' fingerprints; this file checks only lengths).

begin;

do $geography$
declare
  f text;
  was text;
  now text;
begin
  foreach f in array array['public.cms_validate_home_v1(jsonb)', 'public.cms_check_tile(jsonb,text,uuid[])', 'public.cms_validate_library(jsonb)'] loop
    was := pg_get_functiondef(f::regprocedure);
    continue when position('''Card'', ''Geography'')' in was) > 0;
    now := replace(was, '(''Strategy'', ''Arcade'', ''Classic'', ''Card'')', '(''Strategy'', ''Arcade'', ''Classic'', ''Card'', ''Geography'')');
    now := replace(now, 'must be Strategy, Arcade, Classic or Card', 'must be Strategy, Arcade, Classic, Card or Geography');
    if length(now) - length(was) <> length(', ''Geography''') + length(', Card or Geography') - length(' or Card') then
      raise exception '% is not as 0014 and 0016 left it: nothing was changed.', f;
    end if;
    execute now;
  end loop;
end;
$geography$;

insert into public.site_content_routes (path, label)
values ('/games/meridian/', 'Meridian')
on conflict (path) do nothing;

commit;
