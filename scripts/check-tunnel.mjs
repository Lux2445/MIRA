import WebSocket from 'ws';
import { writeFile } from 'node:fs/promises';
const { tunnels } = await (await fetch('http://127.0.0.1:4040/api/tunnels')).json();
const url = tunnels.find((t) => t.proto === 'https')?.public_url;
if (!url) throw new Error('HTTPS tunnel not running');
const headers = { 'ngrok-skip-browser-warning': '1' };
const page = await fetch(url, { headers });
if (!page.ok) throw new Error(`Page: ${page.status}`);
const health = await (await fetch(`${url}/api/health`, { headers })).json();
if (health.status !== 'ok' || !health.ml.modelLoaded) throw new Error('Services are not ready');
const signs = await (await fetch(`${url}/api/signs`, { headers })).json();
const media = await fetch(url + signs.items[0].videoUrl, {
  headers: { ...headers, Range: 'bytes=0-31' },
});
if (media.status !== 206) throw new Error(`Video range: ${media.status}`);
await media.arrayBuffer();
const ws = new WebSocket(url.replace('https:', 'wss:') + '/ws/recognition', {
  headers: { Origin: url, ...headers },
});
const events = [];
ws.on('message', (d) => events.push(JSON.parse(d.toString())));
await new Promise((resolve, reject) => {
  ws.once('open', resolve);
  ws.once('error', reject);
});
// Tunnel traffic may arrive in bursts; wait for the response instead of assuming 1 s latency.
const deadline = Date.now() + 10000;
while (Date.now() < deadline && !events.some((e) => e.status === 'no_hands')) {
  ws.send(
    JSON.stringify({
      type: 'landmarks',
      frame: { leftHand: [], rightHand: [], pose: [], face: [] },
    }),
  );
  await new Promise((r) => setTimeout(r, 200));
}
ws.close();
if (!events.some((e) => e.status === 'no_hands'))
  throw new Error('WSS no-hands response missing within 10 seconds');
const report = {
  url,
  pageStatus: page.status,
  health,
  referenceRangeStatus: media.status,
  wss: 'passed',
  checkedAt: new Date().toISOString(),
};
await writeFile('docs/tunnel-check.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
