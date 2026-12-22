import assert from 'node:assert/strict';
import test from 'node:test';
import { newReplies, readVisits, rememberVisit } from '../src/discussionVisits.ts';

const items = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: key => items.get(key),
  setItem: (key, value) => items.set(key, value),
}, configurable: true });

test('Only new replies from other people in a previously opened discussion count', () => {
  const thread = { posts: [
    { at: 1, authorId: 'other' }, { at: 2, authorId: 'other' },
    { at: 5, authorId: 'other' }, { at: 3, authorId: 'other' }, { at: 4, authorId: 'me' },
  ] };
  assert.deepEqual(newReplies(thread, 'me'), []);
  assert.deepEqual(newReplies(thread, 'me', 2).map(p => p.at), [3, 5]);
  assert.deepEqual(newReplies(thread, 'me', 5), []);
});

test('Visit markers are bounded, scoped to the member and never move backwards', () => {
  for (let i = 0; i < 105; i++) rememberVisit('me', String(i), i);
  rememberVisit('me', '100', 78);
  const visits = readVisits('me');
  assert.equal(visits.size, 100);
  assert.equal(visits.get('100'), 100);
  assert.equal(visits.has('0'), false);
  assert.equal(readVisits('another').size, 0);
});

test('Corrupt or blocked storage cannot prevent opening discussions', () => {
  for (const key of items.keys()) items.set(key, 'unreadable');
  assert.equal(readVisits('me').size, 0);
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked'); } });
  assert.doesNotThrow(() => rememberVisit('me', 'test', 10));
  assert.equal(readVisits('me').size, 0);
});
