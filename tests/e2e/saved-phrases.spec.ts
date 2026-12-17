import { test, expect } from '@playwright/test';
test('saved sentences resolve and play the full sequence including repeated signs', async ({ page }) => {
  await page.goto('/text-to-sign');
  await page.getByLabel('Сохранённые предложения').selectOption('Ман туро дӯст медорам.');
  await expect(page.getByLabel('Формат показа')).toHaveValue('video');
  await page.getByLabel('Текст для перевода в жесты').fill('Ман туро дӯст медорам. Я тебя люблю.');
  const response = page.waitForResponse(r => r.url().endsWith('/api/translate/text-to-sign') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Показать жесты', exact: true }).click();
  const data = await (await response).json();
  expect(data.unsupported).toEqual([]);
  expect(data.matchedPhrases).toHaveLength(2);
  expect(data.tokens.map((t: any) => t.sign.label)).toEqual(['я', 'ты', 'любить', 'я', 'ты', 'любить']);
  const video = page.locator('video');
  for (let i = 0; i < 6; i++) {
    await expect(video).toHaveAttribute('src', data.tokens[i].sign.videoUrl);
    await video.evaluate((v: HTMLVideoElement) => v.pause());
    if (i < 5) await video.dispatchEvent('ended');
  }
  await page.getByRole('button', { name: 'Сначала', exact: true }).click();
  await expect(video).toHaveAttribute('src', data.tokens[0].sign.videoUrl);
});
