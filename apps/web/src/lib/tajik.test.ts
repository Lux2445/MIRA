import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { translateLabel, normalizeLabel, tajikGlosses } from './tajik';
import { appendSign, emptySentence, editSentence } from './live-sentence';

describe('Tajik output without changing RSL recognition', () => {
  it('covers every label of the current 510-class model', () => {
    const model = JSON.parse(
      readFileSync(
        new URL('../../../../models/slovo-510-pronoun-refit/config.json', import.meta.url),
        'utf8',
      ),
    );
    expect(model.classes).toHaveLength(510);
    expect(model.classes.filter((label: string) => !tajikGlosses[normalizeLabel(label)])).toEqual(
      [],
    );
  });
  it('normalizes greetings and ё but keeps Russian output unchanged', () => {
    expect(translateLabel('Привет!', 'tg')).toBe('салом');
    expect(translateLabel('чёрный', 'tg')).toBe('сиёҳ');
    expect(translateLabel('Привет!', 'ru')).toBe('Привет!');
    expect(translateLabel('неизвестный жест', 'tg')).toContain('нет перевода');
  });
  it('keeps raw labels and does not apply Russian grammar to Tajik glosses', () => {
    let state = appendSign(emptySentence(), 'я', 'tg');
    state = appendSign(state, 'любить', 'tg');
    expect(state.text).toBe('ман дӯст доштан');
    expect(state.words).toEqual(['я', 'любить']);
    expect(appendSign(editSentence('Ман туро дӯст медорам.'), 'вода', 'tg').text).toBe(
      'Ман туро дӯст медорам. об',
    );
  });
});
