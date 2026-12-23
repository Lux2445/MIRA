import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env'),
  quiet: true,
});
dotenv.config({ quiet: true });
export const config = {
  port: Number(process.env.API_PORT || 3001),
  host: process.env.API_HOST || '127.0.0.1',
  mlUrl: process.env.ML_URL || 'http://127.0.0.1:8000',
  speechUrl: process.env.SPEECH_URL || 'http://127.0.0.1:8001',
  publicDeployment: process.env.PUBLIC_DEPLOYMENT === 'true',
  sessionSecret: process.env.SESSION_SECRET || '',
  trustProxy: process.env.TRUST_PROXY === '1' ? (_address: string, hop: number) => hop === 0 : false,
  adminToken: process.env.ADMIN_TOKEN || '',
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(process.env.UPLOAD_DIR)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../datasets/uploads'),
  origins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(
    ',',
  ).map((origin) => origin.trim()).filter(Boolean),
};
