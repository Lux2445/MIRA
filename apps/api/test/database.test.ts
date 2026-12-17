import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { database } from '../src/repositories/database.js';
test(
  'PostgreSQL persists history, approved dictionary lookup and deletion',
  { skip: process.env.TEST_DATABASE !== '1' },
  async () => {
    const app = await buildApp(false);
    let historyId: string | undefined, signId: string | undefined;
    try {
      const saved = await app.inject({
        method: 'POST',
        url: '/api/history',
        payload: { text: 'Проверка интеграции', direction: 'sign-to-text' },
      });
      assert.equal(saved.statusCode, 201);
      historyId = saved.json().id;
      const list = await app.inject('/api/history');
      assert.ok(list.json().items.some((item: any) => item.id === historyId));
      const label = `тест${Date.now()}`;
      const sign = await database.sign.create({
        data: { label, approved: true, videoUrl: '/media/test.mp4' },
      });
      signId = sign.id;
      const translation = await app.inject({
        method: 'POST',
        url: '/api/translate/text-to-sign',
        payload: { text: `${label} неподдерживаемое` },
      });
      assert.equal(translation.statusCode, 200);
      assert.equal(translation.json().supportedCount, 1);
      assert.deepEqual(translation.json().unsupported, ['неподдерживаемое']);
      await database.sign.update({ where: { id: signId }, data: { approved: false } });
      const unapproved = await app.inject({
        method: 'POST',
        url: '/api/translate/text-to-sign',
        payload: { text: label },
      });
      assert.equal(unapproved.json().supportedCount, 0);
      assert.equal(
        (await app.inject({ method: 'DELETE', url: `/api/history/${historyId}` })).statusCode,
        204,
      );
      historyId = undefined;
    } finally {
      if (historyId) await database.history.delete({ where: { id: historyId } });
      if (signId) await database.sign.delete({ where: { id: signId } });
      await app.close();
      await database.$disconnect();
    }
  },
);
