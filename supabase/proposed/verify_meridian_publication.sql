-- READ-ONLY, on PRODUCTION, after Meridian was published in the Game Library and on the
-- Games page. Changes nothing. Compares what is live with library 63 and Games page 58,
-- the versions of preflight_0017_production.sql, and only with those. Between the two
-- publications the five Games page rows aren't true yet.
with lib as (
  select id, previous_version_id as prev, content -> 'components' as c from public.site_content_versions where page = 'library' and status = 'published'
), lib0 as (
  select id, content -> 'components' as c from public.site_content_versions where page = 'library' and id = 63 and status = 'archived'
), pg as (
  select id, previous_version_id as prev, content, content -> 'components' as c from public.site_content_versions where page = 'games' and status = 'published'
), pg0 as (
  select id, content, content -> 'components' as c from public.site_content_versions where page = 'games' and id = 58 and status = 'archived'
), card as (
  select e.key, e.value from pg, jsonb_each(pg.c) e where e.value ->> 'game' = 'meridian'
)
select 'library: published directly after 63' as check_name, coalesce((select lib.prev = lib0.id from lib, lib0), false) as ok, (select id::text from lib) as value
union all
select 'library: all eight earlier records are exactly as they were',
  coalesce((select (select count(*) from jsonb_object_keys(lib0.c)) = 9 and not exists (select 1 from jsonb_each(lib0.c) e where e.key <> 'library.games' and lib.c -> e.key is distinct from e.value) from lib, lib0), false), null
union all
select 'library: Meridian is the only addition, last in the order',
  coalesce((select (lib.c - 'library.games' - 'library.games.meridian') = (lib0.c - 'library.games') and lib.c #> '{library.games,order}' = (lib0.c #> '{library.games,order}') || '["meridian"]'::jsonb from lib, lib0), false), null
union all
select 'library: Meridian is as approved',
  coalesce((select (lib.c -> 'library.games.meridian') - 'art' = '{"name": "Meridian", "category": "Geography", "destination": "/games/meridian/", "availability": "available", "description": "Explore the world and put your geographical knowledge to the test. Locate 197 countries, build your streak and chart your progress across the globe."}'::jsonb and lib.c #> '{library.games.meridian,art,source}' is not null from lib), false), null
union all
select 'Games page: published directly after 58', coalesce((select pg.prev = pg0.id from pg, pg0), false), (select id::text from pg)
union all
select 'Games page: one card for Meridian', (select count(*) = 1 from card), (select key from card limit 1)
union all
select 'Games page: every earlier card and the heading are as they were',
  coalesce((select (pg.c - 'games.grid' - (select key from card limit 1)) = (pg0.c - 'games.grid') from pg, pg0), false), null
union all
select 'Games page: the same order, Meridian last',
  coalesce((select pg.c #> '{games.grid,order}' = (pg0.c #> '{games.grid,order}') || to_jsonb(array[replace((select key from card limit 1), 'games.grid.', '')]) from pg, pg0), false), null
union all
select 'Games page: the layout is as it was', coalesce((select pg.content -> 'regions' = pg0.content -> 'regions' from pg, pg0), false), null
union all
select 'homepage: still version 65', coalesce((select id = 65 from public.site_content_versions where page = 'home' and status = 'published'), false), null
union all
select 'for the record: Meridian''s picture (a guest must also see it load)', null, (select coalesce((c #> '{library.games.meridian,art}')::text, 'none') from lib)
union all
select 'unpublished drafts left', null, coalesce((select string_agg(page || ' ' || id, ', ' order by page) from public.site_content_versions where status = 'draft'), 'none');
