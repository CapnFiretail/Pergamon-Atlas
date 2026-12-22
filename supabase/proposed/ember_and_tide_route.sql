-- Apply only with approval, before saving the new Game Library record.
insert into public.site_content_routes (path, label)
values ('/games/ember-and-tide/', 'Ember & Tide')
on conflict (path) do nothing;
