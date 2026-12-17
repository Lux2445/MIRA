import { test, expect } from '@playwright/test';
test('expanded vocabulary offers 400+ new playable words and paginated search', async ({
  page,
  request,
}) => {
  const { items } = await (await request.get('/api/signs')).json();
  expect(items.length).toBeGreaterThanOrEqual(409);
  expect(items.every((s: any) => s.approved && s.videoUrl)).toBe(true);
  await page.goto('/dictionary');
  await expect(page.getByLabel('Страницы словаря')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(24);
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await expect(page.getByText(/Страница 2 из/)).toBeVisible();
  const example =
    items.find((s: any) => s.label === 'Привет!') ||
    items.find(
      (s: any) =>
        !['вода', 'да', 'дом', 'друг', 'любить', 'плохой', 'работать', 'семья', 'хороший'].includes(
          s.label,
        ),
    );
  await page.getByLabel('Поиск жеста').fill(example.label);
  await expect(page.getByRole('heading', { name: example.label, exact: true })).toBeVisible();
  const media = await request.get(example.videoUrl, { headers: { Range: 'bytes=0-31' } });
  expect(media.status()).toBe(206);
  const translation = await (
    await request.post('/api/translate/text-to-sign', {
      data: { text: example.label.toLowerCase() },
    })
  ).json();
  expect(translation.supportedCount).toBe(1);
  await page.screenshot({ path: '.runtime/expanded-vocabulary.png', fullPage: true });
});
