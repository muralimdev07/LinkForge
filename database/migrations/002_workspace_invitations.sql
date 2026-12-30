-- Migration 002 (UP): Add workspace_invitations table for team invitations
-- Stores only SHA-256 hashed invitation tokens (never raw tokens).

CREATE TABLE IF NOT EXISTS workspace_invitations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  workspace_id BIGINT UNSIGNED NOT NULL,
  invited_by BIGINT UNSIGNED NOT NULL,
  accepted_by BIGINT UNSIGNED NULL,
  email VARCHAR(255) NOT NULL,
  role ENUM('owner', 'admin', 'member', 'viewer') NOT NULL DEFAULT 'member',
  token_hash CHAR(64) NOT NULL,
  status ENUM('pending', 'accepted', 'revoked') NOT NULL DEFAULT 'pending',
  expires_at DATETIME NOT NULL,
  accepted_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_workspace_invitations_token_hash (token_hash),
  KEY idx_workspace_invitations_workspace_status (workspace_id, status),
  KEY idx_workspace_invitations_workspace_email (workspace_id, email),
  CONSTRAINT fk_workspace_invitations_workspace
    FOREIGN KEY (workspace_id) REFERENCES workspaces (id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_workspace_invitations_invited_by
    FOREIGN KEY (invited_by) REFERENCES users (id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT fk_workspace_invitations_accepted_by
    FOREIGN KEY (accepted_by) REFERENCES users (id)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
