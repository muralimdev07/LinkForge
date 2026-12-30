-- Migration 003 (UP): Track transactional email delivery status on workspace_invitations
-- Preserves all existing invitations and security invariants (only token hashes are stored).

ALTER TABLE workspace_invitations
  ADD COLUMN email_status ENUM('not_sent', 'sent', 'failed') NOT NULL DEFAULT 'not_sent' AFTER status,
  ADD COLUMN email_provider_id VARCHAR(128) NULL AFTER email_status,
  ADD COLUMN email_error VARCHAR(500) NULL AFTER email_provider_id,
  ADD COLUMN email_sent_at DATETIME NULL AFTER email_error,
  ADD COLUMN email_last_attempt_at DATETIME NULL AFTER email_sent_at;
