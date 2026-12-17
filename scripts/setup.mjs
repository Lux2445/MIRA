import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
if (!existsSync('.env')) throw new Error('Run npm run db:start in a separate terminal first.');
process.loadEnvFile('.env');
for (const args of [['generate'], ['db', 'push']]) {
  const result = spawnSync(
    process.execPath,
    [
      resolve('node_modules/prisma/build/index.js'),
      ...args,
      '--schema',
      resolve('apps/api/prisma/schema.prisma'),
    ],
    { stdio: 'inherit', env: process.env, windowsHide: true },
  );
  if (result.status !== 0) process.exit(result.status || 1);
}
