import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';

test('avatar resolves known words in order and reports missing motions', async () => {
  const app = await buildApp(false);
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/translate/text-to-avatar',
      payload: { text: 'Привет, мир! Привет. Незнакомое' },
    });
    assert.equal(response.statusCode, 200);
    const { tokens, unsupported } = response.json();
    assert.deepEqual(
      tokens.map(({ clip }: { clip: string | null }) => clip),
      ['hello', 'world', 'hello', null],
    );
    assert.deepEqual(unsupported, ['незнакомое']);
    const clip = await app.inject('/api/avatar/clips/hello');
    assert.equal(clip.statusCode, 200);
    assert.ok(clip.json().frames.some((frame: unknown[] | null) => frame?.[1] || frame?.[2]));
    assert.equal((await app.inject('/api/avatar/clips/missing')).statusCode, 404);
    const tajik = await app.inject({
      method: 'POST',
      url: '/api/translate/text-to-avatar',
      payload: { text: 'Салом, сулҳ! Ҳа. Меҳрубон. салом неизвестно' },
    });
    assert.equal(tajik.statusCode, 200);
    assert.deepEqual(
      tajik.json().tokens.map((t: { clip: string | null }) => t.clip),
      ['hello', 'world', 'yes', 'kind', 'hello', null],
    );
    assert.deepEqual(tajik.json().unsupported, ['неизвестно']);
  } finally {
    await app.close();
  }
});
