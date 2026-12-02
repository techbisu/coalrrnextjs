import { describe, it, expect } from 'vitest'
import {
  isPaymentEligibleClaimState,
  normalizeClaimStateKey,
} from '@/shared/utils/claim.utils'
import { CLAIM_STATES } from '@/core/config/claims.config'

describe('claim.utils — payment-eligible state matching', () => {
  it('normalizes case and separators to one comparison key', () => {
    expect(normalizeClaimStateKey('PAYMENT_ELIGIBLE')).toBe('PAYMENTELIGIBLE')
    expect(normalizeClaimStateKey('PaymentEligible')).toBe('PAYMENTELIGIBLE')
    expect(normalizeClaimStateKey(' payment_eligible ')).toBe('PAYMENTELIGIBLE')
    expect(normalizeClaimStateKey(null)).toBe('')
  })

  it('accepts the canonical UPPER_SNAKE codes', () => {
    expect(isPaymentEligibleClaimState(CLAIM_STATES.PAYMENT_ELIGIBLE)).toBe(true)
    expect(isPaymentEligibleClaimState(CLAIM_STATES.PAID)).toBe(true)
    expect(isPaymentEligibleClaimState(CLAIM_STATES.TRIBUNAL_DEPOSITED)).toBe(true)
  })

  it('accepts legacy PascalCase values still stored on pre-normalization rows', () => {
    expect(isPaymentEligibleClaimState('PaymentEligible')).toBe(true)
    expect(isPaymentEligibleClaimState('Paid')).toBe(true)
    expect(isPaymentEligibleClaimState('TribunalDeposited')).toBe(true)
  })

  it('rejects every other state, including empty and unknown values', () => {
    expect(isPaymentEligibleClaimState(CLAIM_STATES.DRAFTING)).toBe(false)
    expect(isPaymentEligibleClaimState(CLAIM_STATES.TITLE_CLEARED)).toBe(false)
    expect(isPaymentEligibleClaimState(CLAIM_STATES.REJECTED)).toBe(false)
    expect(isPaymentEligibleClaimState('PaidInFull')).toBe(false)
    expect(isPaymentEligibleClaimState('')).toBe(false)
    expect(isPaymentEligibleClaimState(null)).toBe(false)
    expect(isPaymentEligibleClaimState(undefined)).toBe(false)
  })
})
