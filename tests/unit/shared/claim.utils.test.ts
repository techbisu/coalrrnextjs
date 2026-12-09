import { describe, it, expect } from 'vitest'
import {
  isClaimDraftState,
  isClaimPublicNoticePublished,
  isPaymentEligibleClaimState,
  isPublishedPayrollAwardState,
  normalizeClaimStateKey,
  resolveSignedFormIDocId,
} from '@/shared/utils/claim.utils'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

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

describe('claim.utils — signed Form-I resolution', () => {
  it('detects draft states accurately', () => {
    expect(isClaimDraftState(CLAIM_STATES.DRAFTING)).toBe(true)
    expect(isClaimDraftState(WORKFLOW_STAGE.DRAFT)).toBe(true)
    expect(isClaimDraftState(null)).toBe(true)
    expect(isClaimDraftState(CLAIM_STATES.UNIT_SUBMITTED)).toBe(false)
    expect(isClaimDraftState(CLAIM_STATES.TITLE_CLEARED)).toBe(false)
  })

  it('ignores staged SIGNED_FORM_I attachments while claim is still in DRAFTING', () => {
    expect(
      resolveSignedFormIDocId(
        { state: CLAIM_STATES.DRAFTING, signed_form_i_doc_id: null },
        'a1a01e23-4e63-4198-9ae6-e5a6968a1fe7'
      )
    ).toBeNull()
  })

  it('always prefers the persisted signed_form_i_doc_id column over attachment fallback', () => {
    expect(
      resolveSignedFormIDocId(
        { state: CLAIM_STATES.UNIT_SUBMITTED, signed_form_i_doc_id: 'persisted-doc-id' },
        'stale-attachment-doc-id'
      )
    ).toBe('persisted-doc-id')
  })

  it('falls back to attachment only when claim is beyond drafting and column is null', () => {
    expect(
      resolveSignedFormIDocId(
        { state: CLAIM_STATES.UNIT_SUBMITTED, signed_form_i_doc_id: null },
        'legacy-attachment-doc-id'
      )
    ).toBe('legacy-attachment-doc-id')
  })
})

describe('claim.utils — Form-III 21-day notice & payroll award gates', () => {
  it('hides 21-day SLA notice window until Form-III / Award is published', () => {
    for (const s of [
      CLAIM_STATES.DRAFTING,
      CLAIM_STATES.UNIT_SUBMITTED,
      CLAIM_STATES.TITLE_SCRUTINY,
      CLAIM_STATES.TITLE_CLEARED,
      CLAIM_STATES.FORM_II_SIGNED,
      CLAIM_STATES.REJECTED,
      CLAIM_STATES.WITHDRAWN,
      CLAIM_STATES.CANCELLED,
      null,
    ]) {
      expect(isClaimPublicNoticePublished(s)).toBe(false)
    }

    for (const s of [
      CLAIM_STATES.PUBLISHED,
      CLAIM_STATES.PAYMENT_ELIGIBLE,
      CLAIM_STATES.APPROVED_FOR_COMPENSATION,
      CLAIM_STATES.PAID,
      CLAIM_STATES.TRIBUNAL_DEPOSITED,
    ]) {
      expect(isClaimPublicNoticePublished(s)).toBe(true)
    }
  })

  it('recognizes only approved/award-published payroll states as payment-visible', () => {
    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.DRAFTING)).toBe(false)
    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.UNIT_SUBMITTED)).toBe(false)
    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.AREA_VETTING)).toBe(false)
    expect(isPublishedPayrollAwardState(null)).toBe(false)

    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.AWARD_PUBLISHED)).toBe(true)
    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.PUBLISHED)).toBe(true)
    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.SANCTION_APPROVED)).toBe(true)
    expect(isPublishedPayrollAwardState(WORKFLOW_STAGE.PAYMENT_READY)).toBe(true)
  })
})
