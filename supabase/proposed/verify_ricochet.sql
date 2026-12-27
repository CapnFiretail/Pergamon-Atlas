-- READ-ONLY, on staging or production, after ricochet_route.sql. Changes nothing: the live
-- library with Ricochet added is only validated, never stored. Every row with ok must be
-- true; the 'same before and after' rows must read as in preflight_ricochet.sql.
select 'Ricochet''s page is registered' as check_name, exists (select 1 from public.site_content_routes where path = '/games/ricochet/' and label = 'Ricochet') as ok, null::text as value
union all
select 'the live library with Ricochet added is accepted (raises if not)', (select count(public.validate_content('library', jsonb_set(jsonb_set(content, '{components,library.games.ricochet}', '{"name": "Ricochet", "category": "Arcade", "destination": "/games/ricochet/", "availability": "available"}'::jsonb), '{components,library.games,order}', (content #> '{components,library.games,order}') || '["ricochet"]'::jsonb))) = count(*) from public.site_content_versions where page = 'library' and status = 'published'), (select count(*) || ' live library' from public.site_content_versions where page = 'library' and status = 'published')
union all
select 'live versions and drafts pass validation (raises if not)', (select count(public.validate_content(page, content)) = count(*) from public.site_content_versions where status in ('published', 'draft')), null
union all
select 'same before and after: live versions', null, coalesce((select string_agg(page || ' ' || id, ', ' order by page) from public.site_content_versions where status = 'published'), 'none')
union all
select 'same before and after: unpublished drafts', null, coalesce((select string_agg(page || ' ' || id, ', ' order by page) from public.site_content_versions where status = 'draft'), 'none')
union all
select 'same before and after: stored versions', null, (select count(*) || ', ' || coalesce(md5(string_agg(id || page || status || content::text, '|' order by id)), 'none') from public.site_content_versions)
union all
select 'same before and after: visibility overrides', null, coalesce((select count(*) || ', ' || md5(string_agg(path || visibility || updated_at::text, '|' order by path)) from public.atlas_visibility_overrides), 'none')
union all
select 'same before and after: every other route', null, (select count(*) || ', ' || md5(string_agg(path || label, '|' order by path)) from public.site_content_routes where path <> '/games/ricochet/')
union all
select 'same before and after: every function, its owner and rights', null, (select count(*) || ', ' || md5(string_agg(concat_ws(' ', p.oid::regprocedure::text, p.prosrc, p.proowner, p.proacl, p.proconfig, p.prosecdef), '|' order by p.oid)) from pg_proc p where p.pronamespace = 'public'::regnamespace);
