import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveSignWords, normalizeWord } from '../src/services/tajik-dictionary.js';
import { buildApp } from '../src/app.js';
import { database } from '../src/repositories/database.js';

test('full shared Tajik glossary resolves without splitting multiword expressions', async () => {
  const entries = JSON.parse(
    await readFile(new URL('../../../packages/shared/data/tajik.json', import.meta.url), 'utf8'),
  ) as [string, string][];
  const labels = entries.map(([ru]) => ru);
  for (const [, tg] of entries) {
    const tokens = resolveSignWords(tg, labels);
    assert.equal(tokens.length, 1, tg);
    assert.ok(tokens[0].label, tg);
  }
  assert.deepEqual(
    resolveSignWords('ОБ, хона! дӯст доштан; сикс севен', labels).map((t) => t.label),
    ['вода', 'дом', 'любить', 'сикс севен'],
  );
  assert.equal(resolveSignWords('дӯст, доштан', labels).length, 2);
  assert.equal(
    resolveSignWords('слово_нет', labels).some((t) => t.label),
    false,
  );
  assert.equal(normalizeWord('Привет!'), 'привет');
});

test('video route maps Tajik labels to actual available videos and marks missing ones', async (t) => {
  const signs = ['вода', 'дом', 'любить', 'семья'].map((label) => ({
    label,
    approved: true,
    videoUrl: '/media/' + label + '.mp4',
  }));
  const original = database.sign.findMany;
  database.sign.findMany = (async () => signs) as typeof original;
  t.after(() => {
    database.sign.findMany = original;
  });
  const app = await buildApp(false);
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/translate/text-to-sign',
      payload: { text: 'об хона дӯст доштан оила номаълум' },
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(
      response.json().tokens.map((t: any) => t.sign?.label || null),
      ['вода', 'дом', 'любить', 'семья', null],
    );
    assert.deepEqual(response.json().unsupported, ['номаълум']);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/translate/text-to-sign',
          payload: { text: '!!!' },
        })
      ).statusCode,
      400,
    );
  } finally {
    await app.close();
  }
});
