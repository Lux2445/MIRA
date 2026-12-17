import { buildApp } from './app.js';
import { config } from './config.js';
import { database } from './repositories/database.js';
const app = await buildApp();
await app.listen({ port: config.port, host: config.host });
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    await app.close();
    await database.$disconnect();
    process.exit(0);
  });
