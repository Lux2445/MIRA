import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'msedge' }),
  page = await browser.newPage();
const allSigns = (await (await fetch('http://127.0.0.1:3001/api/signs')).json()).items;
const signs = process.env.EVAL_LABELS
  ? allSigns.filter((s) => process.env.EVAL_LABELS.split(',').includes(s.label))
  : allSigns.slice(0, Number(process.argv[3] || allSigns.length));
await page.goto('http://127.0.0.1:5173');
const report = [];
try {
  for (const sign of signs) {
    const result = await page.evaluate(async (sign) => {
      const { createTracker } = await import('/src/lib/tracking.ts');
      const tracker = await createTracker();
      const video = document.createElement('video');
      video.muted = true;
      video.src = sign.videoUrl;
      document.body.append(video);
      await new Promise((r, j) => {
        video.onloadeddata = r;
        video.onerror = j;
      });
      const canvas = document.createElement('canvas'),
        events = [],
        times = [];
      let frames = 0;
      const ws = new WebSocket(`ws://${location.host}/ws/recognition`);
      ws.onmessage = (e) => events.push(JSON.parse(e.data));
      await new Promise((r) => (ws.onopen = r));
      await video.play();
      await new Promise((r) => video.requestVideoFrameCallback(r));
      const start = performance.now();
      while (performance.now() - start < (video.duration + 1) * 1000) {
        const t = performance.now(),
          r = await tracker.detect(video, canvas, false);
        times.push(performance.now() - t);
        frames++;
        ws.send(JSON.stringify({ type: 'landmarks', frame: r.frame }));
        await new Promise((r) => setTimeout(r, Math.max(0, 83 - (performance.now() - t))));
      }
      await new Promise((r) => setTimeout(r, 300));
      ws.close();
      tracker.close();
      video.remove();
      return {
        expected: sign.label,
        frames,
        trackingMs: times.reduce((a, b) => a + b, 0) / times.length,
        words: events.filter((e) => e.type === 'translation').map((e) => e.word),
        predictions: events.filter((e) => e.type === 'prediction'),
        errors: events.filter((e) => e.type === 'error'),
      };
    }, sign);
    report.push(result);
    console.log(
      JSON.stringify({
        expected: result.expected,
        frames: result.frames,
        trackingMs: result.trackingMs,
        words: result.words,
        errors: result.errors,
      }),
    );
  }
} finally {
  await browser.close();
  await writeFile(
    process.argv[2] || '.runtime/stream-report.json',
    JSON.stringify(report, null, 2),
  );
}
