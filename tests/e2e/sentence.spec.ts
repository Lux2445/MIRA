import { test, expect } from '@playwright/test';
test('sentence draft is reviewed, editable, reversible and saved as the final text', async ({
  page,
}) => {
  await page.goto('/');
  const text = page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ');
  await expect(
    page.getByRole('button', { name: 'Составить предложение', exact: true }),
  ).toBeDisabled();
  await text.fill('я хотеть вода');
  await page.getByRole('button', { name: 'Составить предложение', exact: true }).click();
  await expect(page.getByLabel('Вариант предложения')).toHaveValue('Я хочу воды.');
  await page.screenshot({ path: '.runtime/sentence-desktop.png', fullPage: true });
  await expect(text).toHaveValue('я хотеть вода');
  await page.getByRole('button', { name: 'Использовать предложение', exact: true }).click();
  await expect(text).toHaveValue('Я хочу воды.');
  await page.getByRole('button', { name: 'Отменить правку', exact: true }).click();
  await expect(text).toHaveValue('я хотеть вода');
  await page.getByRole('button', { name: 'Составить предложение', exact: true }).click();
  const final = `Я хочу воды. Проверка ${Date.now()}.`;
  await page.getByLabel('Вариант предложения').fill(final);
  await page.getByRole('button', { name: 'Использовать предложение', exact: true }).click();
  await page.getByTitle('Сохранить в историю').click();
  await page.getByRole('link', { name: 'История', exact: true }).click();
  const item = page.locator('article').filter({ hasText: final });
  await expect(item).toBeVisible();
  await item.getByTitle('Удалить перевод').click();
  await expect(item).toHaveCount(0);
});
test('a stale sentence draft cannot overwrite a newly edited transcript', async ({ page }) => {
  await page.goto('/');
  const text = page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ');
  await text.fill('я хотеть вода');
  await page.getByRole('button', { name: 'Составить предложение', exact: true }).click();
  await text.fill('я не хотеть вода');
  await expect(page.getByLabel('Вариант предложения')).toHaveCount(0);
  await page.getByRole('button', { name: 'Убрать последнее слово', exact: true }).click();
  await expect(text).toHaveValue('я не хотеть');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
