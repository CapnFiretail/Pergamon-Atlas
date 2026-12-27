-- Apply only with approval, before saving the new Game Library record
-- (docs/cms/RELEASE-RICOCHET.md). Adds one row; run twice, it changes nothing more.
insert into public.site_content_routes (path, label)
values ('/games/ricochet/', 'Ricochet')
on conflict (path) do nothing;
