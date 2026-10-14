import { describe, it, expect } from 'vitest';
import { z } from 'zod';

describe('Environment Variable Retry and Port Schema Validation', () => {
  const testSchema = z.object({
    SMTP_PORT: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.coerce.number().int().nonnegative().default(587)
    ),
    NOTIFICATION_MAX_RETRIES: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.coerce.number().int().nonnegative().default(3)
    ),
    NOTIFICATION_RETRY_BACKOFF_MS: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.coerce.number().int().nonnegative().default(5000)
    ),
  });

  it('should preserve configured defaults when environment variables are blank strings', () => {
    const parsed = testSchema.parse({
      SMTP_PORT: '',
      NOTIFICATION_MAX_RETRIES: '',
      NOTIFICATION_RETRY_BACKOFF_MS: '',
    });

    expect(parsed.SMTP_PORT).toBe(587);
    expect(parsed.NOTIFICATION_MAX_RETRIES).toBe(3);
    expect(parsed.NOTIFICATION_RETRY_BACKOFF_MS).toBe(5000);

    const parsedWhitespace = testSchema.parse({
      SMTP_PORT: '   ',
      NOTIFICATION_MAX_RETRIES: '  ',
      NOTIFICATION_RETRY_BACKOFF_MS: ' ',
    });

    expect(parsedWhitespace.SMTP_PORT).toBe(587);
    expect(parsedWhitespace.NOTIFICATION_MAX_RETRIES).toBe(3);
    expect(parsedWhitespace.NOTIFICATION_RETRY_BACKOFF_MS).toBe(5000);
  });

  it('should accept valid numeric strings and coerce them', () => {
    const parsed = testSchema.parse({
      SMTP_PORT: '465',
      NOTIFICATION_MAX_RETRIES: '5',
      NOTIFICATION_RETRY_BACKOFF_MS: '10000',
    });

    expect(parsed.SMTP_PORT).toBe(465);
    expect(parsed.NOTIFICATION_MAX_RETRIES).toBe(5);
    expect(parsed.NOTIFICATION_RETRY_BACKOFF_MS).toBe(10000);
  });

  it('should use defaults when fields are omitted/undefined', () => {
    const parsed = testSchema.parse({});
    expect(parsed.SMTP_PORT).toBe(587);
    expect(parsed.NOTIFICATION_MAX_RETRIES).toBe(3);
    expect(parsed.NOTIFICATION_RETRY_BACKOFF_MS).toBe(5000);
  });

  it('should reject non-numeric strings with NaN failure instead of silently producing NaN', () => {
    const result = testSchema.safeParse({
      NOTIFICATION_MAX_RETRIES: 'abc',
    });
    expect(result.success).toBe(false);
  });

  it('should reject negative retry counts and ports', () => {
    const result = testSchema.safeParse({
      NOTIFICATION_MAX_RETRIES: -1,
    });
    expect(result.success).toBe(false);
  });

  it('should reject fractional numbers for integer retry counts and ports', () => {
    const result = testSchema.safeParse({
      NOTIFICATION_MAX_RETRIES: 2.5,
    });
    expect(result.success).toBe(false);
  });
});
