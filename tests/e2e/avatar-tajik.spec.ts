import { test, expect } from '@playwright/test';

test('Tajik words resolve to four original gestures and render a controllable avatar', async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  const text = 'салом сулҳ ҳа меҳрубон';
  const response = await request.post('/api/translate/text-to-avatar', { data: { text } });
  expect(response.status()).toBe(200);
  expect((await response.json()).tokens.map((t: any) => t.clip)).toEqual([
    'hello',
    'world',
    'yes',
    'kind',
  ]);
  const videos = await request.post('/api/translate/text-to-sign', { data: { text } });
  expect((await videos.json()).unsupported).toEqual([]);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/text-to-sign');
  await page.getByLabel('Текст для перевода в жесты').fill(text);
  await page.getByRole('button', { name: 'Показать жесты', exact: true }).click();
  const pause = page.getByRole('button', { name: 'Пауза', exact: true });
  await expect(pause).toBeEnabled({ timeout: 30000 });
  await pause.click();
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Трёхмерная модель человека показывает жест' }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByText('4 / 4', { exact: true })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Сначала', exact: true }).click();
  await expect(page.getByText('1 / 4', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
