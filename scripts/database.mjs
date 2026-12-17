import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
if (!existsSync('.env')) {
  writeFileSync(
    '.env',
    `DATABASE_URL=postgresql://rsl:${randomBytes(24).toString('hex')}@127.0.0.1:54329/rsl\nADMIN_TOKEN=${randomBytes(32).toString('hex')}\nML_URL=http://127.0.0.1:8000\nHOST=127.0.0.1\nPORT=3001\n`,
  );
}
process.loadEnvFile('.env');
const url = new URL(process.env.DATABASE_URL);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '54329') {
  throw new Error(
    'Embedded database expects localhost:54329. Use your own server for other DATABASE_URL values.',
  );
}
mkdirSync('.runtime', { recursive: true });
const pg = new EmbeddedPostgres({
  databaseDir: resolve('.runtime/postgres'),
  user: url.username,
  password: url.password,
  port: 54329,
  persistent: true,
  authMethod: 'scram-sha-256',
  postgresFlags: ['-h', '127.0.0.1'],
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
});
if (!existsSync('.runtime/postgres/PG_VERSION')) await pg.initialise();
await pg.start();
const client = pg.getPgClient();
await client.connect();
const db = url.pathname.slice(1);
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(db)) throw new Error('Invalid database name');
const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
if (!existing.rowCount) await pg.createDatabase(db);
await client.end();
console.log('PostgreSQL ready at 127.0.0.1:54329. Persistent data: .runtime/postgres');
const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 60_000);
