// supabase/proposed/preflight_ricochet.sql, ricochet_route.sql, verify_ricochet.sql on the
// real migrations: the record is refused before and taken after, the checks tell the two
// apart, nothing else changes, twice is once.   node --test tests/cms/ricochet-route.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEnv } from './supabase-env.mjs';

const sql = f => readFileSync(new URL('../../supabase/proposed/' + f + '.sql', import.meta.url), 'utf8');
const LIB = (id, name) => ({ schema: 1, components: { 'library.games': { order: [id] }, ['library.games.' + id]: { name, category: 'Arcade', destination: `/games/${id}/`, availability: 'available' } } });

test('Ricochet’s route', async () => {
  const { db } = await createEnv({ extra: ['0013_site_sidebar', '0014_page_layout', '0015_studio_documents', '0016_game_library', '0017_geography_category'] });
  await db.exec('set session_replication_role = replica');
  await db.query("insert into public.site_content_versions (page, schema_version, status, content) values ('library', 1, 'published', $1)", [LIB('snake', 'Snake')]).catch(async () => {
    await db.query("insert into public.site_content_versions (page, schema_version, status, content, created_by, published_by, published_at) values ('library', 1, 'published', $1, gen_random_uuid(), gen_random_uuid(), now())", [LIB('snake', 'Snake')]);
  });
  const rows = async f => (await db.query(sql(f))).rows, bad = r => r.filter(q => q.ok === false).map(q => q.check_name), same = r => r.filter(q => q.ok === null).map(q => q.check_name + q.value);
  const takes = () => db.query("select public.validate_content('library', $1)", [LIB('ricochet', 'Ricochet')]).then(() => true, () => false);
  const before = await rows('preflight_ricochet');
  assert.deepEqual([before.length, bad(before).length, before.filter(r => r.ok).length, same(before).length], [9, 0, 3, 6]);
  assert.equal(await takes(), false);
  await assert.rejects(rows('verify_ricochet'), 'the check raises while the route is missing');
  for (let i = 0; i < 2; i++) await db.exec(sql('ricochet_route'));
  const after = await rows('verify_ricochet');
  assert.deepEqual([after.length, bad(after).length, after.filter(r => r.ok).length], [9, 0, 3]);
  assert.deepEqual(same(after), same(before));
  assert.equal(after[1].value, '1 live library', 'a library was there to check');
  assert.equal(await takes(), true);
  assert.deepEqual(bad(await rows('preflight_ricochet')), ['Ricochet\'s page isn\'t registered yet']);
});
