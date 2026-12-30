import mysql from 'mysql2/promise';
import { env } from './env.js';

export interface DatabaseHealth {
  connected: boolean;
  database: string;
  message: string;
}

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: env.DB_CONNECTION_LIMIT,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

/**
 * Verifies connectivity to the configured MySQL database without exposing credentials.
 */
export async function testDatabaseConnection(): Promise<DatabaseHealth> {
  try {
    const connection = await pool.getConnection();
    try {
      await connection.ping();
      return {
        connected: true,
        database: env.DB_NAME,
        message: 'MySQL connection successful',
      };
    } finally {
      connection.release();
    }
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Unable to connect to MySQL database';

    return {
      connected: false,
      database: env.DB_NAME,
      message,
    };
  }
}

export async function closeDatabasePool(): Promise<void> {
  await pool.end();
}
