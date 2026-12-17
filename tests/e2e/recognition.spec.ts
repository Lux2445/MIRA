import { test, expect } from '@playwright/test';
for (const scenario of [
  { vocabulary: 'basic', label: 'семья' },
  { vocabulary: 'expanded', label: 'дом' },
]) {
  test(`recorded ${scenario.label} reaches the ${scenario.vocabulary} model through camera UI and WebSocket`, async ({
    page,
    request,
  }) => {
    test.setTimeout(90000);
    const health = await (await request.get('/api/health')).json();
    expect(health.ml.modelLoaded).toBe(true);
    const { items } = await (await request.get('/api/signs')).json();
    const url = items.find((s: any) => s.label === scenario.label).videoUrl;
    await page.addInitScript((url) => {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => {
          const source = document.createElement('video');
          source.src = url;
          source.loop = true;
          source.muted = true;
          source.playsInline = true;
          source.style.display = 'none';
          document.body.append(source);
          await source.play();
          return (source as any).captureStream();
        },
      });
    }, url);
    await page.goto('/');
    await page.getByLabel('Словарь распознавания').selectOption(scenario.vocabulary);
    await page.getByRole('button', { name: 'Включить камеру', exact: true }).click();
    await expect(page.getByText('Сервер подключён', { exact: true })).toBeVisible();
    await expect(page.locator('#transcript')).toHaveValue(new RegExp(scenario.label, 'i'), {
      timeout: 60000,
    });
    await expect(page.getByText('Некорректный формат сообщения landmarks.')).toHaveCount(0);
    await page.screenshot({ path: '.runtime/recognition.png', fullPage: true });
    await page.getByRole('button', { name: 'Выключить камеру', exact: true }).click();
  });
}
