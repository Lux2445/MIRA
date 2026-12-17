import { describe, it, expect } from 'vitest';
import { composeSentence, removeLastWord } from './sentence';
describe('sentence draft preserves meaning', () => {
  it('formats conversational phrases without substituting missing questions', () => {
    expect(composeSentence('Привет! мир')).toBe('Привет, мир!');
    expect(composeSentence('как твой дела')).toBe('Как твои дела?');
    expect(composeSentence('как твой имя')).toBe('Как тебя зовут?');
    expect(composeSentence('как твой настроение')).toBe('Как твоё настроение?');
    expect(composeSentence('что ты делать')).toBe('Что ты делаешь?');
    expect(composeSentence('где ты работать')).toBe('Где ты работаешь?');
    expect(composeSentence('ты работать')).toBe('Ты работаешь.');
    expect(composeSentence('что делать')).toBe('Что делать?');
  });
  it('inflects supported subjects and objects', () => {
    expect(composeSentence('я хотеть вода')).toBe('Я хочу воды.');
    expect(composeSentence('мы читать книга')).toBe('Мы читаем книгу.');
  });
  it('preserves negation and unfamiliar words', () => {
    expect(composeSentence('я не любить хлеб')).toBe('Я не люблю хлеб.');
    expect(composeSentence('вода неизвестное слово')).toBe('Вода неизвестное слово.');
  });
  it('does not invent a tense or lose punctuation', () => {
    expect(composeSentence('завтра я работать')).toBe('Завтра я работать.');
    expect(composeSentence('ты понимать?')).toBe('Ты понимаешь?');
    expect(composeSentence('привет! я любить ты')).toBe('Привет! Я люблю тебя.');
  });
  it('keeps empty input empty and removes one word', () => {
    expect(composeSentence('  ')).toBe('');
    expect(removeLastWord('Я хочу воды.')).toBe('Я хочу');
  });
});
