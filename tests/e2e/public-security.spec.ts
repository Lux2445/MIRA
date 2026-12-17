import { test, expect } from '@playwright/test';

test('public browsers keep independent history and settings', async ({ browser, baseURL }) => {
  test.skip(process.env.PUBLIC_SECURITY_TEST !== '1', 'Requires PUBLIC_DEPLOYMENT=true API server');
  const a = await browser.newContext({ baseURL });
  const b = await browser.newContext({ baseURL });
  try {
    const alice = await a.newPage(), bob = await b.newPage();
    await alice.goto('/');
    await bob.goto('/');
    const text = `private-browser-${Date.now()}`;
    await alice.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ').fill(text);
    await alice.getByTitle('Сохранить в историю').click();
    await expect(alice.getByText('Перевод сохранён в истории', { exact: true })).toBeVisible();
    await alice.goto('/history');
    await bob.goto('/history');
    await expect(alice.locator('article').filter({ hasText: text })).toBeVisible();
    await expect(bob.locator('article').filter({ hasText: text })).toHaveCount(0);
    const cookies = await a.cookies();
    expect(cookies.some(c => c.name === '__Host-mira' && c.secure && c.httpOnly)).toBe(true);
    await alice.locator('article').filter({ hasText: text }).getByTitle('Удалить перевод').click();
    await expect(alice.locator('article').filter({ hasText: text })).toHaveCount(0);
  } finally { await a.close(); await b.close(); }
});
