import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { database } from '../repositories/database.js';
import { mlRequest, ServiceError } from '../services/ml-client.js';
import { signSchema, historySchema, settingsSchema } from '../validators/index.js';
import { resolveSignText, normalizeWord } from '../services/tajik-dictionary.js';
export function requireAdmin(request: FastifyRequest) {
  const actual = Buffer.from(request.headers.authorization || ''),
    expected = Buffer.from(`Bearer ${config.adminToken}`);
  if (!config.adminToken || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new ServiceError(401, 'Для этого действия необходим ключ администратора.');
}
const defaults = {
  showSkeleton: true,
  confidenceThreshold: 0.75,
  cameraId: '',
  playbackSpeed: 1,
  saveHistory: false,
};
const avatarAssets = new URL('../../avatar/', import.meta.url);
const avatarCatalog = JSON.parse(
  await readFile(new URL('catalog.json', avatarAssets), 'utf8'),
) as Record<string, { id: string; sourceId: string }>;
export async function apiRoutes(app: FastifyInstance) {
  app.post('/api/translate/text-to-avatar', async (req) => {
    const { text } = z
      .object({ text: z.string().trim().min(1).max(5000) })
      .strict()
      .parse(req.body);
    const { tokens: words } = resolveSignText(text, Object.keys(avatarCatalog));
    if (!words.length) throw new ServiceError(400, 'Введите слова для показа жестов.');
    const tokens = words.map(({ text, label }) => ({
      text,
      clip: label ? avatarCatalog[label].id : null,
    }));
    return {
      tokens,
      unsupported: [...new Set(tokens.filter(({ clip }) => !clip).map(({ text }) => text))],
    };
  });
  app.get('/api/avatar/clips/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!Object.values(avatarCatalog).some((clip) => clip.id === id)) return reply.code(404).send();
    return reply
      .type('application/json')
      .send(await readFile(new URL(`${id}.json`, avatarAssets), 'utf8'));
  });
  app.get('/api/avatar/license', async (_req, reply) =>
    reply.type('application/pdf').send(await readFile(new URL('license.pdf', avatarAssets))),
  );
  app.post('/api/speech', async (req, reply) => {
    const body = z
      .object({ text: z.string().trim().min(1).max(500), language: z.literal('tg') })
      .strict()
      .parse(req.body);
    let response: Response;
    try {
      response = await fetch(`${config.speechUrl}/speech`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: body.text }),
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      throw new ServiceError(
        503,
        'Таджикская озвучка недоступна. Проверьте запуск сервиса голоса.',
      );
    }
    if (!response.ok) {
      const error = (await response.json().catch(() => ({}))) as { detail?: unknown };
      throw new ServiceError(
        response.status,
        typeof error.detail === 'string' ? error.detail : 'Не удалось озвучить текст.',
      );
    }
    return reply
      .type('audio/wav')
      .header('Cache-Control', 'no-store')
      .send(Buffer.from(await response.arrayBuffer()));
  });
  app.get('/api/health', async (_req, reply) => {
    const [db, ml] = await Promise.allSettled([database.$queryRaw`SELECT 1`, mlRequest('/health')]);
    const ready = db.status === 'fulfilled' && ml.status === 'fulfilled' && ml.value?.modelLoaded === true;
    if (!ready) reply.code(503);
    return {
      status: ready ? 'ok' : 'degraded',
      database: db.status === 'fulfilled' ? 'connected' : 'unavailable',
      ml: ml.status === 'fulfilled' ? ml.value : { status: 'unavailable' },
    };
  });
  app.get('/api/models', async (request) => {
    const models = await mlRequest('/models');
    if ((request.query as { compact?: string }).compact !== '1' || !Array.isArray(models))
      return models;
    // Mobile lists do not need large confusion matrices, per-epoch history or class labels.
    return models.map((model) => ({
      id: model.id,
      name: model.name,
      active: model.active,
      architecture: model.architecture,
      numClasses: model.classes?.length ?? model.numClasses,
      metrics: Object.fromEntries(
        Object.entries(model.metrics || {}).filter(
          ([, value]) =>
            typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean',
        ),
      ),
    }));
  });
  app.get('/api/models/active', () => mlRequest('/models/active'));
  app.post('/api/models/train', { preHandler: async (req) => requireAdmin(req) }, async (req) =>
    mlRequest(
      '/train',
      z
        .object({
          architecture: z.enum(['gru', 'lstm', 'tcn']).default('gru'),
          epochs: z.number().int().min(1).max(200).default(30),
          batchSize: z.number().int().min(1).max(64).optional(),
        })
        .strict()
        .parse(req.body),
    ),
  );
  app.get('/api/training/:id', { preHandler: async (req) => requireAdmin(req) }, async (req) => {
    const { id } = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) }).parse(req.params);
    return mlRequest(`/training/${id}`);
  });
  app.post('/api/models/activate', { preHandler: async (req) => requireAdmin(req) }, async (req) =>
    mlRequest(
      '/models/activate',
      z
        .object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) })
        .strict()
        .parse(req.body),
    ),
  );
  app.get('/api/signs', async () => ({
    items: await database.sign.findMany({ where: { approved: true }, orderBy: { label: 'asc' } }),
  }));
  app.post('/api/signs', { preHandler: async (req) => requireAdmin(req) }, async (req, reply) =>
    reply.code(201).send(await database.sign.create({ data: signSchema.parse(req.body) })),
  );
  app.get('/api/samples', { preHandler: async (req) => requireAdmin(req) }, async () => ({
    items: (
      await database.trainingSample.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
    ).map((item) => ({ ...item, videoUrl: `/media/${path.basename(item.filePath)}` })),
  }));
  app.patch('/api/samples/:id', { preHandler: async (req) => requireAdmin(req) }, async (req) => {
    const { id } = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) }).parse(req.params);
    const data = z
      .object({
        label: z.string().trim().min(1).max(100).optional(),
        performerId: z.string().trim().min(1).max(100).optional(),
        status: z.enum(['approved', 'rejected', 'pending_review']).optional(),
      })
      .strict()
      .refine((value) => Object.keys(value).length > 0)
      .parse(req.body);
    const existing = await database.trainingSample.findUnique({ where: { id } });
    if (!existing) throw new ServiceError(404, 'Образец не найден.');
    if (existing.status === 'prepared') {
      await mlRequest('/invalidate-sample', { id });
      if (!data.status) data.status = 'pending_review';
    }
    return database.trainingSample.update({ where: { id }, data });
  });
  app.post(
    '/api/samples/:id/prepare',
    { preHandler: async (req) => requireAdmin(req) },
    async (req) => {
      const { id } = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) }).parse(req.params);
      const sample = await database.trainingSample.findUnique({ where: { id } });
      if (!sample) throw new ServiceError(404, 'Образец не найден.');
      if (sample.status !== 'approved' || !sample.consent)
        throw new ServiceError(409, 'Сначала подтвердите качество и согласие образца.');
      const result = await mlRequest('/prepare-sample', {
        id: sample.id,
        filePath: sample.filePath,
        label: sample.label,
        performerId: sample.performerId,
      });
      await database.trainingSample.update({ where: { id }, data: { status: 'prepared' } });
      return result;
    },
  );
  app.post(
    '/api/signs/upload',
    { preHandler: async (req) => requireAdmin(req) },
    async (req, reply) => {
      const parts = req.parts();
      let bytes: Buffer | undefined,
        mimetype = '';
      const fields: Record<string, string> = {};
      for await (const part of parts) {
        if (part.type === 'file') {
          if (bytes) throw new ServiceError(400, 'Допускается один файл.');
          mimetype = part.mimetype.split(';')[0];
          bytes = await part.toBuffer();
        } else fields[part.fieldname] = String(part.value);
      }
      const meta = z
        .object({
          label: z.string().trim().min(1).max(100),
          performerId: z.string().trim().min(1).max(100),
          consent: z.literal('true'),
          approved: z.enum(['true', 'false']).default('false'),
        })
        .strict()
        .parse(fields);
      if (!bytes || bytes.length < 16) throw new ServiceError(400, 'Пустой видеофайл.');
      const isWebm = bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
      const isMp4 = bytes.subarray(4, 8).toString() === 'ftyp';
      if (!(isWebm && mimetype === 'video/webm') && !(isMp4 && mimetype === 'video/mp4'))
        throw new ServiceError(415, 'Принимаются только MP4 и WebM с корректной сигнатурой.');
      await mkdir(config.uploadDir, { recursive: true });
      const name = `${randomUUID()}.${isWebm ? 'webm' : 'mp4'}`,
        filePath = path.join(config.uploadDir, name);
      await writeFile(filePath, bytes, { flag: 'wx' });
      try {
        const sample = await database.$transaction(async (tx) => {
          const sample = await tx.trainingSample.create({
            data: { label: meta.label, performerId: meta.performerId, filePath, consent: true },
          });
          if (meta.approved === 'true')
            await tx.sign.upsert({
              where: { label: meta.label },
              create: { label: meta.label, approved: true, videoUrl: `/media/${name}` },
              update: { approved: true, videoUrl: `/media/${name}` },
            });
          return sample;
        });
        return reply.code(201).send({
          id: sample.id,
          status: sample.status,
          notice:
            'Видео сохранено с согласия. Для обучения необходимо проверить качество и извлечь landmarks.',
        });
      } catch (error) {
        await unlink(filePath).catch(() => {});
        throw error;
      }
    },
  );
  app.post('/api/translate/text-to-sign', async (req) => {
    const { text } = z
      .object({ text: z.string().trim().min(1).max(5000) })
      .strict()
      .parse(req.body);
    const signs = await database.sign.findMany({
      where: { approved: true, videoUrl: { not: null } },
    });
    const dictionary = new Map(signs.map((s) => [normalizeWord(s.label), s]));
    const { tokens: words, matchedPhrases } = resolveSignText(text, dictionary.keys());
    if (!words.length) throw new ServiceError(400, 'Введите слова для перевода.');
    const tokens = words.map(({ text, label }) => ({
      text,
      supported: !!label,
      sign: label ? dictionary.get(label) : null,
    }));
    return {
      tokens,
      supportedCount: tokens.filter((t) => t.supported).length,
      matchedPhrases,
      unsupported: [...new Set(tokens.filter((t) => !t.supported).map((t) => t.text))],
      notice: matchedPhrases.length
        ? 'Найдена сохранённая фраза. Её жесты воспроизводятся по порядку; отсутствующие видео отмечены отдельно.'
        : 'Пословное представление проверенными видео. Это не перевод грамматики свободной РЖЯ; неподдерживаемые слова пропускаются.',
    };
  });
  app.get('/api/history', async (req) => ({
    items: await database.history.findMany({ where: { ownerId: req.ownerId }, orderBy: { createdAt: 'desc' }, take: 100 }),
  }));
  app.post('/api/history', async (req, reply) =>
    reply.code(201).send(await database.history.create({ data: { ...historySchema.parse(req.body), ownerId: req.ownerId } })),
  );
  app.delete('/api/history/:id', async (req, reply) => {
    const { id } = z.object({ id: z.string().max(100) }).parse(req.params);
    const result = await database.history.deleteMany({ where: { id, ownerId: req.ownerId } });
    if (!result.count) throw new ServiceError(404, 'Запись не найдена.');
    return reply.code(204).send();
  });
  app.get('/api/settings', async (req) => ({
    ...defaults,
    ...(((await database.setting.findUnique({ where: { id: req.ownerId } }))?.value as object) || {}),
  }));
  app.put('/api/settings', async (req) => {
    const value = settingsSchema.parse(req.body);
    const old = await database.setting.findUnique({ where: { id: req.ownerId } });
    const merged = { ...defaults, ...((old?.value as object) || {}), ...value };
    await database.setting.upsert({
      where: { id: req.ownerId },
      create: { id: req.ownerId, value: merged },
      update: { value: merged },
    });
    return merged;
  });
}
