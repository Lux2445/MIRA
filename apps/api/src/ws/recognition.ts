import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { wsSchema } from '../validators/index.js';
import { mlRequest } from '../services/ml-client.js';
import { Stabilizer } from '../services/stabilizer.js';
import { database } from '../repositories/database.js';
import { GestureWindow } from '../services/gesture-window.js';
import { config } from '../config.js';
export async function recognitionRoutes(app: FastifyInstance) {
  const connections = new Map<string, number>();
  let total = 0;
  app.get('/ws/recognition', { websocket: true }, (socket, request) => {
    const count = connections.get(request.ip) || 0;
    if (config.publicDeployment && (count >= 4 || total >= 32)) {
      socket.close(1013, 'Recognition capacity reached');
      return;
    }
    connections.set(request.ip, count + 1);
    total++;
    socket.once('close', () => {
      const remaining = (connections.get(request.ip) || 1) - 1;
      if (remaining) connections.set(request.ip, remaining);
      else connections.delete(request.ip);
      total--;
    });
    let messageWindow = Date.now(), messageCount = 0;
    const modelId =
      (request.query as { vocabulary?: string }).vocabulary === 'basic'
        ? 'live-v2-gru-aug'
        : undefined;
    const send = (data: unknown) => {
      if (socket.readyState === 1) socket.send(JSON.stringify(data));
    };
    const window = new GestureWindow<unknown>();
    let text = '',
      busy = false,
      paused = false,
      lastInference = 0,
      lastFrame = 0,
      generation = 0;
    const stabilizer = new Stabilizer();
    const requested = Number((request.query as { threshold?: string }).threshold);
    const explicit = requested >= 0.5 && requested <= 0.99;
    let threshold = explicit ? requested : 0.75;
    if (!explicit) void database.setting
      .findUnique({ where: { id: request.ownerId } })
      .then((setting) => {
        const value = setting?.value as { confidenceThreshold?: number } | null;
        if (value?.confidenceThreshold) threshold = value.confidenceThreshold;
      })
      .catch(() => {});
    send({ type: 'connection', sessionId: randomUUID() });
    send({ type: 'recognition_status', status: 'waiting_for_hands' });
    socket.on('message', async (raw) => {
      if (Date.now() - messageWindow >= 1000) { messageWindow = Date.now(); messageCount = 0; }
      if (++messageCount > 100) { socket.close(1008, 'Message rate exceeded'); return; }
      try {
        const event = wsSchema.parse(JSON.parse(raw.toString()));
        if (event.type === 'reset') {
          text = '';
          window.reset();
          generation++;
          stabilizer.reset();
          return;
        }
        if (event.type === 'pause') {
          paused = event.paused;
          window.reset();
          generation++;
          stabilizer.reset();
          return;
        }
        if (paused) return;
        const now = Date.now();
        if (now - lastFrame < 30) return;
        lastFrame = now;
        const sample = window.push(
          event.frame,
          event.frame.leftHand.length > 0 || event.frame.rightHand.length > 0,
          now,
        );
        if (sample.ended) {
          generation++;
          stabilizer.reset();
        }
        if (sample.noHands) {
          send({ type: 'recognition_status', status: 'no_hands' });
          return;
        }
        if (!sample.ready) {
          send({ type: 'recognition_status', status: 'collecting' });
          return;
        }
        if (busy || now - lastInference < 150) return;
        busy = true;
        lastInference = now;
        const inferenceGeneration = generation;
        try {
          const result = await mlRequest('/predict', {
            frames: sample.frames,
            threshold,
            ...(modelId ? { modelId } : {}),
          });
          if (inferenceGeneration !== generation || paused) return;
          send({ type: 'model_status', status: 'ready' });
          send({ type: 'prediction', ...result });
          const word = stabilizer.predict(result.label, result.confidence, threshold);
          send({
            type: 'recognition_status',
            status: result.label && result.confidence >= threshold ? 'recognizing' : 'unknown',
          });
          if (word) {
            text = [text, word].filter(Boolean).join(' ');
            if (text.length > 10000) text = text.slice(-10000);
            send({ type: 'translation', text, word });
          }
        } catch (error) {
          send({ type: 'model_status', status: 'unavailable' });
          send({
            type: 'error',
            message: error instanceof Error ? error.message : 'Inference failed',
          });
        } finally {
          busy = false;
        }
      } catch {
        send({ type: 'error', message: 'Некорректный формат сообщения landmarks.' });
      }
    });
    socket.on('close', () => {
      generation++;
      window.reset();
    });
  });
}
