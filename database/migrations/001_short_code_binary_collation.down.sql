-- Migration 001 (DOWN / Rollback): Revert short_code to utf8mb4_unicode_ci
-- WARNING: Rollback will fail with ER_DUP_ENTRY if links exist whose short_code
-- values differ only by letter case (e.g., 'Abc1234' and 'abc1234').

ALTER TABLE links
  MODIFY COLUMN short_code VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL;
