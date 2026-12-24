import { execFileSync } from 'node:child_process';
import { mkdir, writeFile, rm } from 'node:fs/promises';

const origin = process.env.VITE_BACKEND_ORIGIN;
if (!origin || new URL(origin).origin !== origin || !origin.startsWith('https://'))
  throw new Error('Set VITE_BACKEND_ORIGIN to the HTTPS origin of the MIRA API without a trailing slash');
await import('./build-worker.mjs');
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-b', 'apps/web'], { stdio: 'inherit' });
const out = '.vercel/output';
await mkdir(out, {recursive:true});
execFileSync(process.execPath, ['../../node_modules/vite/bin/vite.js', 'build', '--outDir', '../../.vercel/output/static', '--emptyOutDir'], {cwd:'apps/web', stdio:'inherit'});
await rm(out + '/static/avatar/human.glb', {force: true});
// HTTP stays same-origin for secure cookies. Recognition connects directly to AWS over WSS.
await writeFile(out + '/config.json', JSON.stringify({
  version: 3,
  routes: [
    {src: '/(api|media)/(.*)', dest: origin + '/$1/$2'},
    {handle: 'filesystem'},
    {src: '/(.*)', dest: '/index.html'}
  ]
}, null, 2));
