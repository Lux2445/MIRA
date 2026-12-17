import { test, expect } from '@playwright/test';
test('Tajik text finds dictionary videos beyond the four avatar signs', async ({ page }) => {
  await page.goto('/text-to-sign');
  await page.getByLabel('Формат показа').selectOption('video');
  await page.getByLabel('Текст для перевода в жесты').fill('об хона дӯст доштан оила');
  const result = page.waitForResponse(
    (r) => r.url().endsWith('/api/translate/text-to-sign') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Показать жесты', exact: true }).click();
  const data = await (await result).json();
  expect(data.unsupported).toEqual([]);
  expect(data.tokens.map((t: any) => t.sign.label)).toEqual(['вода', 'дом', 'любить', 'семья']);
  await expect(page.locator('video')).toBeVisible();
  await expect(page.locator('video')).toHaveAttribute('src', data.tokens[0].sign.videoUrl);
});
