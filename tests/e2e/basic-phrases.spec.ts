import { test, expect } from '@playwright/test';
test('basic phrases show real vocabulary coverage and never fill recognized text', async ({
  page,
}) => {
  await page.goto('/');
  const panel = page.getByRole('region', { name: 'Базовые фразы' });
  await expect(
    panel.getByText('Все слова есть в выбранной модели.', { exact: false }),
  ).toBeVisible();
  await expect(panel.locator('video')).toHaveCount(2);
  const transcript = page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ');
  await expect(transcript).toHaveValue('');
  await panel.getByLabel('Базовая фраза').selectOption({ label: 'Как твоё настроение?' });
  await expect(panel.getByRole('status')).toContainText('Модель ещё не изучила: как, настроение');
  await expect(transcript).toHaveValue('');
  await transcript.fill('Привет! мир');
  await page.getByRole('button', { name: 'Составить предложение', exact: true }).click();
  await expect(page.getByLabel('Вариант предложения')).toHaveValue('Привет, мир!');
  await page.getByRole('button', { name: 'Использовать предложение', exact: true }).click();
  await expect(transcript).toHaveValue('Привет, мир!');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
