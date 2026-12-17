import {
  appendSign,
  editSentence,
  emptySentence,
  finishSentence,
} from '../src/module/translation/live-sentence';
import { composeSentence } from '../src/module/translation/sentence';
test('confirmed words form a sentence; manual edits survive the next gesture', () => {
  let state = emptySentence();
  for (const word of ['я', 'ты', 'любить']) state = appendSign(state, word);
  expect(state.text).toBe('Я тебя люблю.');
  state = editSentence('Я люблю тебя.');
  state = appendSign(state, 'привет');
  expect(state.text).toContain('Я люблю тебя.');
  expect(state.words).toEqual(['привет']);
});
test('sentence boundary prevents later signs from rewriting an earlier sentence', () => {
  let state = appendSign(appendSign(emptySentence(), 'привет'), 'мир');
  state = appendSign(finishSentence(state), 'спасибо');
  expect(state.text).toMatch(/^Привет, мир!/);
  expect(state.words).toEqual(['спасибо']);
});
test('formatting does not remove negation', () => {
  expect(composeSentence('я ты не любить')).toBe('Я тебя не люблю.');
  expect(composeSentence('я не ты любить')).toBe('Я не тебя люблю.');
});
