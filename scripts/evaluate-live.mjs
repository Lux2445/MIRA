import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
const allSigns = (await (await fetch('http://127.0.0.1:3001/api/signs')).json()).items;
const signs = process.env.EVAL_LABELS
  ? allSigns.filter((s) => process.env.EVAL_LABELS.split(',').includes(s.label))
  : allSigns.slice(0, Number(process.argv[3] || allSigns.length));
const report = [];
await page.goto('http://127.0.0.1:5173');
try {
  for (const sign of signs) {
    const sample = await page.evaluate(async (url) => {
      const { createTracker } = await import('/src/lib/tracking.ts');
      const tracker = await createTracker();
      const v = document.createElement('video');
      v.muted = true;
      v.src = url;
      document.body.append(v);
      await new Promise((r, j) => {
        v.onloadeddata = r;
        v.onerror = j;
      });
      const c = document.createElement('canvas'),
        frames = [],
        times = [];
      for (let t = 0.04; t < v.duration - 0.03; t += 1 / 12) {
        v.currentTime = t;
        await new Promise((r) => {
          v.onseeked = r;
        });
        const start = performance.now();
        const result = await tracker.detect(v, c, false);
        times.push(performance.now() - start);
        frames.push(result.frame);
      }
      tracker.close();
      v.remove();
      return { frames, times };
    }, sign.videoUrl);
    const prediction = await (
      await fetch('http://127.0.0.1:8000/predict', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frames: sample.frames.slice(-120), threshold: 0.75 }),
      })
    ).json();
    const result = {
      label: sign.label,
      videoUrl: sign.videoUrl,
      frames: sample.frames.length,
      trackingMs: sample.times.reduce((a, b) => a + b, 0) / sample.times.length,
      prediction,
    };
    report.push({ ...result, landmarks: sample.frames });
    console.log(JSON.stringify(result));
  }
} finally {
  await browser.close();
  await writeFile(process.argv[2] || '.runtime/live-before.json', JSON.stringify(report));
}
