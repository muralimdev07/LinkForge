import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

process.env.NODE_ENV = 'test';

const backendDir = path.resolve(import.meta.dirname, '..', '..');
const envTestPath = path.join(backendDir, '.env.test');
const envPath = path.join(backendDir, '.env');

if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

if (fs.existsSync(envTestPath)) {
  dotenv.config({ path: envTestPath, override: true });
}

// Always isolate automated tests to a dedicated test database, never linkforge_db.
const configuredTestDb = process.env.TEST_DB_NAME?.trim();
if (configuredTestDb && configuredTestDb !== 'linkforge_db') {
  process.env.DB_NAME = configuredTestDb;
} else {
  process.env.DB_NAME = 'linkforge_test_db';
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = 'linkforge_vitest_secret_key_minimum_32_chars_long';
}

if (!process.env.IP_HASH_SALT || process.env.IP_HASH_SALT.length < 32) {
  process.env.IP_HASH_SALT = 'linkforge_vitest_ip_hash_salt_minimum_32_chars_';
}

// Never use real Resend credentials from .env during automated tests (empty string prevents dotenv re-injection).
process.env.RESEND_API_KEY = '';
process.env.EMAIL_FROM = '';
