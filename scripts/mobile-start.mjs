import { spawn } from 'node:child_process';
import net from 'node:net';
import { resolve } from 'node:path';
import { mkdirSync, openSync, closeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const open = (port) =>
  new Promise((done) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });
if (!(await open(3001))) {
  mkdirSync(resolve(root, '.runtime'), { recursive: true });
  const log = openSync(resolve(root, '.runtime/mobile-server.log'), 'a');
  const child = spawn(process.execPath, [resolve(root, 'scripts/dev.mjs')], {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
    windowsHide: true,
  });
  child.unref();
  closeSync(log);
  console.log('Запускается сервер MIRA…');
  const deadline = Date.now() + 120000;
  while (!(await open(3001))) {
    if (Date.now() > deadline)
      throw new Error('Сервер не запустился. Подробности: .runtime/mobile-server.log');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}
const child = spawn(process.execPath, [resolve(root, 'mobile/scripts/android.mjs')], {
  cwd: resolve(root, 'mobile'),
  stdio: 'inherit',
  windowsHide: true,
});
child.on('exit', (code) => process.exit(code ?? 1));
