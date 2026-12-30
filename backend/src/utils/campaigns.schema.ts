import { z } from 'zod';

function optionalTrimmedText(maxLength: number, fieldLabel: string) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    })
    .refine(
      (value) => value === undefined || value === null || value.length <= maxLength,
      `${fieldLabel} must be at most ${maxLength} characters`
    );
}

const optionalDateTimeSchema = z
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
    'Invalid date format'
  );

const campaignNameSchema = z
  .string()
  .trim()
  .min(2, 'Campaign name must be at least 2 characters')
  .max(150, 'Campaign name must be at most 150 characters');

export const createCampaignBodySchema = z
  .object({
    name: campaignNameSchema,
    description: optionalTrimmedText(5000, 'Description'),
    utmSource: optionalTrimmedText(100, 'UTM source'),
    utmMedium: optionalTrimmedText(100, 'UTM medium'),
    utmCampaign: optionalTrimmedText(150, 'UTM campaign'),
    startsAt: optionalDateTimeSchema,
    endsAt: optionalDateTimeSchema,
  })
  .refine(
    (data) => {
      if (!data.startsAt || !data.endsAt) return true;
      return new Date(data.endsAt).getTime() >= new Date(data.startsAt).getTime();
    },
    {
      message: 'endsAt cannot be earlier than startsAt',
      path: ['endsAt'],
    }
  );

export const updateCampaignBodySchema = z
  .object({
    name: campaignNameSchema.optional(),
    description: optionalTrimmedText(5000, 'Description'),
    utmSource: optionalTrimmedText(100, 'UTM source'),
    utmMedium: optionalTrimmedText(100, 'UTM medium'),
    utmCampaign: optionalTrimmedText(150, 'UTM campaign'),
    startsAt: optionalDateTimeSchema,
    endsAt: optionalDateTimeSchema,
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.utmSource !== undefined ||
      data.utmMedium !== undefined ||
      data.utmCampaign !== undefined ||
      data.startsAt !== undefined ||
      data.endsAt !== undefined,
    'Provide at least one campaign field to update'
  )
  .refine(
    (data) => {
      if (!data.startsAt || !data.endsAt) return true;
      return new Date(data.endsAt).getTime() >= new Date(data.startsAt).getTime();
    },
    {
      message: 'endsAt cannot be earlier than startsAt',
      path: ['endsAt'],
    }
  );

export const campaignIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Campaign ID must be a positive integer'),
});

export const listCampaignsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});
