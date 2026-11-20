import { describe, it, expect } from 'vitest'
import { PafBankDetailsSchema } from '@/shared/schemas/paf.schema'

describe('PAF Bank Details Validation (PafBankDetailsSchema)', () => {
  it('validates a complete and correct bank account payload', () => {
    const input = {
      bank_name: 'State Bank of India',
      account_number: '123456789012',
      ifsc_code: 'SBIN0001234',
      branch_name: 'Dhanbad Main Branch',
      account_type: 'SAVINGS' as const,
      passbook_file_id: 'file-uuid-passbook-123',
    }

    const result = PafBankDetailsSchema.safeParse(input)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.bank_name).toBe('State Bank of India')
      expect(result.data.ifsc_code).toBe('SBIN0001234')
      expect(result.data.account_type).toBe('SAVINGS')
      expect(result.data.passbook_file_id).toBe('file-uuid-passbook-123')
    }
  })

  it('validates CURRENT account type without passbook file id', () => {
    const input = {
      bank_name: 'Punjab National Bank',
      account_number: '9876543210',
      ifsc_code: 'PUNB0123400',
      branch_name: 'Ranchi Branch',
      account_type: 'CURRENT' as const,
    }

    const result = PafBankDetailsSchema.safeParse(input)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.account_type).toBe('CURRENT')
      expect(result.data.passbook_file_id).toBeUndefined()
    }
  })

  it('rejects invalid IFSC format (5th character not 0)', () => {
    const input = {
      bank_name: 'HDFC Bank',
      account_number: '50100234567890',
      ifsc_code: 'HDFC1000123', // 5th char is '1', invalid per RBI rules
      account_type: 'SAVINGS' as const,
    }

    const result = PafBankDetailsSchema.safeParse(input)
    expect(result.success).toBe(false)
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('ifsc_code'))
      expect(issue).toBeDefined()
      expect(issue?.message).toBe('validation.invalid_ifsc')
    }
  })

  it('rejects invalid IFSC length or invalid format', () => {
    const invalidIfscs = ['SBIN0123', 'SBIN000123456', '12340001234', 'SBIN0!23456']
    for (const ifsc of invalidIfscs) {
      const result = PafBankDetailsSchema.safeParse({
        bank_name: 'Bank',
        account_number: '12345678',
        ifsc_code: ifsc,
        account_type: 'SAVINGS' as const,
      })
      expect(result.success).toBe(false)
    }
  })

  it('normalizes lowercase IFSC code to uppercase', () => {
    const result = PafBankDetailsSchema.safeParse({
      bank_name: 'State Bank of India',
      account_number: '123456789012',
      ifsc_code: 'sbin0001234',
      account_type: 'SAVINGS' as const,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.ifsc_code).toBe('SBIN0001234')
    }
  })

  it('rejects account number with less than 5 characters', () => {
    const input = {
      bank_name: 'Canara Bank',
      account_number: '123',
      ifsc_code: 'CNRB0001234',
      account_type: 'SAVINGS' as const,
    }

    const result = PafBankDetailsSchema.safeParse(input)
    expect(result.success).toBe(false)
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('account_number'))
      expect(issue).toBeDefined()
      expect(issue?.message).toBe('validation.min_length_5')
    }
  })

  it('rejects empty bank name', () => {
    const input = {
      bank_name: '  ',
      account_number: '123456789',
      ifsc_code: 'SBIN0001234',
      account_type: 'SAVINGS' as const,
    }

    const result = PafBankDetailsSchema.safeParse(input)
    expect(result.success).toBe(false)
  })
})
