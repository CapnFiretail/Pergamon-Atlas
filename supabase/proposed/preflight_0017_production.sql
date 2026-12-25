-- READ-ONLY, on PRODUCTION, before 0017_geography_category.sql. Changes nothing.
-- Every row with ok must be true. Keep the result: verify_0017_production.sql shows the
-- 'same before and after' rows again. Not for staging, whose state differs.
select 'the three functions are as 0014 and 0016 left them' as check_name,
  (select count(*) = 3 from (values
    ('public.cms_validate_home_v1(jsonb)', 'bac6ed72eade2e729d181c8a45b54621'),
    ('public.cms_check_tile(jsonb,text,uuid[])', 'e90a66d30baace7acca47551053a2983'),
    ('public.cms_validate_library(jsonb)', '7a42956750c5a368c9fb652ce95eec26')
  ) v (f, want) join pg_proc p on p.oid = to_regprocedure(v.f)
  where md5(btrim(regexp_replace(translate(p.prosrc, chr(13) || chr(10) || chr(9), '   '), ' {2,}', ' ', 'g'))) = v.want) as ok,
  null::text as value
union all
select 'the live versions are production''s known ones: games 58, home 65, library 63', coalesce((select string_agg(page || ' ' || id, ', ' order by page) = 'games 58, home 65, library 63' from public.site_content_versions where status = 'published'), false), null
union all
select 'Meridian''s page isn''t registered yet', not exists (select 1 from public.site_content_routes where path = '/games/meridian/'), null
union all
select 'no stored library, live, draft or old, has Meridian or its page', not exists (select 1 from public.site_content_versions v, jsonb_each(v.content -> 'components') c where v.page = 'library' and (c.key = 'library.games.meridian' or c.value ->> 'destination' = '/games/meridian/')), null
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
