// supabase/proposed/0017_geography_category.sql on the real migrations: what the server
// refuses before it and takes after it, that nothing else about the functions changes, and
// that it can be run twice.   node --test tests/cms/geography-category.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEnv } from './supabase-env.mjs';

const SQL = readFileSync(new URL('../../supabase/proposed/0017_geography_category.sql', import.meta.url), 'utf8');
const FUNCTIONS = ['cms_validate_home_v1', 'cms_check_tile', 'cms_validate_library'];
const library = (category, destination) => ({ schema: 1, components: { 'library.games': { order: ['meridian'] }, 'library.games.meridian': { name: 'Meridian', category, destination, availability: 'available' } } });

test('Geography and Meridian’s page: refused before, taken after, all else as it was', async () => {
  const { db } = await createEnv({ extra: ['0013_site_sidebar', '0014_page_layout', '0015_studio_documents', '0016_game_library'] });
  const check = async doc => { try { await db.query('select public.validate_content($1, $2::jsonb)', ['library', JSON.stringify(doc)]); return 'ok'; } catch (e) { return e.message; } };
  const all = async () => new Map((await db.query("select p.oid::regprocedure::text as name, pg_get_functiondef(p.oid) as def, p.proacl::text as acl, p.proowner::text as owner from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'")).rows.map(r => [r.name, r]));
  const tables = async () => (await db.query('select (select count(*) from public.site_content_versions)::int as v, (select count(*) from public.site_content_routes)::int as r')).rows[0];
  const before = await all(), had = await tables();
  assert.match(await check(library('Geography', '/games/snake/')), /category: must be Strategy, Arcade, Classic or Card/);
  assert.notEqual(await check(library('Arcade', '/games/meridian/')), 'ok');

  await db.exec(SQL);
  assert.equal(await check(library('Geography', '/games/meridian/')), 'ok');
  assert.equal(await check(library('Card', '/games/snake/')), 'ok');
  assert.match(await check(library('Maps', '/games/snake/')), /must be Strategy, Arcade, Classic, Card or Geography/);
  const after = await all(), changed = [...after].filter(([k, v]) => v.def !== before.get(k)?.def).map(([k]) => k.replace(/^public\./, '').split('(')[0]).sort();
  assert.deepEqual(changed, [...FUNCTIONS].sort());
  assert.equal(after.size, before.size);
  after.forEach((v, k) => assert.deepEqual([v.acl, v.owner], [before.get(k).acl, before.get(k).owner], k));
  assert.deepEqual(await tables(), { v: had.v, r: had.r + 1 });
  assert.ok(![...after.values()].some(v => /'Classic', 'Card'\)/.test(v.def)), 'no function still has the old list');

  await db.exec(SQL);
  assert.deepEqual([...(await all())].map(([k, v]) => [k, v.def]), [...after].map(([k, v]) => [k, v.def]), 'a second run changes nothing');
});
