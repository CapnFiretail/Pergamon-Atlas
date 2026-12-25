-- READ-ONLY, on PRODUCTION, after 0017_geography_category.sql. Changes nothing: the live
-- library with Meridian added is only validated, never stored. Every row with ok must be
-- true; the 'same before and after' rows must read as in preflight_0017_production.sql.
select 'the three functions have Geography, and nothing else new' as check_name,
  (select count(*) = 3 from (values
    ('public.cms_validate_home_v1(jsonb)', 'a3f7846d2b798f4001f8ea1dd8901066'),
    ('public.cms_check_tile(jsonb,text,uuid[])', '480373eb7b175db5a21849f5832ebb66'),
    ('public.cms_validate_library(jsonb)', '5ed08e8713f1216c9fc86353016a370f')
  ) v (f, want) join pg_proc p on p.oid = to_regprocedure(v.f)
  where md5(btrim(regexp_replace(translate(p.prosrc, chr(13) || chr(10) || chr(9), '   '), ' {2,}', ' ', 'g'))) = v.want) as ok,
  null::text as value
union all
select 'Meridian''s page is registered', exists (select 1 from public.site_content_routes where path = '/games/meridian/' and label = 'Meridian'), null
union all
select 'the live library with Meridian added is accepted (raises if not)', (select count(public.validate_content('library', jsonb_set(jsonb_set(content, '{components,library.games.meridian}', '{"name": "Meridian", "category": "Geography", "destination": "/games/meridian/", "availability": "available"}'::jsonb), '{components,library.games,order}', (content #> '{components,library.games,order}') || '["meridian"]'::jsonb))) = 1 from public.site_content_versions where page = 'library' and status = 'published'), null
union all
select 'live versions and drafts pass validation (raises if not)', (select count(public.validate_content(page, content)) = count(*) from public.site_content_versions where status in ('published', 'draft')), null
union all
select 'same before and after: live versions', null, (select string_agg(page || ' ' || id, ', ' order by page) from public.site_content_versions where status = 'published')
union all
select 'same before and after: unpublished drafts', null, coalesce((select string_agg(page || ' ' || id, ', ' order by page) from public.site_content_versions where status = 'draft'), 'none')
union all
select 'same before and after: stored versions', null, (select count(*) || ', ' || md5(string_agg(id || page || status || content::text, '|' order by id)) from public.site_content_versions)
union all
select 'same before and after: visibility overrides', null, coalesce((select count(*) || ', ' || md5(string_agg(path || visibility || updated_at::text, '|' order by path)) from public.atlas_visibility_overrides), 'none')
union all
select 'same before and after: every other route', null, (select count(*) || ', ' || md5(string_agg(path || label, '|' order by path)) from public.site_content_routes where path <> '/games/meridian/')
union all
select 'same before and after: every other function', null, (select count(*) || ', ' || md5(string_agg(p.oid::regprocedure::text || p.prosrc, '|' order by p.oid)) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.oid <> all (array['public.cms_validate_home_v1(jsonb)', 'public.cms_check_tile(jsonb,text,uuid[])', 'public.cms_validate_library(jsonb)']::regprocedure[]::oid[]))
union all
select 'same before and after: owners, rights and settings of every function', null, (select md5(string_agg(concat_ws(' ', p.oid, p.proowner, p.proacl, p.proconfig, p.prosecdef), '|' order by p.oid)) from pg_proc p where p.pronamespace = 'public'::regnamespace);
