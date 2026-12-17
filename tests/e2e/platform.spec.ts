import { test, expect } from '@playwright/test';
test('editable transcript persists in real history and can be deleted', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Жесты становятся словами.' })).toBeVisible();
  const value = `E2E проверка ${Date.now()}`;
  await page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ').fill(value);
  await page.getByTitle('Сохранить в историю').click();
  await expect(page.getByRole('status').filter({ hasText: 'Перевод сохранён в истории' })).toBeVisible();
  await page.getByRole('link', { name: 'История', exact: true }).click();
  const item = page.locator('article').filter({ hasText: value });
  await expect(item).toBeVisible();
  await item.getByTitle('Удалить перевод').click();
  await expect(item).toHaveCount(0);
});
test('camera denial is explained without generating text', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Включить камеру', exact: true }).click();
  await expect(
    page.getByText('Доступ к камере запрещён. Разрешите его в настройках браузера.'),
  ).toBeVisible();
  await expect(page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ')).toHaveValue('');
});
test('real dictionary video and unsupported word are distinguished', async ({ page, request }) => {
  const response = await request.get('/api/signs');
  const { items } = await response.json();
  expect(items.length).toBeGreaterThan(0);
  const sign = items.find((s: any) => s.approved && s.videoUrl);
  expect(sign).toBeTruthy();
  await page.goto('/text-to-sign');
  await page.getByLabel('Формат показа').selectOption('video');
  await page.getByLabel('Текст для перевода в жесты').fill(`${sign.label} квазислово`);
  await page.getByRole('button', { name: 'Показать жесты' }).click();
  await expect(page.locator('video')).toHaveAttribute('src', sign.videoUrl);
  await expect(page.getByText(/Нет подтверждённого видео: квазислово/)).toBeVisible();
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(1);
});
test('desktop and mobile layout, navigation and empty translation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'MIRA запускается' })).toBeHidden();
  await page.screenshot({ path: '.runtime/desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByRole('status', { name: 'MIRA запускается' })).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await page.getByRole('link', { name: 'Текст в жесты', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Показать жесты' })).toBeDisabled();
  await page.screenshot({ path: '.runtime/mobile.png', fullPage: true });
});
