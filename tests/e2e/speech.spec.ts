import { test, expect } from '@playwright/test';

test('reads the final edited translation only on click and stops on request', async ({ page }) => {
  await page.addInitScript(() => {
    const state = { texts: [] as string[], active: null as any };
    (window as any).__speech = state;
    (window as any).SpeechSynthesisUtterance = class {
      constructor(public text: string) {}
    };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ lang: 'ru-RU', name: 'Russian' }],
        cancel: () => {
          state.active = null;
        },
        speak: (utterance: any) => {
          state.texts.push(utterance.text);
          state.active = utterance;
        },
      },
    });
  });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Озвучить перевод', exact: true });
  await expect(button).toBeDisabled();
  await page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ').fill('Я тебя люблю.');
  expect(await page.evaluate(() => (window as any).__speech.texts)).toEqual([]);
  await button.click();
  expect(await page.evaluate(() => (window as any).__speech.texts)).toEqual(['Я тебя люблю.']);
  await page.getByRole('button', { name: 'Остановить озвучку' }).click();
  expect(await page.evaluate(() => (window as any).__speech.active)).toBeNull();
  await button.click();
  await page.evaluate(() => (window as any).__speech.active.onend());
  await expect(button).toBeEnabled();
  await button.click();
  await page.getByTitle('Очистить текст').click();
  await expect(button).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__speech.active)).toBeNull();
});
