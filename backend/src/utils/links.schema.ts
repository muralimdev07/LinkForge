import { z } from 'zod';
import { validateDestinationUrl } from './urlPolicy.js';

const httpUrlSchema = z
  .string()
  .trim()
  .min(1, 'Original URL is required')
  .max(2048, 'Original URL must be at most 2048 characters')
  .superRefine((value, ctx) => {
    const errorMessage = validateDestinationUrl(value);
    if (errorMessage) {
      ctx.addIssue({
        code: 'custom',
        message: errorMessage,
      });
    }
  });

const optionalTitleSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  .refine(
    (value) => value === undefined || value === null || value.length <= 255,
    'Title must be at most 255 characters'
  );

const optionalExpiresAtSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  .refine(
    (value) => value === undefined || value === null || !Number.isNaN(Date.parse(value)),
    'Invalid expiration date format'
  );

const optionalCampaignIdSchema = z
  .union([
    z.coerce.number().int().positive('Campaign ID must be a positive integer'),
    z.null(),
  ])
  .optional();

export const createLinkBodySchema = z.object({
  originalUrl: httpUrlSchema,
  title: optionalTitleSchema,
  expiresAt: optionalExpiresAtSchema,
  campaignId: optionalCampaignIdSchema,
});

export const updateLinkBodySchema = z
  .object({
    originalUrl: httpUrlSchema.optional(),
    title: optionalTitleSchema,
    campaignId: optionalCampaignIdSchema,
  })
  .refine(
    (data) =>
      data.originalUrl !== undefined ||
      data.title !== undefined ||
      data.campaignId !== undefined,
    'Provide at least originalUrl, title, or campaignId to update'
  );

export const linkIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Link ID must be a positive integer'),
});

export const listLinksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  campaignId: z.preprocess(
    (val) => (val === '' ? undefined : val),
    z.coerce.number().int().positive('Campaign ID must be a positive integer').optional()
  ),
});

export const shortCodeParamsSchema = z.object({
  shortCode: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, 'Invalid short code'),
});
