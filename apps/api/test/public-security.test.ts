import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { config } from '../src/config.js';
import { database } from '../src/repositories/database.js';

test('public sessions isolate history and settings and reject forged cookies and origins',
  { skip: process.env.TEST_DATABASE !== '1' }, async () => {
  const previous = { ...config };
  Object.assign(config, { publicDeployment: true, sessionSecret: 's'.repeat(40), adminToken: 'a'.repeat(40) });
  const app = await buildApp(false);
  const owners: string[] = [];
  try {
    const first = await app.inject('/api/settings');
    const second = await app.inject('/api/settings');
    const cookieA = String(first.headers['set-cookie']).split(';')[0];
    const cookieB = String(second.headers['set-cookie']).split(';')[0];
    assert.match(String(first.headers['set-cookie']), /HttpOnly; Secure; SameSite=Lax/);
    assert.notEqual(cookieA, cookieB);
    owners.push(cookieA.split('=')[1].split('.')[0], cookieB.split('=')[1].split('.')[0]);
    const saved = await app.inject({ method: 'POST', url: '/api/history', headers: { cookie: cookieA }, payload: { text: 'private', direction: 'sign-to-text' } });
    assert.equal(saved.statusCode, 201);
    assert.equal((await app.inject({ url: '/api/history', headers: { cookie: cookieB } })).json().items.length, 0);
    assert.equal((await app.inject({ url: '/api/history', headers: { cookie: cookieA } })).json().items.length, 1);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/history/${saved.json().id}`, headers: { cookie: cookieB } })).statusCode, 404);
    const forged = cookieA.slice(0, -1) + (cookieA.endsWith('0') ? '1' : '0');
    assert.equal((await app.inject({ url: '/api/history', headers: { cookie: forged } })).json().items.length, 0);
    assert.equal((await app.inject({ method: 'PUT', url: '/api/settings', headers: { cookie: cookieA }, payload: { confidenceThreshold: 0.9 } })).statusCode, 200);
    assert.equal((await app.inject({ url: '/api/settings', headers: { cookie: cookieB } })).json().confidenceThreshold, 0.75);
    assert.equal((await app.inject({ url: '/api/settings', headers: { origin: 'https://evil.example' } })).statusCode, 403);
    assert.equal((await app.inject('/api/training/test')).statusCode, 401);
    for (let i = 0; i < 305; i++) {
      const asset = await app.inject('/mira.svg');
      assert.notEqual(asset.statusCode, 429, 'Static assets must not exhaust the API rate limit');
    }
    assert.equal((await app.inject({ url: '/api/settings', headers: { cookie: cookieA } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/history/${saved.json().id}`, headers: { cookie: cookieA } })).statusCode, 204);
  } finally {
    await database.history.deleteMany({ where: { ownerId: { in: owners } } });
    await database.setting.deleteMany({ where: { id: { in: owners } } });
    await app.close();
    await database.$disconnect();
    Object.assign(config, previous);
  }
});
