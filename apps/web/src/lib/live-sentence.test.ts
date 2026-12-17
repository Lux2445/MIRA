import { describe, it, expect } from 'vitest';
import { appendSign, editSentence, emptySentence, finishSentence } from './live-sentence';
describe('live sentence from confirmed signs', () => {
  it('forms I love you in the requested sign order without dropping negation', () => {
    let state = emptySentence();
    for (const word of ['я', 'ты', 'любить']) state = appendSign(state, word);
    expect(state.text).toBe('Я тебя люблю.');
    state = emptySentence();
    for (const word of ['я', 'ты', 'не', 'любить']) state = appendSign(state, word);
    expect(state.text).toBe('Я тебя не люблю.');
  });
  it('reformats accumulated source words instead of appending punctuated fragments', () => {
    let state = emptySentence();
    for (const word of ['я', 'хотеть', 'вода']) state = appendSign(state, word);
    expect(state.text).toBe('Я хочу воды.');
    expect(state.words).toEqual(['я', 'хотеть', 'вода']);
    expect(appendSign(appendSign(emptySentence(), 'Привет!'), 'мир').text).toBe('Привет, мир!');
  });
  it('preserves edits and explicit sentence boundaries', () => {
    const first = appendSign(appendSign(emptySentence(), 'Привет!'), 'мир');
    let state = finishSentence(first);
    for (const word of ['я', 'любить', 'ты']) state = appendSign(state, word);
    expect(state.text).toBe('Привет, мир! Я люблю тебя.');
    expect(appendSign(editSentence('Мой исправленный текст.'), 'Привет!').text).toBe(
      'Мой исправленный текст. Привет!',
    );
  });
  it('does not infer a question from an incomplete or negated phrase', () => {
    let state = emptySentence();
    for (const word of ['я', 'не', 'любить', 'ты']) state = appendSign(state, word);
    expect(state.text).toBe('Я не люблю тебя.');
    expect(appendSign(emptySentence(), 'имя').text).toBe('Имя.');
  });
});
