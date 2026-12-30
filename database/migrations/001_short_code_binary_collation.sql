-- Migration 001 (UP): Use binary (case-sensitive) collation for Base62 short_code
-- Database: linkforge_db
-- Preserves all existing rows and enforces case-sensitive uniqueness & lookups.

ALTER TABLE links
  MODIFY COLUMN short_code VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
