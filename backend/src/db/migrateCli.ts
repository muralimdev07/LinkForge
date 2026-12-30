import { env } from '../config/env.js';
import {
  baselineMigration,
  getDefaultMigrationConfig,
  getMigrationStatus,
  runMigrations,
} from './migrator.js';

function assertTargetDatabaseSafety(requireConfirmation: boolean): void {
  const expectedTarget = process.env.MIGRATE_TARGET_DB?.trim();
  if (expectedTarget && expectedTarget !== env.DB_NAME) {
    throw new Error(
      `Target database mismatch: MIGRATE_TARGET_DB="${expectedTarget}" does not match DB_NAME="${env.DB_NAME}"`
    );
  }

  if (requireConfirmation && env.NODE_ENV === 'production') {
    const hasYesFlag = process.argv.includes('--yes');
    if (!hasYesFlag && process.env.CONFIRM_MIGRATE !== 'true') {
      throw new Error(
        'Refusing to run migrations in production without --yes flag or CONFIRM_MIGRATE=true'
      );
    }
  }
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? 'status';
  const config = getDefaultMigrationConfig();

  if (command === 'status') {
    assertTargetDatabaseSafety(false);
    const entries = await getMigrationStatus(config);
    console.log(`Migration status for ${config.host}:${config.port}/${config.database}:`);
    for (const entry of entries) {
      const detail =
        entry.status === 'failed'
          ? ` (error: ${entry.errorMessage ?? 'unknown'})`
          : entry.appliedAt
            ? ` (applied at ${entry.appliedAt}, ${entry.executionTimeMs ?? 0}ms)`
            : '';
      console.log(`- ${entry.version}: ${entry.status.toUpperCase()}${detail}`);
    }
    return;
  }

  if (command === 'up') {
    assertTargetDatabaseSafety(true);
    console.log(`Running migrations on ${config.host}:${config.port}/${config.database}...`);
    const summary = await runMigrations(config);
    console.log(
      `Migration summary (${summary.database}): applied=${summary.applied.length}, adopted=${summary.adopted.length}, skipped=${summary.skipped.length}`
    );
    return;
  }

  if (command === 'baseline') {
    assertTargetDatabaseSafety(true);
    const version = process.argv[3];
    if (!version) {
      throw new Error('Usage: npm run migrate:baseline -- <migration_filename.sql>');
    }
    await baselineMigration(version, config);
    console.log(`Baselined migration "${version}" on ${config.database}.`);
    return;
  }

  throw new Error(
    `Unknown migration command "${command}". Supported commands: status, up, baseline`
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
