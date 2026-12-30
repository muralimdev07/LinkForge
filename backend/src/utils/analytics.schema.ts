import { z } from 'zod';

const MAX_CUSTOM_RANGE_DAYS = 366;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateInput(value: string): boolean {
  if (DATE_ONLY_REGEX.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return false;
    const date = new Date(Date.UTC(y, m - 1, d));
    return (
      date.getUTCFullYear() === y &&
      date.getUTCMonth() === m - 1 &&
      date.getUTCDate() === d
    );
  }
  return !Number.isNaN(Date.parse(value));
}

export function parseStartDate(value: string): Date {
  if (DATE_ONLY_REGEX.test(value)) {
    return new Date(`${value}T00:00:00.000Z`);
  }
  return new Date(value);
}

export function parseEndDate(value: string): Date {
  if (DATE_ONLY_REGEX.test(value)) {
    return new Date(`${value}T23:59:59.999Z`);
  }
  return new Date(value);
}

const optionalDateParam = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z
    .string()
    .trim()
    .refine(isValidDateInput, 'Invalid date format (use YYYY-MM-DD or ISO-8601)')
    .optional()
);

function addDateRangeRefinements<
  T extends z.ZodType<{
    from?: string | undefined;
    to?: string | undefined;
  }>,
>(schema: T) {
  return schema.superRefine((data, ctx) => {
    if (data.from && data.to) {
      const fromDate = parseStartDate(data.from);
      const toDate = parseEndDate(data.to);
      if (toDate.getTime() < fromDate.getTime()) {
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: '"to" date cannot be earlier than "from" date',
        });
        return;
      }

      const diffDays =
        (toDate.getTime() - fromDate.getTime()) / (24 * 60 * 60 * 1000);
      if (diffDays > MAX_CUSTOM_RANGE_DAYS) {
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: `Date range cannot exceed ${MAX_CUSTOM_RANGE_DAYS} days`,
        });
      }
    }
  });
}

const baseRangeFields = {
  preset: z.enum(['7d', '30d', '90d', 'all']).default('30d'),
  from: optionalDateParam,
  to: optionalDateParam,
};

export const analyticsOverviewQuerySchema = addDateRangeRefinements(
  z.object(baseRangeFields)
);

export const analyticsTrendsQuerySchema = addDateRangeRefinements(
  z.object({
    ...baseRangeFields,
    granularity: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
  })
);

export const analyticsListQuerySchema = addDateRangeRefinements(
  z.object({
    ...baseRangeFields,
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
);
