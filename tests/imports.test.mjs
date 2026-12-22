import assert from 'node:assert/strict';
import test from 'node:test';
import { futureViewings, letterboxdFile, matchEntries } from '../src/csv.ts';
import { tmdbWith } from '../supabase/functions/films/tmdb.ts';

const uri = 'https://boxd.it/abc';
const header = 'Date,Name,Year,Letterboxd URI';
const line = `2024-04-10,"Film, A",2001,${uri}`;

test('Original log dates never become watch dates', () => {
  const watched = letterboxdFile('watched.csv', header + '\n' + line);
  assert.equal(watched.kind, 'watched');
  assert.deepEqual(watched.entries[0], { title: 'Film, A', year: 2001, date: null, logged_on: '2024-04-10', letterboxd_uri: uri, tags: [], note: '' });
  const diary = letterboxdFile('diary.csv', header + ',Watched Date\n' + line + ',\n' + line + ',2024-02-30');
  assert.equal(diary.entries[0].date, null);
  assert.deepEqual(diary.skipped, ['Film, A']);
  const reviews = letterboxdFile('reviews.csv', header + ',Review,Tags,Watched Date\n' + line + ',"Two\nlines","Cinema, Cinema",2022-01-01');
  assert.equal(reviews.entries[0].date, '2022-01-01');
  assert.equal(reviews.entries[0].note, 'Two\nlines');
  assert.deepEqual(reviews.entries[0].tags, ['cinema']);
  assert.equal(letterboxdFile('watchlist.csv', header + '\n' + line), null);
});

test('Multiple exact TMDB matches remain ambiguous even across pages', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const page = Number(new URL(url).searchParams.get('page'));
    return Response.json({ total_pages: 2, results: [
      { id: page, title: 'Chaos', release_date: '2005-01-01' },
      { id: 3, title: 'Chaos', release_date: '2004-01-01' },
      { id: 4, title: 'Chaos Theory', release_date: '2005-02-01' },
    ] });
  });
  const tmdb = tmdbWith('test');
  assert.deepEqual((await tmdb.candidates('Chaos', 2005)).map(f => f.tmdb_id), [1, 2]);
  assert.equal(await tmdb.match('Chaos', 2005), undefined);
});

test('Matching deduplicates searches, preserves repeat viewings and skips unknown films', async () => {
  const a = { title: 'Chaos', year: 2005, letterboxd_uri: uri, note: 'private' };
  const b = { ...a, letterboxd_uri: 'https://boxd.it/b' };
  const candidate = { tmdb_id: 11, title: 'Chaos', year: 2005 };
  const { ready, pending, unmatched } = await matchEntries([a,b,b,{ ...a, title: 'Unknown', letterboxd_uri: null }],
    new Map([[uri, candidate]]), async queries => {
      assert.deepEqual(queries, [{ title: 'Chaos', year: 2005 }, { title: 'Unknown', year: 2005 }]);
      return [[candidate, { ...candidate, tmdb_id: 22 }], []];
    }, () => {});
  assert.deepEqual(ready.map(r => r.tmdb_id), [11]);
  assert.equal(pending.length, 2);
  assert.equal(unmatched[0].title, 'Unknown');
});

test('Future warnings use local viewing days, ignoring log dates and undated entries', () => {
  const csv = header + ',Watched Date\n' + line + ',2024-04-08\n' + line + ',2024-04-09\n' + line + ',';
  const { entries } = letterboxdFile('diary.csv', csv);
  assert.deepEqual(futureViewings(entries, '2024-04-08'), [entries[1]]);
  assert.equal(futureViewings(entries, '2024-04-09').length, 0);
  assert.deepEqual(futureViewings(letterboxdFile('watched.csv', csv).entries, '2024-04-01'), []);
});
