// Integration fixture: real reference videos -> camera tracker -> model -> sentence UI.
// These dictionary examples are not an independent accuracy benchmark.
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const origin = 'http://127.0.0.1:5173';
const { items } = await (await fetch('http://127.0.0.1:3001/api/signs')).json();
const words = ['я', 'ты', 'любить'];
const examples = words.map((word) => {
  const sign = items.find((item) => item.label.toLocaleLowerCase('ru') === word);
  if (!sign?.videoUrl) throw new Error(`Missing video: ${word}`);
  return sign;
});
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 640;
        const context = canvas.getContext('2d');
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.style.display = 'none';
        document.body.append(video);
        let playing = false;
        const draw = () => {
          context.fillStyle = 'black';
          context.fillRect(0, 0, 640, 640);
          if (playing && video.readyState >= 2) {
            const scale = Math.min(640 / video.videoWidth, 640 / video.videoHeight);
            const width = video.videoWidth * scale;
            const height = video.videoHeight * scale;
            context.drawImage(video, (640 - width) / 2, (640 - height) / 2, width, height);
          }
          requestAnimationFrame(draw);
        };
        draw();
        window.playReference = async (url) => {
          video.src = url;
          const ended = new Promise((resolve, reject) => {
            video.onended = resolve;
            video.onerror = reject;
          });
          await video.play();
          playing = true;
          await ended;
          playing = false;
          await new Promise((resolve) => setTimeout(resolve, 1400));
        };
        return canvas.captureStream(24);
      },
    });
  });
  await page.goto(origin);
  await page.getByRole('button', { name: 'Включить камеру', exact: true }).click();
  await page.getByText('Руки не обнаружены', { exact: true }).waitFor({ timeout: 180000 });
  const steps = [];
  for (const sign of examples) {
    await page.evaluate((url) => window.playReference(url), sign.videoUrl);
    const text = await page.getByLabel('РАСПОЗНАННЫЙ ТЕКСТ').inputValue();
    steps.push({ sign: sign.label, text });
    console.log(JSON.stringify(steps.at(-1)));
  }
  const report = {
    fixture: 'Dictionary reference videos, not held-out people',
    steps,
    expected: 'Я тебя люблю.',
    passed: steps.at(-1).text === 'Я тебя люблю.',
  };
  await writeFile('docs/love-conversation-check.json', JSON.stringify(report, null, 2));
  await page.screenshot({ path: '.runtime/love-conversation.png', fullPage: true });
  if (!report.passed) process.exitCode = 1;
} finally {
  await browser.close();
}
