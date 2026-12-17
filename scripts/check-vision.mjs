import { chromium } from '@playwright/test';
const { tunnels } = await (await fetch('http://127.0.0.1:4040/api/tunnels')).json();
const url = tunnels.find((t) => t.proto === 'https').public_url;
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ extraHTTPHeaders: { 'ngrok-skip-browser-warning': '1' } });
  page.on('requestfailed', (r) => console.log('failed', r.url(), r.failure()));
  await page.goto(url);
  const result = await page.evaluate(async () => {
    const start = performance.now(),
      worker = new Worker('/vision/tracker.js');
    try {
      return await new Promise((resolve) => {
        const timer = setTimeout(
          () => resolve({ error: 'timeout', ms: performance.now() - start }),
          180000,
        );
        worker.onerror = (e) => {
          clearTimeout(timer);
          resolve({ error: e.message, ms: performance.now() - start });
        };
        worker.onmessage = ({ data }) => {
          if (data.type === 'ready' || data.type === 'error') {
            clearTimeout(timer);
            resolve({ ...data, ms: performance.now() - start });
          }
        };
        worker.postMessage({ type: 'init', origin: location.origin });
      });
    } finally {
      worker.terminate();
    }
  });
  console.log(JSON.stringify({ url, result }));
} finally {
  await browser.close();
}
