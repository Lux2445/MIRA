import { test, expect } from '@playwright/test';
test('confirmed WebSocket words form sentences automatically; predictions do not', async ({
  page,
}) => {
  let channel: any;
  await page.routeWebSocket('**/ws/recognition*', (ws) => {
    channel = ws;
  });
  await page.addInitScript(() =>
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Test camera unavailable', 'NotAllowedError')),
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Включить камеру', exact: true }).click();
  await expect(page.getByText('Сервер подключён', { exact: true })).toBeVisible();
  const text = page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ');
  for (const word of ['Привет!', 'мир'])
    channel.send(JSON.stringify({ type: 'translation', word }));
  await expect(text).toHaveValue('Привет, мир!');
  channel.send(JSON.stringify({ type: 'prediction', label: 'работать', confidence: 0.95 }));
  await expect(text).toHaveValue('Привет, мир!');
  await page.getByRole('button', { name: 'Новое предложение', exact: true }).click();
  for (const word of ['я', 'хотеть', 'вода'])
    channel.send(JSON.stringify({ type: 'translation', word }));
  await expect(text).toHaveValue('Привет, мир! Я хочу воды.');
  await page.getByRole('button', { name: 'Новое предложение', exact: true }).click();
  for (const word of ['я', 'ты', 'любить']) {
    channel.send(JSON.stringify({ type: 'translation', word }));
  }
  await expect(text).toHaveValue('Привет, мир! Я хочу воды. Я тебя люблю.');
  await text.fill('Исправленный текст.');
  channel.send(JSON.stringify({ type: 'translation', word: 'Пока' }));
  await expect(text).toHaveValue('Исправленный текст. Пока.');
  await page.getByTitle('Очистить текст').click();
  channel.send(JSON.stringify({ type: 'translation', word: 'Привет!' }));
  await expect(text).toHaveValue('Привет!');
});
