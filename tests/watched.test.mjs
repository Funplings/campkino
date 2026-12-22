import assert from 'node:assert/strict';
import test from 'node:test';
import { watchedFilms } from '../src/watched.ts';

const films = [
  { id: 'a', title: 'Z', year: 1969, runtime: 127 },
  { id: 'b', title: 'Heat', year: 1995, runtime: 170 },
  { id: 'c', title: 'Alien', year: 1979 },
  { id: 'd', title: 'Unseen', year: 2020 },
];
const logs = [
  { filmId: 'a', date: '2024-02-01', createdAt: '2026-03-01', tags: ['35mm'] },
  { filmId: 'b', date: '2025-01-01', createdAt: '2025-02-01', tags: ['35mm'] },
  { filmId: 'c', date: '2025-09-01', createdAt: '2025-09-01', tags: ['horror'] },
  { filmId: 'a', date: '2025-04-01', createdAt: '2025-04-01', tags: ['rewatch'] },
];
const ids = (order, tags = []) => watchedFilms(films, logs, tags, order).map(f => f.id).join('');

test('Rewatches use the last viewing date and latest log creation independently', () => {
  assert.equal(ids('watched'), 'cab');
  assert.equal(ids('watchedAsc'), 'bac');
  assert.equal(ids('logged'), 'acb');
  assert.equal(ids('loggedAsc'), 'bca');
});
test('All selected tags must match the film, including tags from separate viewings', () => {
  assert.equal(ids('title', ['35mm', 'rewatch']), 'a');
  assert.equal(ids('title', ['35mm', 'horror']), '');
});
test('Films sort both ways and unknown runtimes stay last', () => {
  assert.equal(ids('title'), 'cba');
  assert.equal(ids('titleDesc'), 'abc');
  assert.equal(ids('year'), 'bca');
  assert.equal(ids('yearAsc'), 'acb');
  assert.equal(ids('short'), 'abc');
  assert.equal(ids('long'), 'bac');
});

test('Unknown dates come last in either direction without hiding dated rewatches', () => {
  const entries = [...logs, ...['a','d'].map(filmId => ({ filmId, date: null, createdAt: '2026-04-01', tags: [] }))];
  for (const order of ['watched', 'watchedAsc']) {
    assert.equal(watchedFilms(films, entries, [], order).map(f => f.id).join(''), ids(order) + 'd');
  }
});
