import { test, expect } from '@playwright/test';
test('how appears first and its external video decodes in a saved question', async ({ page }) => {
  await page.goto('/text-to-sign');
  await page.getByLabel('Сохранённые предложения').selectOption('Как тебя зовут?');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/translate/text-to-sign') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Показать жесты', exact: true }).click();
  const data = await (await response).json();
  expect(data.unsupported).toEqual([]);
  expect(data.tokens.map((t: any) => t.sign.label)).toEqual(['как', 'твой', 'имя']);
  const video = page.locator('video');
  await expect(video).toHaveAttribute('src', data.tokens[0].sign.videoUrl);
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await video.dispatchEvent('ended');
  await expect(video).toHaveAttribute('src', data.tokens[1].sign.videoUrl);
});
