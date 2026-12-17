import { test, expect } from '@playwright/test';

test('switches output without replacing the RSL socket, preserves edits and translates confirmed signs', async ({
  page,
}) => {
  let channel: any;
  let connections = 0;
  await page.routeWebSocket('**/ws/recognition*', (ws) => {
    channel = ws;
    connections++;
  });
  await page.addInitScript(() =>
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Test', 'NotAllowedError')),
    }),
  );
  await page.goto('/');
  const language = page.getByLabel('Язык текста и озвучки');
  const text = page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ');
  await page.getByRole('button', { name: 'Включить камеру', exact: true }).click();
  await expect(page.getByText('Сервер подключён', { exact: true })).toBeVisible();
  channel.send(JSON.stringify({ type: 'translation', word: 'вода' }));
  await expect(text).toHaveValue('Вода.');
  await language.selectOption('tg');
  await expect(text).toHaveValue('об');
  await expect(
    page.getByText('Отдельная модель таджикского жестового языка пока не обучена.', {
      exact: false,
    }),
  ).toBeVisible();
  channel.send(JSON.stringify({ type: 'prediction', label: 'дом', confidence: 0.9 }));
  await expect(text).toHaveValue('об');
  await text.fill('Ман об менӯшам.');
  await language.selectOption('ru');
  await expect(text).toHaveValue('Вода.');
  await language.selectOption('tg');
  await expect(text).toHaveValue('Ман об менӯшам.');
  expect(connections).toBe(1);
  await page.getByTitle('Очистить текст').click();
  await expect(text).toHaveValue('');
  await language.selectOption('ru');
  await expect(text).toHaveValue('');
  await language.selectOption('tg');
  await page.reload();
  await expect(language).toHaveValue('tg');
});

test('Tajik speech reads edited text only on click, and stops on language change', async ({
  page,
}) => {
  let posted: any;
  await page.route('**/api/speech', async (route) => {
    posted = route.request().postDataJSON();
    await route.fulfill({ contentType: 'audio/wav', body: Buffer.from('mock audio') });
  });
  await page.addInitScript(() => {
    const state = { plays: 0, pauses: 0 };
    (window as any).__audio = state;
    (window as any).Audio = class {
      src = '';
      onended = null;
      onerror = null;
      play() {
        state.plays++;
        return Promise.resolve();
      }
      pause() {
        state.pauses++;
      }
    };
  });
  await page.goto('/');
  await page.getByLabel('Язык текста и озвучки').selectOption('tg');
  await page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ').fill('Ман туро дӯст медорам.');
  expect(posted).toBeUndefined();
  await page.getByRole('button', { name: 'Озвучить перевод', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Остановить озвучку' })).toBeVisible();
  expect(posted).toEqual({ language: 'tg', text: 'Ман туро дӯст медорам.' });
  expect(await page.evaluate(() => (window as any).__audio.plays)).toBe(1);
  await page.getByLabel('Язык текста и озвучки').selectOption('ru');
  expect(await page.evaluate(() => (window as any).__audio.pauses)).toBe(1);
});

test('real local Tajik voice produces playable PCM audio and API validates requests', async ({
  request,
}) => {
  const response = await request.post('/api/speech', {
    data: { language: 'tg', text: 'Салом. Ман туро дӯст медорам.' },
    timeout: 30000,
  });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('audio/wav');
  const wav = await response.body();
  expect(wav.subarray(0, 4).toString()).toBe('RIFF');
  expect(wav.subarray(8, 12).toString()).toBe('WAVE');
  expect(wav.length).toBeGreaterThan(16000);
  expect(
    (await request.post('/api/speech', { data: { language: 'tg', text: ' ' } })).status(),
  ).toBe(400);
  expect(
    (await request.post('/api/speech', { data: { language: 'xx', text: 'test' } })).status(),
  ).toBe(400);
});

test('voice errors stay visible and a pending request can be cancelled', async ({ page }) => {
  await page.route('**/api/speech', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Голос временно недоступен' }),
    }),
  );
  await page.goto('/');
  await page.getByLabel('Язык текста и озвучки').selectOption('tg');
  await page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ').fill('Салом');
  await page.getByRole('button', { name: 'Озвучить перевод', exact: true }).click();
  await expect(page.getByText('Голос временно недоступен')).toBeVisible();
  await page.unroute('**/api/speech');
  await page.route('**/api/speech', () => {});
  await page.getByRole('button', { name: 'Озвучить перевод', exact: true }).click();
  await page.getByRole('button', { name: 'Отменить подготовку озвучки' }).click();
  await expect(page.getByRole('button', { name: 'Озвучить перевод', exact: true })).toBeEnabled();
});
