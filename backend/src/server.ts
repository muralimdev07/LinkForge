import app from './app.js';
import { closeDatabasePool, testDatabaseConnection } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';

const server = app.listen(env.PORT, async () => {
  logger.info(
    { port: env.PORT, environment: env.NODE_ENV },
    `LinkForge backend listening on http://localhost:${env.PORT}`
  );

  const dbHealth = await testDatabaseConnection();
  if (dbHealth.connected) {
    logger.info({ database: dbHealth.database }, 'Database connection established');
  } else {
    logger.warn(
      { database: dbHealth.database, reason: dbHealth.message },
      'Database connection pending'
    );
  }
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down server gracefully');

  const forceExitTimer = setTimeout(() => {
    logger.error('Forced shutdown after timeout waiting for active connections');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async () => {
    await closeDatabasePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  process.exit(1);
});
