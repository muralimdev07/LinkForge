import type { WorkspaceRole } from '../types/database.types.js';

export interface WorkspaceInvitationEmailTemplateInput {
  toEmail: string;
  workspaceName: string;
  inviterName: string;
  role: WorkspaceRole;
  inviteUrl: string;
  expiresAt: Date;
}

export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function assertSafeHttpUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Invitation email URL must use http or https protocol');
  }
  return parsed.toString();
}

function formatRoleLabel(role: WorkspaceRole): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function renderWorkspaceInvitationEmail(
  input: WorkspaceInvitationEmailTemplateInput
): RenderedEmailTemplate {
  const safeInviteUrl = assertSafeHttpUrl(input.inviteUrl);
  const workspaceName = sanitizeHeaderValue(input.workspaceName);
  const inviterName = sanitizeHeaderValue(input.inviterName);
  const roleLabel = formatRoleLabel(input.role);
  const expiresUtc = input.expiresAt.toUTCString();

  const escapedWorkspace = escapeHtml(workspaceName);
  const escapedInviter = escapeHtml(inviterName);
  const escapedRole = escapeHtml(roleLabel);
  const escapedEmail = escapeHtml(input.toEmail);
  const escapedUrl = escapeHtml(safeInviteUrl);
  const escapedExpires = escapeHtml(expiresUtc);

  const subject = `You're invited to join ${workspaceName} on LinkForge`;

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f5f7;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#4f46e5,#6366f1);padding:24px 28px;">
                <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">
                  LinkForge
                </p>
                <p style="margin:6px 0 0;font-size:13px;color:#e0e7ff;">
                  Workspace Team Invitation
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:21px;line-height:1.35;color:#111827;">
                  Join ${escapedWorkspace}
                </h1>
                <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#374151;">
                  <strong>${escapedInviter}</strong> invited you to collaborate in the
                  <strong>${escapedWorkspace}</strong> workspace on LinkForge.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin:0 0 22px;">
                  <tr>
                    <td style="padding:14px 16px;font-size:14px;line-height:1.6;color:#374151;">
                      <div><strong>Workspace:</strong> ${escapedWorkspace}</div>
                      <div><strong>Assigned Role:</strong> ${escapedRole}</div>
                      <div><strong>Intended Recipient:</strong> ${escapedEmail}</div>
                      <div><strong>Expires:</strong> ${escapedExpires}</div>
                    </td>
                  </tr>
                </table>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;">
                  <tr>
                    <td align="center" bgcolor="#4f46e5" style="border-radius:8px;">
                      <a href="${escapedUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
                        Accept Invitation
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#6b7280;">
                  If the button above does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 18px;font-size:12px;line-height:1.5;word-break:break-all;color:#4f46e5;">
                  <a href="${escapedUrl}" target="_blank" rel="noopener noreferrer" style="color:#4f46e5;">${escapedUrl}</a>
                </p>
                <p style="margin:0;font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:16px;">
                  This invitation link is single-use and valid until ${escapedExpires}. You must sign in or register using <strong>${escapedEmail}</strong> to accept it. If you were not expecting this invitation, you can safely ignore this email.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `LinkForge — Workspace Team Invitation`,
    ``,
    `${inviterName} invited you to join "${workspaceName}" on LinkForge.`,
    ``,
    `Workspace: ${workspaceName}`,
    `Assigned Role: ${roleLabel}`,
    `Intended Recipient: ${input.toEmail}`,
    `Expires: ${expiresUtc}`,
    ``,
    `Accept Invitation:`,
    safeInviteUrl,
    ``,
    `This invitation link is single-use and bound to ${input.toEmail}.`,
    `If you were not expecting this invitation, you can safely ignore this email.`,
  ].join('\n');

  return { subject, html, text };
}
