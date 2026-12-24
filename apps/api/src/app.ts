import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import websocket from '@fastify/websocket';
import staticFiles from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { ZodError } from 'zod';
import { config } from './config.js';
import { database } from './repositories/database.js';
import { apiRoutes, requireAdmin } from './routes/api.js';
import { recognitionRoutes } from './ws/recognition.js';
import { sessionOwner } from './services/session.js';
import rateLimit from '@fastify/rate-limit';
export async function buildApp(logger = true) {
  if (config.publicDeployment && (config.sessionSecret.length < 32 || config.adminToken.length < 32))
    throw new Error('Public deployment requires SESSION_SECRET and ADMIN_TOKEN of at least 32 characters');
  const app = Fastify({ logger, bodyLimit: 512 * 1024, requestTimeout: 30000, trustProxy: config.trustProxy });
  app.decorateRequest('ownerId', 'local');
  app.addHook('onRequest', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (config.publicDeployment) {
      reply.header('Strict-Transport-Security', 'max-age=31536000');
      const origin = req.headers.origin;
      if (origin && !config.origins.includes(origin))
        return reply.code(403).send({ error: 'ORIGIN_DENIED' });
    }
    req.ownerId = sessionOwner(req, reply);
    if (req.url.startsWith('/api/') || req.url.startsWith('/ws/')) {
      reply.header('Cache-Control', 'no-store');
    }
  });
  await app.register(rateLimit, {
    max: 300, timeWindow: '1 minute', global: config.publicDeployment,
    allowList: (req) => !req.url.startsWith('/api/') && !req.url.startsWith('/ws/'),
  });
  await app.register(cors, {
    origin: config.origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(multipart, {
    limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 5, parts: 6 },
  });
  await app.register(websocket, { options: { maxPayload: 128 * 1024 } });
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof ZodError)
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Некорректные данные запроса',
        issues: error.issues,
      });
    const e = error as Error & { statusCode?: number; code?: string };
    if (e.code === 'P2002')
      return reply.code(409).send({ error: 'CONFLICT', message: 'Такая запись уже существует.' });
    if (e.code === 'P2025')
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Запись не найдена.' });
    const status = e.statusCode || 500;
    req.log.error({ err: error }, 'Request failed');
    return reply.code(status).send({
      error: status >= 500 ? 'SERVICE_ERROR' : 'REQUEST_ERROR',
      message: status >= 500 ? 'Сервис временно недоступен.' : e.message,
    });
  });
  await app.register(apiRoutes);
  await app.register(recognitionRoutes);
  app.get(
    '/api/samples/:id/video',
    { preHandler: async (req) => requireAdmin(req) },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return reply.code(400).send();
      const sample = await database.trainingSample.findUnique({ where: { id } });
      if (!sample) return reply.code(404).send();
      const file = path.resolve(sample.filePath);
      if (path.dirname(file) !== config.uploadDir) return reply.code(403).send();
      const info = await stat(file).catch(() => null);
      if (!info) return reply.code(404).send();
      return reply
        .type(file.endsWith('.mp4') ? 'video/mp4' : 'video/webm')
        .header('Content-Length', info.size)
        .send(createReadStream(file));
    },
  );
  app.get('/media/:name', async (req, reply) => {
    const { name } = req.params as { name: string };
    if (!/^[a-f0-9-]+\.(mp4|webm)$/.test(name)) return reply.code(404).send();
    const sign = await database.sign.findFirst({
      where: { videoUrl: `/media/${name}`, approved: true },
    });
    if (!sign) return reply.code(404).send();
    const file = path.join(config.uploadDir, name),
      info = await stat(file).catch(() => null);
    if (!info) return reply.code(404).send();
    reply.type(name.endsWith('.mp4') ? 'video/mp4' : 'video/webm').header('Accept-Ranges', 'bytes');
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) return reply.code(416).send();
      const start = Number(match[1]),
        end = match[2] ? Number(match[2]) : info.size - 1;
      if (start > end || end >= info.size) return reply.code(416).send();
      return reply
        .code(206)
        .header('Content-Range', `bytes ${start}-${end}/${info.size}`)
        .header('Content-Length', end - start + 1)
        .send(createReadStream(file, { start, end }));
    }
    return reply.header('Content-Length', info.size).send(createReadStream(file));
  });
  const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (process.env.API_ONLY !== 'true' && await stat(path.join(webRoot, 'index.html')).catch(() => null)) {
    await app.register(staticFiles, { root: webRoot });
    app.setNotFoundHandler((req, reply) => {
      if (
        req.method === 'GET' &&
        !req.url.startsWith('/api/') &&
        !req.url.startsWith('/media/') &&
        !req.url.startsWith('/ws/')
      )
        return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Route not found' });
    });
  }
  return app;
}
