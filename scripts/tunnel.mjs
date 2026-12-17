import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
const local = resolve('.runtime/tools/ngrok.exe');
const r = await fetch('http://127.0.0.1:3001/api/health').catch(() => null);
if (!r?.ok) throw new Error('Start npm run dev first. Production frontend requires npm run build.');
const processNgrok = spawn(
  existsSync(local) ? local : 'ngrok',
  ['http', '3001', '--log', 'stdout'],
  { stdio: 'inherit', windowsHide: true },
);
processNgrok.on('error', (e) => {
  console.error(e.message);
  process.exit(1);
});
processNgrok.on('exit', (code) => process.exit(code || 0));
process.on('SIGINT', () => processNgrok.kill());
