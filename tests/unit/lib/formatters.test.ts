import { describe, it, expect } from 'vitest';
import {
  formatINR,
  formatNumber,
  formatFixedNumber,
  formatDate,
  formatDOB,
  formatDateTime,
  formatINRCompact,
  formatBytes,
  maskPan,
  timeAgo,
  daysUntil,
} from '@/lib/utils/formatters';

describe('formatINR', () => {
  it('formats numbers as INR currency with Indian grouping', () => {
    expect(formatINR(1234.5)).toBe('₹1,234.50');
    expect(formatINR(10000000)).toBe('₹1,00,00,000.00');
  });

  it('accepts numeric strings (Prisma Decimal serialization)', () => {
    expect(formatINR('250000')).toBe('₹2,50,000.00');
  });

  it('passes non-numeric strings through unchanged', () => {
    expect(formatINR('N/A')).toBe('N/A');
  });

  it('degrades NaN numbers and nullish values to ₹0.00 (never "NaN"/"undefined")', () => {
    expect(formatINR(NaN)).toBe('₹0.00');
    expect(formatINR(null as any)).toBe('₹0.00');
    expect(formatINR(undefined as any)).toBe('₹0.00');
  });
});

describe('formatNumber', () => {
  it('groups thousands and caps fraction digits', () => {
    expect(formatNumber(1234567.891, 2)).toBe('12,34,567.89');
    expect(formatNumber(2.5, 2)).toBe('2.5');
  });

  it('passes non-numeric strings through unchanged', () => {
    expect(formatNumber('--')).toBe('--');
  });
});

describe('formatFixedNumber', () => {
  it('keeps trailing zeros (toFixed semantics)', () => {
    expect(formatFixedNumber(2.5)).toBe('2.50');
    expect(formatFixedNumber(2.5, 4)).toBe('2.5000');
    expect(formatFixedNumber('1.2345', 4)).toBe('1.2345');
  });

  it('falls back to zero with the requested precision', () => {
    expect(formatFixedNumber(null)).toBe('0.00');
    expect(formatFixedNumber('abc', 4)).toBe('0.0000');
    expect(formatFixedNumber(undefined)).toBe('0.00');
  });
});

describe('formatDate / formatDateTime', () => {
  it('renders date-only in en-IN style', () => {
    expect(formatDate(new Date(2026, 0, 15))).toBe('15 Jan 2026');
  });

  it('renders date + time without throwing across input types', () => {
    expect(formatDateTime('2026-01-15T10:30:00')).toMatch(/15 Jan 2026, 10:30/i);
    expect(formatDateTime(new Date(2026, 0, 15))).toMatch(/15 Jan 2026/);
  });
});

describe('formatDOB', () => {
  it('formats Date objects as DD/MM/YYYY', () => {
    expect(formatDOB(new Date(1985, 3, 12))).toBe('12/04/1985');
  });

  it('formats ISO strings safely without timezone shifts', () => {
    expect(formatDOB('1985-04-12T00:00:00.000Z')).toBe('12/04/1985');
    expect(formatDOB('2000-01-05T18:30:00.000Z')).toBe('05/01/2000');
  });

  it('formats YYYY-MM-DD strings', () => {
    expect(formatDOB('1985-04-12')).toBe('12/04/1985');
    expect(formatDOB('1990-09-08')).toBe('08/09/1990');
  });

  it('normalizes existing DD/MM/YYYY or DD-MM-YYYY strings', () => {
    expect(formatDOB('12/04/1985')).toBe('12/04/1985');
    expect(formatDOB('5/4/1990')).toBe('05/04/1990');
    expect(formatDOB('01-01-2000')).toBe('01/01/2000');
  });

  it('returns fallback for invalid dates', () => {
    expect(formatDOB('invalid-date')).toBe('N/A');
    expect(formatDOB('2023-02-29')).toBe('N/A'); // 2023 is not a leap year
    expect(formatDOB(new Date('invalid'))).toBe('N/A');
    expect(formatDOB(NaN)).toBe('N/A');
  });

  it('supports null, undefined, empty string and custom fallback', () => {
    expect(formatDOB(null)).toBe('N/A');
    expect(formatDOB(undefined)).toBe('N/A');
    expect(formatDOB('')).toBe('N/A');
    expect(formatDOB('   ')).toBe('N/A');
    expect(formatDOB(null, '—')).toBe('—');
    expect(formatDOB(undefined, '—')).toBe('—');
    expect(formatDOB('invalid', '—')).toBe('—');
  });
});

describe('formatINRCompact', () => {
  it('abbreviates to Cr / Lakhs', () => {
    expect(formatINRCompact(25000000)).toBe('2.50 Cr');
    expect(formatINRCompact(150000)).toBe('1.50 Lakhs');
  });

  it('groups below one lakh', () => {
    expect(formatINRCompact(5000)).toBe('5,000');
  });

  it('returns 0.00 for zero, negative and NaN', () => {
    expect(formatINRCompact(0)).toBe('0.00');
    expect(formatINRCompact(-5)).toBe('0.00');
    expect(formatINRCompact(NaN)).toBe('0.00');
  });
});

describe('formatBytes', () => {
  it('scales binary units', () => {
    expect(formatBytes(0)).toBe('0 Bytes');
    expect(formatBytes(512)).toBe('512 Bytes');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1048576)).toBe('1 MB');
  });

  it('guards invalid input', () => {
    expect(formatBytes(-1)).toBe('0 Bytes');
    expect(formatBytes(NaN)).toBe('0 Bytes');
  });
});

describe('maskPan', () => {
  it('masks from last-4 when provided', () => {
    expect(maskPan('1234')).toBe('***-****-1234');
  });

  it('derives the masked tail from a full PAN (last 4 characters, original behavior)', () => {
    expect(maskPan(undefined, 'ABCDE1234F')).toBe('***-****-234F');
  });

  it('returns fully masked placeholder when nothing usable', () => {
    expect(maskPan()).toBe('***-****-****');
    expect(maskPan(null, 'AB')).toBe('***-****-****');
  });
});

describe('timeAgo / daysUntil', () => {
  it('renders recent relative times from epoch milliseconds', () => {
    expect(timeAgo(Date.now() - 30_000)).toMatch(/\d+s ago$/);
  });

  it('handles epoch seconds (BIGINT columns) via heuristic', () => {
    expect(timeAgo(Math.floor(Date.now() / 1000) - 30)).toMatch(/\d+s ago$/);
  });

  it('returns Unknown for nullish / invalid input', () => {
    expect(timeAgo(null)).toBe('Unknown');
    expect(timeAgo('not-a-date')).toBe('Unknown');
  });

  it('computes whole days until a future ISO date', () => {
    const future = new Date(Date.now() + 3 * 86400000).toISOString();
    expect(daysUntil(future)).toBeGreaterThanOrEqual(3);
  });
});
