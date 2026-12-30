import { z } from 'zod';

const workspaceRoleSchema = z.enum(['owner', 'admin', 'member', 'viewer']);

export const createInvitationBodySchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address')
    .max(255, 'Email must be at most 255 characters'),
  role: workspaceRoleSchema.default('member'),
});

export const updateMemberRoleBodySchema = z.object({
  role: workspaceRoleSchema,
});

export const memberUserIdParamsSchema = z.object({
  userId: z.coerce.number().int().positive('User ID must be a positive integer'),
});

export const invitationIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Invitation ID must be a positive integer'),
});

export const previewInvitationQuerySchema = z.object({
  token: z
    .string()
    .trim()
    .min(16, 'Invalid invitation token')
    .max(256, 'Invalid invitation token'),
});

export const acceptInvitationBodySchema = z.object({
  token: z
    .string()
    .trim()
    .min(16, 'Invalid invitation token')
    .max(256, 'Invalid invitation token'),
});
