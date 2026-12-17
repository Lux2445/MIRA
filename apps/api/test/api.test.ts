import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { Stabilizer } from '../src/services/stabilizer.js';
import { frameSchema } from '../src/validators/index.js';
import { database } from '../src/repositories/database.js';
import { WebSocket } from 'ws';
import { once } from 'node:events';

test('compact model list preserves quality metrics without large matrices', async (t) => {
  const model = { id: 'test-model', active: true, classes: ['я', 'ты'], history: [1, 2], metrics: { accuracy: 0.5, testSamples: 2, confusionMatrix: [[1, 0], [1, 0]] } };
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify([model]), { headers: { 'Content-Type': 'application/json' } }));
  const app = await buildApp(false);
  try {
    const compact = (await app.inject('/api/models?compact=1')).json();
    assert.equal(compact[0].numClasses, 2);
    assert.equal(compact[0].metrics.accuracy, 0.5);
    assert.equal(compact[0].metrics.testSamples, 2);
    assert.equal(compact[0].metrics.confusionMatrix, undefined);
    assert.equal(compact[0].classes, undefined);
    assert.deepEqual((await app.inject('/api/models')).json()[0], model);
  } finally { await app.close(); }
});
test('stabilization rejects unknown and duplicates, reset permits next utterance', () => {
  const s = new Stabilizer();
  assert.equal(s.predict('да', 0.2), null);
  assert.equal(s.predict('да', 0.95), null);
  assert.equal(s.predict('да', 0.95), null);
  assert.equal(s.predict('да', 0.95), 'да');
  for (let i = 0; i < 10; i++) assert.equal(s.predict('да', 0.95), null);
  s.predict(null, 0);
  assert.equal(s.predict('да', 0.95), null);
  s.reset();
  s.predict('да', 0.95);
  s.predict('да', 0.95);
  assert.equal(s.predict('да', 0.95), 'да');
});
test('landmark limits reject invalid coordinates and oversized hands', () => {
  const frame = { leftHand: [], rightHand: [], pose: [], face: [] };
  assert.equal(frameSchema.safeParse(frame).success, true);
  assert.equal(
    frameSchema.safeParse({ ...frame, leftHand: Array(22).fill({ x: 0, y: 0, z: 0 }) }).success,
    false,
  );
  assert.equal(
    frameSchema.safeParse({ ...frame, leftHand: [{ x: Infinity, y: 0, z: 0 }] }).success,
    false,
  );
});
test('API validates text and protects training and uploads', async () => {
  const app = await buildApp(false);
  try {
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/translate/text-to-sign',
          payload: { text: '' },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/translate/text-to-sign',
          payload: { text: '...', evil: true },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (await app.inject({ method: 'POST', url: '/api/models/train', payload: {} })).statusCode,
      401,
    );
    assert.equal((await app.inject({ method: 'POST', url: '/api/signs/upload' })).statusCode, 401);
  } finally {
    await app.close();
  }
});
test('WebSocket handles malformed input and absent hands without a prediction', async (t) => {
  const original = database.setting.findUnique;
  database.setting.findUnique = (async () => null) as typeof original;
  t.after(() => { database.setting.findUnique = original; });
  const app = await buildApp(false);
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const socket = new WebSocket(address.replace('http:', 'ws:') + '/ws/recognition');
  await once(socket, 'open');
  const events: any[] = [];
  socket.on('message', (data) => events.push(JSON.parse(data.toString())));
  socket.send('bad-json');
  await new Promise((r) => setTimeout(r, 30));
  for (let i = 0; i < 6; i++) {
    socket.send(
      JSON.stringify({
        type: 'landmarks',
        frame: { leftHand: [], rightHand: [], pose: [], face: [] },
      }),
    );
    await new Promise((r) => setTimeout(r, 35));
  }
  assert.ok(events.some((e) => e.type === 'error'));
  assert.ok(events.some((e) => e.status === 'no_hands'));
  assert.ok(!events.some((e) => e.type === 'prediction'));
  socket.terminate();
  await app.close();
  await database.$disconnect();
});
