import { describe, it, expect } from 'vitest';
import {
  formatINR,
  formatNumber,
  formatFixedNumber,
  formatDOB,
  formatDate,
  formatDateTime,
  formatINRCompact,
  formatBytes,
  maskPan,
  maskBankAccount,
  timeAgo,
  daysUntil,
  calculateAge,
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

describe('formatDOB', () => {
  it('renders DD/MM/YYYY padded statutory form style', () => {
    expect(formatDOB(new Date(2000, 0, 1))).toBe('01/01/2000');
    expect(formatDOB(new Date(1990, 11, 31))).toBe('31/12/1990');
  });

  it('returns the fallback for missing or unparseable values', () => {
    expect(formatDOB(null)).toBe('N/A');
    expect(formatDOB(undefined, '-')).toBe('-');
    expect(formatDOB('not-a-date')).toBe('N/A');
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

describe('maskBankAccount', () => {
  it('masks bank account to bullet format with last 4 digits', () => {
    expect(maskBankAccount('123456789012')).toBe('•••• 9012');
    expect(maskBankAccount('987654321')).toBe('•••• 4321');
  });

  it('handles short or missing account numbers', () => {
    expect(maskBankAccount(null)).toBe('—');
    expect(maskBankAccount('')).toBe('—');
    expect(maskBankAccount('12')).toBe('••••');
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

describe('calculateAge', () => {
  it('calculates completed years accurately from DOB string', () => {
    const today = new Date();
    const birthYear = today.getFullYear() - 25;
    const dob = `${birthYear}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(calculateAge(dob)).toBe(25);
  });

  it('handles DOB Date object', () => {
    const today = new Date();
    const dob = new Date(today.getFullYear() - 30, today.getMonth(), today.getDate());
    expect(calculateAge(dob)).toBe(30);
  });

  it('returns null for null, undefined, or invalid date string', () => {
    expect(calculateAge(null)).toBeNull();
    expect(calculateAge(undefined)).toBeNull();
    expect(calculateAge('')).toBeNull();
    expect(calculateAge('invalid-date')).toBeNull();
  });

  it('returns null for future date', () => {
    const future = new Date(Date.now() + 86400000 * 365);
    expect(calculateAge(future)).toBeNull();
  });
});

