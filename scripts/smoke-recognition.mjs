import { readFile, writeFile } from 'node:fs/promises';
import WebSocket from 'ws';
const active = await (await fetch('http://127.0.0.1:8000/models/active')).json();
if (!active?.id) throw new Error('No active model');
const split = JSON.parse(await readFile(`models/${active.id}/split.json`, 'utf8'));
const raw = JSON.parse(await readFile('datasets/slovo/selected-landmarks.json', 'utf8'));
const rows = (await readFile('datasets/slovo/annotations.csv', 'utf8'))
  .trim()
  .split(/\r?\n/)
  .map((x) => x.split('\t'));
const header = rows.shift(),
  labels = new Map(
    rows.map((r) => [r[header.indexOf('attachment_id')], r[header.indexOf('text')]]),
  );
let selected;
for (const id of split.test) {
  let source =
    active.featureVersion >= 2
      ? JSON.parse(await readFile(`datasets/${active.dataset}/${id}.json`, 'utf8')).frames
      : raw[id];
  if (active.featureVersion === 5 && !source.some((frame) => frame.pose?.length)) {
    const { anchors } = JSON.parse(await readFile(`datasets/slovo-body/${id}.json`, 'utf8'));
    source = source.map((frame, index) => ({
      ...frame,
      pose:
        [...anchors].reverse().find((a) => a.fraction <= index / Math.max(1, source.length - 1))
          ?.pose || [],
    }));
  }
  // Official tracks may be 30 fps; replay a full gesture within the live 3-second window.
  const sampled =
    source.length > 24
      ? Array.from({ length: 24 }, (_, i) => source[Math.round((i * (source.length - 1)) / 23)])
      : source;
  const frames = sampled.map((f) => ({
    leftHand: f.leftHand || f['hand 1'] || [],
    rightHand: f.rightHand || f['hand 2'] || [],
    pose: f.pose || [],
    face: [],
    ...(f.aspectRatio ? { aspectRatio: f.aspectRatio } : {}),
  }));
  const r = await (
    await fetch('http://127.0.0.1:8000/predict', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ frames: frames.slice(0, 120), threshold: 0.75 }),
    })
  ).json();
  if (r.label === labels.get(id) && r.confidence > 0.85) {
    selected = { id, frames, result: r };
    break;
  }
}
if (!selected) throw new Error('No confident correct held-out sample available');
const socket = new WebSocket('ws://127.0.0.1:3001/ws/recognition');
const events = [];
socket.on('message', (data) => events.push(JSON.parse(data.toString())));
await new Promise((resolve, reject) => {
  socket.once('open', resolve);
  socket.once('error', reject);
});
for (let repeat = 0; repeat < 3; repeat++) {
  for (const frame of selected.frames) {
    socket.send(JSON.stringify({ type: 'landmarks', frame }));
    await new Promise((r) => setTimeout(r, 85));
  }
}
await new Promise((r) => setTimeout(r, 500));
socket.close();
const predictions = events.filter((e) => e.type === 'prediction');
const translations = events.filter((e) => e.type === 'translation');
const passed = translations.some((e) => e.word === selected.result.label);
const report = {
  passed,
  modelId: active.id,
  heldOutSample: selected.id,
  expected: labels.get(selected.id),
  offlinePrediction: selected.result,
  streamPredictionCount: predictions.length,
  translations,
  unknownCount: predictions.filter((p) => !p.label).length,
};
await writeFile('docs/recognition-smoke.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!predictions.length)
  throw new Error(`No prediction returned: ${JSON.stringify(events.slice(-3))}`);
if (!passed)
  throw new Error('Expected actual held-out sign did not survive streaming stabilization');
