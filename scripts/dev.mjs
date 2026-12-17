import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import net from 'node:net';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const children = [];
function run(name, binary, args, cwd = root) {
  const child = spawn(binary, args, { cwd, env: process.env, stdio: 'inherit', windowsHide: true });
  children.push(child);
  child.on('error', (error) => {
    console.error(`${name}: ${error.message}`);
    shutdown(1);
  });
  child.on('exit', (code) => {
    if (code && !stopping) {
      console.error(`${name} exited: ${code}`);
      shutdown(code);
    }
  });
  return child;
}
const portOpen = (port) =>
  new Promise((resolvePort) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolvePort(true);
    });
    socket.once('error', () => resolvePort(false));
  });
let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 1000);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
if (!(await portOpen(54329))) {
  run('PostgreSQL', process.execPath, ['scripts/database.mjs']);
  for (let i = 0; i < 60 && !(await portOpen(54329)); i++)
    await new Promise((r) => setTimeout(r, 1000));
  if (!(await portOpen(54329))) throw new Error('PostgreSQL did not start');
}
if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL. Run npm run db:start first.');
const python = resolve(
  process.env.ML_PYTHON || (process.platform === 'win32'
    ? 'services/ml/.venv/Scripts/python.exe'
    : 'services/ml/.venv/bin/python'),
);
if (!existsSync(python))
  throw new Error('Install Python dependencies in services/ml/.venv first. See README.md');
if (!(await portOpen(8000)))
  run(
    'ML',
    python,
    ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', '8000'],
    resolve('services/ml'),
  );
if (!(await portOpen(3001)))
  run(
    'API',
    process.execPath,
    [resolve('node_modules/tsx/dist/cli.mjs'), 'watch', 'src/index.ts'],
    resolve('apps/api'),
  );
if (existsSync('models/speech/mms-tts-tgk/config.json') && !(await portOpen(8001)))
  run(
    'Tajik speech',
    python,
    ['-m', 'uvicorn', 'speech:app', '--host', '127.0.0.1', '--port', '8001'],
    resolve('services/ml'),
  );
if (!(await portOpen(5173)))
  run(
    'Web',
    process.execPath,
    [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'],
    resolve('apps/web'),
  );
console.log(
  'Opening address: http://127.0.0.1:5173 • Ctrl+C stops processes started by this launcher.',
);
