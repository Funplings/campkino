import assert from 'node:assert/strict';
import test from 'node:test';
import { filterFilms, NO_FILTERS } from '../src/patterns/films/filtering.ts';

const films = [
  { title: 'Dune', year: 1984 },
  { title: 'Dune', year: 2021 },
  { title: 'Blade Runner 2049', year: 2017 },
  { title: '1917', year: 2019 },
];

test('Local title and year searches distinguish remakes and respect other filters', () => {
  assert.deepEqual(filterFilms(films, 'DUNE  1984', NO_FILTERS), [films[0]]);
  assert.deepEqual(filterFilms(films, ' dune (2021) ', NO_FILTERS), [films[1]]);
  assert.deepEqual(filterFilms(films, 'Dune 2021', { ...NO_FILTERS, decade: 1980 }), []);
});

test('A year can be part or all of a film title', () => {
  assert.deepEqual(filterFilms(films, 'Blade Runner 2049', NO_FILTERS), [films[2]]);
  assert.deepEqual(filterFilms(films, '1917', NO_FILTERS), [films[3]]);
});
