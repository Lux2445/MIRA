import { readFile, unlink } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { PrismaClient } from '@prisma/client';
process.loadEnvFile('.env');
const db = new PrismaClient();
const headers = { Authorization: `Bearer ${process.env.ADMIN_TOKEN}` };
const base = 'http://127.0.0.1:3001/api';
async function call(path, body, method = 'POST') {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...headers,
      ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(json));
  return json;
}
const refs = JSON.parse(await readFile('datasets/slovo/reference-manifest.json', 'utf8'));
const ref = refs[0];
let sample;
try {
  const form = new FormData();
  form.append(
    'file',
    new Blob([await readFile(resolve('datasets/slovo', ref.filePath))], { type: 'video/mp4' }),
    'reference.mp4',
  );
  form.append('label', ref.label);
  form.append('performerId', ref.userId);
  form.append('consent', 'true');
  form.append('approved', 'false');
  sample = await call('/signs/upload', form);
  const denied = await fetch(`${base}/samples/${sample.id}/prepare`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: '{}',
  });
  if (denied.status !== 409) throw new Error('Unreviewed preparation was not blocked');
  await call(`/samples/${sample.id}`, { status: 'approved' }, 'PATCH');
  const prepared = await call(`/samples/${sample.id}/prepare`, {});
  if (prepared.status !== 'prepared') throw new Error('Sample was not prepared');
  console.log(
    JSON.stringify(
      { samplePreparation: prepared.status, quality: prepared.quality, reviewGate: 'passed' },
      null,
      2,
    ),
  );
  await call(`/samples/${sample.id}`, { status: 'rejected' }, 'PATCH');
} finally {
  if (sample) {
    const record = await db.trainingSample.findUnique({ where: { id: sample.id } });
    if (record) {
      const file = resolve(record.filePath);
      if (dirname(file) !== resolve('datasets/uploads'))
        throw new Error('Cleanup outside upload directory refused');
      await db.trainingSample.delete({ where: { id: record.id } });
      await unlink(file);
      await unlink(resolve('datasets/custom', sample.id + '.json')).catch(() => {});
    }
  }
  await db.$disconnect();
}
