-- Migration 003 (DOWN / Rollback): Remove email delivery tracking columns from workspace_invitations

ALTER TABLE workspace_invitations
  DROP COLUMN email_last_attempt_at,
  DROP COLUMN email_sent_at,
  DROP COLUMN email_error,
  DROP COLUMN email_provider_id,
  DROP COLUMN email_status;
