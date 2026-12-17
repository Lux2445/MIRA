import { test, expect } from '@playwright/test';
test('reopening the camera reuses downloaded hand model and WASM', async ({ page }) => {
  const downloads: string[] = [];
  page.on('request', (r) => {
    if (/\/vision\/(hand\.task|.*\.wasm)\?/.test(r.url()))
      downloads.push(new URL(r.url()).pathname);
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const { createTracker } = await import('/src/lib/tracking.ts');
    for (let i = 0; i < 2; i++) {
      const tracker = await createTracker();
      tracker.close();
    }
  });
  expect(downloads.filter((p) => p.endsWith('hand.task'))).toHaveLength(1);
  expect(downloads.filter((p) => p.endsWith('.wasm'))).toHaveLength(1);
});
test('model download errors explain the failed file without waiting for timeout', async ({
  page,
}) => {
  await page.route('**/vision/hand.task*', (route) =>
    route.fulfill({ status: 503, body: 'unavailable' }),
  );
  await page.goto('/');
  const message = await page.evaluate(async () => {
    const { createTracker } = await import('/src/lib/tracking.ts');
    try {
      const tracker = await createTracker();
      tracker.close();
      return 'unexpected success';
    } catch (e) {
      return String(e);
    }
  });
  expect(message).toContain('Загрузка модели рук: сервер вернул HTTP 503');
});
test('closing the camera cancels an unfinished tracker initialization', async ({ page }) => {
  await page.goto('/');
  const message = await page.evaluate(async () => {
    const { createTracker } = await import('/src/lib/tracking.ts');
    const controller = new AbortController();
    const loading = createTracker(undefined, controller.signal);
    controller.abort();
    try {
      await loading;
      return 'unexpected success';
    } catch (e) {
      return String(e);
    }
  });
  expect(message).toContain('Трекинг остановлен');
});
test('MediaPipe extracts real hands and body from a Slovo reference clip', async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  const { items } = await (await request.get('/api/signs')).json();
  const sign = items.find((s: any) => s.label === 'семья') || items[0];
  await page.goto('/');
  const result = await page.evaluate(async (url) => {
    const { createTracker } = await import('/src/lib/tracking.ts');
    const tracker = await createTracker();
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.playsInline = true;
    document.body.append(video);
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = reject;
    });
    const canvas = document.createElement('canvas');
    let hands = 0;
    let pose = 0;
    let valid = true;
    for (let i = 0; i < 12; i++) {
      video.currentTime = (((i % 5) + 1) * video.duration) / 7;
      await new Promise((resolve) => {
        video.onseeked = resolve;
      });
      const r = await tracker.detect(video, canvas, true);
      hands = Math.max(hands, r.hands);
      pose = Math.max(pose, r.frame.pose.length);
      valid &&=
        [r.frame.leftHand, r.frame.rightHand, r.frame.pose, r.frame.face].every((list: any) =>
          list.every((p: any) => Object.keys(p).sort().join(',') === 'x,y,z'),
        ) && r.frame.aspectRatio > 0;
    }
    tracker.close();
    video.remove();
    return { hands, pose, valid };
  }, sign.videoUrl);
  expect(result.hands).toBeGreaterThan(0);
  expect(result.pose).toBe(33);
  expect(result.valid).toBe(true);
});
