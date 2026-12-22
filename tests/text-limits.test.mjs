import assert from 'node:assert/strict';
import test from 'node:test';
import { lengthError } from '../src/textLimits.ts';

test('Discussion limits count Unicode characters and ignore trimmed whitespace', () => {
  const title = '🎬'.repeat(200);
  assert.equal(lengthError('  ' + title + '  ', 'title'), undefined);
  assert.match(lengthError(title + '!', 'title'), /Remove 1 character /);
  for (const field of ['body', 'reply', 'note']) {
    assert.equal(lengthError('a'.repeat(20_000), field), undefined);
    assert.match(lengthError('a'.repeat(20_002), field), /Remove 2 characters /);
  }
});
