import test from 'node:test';
import assert from 'node:assert/strict';
import { savedPhrases, resolveSignText } from '../src/services/tajik-dictionary.js';

test('all saved Russian and Tajik sentences expand into their saved sign sequence', () => {
  const available = savedPhrases.flatMap((p) => p.words);
  for (const phrase of savedPhrases) {
    for (const text of [phrase.text, phrase.tajik]) {
      const result = resolveSignText(text.toUpperCase(), available);
      assert.deepEqual(
        result.tokens.map((t) => t.label),
        phrase.words,
        text,
      );
      assert.equal(result.matchedPhrases.length, 1);
    }
  }
});
test('multiple sentences preserve order, unknown words and missing phrase signs', () => {
  const result = resolveSignText('Я тебя люблю. Ман туро дӯст медорам! неизвестно', [
    'я',
    'ты',
    'любить',
  ]);
  assert.deepEqual(
    result.tokens.map((t) => t.label),
    ['я', 'ты', 'любить', 'я', 'ты', 'любить', null],
  );
  assert.deepEqual(
    resolveSignText('Я хочу воды.', ['я', 'вода']).tokens.map((t) => t.label),
    ['я', null, 'вода'],
  );
  assert.deepEqual(resolveSignText('Я тебя не люблю.', ['я', 'ты', 'любить']).matchedPhrases, []);
});
