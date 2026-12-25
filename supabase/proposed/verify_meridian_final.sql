-- READ-ONLY, on PRODUCTION. Changes nothing.
-- The first row expects a description. Meridian's live record has none, intentionally: that row
-- is false by design, and the record isn't to be "corrected" (docs/cms/RELEASE-MERIDIAN.md › Results).
with v as (
  select page, id, status, published_at, content, content -> 'components' as c from public.site_content_versions
), lib as (select * from v where page = 'library' and status = 'published'),
  home as (select * from v where page = 'home' and status = 'published'),
  home0 as (select * from v where page = 'home' and id = 65)
select 'Meridian: name, category, description, page and availability as approved' as check_name,
  coalesce((select (c -> 'library.games.meridian') - 'art' - 'wide' = '{"name": "Meridian", "category": "Geography", "destination": "/games/meridian/", "availability": "available", "description": "Explore the world and put your geographical knowledge to the test. Locate 197 countries, build your streak and chart your progress across the globe."}'::jsonb from lib), false) as ok,
  (select ((c -> 'library.games.meridian') - 'art' - 'wide')::text from lib) as value
union all
select 'homepage: only the featured game and one carousel card differ from version 65',
  coalesce((select home.content -> 'regions' = home0.content -> 'regions'
    and (home.c - 'home.featured' - 'home.carousel' - 'home.carousel.chess-forge') = (home0.c - 'home.featured' - 'home.carousel' - 'home.carousel.chess-forge')
    and home.c #>> '{home.featured,game}' = 'meridian' and home.c #>> '{home.carousel.chess-forge,game}' = 'meridian' from home, home0), false),
  (select id::text from home)
union all
select 'for the record: everything published since the preflight', null,
  (select string_agg(page || ' ' || id, ', ' order by published_at, id) from v where published_at is not null and id > 65);
