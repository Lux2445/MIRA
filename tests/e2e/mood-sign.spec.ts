import { test, expect } from '@playwright/test';

test('how is available in every saved question, in both languages', async ({ request }) => {
  for (const text of [
    'Как твои дела?',
    'Как тебя зовут?',
    'Как твоё настроение?',
    'Корҳоят чӣ хел?',
    'Номат чист?',
    'Кайфиятат чӣ хел?',
    'как',
    'чӣ хел',
  ]) {
    const response = await request.post('/api/translate/text-to-sign', { data: { text } });
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.tokens.some((t: any) => t.sign?.label === 'как' && t.sign.videoUrl)).toBeTruthy();
    expect(data.unsupported).not.toContain('как');
  }
  for (const text of ['настроение', 'кайфият', 'Кайфиятат чӣ хел?']) {
    const data = await (
      await request.post('/api/translate/text-to-sign', { data: { text } })
    ).json();
    expect(data.unsupported).toEqual([]);
    expect(data.tokens.some((t: any) => t.sign?.label === 'настроение')).toBeTruthy();
  }
});

test('mood video plays in the complete saved question', async ({ page }) => {
  await page.goto('/text-to-sign');
  await page.getByLabel('Сохранённые предложения').selectOption('Как твоё настроение?');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/translate/text-to-sign') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Показать жесты', exact: true }).click();
  const data = await (await response).json();
  expect(data.unsupported).toEqual([]);
  expect(data.tokens.map((t: any) => t.sign.label)).toEqual(['как', 'твой', 'настроение']);
  const video = page.locator('video');
  for (let i = 0; i < 3; i++) {
    await expect(video).toHaveAttribute('src', data.tokens[i].sign.videoUrl);
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThanOrEqual(2);
    await video.evaluate((v: HTMLVideoElement) => v.pause());
    if (i < 2) await video.dispatchEvent('ended');
  }
});
