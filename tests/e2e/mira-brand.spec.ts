import { test, expect } from '@playwright/test';

test('MIRA intro settles and navigation fits small and large screens', async ({ page }) => {
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page).toHaveTitle(/MIRA/);
    await expect(page.locator('.mira-intro')).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.mira-brand')).toHaveText('mira');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width <= 750) {
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      await expect(page.getByRole('navigation')).toBeVisible();
      await page.getByRole('navigation').getByRole('link', { name: 'Настройки' }).click();
      await expect(page.getByRole('heading', { name: /Настройки пространства/ })).toBeVisible();
    }
  }
});

test('reduced motion skips the startup animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.mira-intro')).toHaveCount(0, { timeout: 1500 });
});
