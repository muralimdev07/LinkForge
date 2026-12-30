import { Resend } from 'resend';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type {
  EmailDeliveryStatus,
  WorkspaceRole,
} from '../types/database.types.js';
import type { EmailDeliverySummary } from '../types/team.types.js';
import { renderWorkspaceInvitationEmail } from '../utils/emailTemplates.js';

const PLACEHOLDER_API_KEY = 're_replace_with_your_resend_api_key';
const PLACEHOLDER_FROM_EMAIL = 'invites@your-verified-domain.com';
const emailSchema = z.string().email();

export interface SendWorkspaceInvitationEmailParams {
  invitationId: number;
  workspaceId: number;
  toEmail: string;
  workspaceName: string;
  inviterName: string;
  role: WorkspaceRole;
  inviteUrl: string;
  expiresAt: Date;
}

export interface EmailProviderConfig {
  configured: boolean;
  apiKey: string | null;
  fromEmail: string | null;
  fromName: string;
  configError: string | null;
}

function sanitizeHeaderDisplayName(rawName: string): string {
  const cleaned = rawName.replace(/[\r\n<>"]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || 'LinkForge';
}

function sanitizeProviderErrorMessage(error: unknown): string {
  let raw = 'Email delivery provider rejected the request.';
  if (error instanceof Error && error.message.trim()) {
    raw = error.message.trim();
  } else if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    const msg = (error as { message: string }).message.trim();
    if (msg) {
      raw = msg;
    }
  }

  // Strip query parameters or bearer-like tokens before persisting or returning.
  const withoutUrlsQuery = raw.replace(/\?[^\s]+/g, '?[REDACTED]');
  return withoutUrlsQuery.slice(0, 450);
}

export function getEmailProviderConfig(): EmailProviderConfig {
  // Referencing env ensures dotenv.config() and schema validation have initialized.
  const defaultFromName = env.EMAIL_FROM_NAME;
  const rawApiKey = (process.env.RESEND_API_KEY ?? '').trim();
  const rawFromEmail = (process.env.EMAIL_FROM ?? '').trim();
  const rawFromName =
    (process.env.EMAIL_FROM_NAME ?? defaultFromName ?? 'LinkForge').trim() ||
    'LinkForge';

  const apiKey =
    rawApiKey && rawApiKey !== PLACEHOLDER_API_KEY ? rawApiKey : null;
  const fromEmailCandidate =
    rawFromEmail && rawFromEmail !== PLACEHOLDER_FROM_EMAIL ? rawFromEmail : null;

  if (!apiKey && !fromEmailCandidate) {
    return {
      configured: false,
      apiKey: null,
      fromEmail: null,
      fromName: sanitizeHeaderDisplayName(rawFromName),
      configError:
        'Transactional email is not configured on the server. Share the invitation link manually.',
    };
  }

  if (!apiKey) {
    return {
      configured: false,
      apiKey: null,
      fromEmail: fromEmailCandidate,
      fromName: sanitizeHeaderDisplayName(rawFromName),
      configError:
        'RESEND_API_KEY is not configured. Share the invitation link manually.',
    };
  }

  if (!fromEmailCandidate || !emailSchema.safeParse(fromEmailCandidate).success) {
    return {
      configured: false,
      apiKey: null,
      fromEmail: null,
      fromName: sanitizeHeaderDisplayName(rawFromName),
      configError:
        'EMAIL_FROM must be set to a valid verified sender email address.',
    };
  }

  return {
    configured: true,
    apiKey,
    fromEmail: fromEmailCandidate,
    fromName: sanitizeHeaderDisplayName(rawFromName),
    configError: null,
  };
}

export function isTransactionalEmailConfigured(): boolean {
  return getEmailProviderConfig().configured;
}

export function formatSenderHeader(fromName: string, fromEmail: string): string {
  const safeName = sanitizeHeaderDisplayName(fromName);
  return `${safeName} <${fromEmail}>`;
}

function buildDeliveryResult(
  status: EmailDeliveryStatus,
  overrides: Partial<EmailDeliverySummary> = {}
): EmailDeliverySummary {
  return {
    status,
    configured: overrides.configured ?? false,
    sent: overrides.sent ?? false,
    provider: overrides.provider ?? null,
    providerMessageId: overrides.providerMessageId ?? null,
    attemptedAt: overrides.attemptedAt ?? null,
    sentAt: overrides.sentAt ?? null,
    errorMessage: overrides.errorMessage ?? null,
  };
}

/**
 * Sends a workspace invitation email through the official Resend SDK.
 * Never logs raw invitation tokens, invite URLs, or API keys, and never claims
 * successful delivery without an explicit provider message ID.
 */
export async function sendWorkspaceInvitationEmail(
  params: SendWorkspaceInvitationEmailParams
): Promise<EmailDeliverySummary> {
  const config = getEmailProviderConfig();

  if (!config.configured || !config.apiKey || !config.fromEmail) {
    logger.info(
      {
        workspaceId: params.workspaceId,
        invitationId: params.invitationId,
        emailConfigured: false,
      },
      'Skipped invitation email because Resend is not configured'
    );

    return buildDeliveryResult('not_sent', {
      configured: false,
      sent: false,
      provider: null,
      errorMessage: config.configError,
    });
  }

  const attemptedAt = new Date().toISOString();
  const rendered = renderWorkspaceInvitationEmail({
    toEmail: params.toEmail,
    workspaceName: params.workspaceName,
    inviterName: params.inviterName,
    role: params.role,
    inviteUrl: params.inviteUrl,
    expiresAt: params.expiresAt,
  });

  try {
    const resend = new Resend(config.apiKey);
    const response = await resend.emails.send({
      from: formatSenderHeader(config.fromName, config.fromEmail),
      to: params.toEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    if (response.error || !response.data?.id) {
      const errorMessage = sanitizeProviderErrorMessage(
        response.error ?? new Error('Resend did not return a message ID')
      );

      logger.warn(
        {
          workspaceId: params.workspaceId,
          invitationId: params.invitationId,
          provider: 'resend',
          errMessage: errorMessage,
        },
        'Resend failed to deliver workspace invitation email'
      );

      return buildDeliveryResult('failed', {
        configured: true,
        sent: false,
        provider: 'resend',
        attemptedAt,
        errorMessage,
      });
    }

    logger.info(
      {
        workspaceId: params.workspaceId,
        invitationId: params.invitationId,
        provider: 'resend',
        providerMessageId: response.data.id,
      },
      'Workspace invitation email delivered'
    );

    return buildDeliveryResult('sent', {
      configured: true,
      sent: true,
      provider: 'resend',
      providerMessageId: response.data.id,
      attemptedAt,
      sentAt: attemptedAt,
      errorMessage: null,
    });
  } catch (error) {
    const errorMessage = sanitizeProviderErrorMessage(error);

    logger.error(
      {
        workspaceId: params.workspaceId,
        invitationId: params.invitationId,
        provider: 'resend',
        errMessage: errorMessage,
      },
      'Unexpected error calling Resend for workspace invitation email'
    );

    return buildDeliveryResult('failed', {
      configured: true,
      sent: false,
      provider: 'resend',
      attemptedAt,
      errorMessage,
    });
  }
}
