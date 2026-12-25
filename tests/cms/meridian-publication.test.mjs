// supabase/proposed/verify_meridian_publication.sql: true for the intended publication and
// false for each way it can go wrong.   node --test tests/cms/meridian-publication.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEnv } from './supabase-env.mjs';

const SQL = readFileSync(new URL('../../supabase/proposed/verify_meridian_publication.sql', import.meta.url), 'utf8');
const IDS = ['tic-tac-toe', 'connect-four', 'chess-forge', 'battleship', 'blackjack', 'snake', 'breakout', 'pong'], clone = structuredClone;
const LIB = { schema: 1, components: { 'library.games': { order: IDS } } }, PAGE = { schema: 2, regions: [{ id: 'main', widgets: [] }], components: { 'games.heading': { title: 'Games' }, 'games.grid': { order: IDS } } };
IDS.forEach(id => { LIB.components['library.games.' + id] = { name: id, category: 'Arcade', destination: `/games/${id}/`, availability: 'available' }; PAGE.components['games.grid.' + id] = { game: id }; });
const lib = clone(LIB), page = clone(PAGE);
lib.components['library.games.meridian'] = { name: 'Meridian', category: 'Geography', destination: '/games/meridian/', availability: 'available', description: 'Explore the world and put your geographical knowledge to the test. Locate 197 countries, build your streak and chart your progress across the globe.', art: { source: { media: '00000000-0000-4000-8000-000000000001' }, alt: '' } };
lib.components['library.games'].order = [...IDS, 'meridian'];
page.components['games.grid.meridian'] = { game: 'meridian' }; page.components['games.grid'].order = [...IDS, 'meridian'];

test('the publication check: true when right, false when not', async () => {
  const { db } = await createEnv({ extra: ['0013_site_sidebar', '0014_page_layout', '0015_studio_documents', '0016_game_library', '0017_geography_category'] });
  await db.exec('set session_replication_role = replica');       // rows as they would be stored, unchecked
  const failing = async (l, g, o = {}) => {
    await db.exec('truncate public.site_content_versions cascade');
    const put = (id, name, status, content, prev = null) => db.query('insert into public.site_content_versions (id, page, schema_version, status, content, previous_version_id, created_by, published_by, published_at) overriding system value values ($1, $2, 1, $3, $4, $5, gen_random_uuid(), $6, $7)', [id, name, status, JSON.stringify(content), prev, status === 'draft' ? null : '00000000-0000-4000-8000-000000000002', status === 'draft' ? null : '2026-12-24']);
    await put(o.home || 65, 'home', 'published', {}); await put(63, 'library', 'archived', LIB);
    await put(71, 'library', 'published', l, o.libPrev || 63);
    if (g) { await put(58, 'games', 'archived', PAGE); await put(73, 'games', 'published', g, o.pagePrev || 58); } else await put(58, 'games', 'published', PAGE);
    if (o.draft) await put(80, 'library', 'draft', l);
    const { rows } = await db.query(SQL);
    assert.equal(rows.length, 12);
    return { bad: rows.filter(r => r.ok === false).map(r => r.check_name), drafts: rows.at(-1).value };
  };
  const change = (doc, f) => { const d = clone(doc); f(d.components, d); return d; }, names = async (...a) => (await failing(...a)).bad.join('; ');
  assert.deepEqual(await failing(lib, page), { bad: [], drafts: 'none' });
  assert.equal((await failing(lib, page, { draft: true })).drafts, 'library 80');
  assert.equal((await failing(lib, null)).bad.filter(n => n.startsWith('Games page')).length, 5);
  assert.equal((await failing(lib, null)).bad.length, 5);
  assert.match(await names(change(lib, c => { c['library.games.snake'].name = 'Serpent'; }), page), /all eight earlier records/);
  assert.match(await names(change(lib, c => { delete c['library.games.pong']; }), page), /all eight earlier records/);
  assert.match(await names(lib, page, { libPrev: 70 }), /^library: published directly after 63$/);
  assert.match(await names(lib, page, { pagePrev: 70 }), /^Games page: published directly after 58$/);
  assert.match(await names(change(lib, c => { c['library.games.other'] = c['library.games.meridian']; }), page), /only addition/);
  assert.match(await names(change(lib, c => { c['library.games'].order = ['meridian', ...IDS]; }), page), /only addition, last/);
  assert.match(await names(change(lib, c => { c['library.games.meridian'].category = 'Classic'; }), page), /as approved/);
  assert.match(await names(change(lib, c => { delete c['library.games.meridian'].art; }), page), /as approved/);
  assert.match(await names(lib, change(page, c => { c['games.grid.snake'] = { game: 'pong' }; })), /every earlier card/);
  assert.match(await names(lib, change(page, c => { c['games.grid.meridian-2'] = { game: 'meridian' }; })), /one card for Meridian/);
  assert.match(await names(lib, change(page, c => { c['games.grid'].order = ['meridian', ...IDS]; })), /the same order/);
  assert.match(await names(lib, change(page, (c, d) => { d.regions = []; })), /layout/);
  assert.match(await names(lib, page, { home: 66 }), /^homepage: still version 65$/);
});
