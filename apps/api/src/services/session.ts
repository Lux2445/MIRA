import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { config } from '../config.js';

declare module 'fastify' {
  interface FastifyRequest { ownerId: string }
}

export function sessionOwner(request: FastifyRequest, reply: FastifyReply) {
  if (!config.publicDeployment) return 'local';
  const sign = (id: string) => createHmac('sha256', config.sessionSecret).update(id).digest('hex');
  const value = request.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith('__Host-mira='))?.slice('__Host-mira='.length);
  if (value && /^[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(value)) {
    const [id, signature] = value.split('.');
    if (timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id)))) return id;
  }
  const id = randomUUID();
  reply.header('Set-Cookie', `__Host-mira=${id}.${sign(id)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
  return id;
}
