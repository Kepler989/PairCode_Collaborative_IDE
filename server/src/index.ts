import { loadConfig } from './config.js';
import { buildApp } from './server.js';

async function main() {
  const config = loadConfig();
  const app = await buildApp(config);

  const shutdown = async (signal: string) => {
    app.fastify.log.info(`Received ${signal}; flushing room snapshots and shutting down...`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.fastify.log.error(err, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.fastify.listen({ port: config.port, host: config.host });
  app.fastify.log.info(
    `PairCode server listening on http://${config.host}:${config.port} (persistence: ${app.snapshotStore.backend})`
  );
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
