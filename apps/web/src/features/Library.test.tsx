import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TextToSign } from './Library';
describe('text to sign input', () => {
  it('has an accessible input and refuses empty submissions', () => {
    const html = renderToStaticMarkup(<TextToSign />);
    expect(html).toContain('aria-label="Текст для перевода в жесты"');
    expect(html).toMatch(/<button[^>]+disabled/);
    expect(html).toContain('Пословное представление не заменяет перевод на грамматику РЖЯ');
  });
});
