import { build } from 'esbuild';
await build({
  entryPoints: ['apps/web/src/lib/tracking.worker.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  outfile: 'apps/web/public/vision/tracker.js',
  minify: true,
});
