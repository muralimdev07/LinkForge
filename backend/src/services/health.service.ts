import { testDatabaseConnection } from '../config/database.js';
import { env } from '../config/env.js';
import type { HealthCheckData } from '../types/api.types.js';

export async function getHealthStatus(): Promise<HealthCheckData> {
  const dbHealth = await testDatabaseConnection();

  return {
    status: dbHealth.connected ? 'ok' : 'degraded',
    service: 'linkforge-api',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: {
      status: dbHealth.connected ? 'connected' : 'disconnected',
      name: dbHealth.database,
      message: dbHealth.message,
    },
  };
}
